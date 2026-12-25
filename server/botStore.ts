import type { CardSuggestion } from './cardSuggestions.ts';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import type {
  CardDefinition,
  CardDropOverride,
  MarketListing,
  PromoCodeRecord,
  ShopOfferConfig,
  TradeOffer,
} from '../src/types/gacha.ts';
import {
  DEFAULT_SHOP_PURCHASE_LIMIT,
  normalizeShopPurchaseLimit,
  type BotUserRecord,
} from '../src/logic/telegramBotEngine.ts';
import type { TwentyOneMatchRecord, TwentyOneProfile } from '../src/logic/twentyOneEngine.ts';
import { INITIAL_RATING } from '../src/logic/twentyOneEngine.ts';
import type { PackBattleRoom } from '../src/logic/packBattleEngine.ts';
import type { MinesGameRecord, RoadGameRecord } from '../src/logic/casinoEngine.ts';
import { db, isSqlConfigured } from '../src/db/index.ts';
import { botStoreState } from '../src/db/schema.ts';
import {
  archiveEconomyFrames,
  economyContext,
  makeEconomyFrame,
  type EconomyFrame,
} from './economyJournal.ts';

export interface WebWalletRecord {
  playerId: string;
  credits: number;
  starsCurrency?: number;
  ownedCounts: Record<string, number>;
  ownedSerials: Record<string, number[]>;
  updatedAt: number;
}

export interface ShopPurchaseCounter {
  epoch: number;
  count: number;
}

export interface PersistedBotStore {
  users: Record<string, BotUserRecord>;
  customCards: CardDefinition[];
  limitedMinted: Record<string, number>;
  marketListings: MarketListing[];
  pendingPayouts: Record<string, number>;
  promoCodes: PromoCodeRecord[];
  totalMessagesProcessed: number;
  lastUpdateId: number;
  lastPollAt: number | null;
  resetEpoch: number;
  twentyOneProfiles: Record<string, TwentyOneProfile>;
  twentyOneMatches: Record<string, TwentyOneMatchRecord>;
  packBattleRooms: Record<string, PackBattleRoom>;
  webWallets: Record<string, WebWalletRecord>;
  tradeOffers: TradeOffer[];
  cardDropOverrides: Record<string, CardDropOverride>;
  customShopOffers: ShopOfferConfig[];
  shopPurchaseLimit: number;
  shopResetEpoch: number;
  shopPurchases: Record<string, ShopPurchaseCounter>;
  casinoMines: Record<string, MinesGameRecord>;
  casinoRoad: Record<string, RoadGameRecord>;
  economyOutbox?: EconomyFrame[];
  progressionPromoSeeded?: boolean;
  cardSuggestions?: Record<string, CardSuggestion>;
}

const STORE_ROW_ID = 'primary';
const SQL_COOLDOWN_MS = 15_000;
const SQL_READ_CACHE_MS = 1_500;

const STORE_PATH = process.env.BOT_STORE_PATH
  ? path.resolve(process.env.BOT_STORE_PATH)
  : path.resolve(process.cwd(), 'data', 'bot-store.json');
const DATA_DIR = path.dirname(STORE_PATH);
const ECONOMY_DIR = `${STORE_PATH}.economy`;

const DEFAULT_STORE: PersistedBotStore = {
  users: {},
  customCards: [],
  limitedMinted: {},
  marketListings: [],
  pendingPayouts: {},
  promoCodes: [],
  totalMessagesProcessed: 0,
  lastUpdateId: 0,
  lastPollAt: null,
  resetEpoch: 0,
  twentyOneProfiles: {},
  twentyOneMatches: {},
  packBattleRooms: {},
  webWallets: {},
  tradeOffers: [],
  cardDropOverrides: {},
  customShopOffers: [],
  shopPurchaseLimit: DEFAULT_SHOP_PURCHASE_LIMIT,
  shopResetEpoch: 0,
  shopPurchases: {},
  casinoMines: {},
  casinoRoad: {},
};

