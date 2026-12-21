import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { PersistedBotStore } from './botStore.ts';

interface EconomyContext {
  reason: () => string;
  actorId?: string;
}

const context = new AsyncLocalStorage<EconomyContext>();
const details = new WeakMap<PersistedBotStore, unknown[]>();

export function withEconomyReason<T>(reason: () => string, action: () => T, actorId?: string): T {
  return context.run({ reason, actorId }, action);
}

export function economyContext() {
  const current = context.getStore();
  return { reason: current?.reason() ?? 'system', actorId: current?.actorId };
}

export function setEconomyActor(actorId: string): void {
  const current = context.getStore();
  if (current) current.actorId = actorId;
}

// Callers add only explicitly selected economy fields, never request bodies.
export function recordEconomyDetail(store: PersistedBotStore, detail: unknown): void {
  const entries = details.get(store) ?? [];
  entries.push(detail);
  details.set(store, entries);
}

function changed<T>(before: Record<string, T>, after: Record<string, T>) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((key) => {
    const a = before[key] ?? null;
    const b = after[key] ?? null;
    return JSON.stringify(a) === JSON.stringify(b) ? [] : [{ key, before: a, after: b }];
  });
}

interface Wallet {
  credits: number;
  starsCurrency?: number;
  pendingFarmCredits?: number;
  ownedCounts: Record<string, number>;
  ownedSerials?: Record<string, number[]>;
}

function walletChanges(before: Record<string, Wallet>, after: Record<string, Wallet>, prefix = '') {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((id) => {
    const a = before[id];
    const b = after[id];
    const balances = changed(
      { credits: a?.credits ?? 0, stars: a?.starsCurrency ?? 0, farmBank: a?.pendingFarmCredits ?? 0 },
      { credits: b?.credits ?? 0, stars: b?.starsCurrency ?? 0, farmBank: b?.pendingFarmCredits ?? 0 },
    );
    const cards = changed(a?.ownedCounts ?? {}, b?.ownedCounts ?? {});
    const serials = changed(a?.ownedSerials ?? {}, b?.ownedSerials ?? {});
    return balances.length || cards.length || serials.length || !a || !b
      ? [{ playerId: prefix + id, balances, cards, serials }]
      : [];
  });
}

export interface EconomyFrame {
  id: string;
  at: string;
  reason: string;
  actorId?: string;
  changes: Record<string, unknown>;
}

export function makeEconomyFrame(
  before: PersistedBotStore,
  after: PersistedBotStore,
  action: ReturnType<typeof economyContext>,
): EconomyFrame | null {
  const listings = (store: PersistedBotStore) => Object.fromEntries(store.marketListings.map(({
    id, cardId, serialNumber, sellerId, buyerId, price, status,
  }) => [id, { cardId, serialNumber, sellerId, buyerId, price, status }]));
  const promos = (store: PersistedBotStore) => Object.fromEntries(store.promoCodes.map(({
    id, rewardType, creditsAmount, starsAmount, cardId, expiresAt, maxUses, telegramOnly,
  }) => [id, { rewardType, creditsAmount, starsAmount, cardId, expiresAt, maxUses, telegramOnly }]));
  const promoRedemptions = after.promoCodes.flatMap(({ id, usedBy }) => {
    const previous = before.promoCodes.find((promo) => promo.id === id);
    if (previous?.usedBy.length === usedBy.length) return [];
    const seen = new Set(previous?.usedBy);
    return usedBy.filter((playerId) => !seen.has(playerId)).map((playerId) => ({ promoId: id, playerId }));
  });
  const catalog = (store: PersistedBotStore) => Object.fromEntries(store.customCards.map(({
    id, stars, maxSupply, dropWeightOverride, isHiddenInGacha, isNft,
  }) => [id, { stars, maxSupply, dropWeightOverride, isHiddenInGacha, isNft }]));
  const rooms = (store: PersistedBotStore) => Object.fromEntries(Object.values(store.packBattleRooms).map((room) => [
    room.roomId, {
      status: room.status,
      players: room.players.map(({ playerId, entryPaid }) => ({ playerId, entryPaid })),
      winnerId: room.winnerId,
    },
  ]));
  const hands = (store: PersistedBotStore) => Object.fromEntries(Object.values(store.twentyOneMatches).map((match) => [
    match.playerId, {
      matchId: match.matchId,
      playerHand: match.playerHand,
      botHand: match.botHand,
      outcome: match.outcome,
      ratingDelta: match.ratingDelta,
    },
  ]));

  const changes = Object.fromEntries(Object.entries({
    wallets: [...walletChanges(before.users, after.users, 'tg:'), ...walletChanges(before.webWallets, after.webWallets)],
    market: changed(listings(before), listings(after)),
    pendingPayouts: changed(before.pendingPayouts, after.pendingPayouts),
    minted: changed(before.limitedMinted, after.limitedMinted),
    promos: changed(promos(before), promos(after)),
    promoRedemptions,
    catalog: changed(catalog(before), catalog(after)),
    dropOverrides: changed(before.cardDropOverrides ?? {}, after.cardDropOverrides ?? {}),
    packBattles: changed(rooms(before), rooms(after)),
    twentyOne: changed(hands(before), hands(after)),
    reset: changed({ epoch: before.resetEpoch }, { epoch: after.resetEpoch }),
    actions: details.get(after) ?? [],
  }).filter(([, entries]) => entries.length > 0));
  if (!Object.keys(changes).length) return null;
  return { id: randomUUID(), at: new Date().toISOString(), ...action, changes };
}

export async function archiveEconomyFrames(root: string, frames: EconomyFrame[]): Promise<void> {
  for (const frame of frames) {
    const date = frame.at.slice(0, 10);
    const dir = path.join(root, date);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const base = path.join(dir, `${frame.at.replace(/:/g, '-')}-${frame.id}.json`);
    const temporary = `${base}.${process.pid}.tmp`;
    const handle = await fs.open(temporary, 'w', 0o600);
    try {
      await handle.writeFile(JSON.stringify(frame) + '\n');
      await handle.sync();
    } finally {
      await handle.close();
    }
    // Replays use the same filename if the process stopped after committing the store.
    await fs.rename(temporary, base);
  }
}