let writeQueue: Promise<void> = Promise.resolve();
let cachedStore: PersistedBotStore | null = null;
let lastSqlSyncAt = 0;
let sqlCooldownUntil = 0;
let pendingLocalSync = false;
let dirEnsured = false;
let writeSeq = 0;
let stateVersion = 0;
let latestWrittenBackupVersion = 0;
let inflightRead: Promise<PersistedBotStore> | null = null;

export function verifyPasscodeConstantTime(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function createEmptyStore(): PersistedBotStore {
  return {
    ...DEFAULT_STORE,
    users: {},
    customCards: [],
    limitedMinted: {},
    marketListings: [],
    pendingPayouts: {},
    promoCodes: [],
    resetEpoch: 0,
    twentyOneProfiles: {},
    twentyOneMatches: {},
    packBattleRooms: {},
    webWallets: {},
    tradeOffers: [],
    cardDropOverrides: {},
    customShopOffers: [],
    shopPurchaseLimit: DEFAULT_SHOP_PURCHASE_LIMIT,
    shopResetEpoch: 0,
    shopPurchases: {},
    casinoMines: {},
    casinoRoad: {},
  };
}

function normalizeStore(raw: unknown): PersistedBotStore {
  if (!raw || typeof raw !== 'object') {
    return createEmptyStore();
  }
  const parsed = raw as Partial<PersistedBotStore>;
  const storeResetEpoch =
    typeof parsed.resetEpoch === 'number' && Number.isFinite(parsed.resetEpoch)
      ? parsed.resetEpoch
      : 0;
  const rawUsers = parsed.users && typeof parsed.users === 'object' ? parsed.users : {};
  const normalizedUsers: Record<string, BotUserRecord> = {};
  const readNow = Date.now();
  for (const [id, user] of Object.entries(rawUsers)) {
    if (user && typeof user === 'object') {
      const rawUser = user as Partial<BotUserRecord>;
      const rawSerials = rawUser.ownedSerials;
      const normalizedOwned: Record<string, number> = {};
      if (rawUser.ownedCounts && typeof rawUser.ownedCounts === 'object') {
        for (const [cardId, qty] of Object.entries(rawUser.ownedCounts)) {
          if (typeof qty === 'number' && Number.isFinite(qty) && qty > 0) {
            normalizedOwned[cardId] = Math.floor(qty);
          }
        }
      }
      const userEpoch =
        typeof rawUser.resetEpoch === 'number' && Number.isFinite(rawUser.resetEpoch)
          ? rawUser.resetEpoch
          : 0;
      const staleFromReset = storeResetEpoch > 0 && userEpoch < storeResetEpoch;
      const safeLastFarmClaimAt = staleFromReset
        ? readNow
        : typeof rawUser.lastFarmClaimAt === 'number' &&
          Number.isFinite(rawUser.lastFarmClaimAt) &&
          rawUser.lastFarmClaimAt > 0
        ? Math.min(rawUser.lastFarmClaimAt, readNow)
        : readNow;
      const safePendingFarm = staleFromReset
        ? 0
        : typeof rawUser.pendingFarmCredits === 'number' &&
          Number.isFinite(rawUser.pendingFarmCredits)
        ? Math.max(0, Math.floor(rawUser.pendingFarmCredits))
        : 0;
      normalizedUsers[id] = {
        ...user,
        credits:
          typeof rawUser.credits === 'number' && Number.isFinite(rawUser.credits)
            ? Math.max(0, Math.floor(rawUser.credits))
            : 0,
        starsCurrency:
          typeof rawUser.starsCurrency === 'number' && Number.isFinite(rawUser.starsCurrency)
            ? Math.max(0, Math.floor(rawUser.starsCurrency))
            : 0,
        lastFarmClaimAt: safeLastFarmClaimAt,
        pendingFarmCredits: safePendingFarm,
        resetEpoch: staleFromReset ? storeResetEpoch : userEpoch,
        ownedCounts: normalizedOwned,
        ownedSerials: rawSerials && typeof rawSerials === 'object' ? rawSerials : {},
      };
    }
  }
  const normalizedProfiles: Record<string, TwentyOneProfile> =
    parsed.twentyOneProfiles && typeof parsed.twentyOneProfiles === 'object'
      ? parsed.twentyOneProfiles
      : {};

  // Reconcile 21 profiles <-> bot user records (fixes Bug #3 where existing TG users had undefined rating)
  for (const [profileKey, profile] of Object.entries(normalizedProfiles)) {
    if (!profile || typeof profile !== 'object') continue;
    const pid = typeof profile.playerId === 'string' ? profile.playerId : profileKey;
    if (!pid.startsWith('tg:')) continue;
    const tgId = pid.slice(3);
    const user = normalizedUsers[tgId];
    if (!user) continue;
    const pPlayed =
      Math.max(0, Math.floor(profile.wins ?? 0)) +
      Math.max(0, Math.floor(profile.losses ?? 0)) +
      Math.max(0, Math.floor(profile.draws ?? 0));
    const uPlayed =
      Math.max(0, Math.floor(user.twentyOneWins ?? 0)) +
      Math.max(0, Math.floor(user.twentyOneLosses ?? 0)) +
      Math.max(0, Math.floor(user.twentyOneDraws ?? 0));
    if (pPlayed > uPlayed || (typeof user.rating !== 'number' && typeof profile.rating === 'number')) {
      user.rating = Math.max(0, Math.floor(profile.rating ?? INITIAL_RATING));
      user.twentyOneWins = Math.max(0, Math.floor(profile.wins ?? 0));
      user.twentyOneLosses = Math.max(0, Math.floor(profile.losses ?? 0));
      user.twentyOneDraws = Math.max(0, Math.floor(profile.draws ?? 0));
      user.twentyOneStreak = Math.max(0, Math.floor(profile.streak ?? 0));
      user.twentyOneBestStreak = Math.max(0, Math.floor(profile.bestStreak ?? 0));
    } else if (uPlayed > pPlayed) {
      normalizedProfiles[profileKey] = {
        ...profile,
        rating: Math.max(0, Math.floor(user.rating ?? INITIAL_RATING)),
        wins: Math.max(0, Math.floor(user.twentyOneWins ?? 0)),
        losses: Math.max(0, Math.floor(user.twentyOneLosses ?? 0)),
        draws: Math.max(0, Math.floor(user.twentyOneDraws ?? 0)),
        streak: Math.max(0, Math.floor(user.twentyOneStreak ?? 0)),
        bestStreak: Math.max(0, Math.floor(user.twentyOneBestStreak ?? 0)),
      };
    }
  }

  const normalizedDropOverrides: Record<string, CardDropOverride> = {};
  if (parsed.cardDropOverrides && typeof parsed.cardDropOverrides === 'object') {
    for (const [cardId, rawOv] of Object.entries(parsed.cardDropOverrides)) {
      if (!rawOv || typeof rawOv !== 'object') continue;
      const ov = rawOv as CardDropOverride;
      const clean: CardDropOverride = {};
      if (typeof ov.isHiddenInGacha === 'boolean') {
        clean.isHiddenInGacha = ov.isHiddenInGacha;
      }
      if (ov.maxSupply === null) {
        clean.maxSupply = null;
      } else if (
        typeof ov.maxSupply === 'number' &&
        Number.isInteger(ov.maxSupply) &&
        ov.maxSupply >= 1 &&
        ov.maxSupply <= 10000
      ) {
        clean.maxSupply = ov.maxSupply;
      }
      if (ov.dropWeightOverride === null) {
        clean.dropWeightOverride = null;
      } else if (
        typeof ov.dropWeightOverride === 'number' &&
        Number.isFinite(ov.dropWeightOverride) &&
        ov.dropWeightOverride > 0 &&
        ov.dropWeightOverride <= 10000
      ) {
        clean.dropWeightOverride = Math.round(ov.dropWeightOverride * 10000) / 10000;
      }
      if (Object.keys(clean).length > 0) {
        normalizedDropOverrides[cardId] = clean;
      }
    }
  }

  const normalizedCustomShopOffers: ShopOfferConfig[] = [];
  const seenShopIds = new Set<string>();
  if (Array.isArray(parsed.customShopOffers)) {
    for (const rawOffer of parsed.customShopOffers) {
      if (!rawOffer || typeof rawOffer !== 'object') continue;
      const candidate = rawOffer as Partial<ShopOfferConfig>;
      const cid = typeof candidate.cardId === 'string' ? candidate.cardId.trim() : '';
      if (!cid || seenShopIds.has(cid)) continue;
      seenShopIds.add(cid);
      normalizedCustomShopOffers.push({
        cardId: cid,
        costStars: Math.max(1, Math.min(100_000, Math.floor(Number(candidate.costStars) || 1))),
        costCredits: Math.max(
          100,
          Math.min(100_000_000, Math.floor(Number(candidate.costCredits) || 100))
        ),
        isCustomShopOffer: true,
        addedAt:
          typeof candidate.addedAt === 'number' && Number.isFinite(candidate.addedAt)
            ? candidate.addedAt
            : undefined,
      });
    }
  }

  const normalizedShopResetEpoch =
    typeof parsed.shopResetEpoch === 'number' &&
    Number.isFinite(parsed.shopResetEpoch) &&
    parsed.shopResetEpoch >= 0
      ? Math.floor(parsed.shopResetEpoch)
      : 0;

  const normalizedShopPurchases: Record<string, ShopPurchaseCounter> = {};
  if (parsed.shopPurchases && typeof parsed.shopPurchases === 'object') {
    for (const [playerKey, rawCounter] of Object.entries(parsed.shopPurchases)) {
      if (!rawCounter || typeof rawCounter !== 'object') continue;
      const cnt = rawCounter as Partial<ShopPurchaseCounter>;
      const epoch =
        typeof cnt.epoch === 'number' && Number.isFinite(cnt.epoch) && cnt.epoch >= 0
          ? Math.floor(cnt.epoch)
          : 0;
      const count =
        typeof cnt.count === 'number' && Number.isFinite(cnt.count) && cnt.count >= 0
          ? Math.floor(cnt.count)
          : 0;
      if (count > 0 || epoch === normalizedShopResetEpoch) {
        normalizedShopPurchases[playerKey] = { epoch, count };
      }
    }
  }

  return {
    users: normalizedUsers,
    customCards: Array.isArray(parsed.customCards) ? parsed.customCards : [],
    limitedMinted:
      parsed.limitedMinted && typeof parsed.limitedMinted === 'object'
        ? parsed.limitedMinted
        : {},
    marketListings: Array.isArray(parsed.marketListings) ? parsed.marketListings : [],
    pendingPayouts:
      parsed.pendingPayouts && typeof parsed.pendingPayouts === 'object'
        ? parsed.pendingPayouts
        : {},
    promoCodes: Array.isArray(parsed.promoCodes) ? parsed.promoCodes : [],
    totalMessagesProcessed:
      typeof parsed.totalMessagesProcessed === 'number' ? parsed.totalMessagesProcessed : 0,
    lastUpdateId: typeof parsed.lastUpdateId === 'number' ? parsed.lastUpdateId : 0,
    lastPollAt: typeof parsed.lastPollAt === 'number' ? parsed.lastPollAt : null,
    resetEpoch: storeResetEpoch,
    twentyOneProfiles: normalizedProfiles,
    twentyOneMatches:
      parsed.twentyOneMatches && typeof parsed.twentyOneMatches === 'object'
        ? parsed.twentyOneMatches
        : {},
    packBattleRooms:
      parsed.packBattleRooms && typeof parsed.packBattleRooms === 'object'
        ? parsed.packBattleRooms
        : {},
    webWallets:
      parsed.webWallets && typeof parsed.webWallets === 'object'
        ? parsed.webWallets
        : {},
    tradeOffers: Array.isArray(parsed.tradeOffers) ? parsed.tradeOffers : [],
    cardDropOverrides: normalizedDropOverrides,
    customShopOffers: normalizedCustomShopOffers,
    shopPurchaseLimit: normalizeShopPurchaseLimit(parsed.shopPurchaseLimit),
    shopResetEpoch: normalizedShopResetEpoch,
    shopPurchases: normalizedShopPurchases,
    casinoMines:
      parsed.casinoMines && typeof parsed.casinoMines === 'object'
        ? parsed.casinoMines
        : {},
    casinoRoad:
      parsed.casinoRoad && typeof parsed.casinoRoad === 'object'
        ? parsed.casinoRoad
        : {},
    economyOutbox: Array.isArray(parsed.economyOutbox) ? parsed.economyOutbox : [],
    progressionPromoSeeded: parsed.progressionPromoSeeded === true,
    cardSuggestions: parsed.cardSuggestions && typeof parsed.cardSuggestions === 'object' ? parsed.cardSuggestions : {},
  };
}

function cloneStore(store: PersistedBotStore): PersistedBotStore {
  return normalizeStore(JSON.parse(JSON.stringify(store)));
}

async function writeBackupToDisk(store: PersistedBotStore, version: number): Promise<void> {
  if (version < latestWrittenBackupVersion) {
    return;
  }
  if (!dirEnsured) {
    await fs.mkdir(DATA_DIR, { recursive: true });
    dirEnsured = true;
  }
  writeSeq += 1;
  const tmpPath = path.resolve(DATA_DIR, `bot-store.${process.pid}.${writeSeq}.tmp`);
  const handle = await fs.open(tmpPath, 'w');
  try {
    await handle.writeFile(JSON.stringify(store), 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  if (version >= latestWrittenBackupVersion) {
    await fs.rename(tmpPath, STORE_PATH);
    latestWrittenBackupVersion = version;
  } else {
    await fs.unlink(tmpPath).catch(() => undefined);
  }
}

async function loadStoreFromDisk(): Promise<PersistedBotStore> {
  let raw: string;
  try {
    raw = await fs.readFile(STORE_PATH, 'utf8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== 'ENOENT') {
      console.error('[botStore] Failed to read local backup file:', err);
    }
    return createEmptyStore();
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    return normalizeStore(parsed);
  } catch (err) {
    const backupPath = `${STORE_PATH}.corrupt.${Date.now()}.bak`;
    console.error(`[botStore] Corrupted backup JSON; backing up to ${backupPath}`, err);
    try {
      await fs.copyFile(STORE_PATH, backupPath);
    } catch {
      // Ignore backup copy failure
    }
    return createEmptyStore();
  }
}

function canAttemptSql(): boolean {
  return isSqlConfigured() && Date.now() >= sqlCooldownUntil;
}

function markSqlUnavailable(context: string, err: unknown): void {
  sqlCooldownUntil = Date.now() + SQL_COOLDOWN_MS;
  console.error(`[botStore] Cloud SQL ${context} failed, falling back to local backup:`, err);
}

async function loadStoreFromSql(): Promise<PersistedBotStore | null> {
  const rows = await db
    .select({ data: botStoreState.data })
    .from(botStoreState)
    .where(eq(botStoreState.id, STORE_ROW_ID))
    .limit(1);

  if (!rows.length) return null;
  return normalizeStore(rows[0].data);
}

async function upsertStoreToSql(store: PersistedBotStore): Promise<void> {
  await db
    .insert(botStoreState)
    .values({
      id: STORE_ROW_ID,
      data: store,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: botStoreState.id,
      set: {
        data: store,
        updatedAt: new Date(),
      },
    });
}

async function syncRead(): Promise<PersistedBotStore> {
  if (!canAttemptSql()) {
    if (!cachedStore) {
      cachedStore = await loadStoreFromDisk();
    }
    return cachedStore;
  }

  try {
    const sqlStore = await loadStoreFromSql();
    const now = Date.now();

    if (sqlStore) {
      if (pendingLocalSync && cachedStore) {
        if (sqlStore.resetEpoch > cachedStore.resetEpoch) {
          cachedStore = sqlStore;
          stateVersion += 1;
          const ver = stateVersion;
          pendingLocalSync = false;
          await writeBackupToDisk(cachedStore, ver).catch((e) =>
            console.error('[botStore] Local backup mirror failed:', e)
          );
        } else {
          await upsertStoreToSql(cachedStore);
          pendingLocalSync = false;
        }
      } else {
        cachedStore = sqlStore;
        stateVersion += 1;
        const ver = stateVersion;
        await writeBackupToDisk(cachedStore, ver).catch((e) =>
          console.error('[botStore] Local backup mirror failed:', e)
        );
      }
      lastSqlSyncAt = now;
      return cachedStore;
    }

    // Cloud SQL table is empty: seed from local backup file (or empty state).
    const localStore = cachedStore ?? (await loadStoreFromDisk());
    cachedStore = localStore;
    stateVersion += 1;
    const ver = stateVersion;
    await upsertStoreToSql(localStore);
    await writeBackupToDisk(localStore, ver).catch((e) =>
      console.error('[botStore] Local backup mirror failed:', e)
    );
    pendingLocalSync = false;
    lastSqlSyncAt = now;
    return cachedStore;
  } catch (err) {
    markSqlUnavailable('read', err);
    if (!cachedStore) {
      cachedStore = await loadStoreFromDisk();
    }
    return cachedStore;
  }
}

export async function readStore(): Promise<PersistedBotStore> {
  if (cachedStore) {
    if (!canAttemptSql()) {
      return cachedStore;
    }
    if (Date.now() - lastSqlSyncAt < SQL_READ_CACHE_MS) {
      return cachedStore;
    }
  }

  if (!inflightRead) {
    inflightRead = syncRead().finally(() => {
      inflightRead = null;
    });
  }
  return inflightRead;
}

class MutatorError extends Error {
  original: unknown;
  constructor(original: unknown) {
    super('Mutator threw an error');
    this.original = original;
  }
}

export function mutateStore<T>(
  mutator: (current: PersistedBotStore) => Promise<T> | T
): Promise<T> {
  const flush = async (store: PersistedBotStore) => {
    try {
      await archiveEconomyFrames(ECONOMY_DIR, store.economyOutbox ?? []);
      store.economyOutbox = [];
    } catch (error) {
      console.error('[economy] Journal pending; archive write failed:', error);
    }
  };
  const apply = async (working: PersistedBotStore) => {
    await flush(working);
    const before = structuredClone(working);
    const result = await mutator(working);
    const frame = makeEconomyFrame(before, working, economyContext());
    if (frame) working.economyOutbox = [...(working.economyOutbox ?? []), frame];
    return result;
  };
  const run = async (): Promise<T> => {
    if (canAttemptSql()) {
      let committedState: PersistedBotStore | null = null;
      let mutatorResult!: T;

      try {
        await db.transaction(async (tx) => {
          const rows = await tx
            .select({ data: botStoreState.data })
            .from(botStoreState)
            .where(eq(botStoreState.id, STORE_ROW_ID))
            .for('update');

          let working: PersistedBotStore;
          if (rows.length > 0) {
            const sqlState = normalizeStore(rows[0].data);
            if (pendingLocalSync && cachedStore && sqlState.resetEpoch <= cachedStore.resetEpoch) {
              working = cloneStore(cachedStore);
            } else {
              working = sqlState;
            }
          } else {
            working = cachedStore ? cloneStore(cachedStore) : await loadStoreFromDisk();
          }

          try {
            mutatorResult = await apply(working);
          } catch (appErr) {
            throw new MutatorError(appErr);
          }

          await tx
            .insert(botStoreState)
            .values({
              id: STORE_ROW_ID,
              data: working,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: botStoreState.id,
              set: {
                data: working,
                updatedAt: new Date(),
              },
            });

          committedState = working;
        });

        if (committedState) {
          cachedStore = committedState;
          stateVersion += 1;
          const ver = stateVersion;
          lastSqlSyncAt = Date.now();
          pendingLocalSync = false;
          // Always mirror committed Cloud SQL state to local VM/container backup.
          await writeBackupToDisk(committedState, ver).catch((err) => {
            console.error('[botStore] Failed to update local backup after SQL commit:', err);
          });
          await flush(committedState);
        }

        return mutatorResult;
      } catch (err) {
        if (err instanceof MutatorError) {
          throw err.original;
        }
        markSqlUnavailable('write', err);
        // Fall through to local backup persistence below.
      }
    }

    // Fallback (or SQL not configured): mutate in-memory state and persist atomically to disk.
    const current = structuredClone(cachedStore ?? (await loadStoreFromDisk()));
    const result = await apply(current);
    await writeBackupToDisk(current, stateVersion + 1);
    cachedStore = current;
    stateVersion += 1;
    if (isSqlConfigured()) {
      pendingLocalSync = true;
    }
    await flush(current);
    return result;
  };

  const next = writeQueue.then(run, run);
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}
