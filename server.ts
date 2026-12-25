import 'dotenv/config';
import { renderCard } from './server/cardRender.ts';
import { cardPhotoPath } from './src/utils/cardPhoto.ts';
import {
  CARD_ART_URL, CARD_CLASSES, CARD_FINISHES, SUGGESTION_ART_DIR, SUGGESTION_BONUS, SUGGESTION_FEE,
  decideSuggestion, editSuggestionCard, listCatalogClasses, listCatalogCollections,
  submitSuggestion, suggestionEligibility, updateSuggestionCardField,
  type CardEditField, type CardSuggestion,
} from './server/cardSuggestions.ts';
import {
  buildSuggestionAskNameRich,
  buildSuggestionAuthorNoticeRich,
  buildSuggestionCustomPromptRich,
  buildSuggestionDecisionRich,
  buildSuggestionDraftPreviewRich,
  buildSuggestionFieldMenuRich,
  buildSuggestionQueueRich,
  buildSuggestionRejectConfirmRich,
  buildSuggestionReviewRich,
  buildSuggestionStartRich,
  buildSuggestionSubmittedRich,
  type SuggestionFieldMenu,
} from './server/cardSuggestionRich.ts';

import crypto from 'node:crypto';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import sharp from 'sharp';
import { STARTER_CARDS } from './src/catalog/starterCards.ts';
import { exchangeBoard, exchangeDuplicates, questBoard, questDay, visitProgression } from './src/logic/progressionEngine.ts';
import { recordEconomyDetail, setEconomyActor, withEconomyReason } from './server/economyJournal.ts';
import {
  PITY_THRESHOLD,
  PULL_COST_FIVE,
  PULL_COST_SINGLE,
  PULL_COST_TWENTYFIVE,
  applyCardDropOverrides,
  calculateTotalIncomePerSecond,
  isCardSoldOut,
  performGachaPull,
  validateNewCardInput,
} from './src/logic/gachaEngine.ts';
import {
  CARDSDF_COOLDOWN_MS,
  PULL5_COOLDOWN_MS,
  PULL25_COOLDOWN_MS,
  FARM_COOLDOWN_MS,
  DEFAULT_SHOP_PURCHASE_LIMIT,
  MAX_SHOP_PURCHASE_LIMIT,
  MIN_SHOP_PURCHASE_LIMIT,
  SHOP_EPIK_CARD_ID,
  SHOP_OFFERS,
  accrueBotUserIncome,
  buildBotCardInspection,
  checkpointBotUserIncome,
  createNewBotUser,
  getGroupWelcomeText,
  getPendingFarmPreview,
  getUserShopPurchasesUsed,
  normalizeShopPurchaseLimit,
  processBotMarketCancel,
  processBotMarketPurchase,
  processBotShopPurchase,
  processBotTextMessage,
  processDailyClaim,
  resolveShopOffers,
  sanitizeUserResetEpoch,
  type BotUserRecord,
  type ShopOfferDefinition,
  type TelegramIdentity,
} from './src/logic/telegramBotEngine.ts';
import {
  buildAdminHomeRich,
  buildAdminPromosRich,
  buildAdminUsersRich,
  buildCardHoldersRich,
  buildCardInspectRich,
  buildCardListRich,
  buildDailyRich,
  buildFarmRich,
  buildGuestWelcomeRich,
  buildHelpRich,
  buildHomeMenuRich,
  buildLeaderboardRich,
  buildMarketRich,
  buildMultiPullRich,
  buildNoticeRich,
  buildProfileRich,
  buildShopRich,
  buildSinglePullRich,
  buildTradeOfferDmRich,
  buildTradesRich,
  btn,
  extractLegacyInlineKeyboard,
  fmtCredits,
  fmtIncome,
  fmtStars,
  fmtUserLabel,
  formatPlainFallback,
  starsStr,
  type InputRichMessage,
} from './server/telegramRich.ts';
import {
  addSerial,
  formatSerialBadge,
  nextShortCode,
  removeOneSerial,
  validateMarketListingInput,
} from './src/logic/marketEngine.ts';
import {
  checkPromoEligibility,
  normalizePromoCode,
  validateNewPromoInput,
} from './src/logic/promoEngine.ts';
import {
  buildLeaderboard,
  findBestCardByQuery,
  formatBotLeaderboardText,
  getLeaderboardInlineKeyboard,
  mergeUsersWithTwentyOneProfiles,
  normalizeLeaderboardMetric,
  searchCardHolders,
  type LeaderboardMetric,
} from './src/logic/leaderboardEngine.ts';
import type {
  CardDefinition,
  CardDropOverride,
  CardFrameMode,
  MarketListing,
  PromoCodeRecord,
  PromoRewardType,
  ShopOfferConfig,
  StarRarity,
  TradeOffer,
} from './src/types/gacha.ts';
import {
  MAX_PENDING_TRADES_OUTGOING,
  MAX_TRADE_NOTE_LENGTH,
  buildTradePlayerDirectory,
  executeTradeInventorySwap,
  filterTradesForPlayer,
  formatTelegramDisplayName,
  formatTradeSideSummary,
  hasTradeSideAsset,
  nextTradeShortCode,
  validateAndResolveTradeSide,
  type TradeInventorySnapshot,
} from './src/logic/tradeEngine.ts';
import {
  mutateStore,
  readStore,
  verifyPasscodeConstantTime,
  type PersistedBotStore,
} from './server/botStore.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { getOrCreateUser } from './src/db/users.ts';
import {
  INITIAL_RATING,
  applyMatchResultToProfile,
  buildShuffledDeckIds,
  calculateCreditReward,
  calculateRatingDelta,
  drawNextCardId,
  resolveTwentyOneOutcome,
  runBotTurn,
  scoreTwentyOneHand,
  type TwentyOneMatchRecord,
  type TwentyOneProfile,
} from './src/logic/twentyOneEngine.ts';
import {
  getPackBattleEntryCost,
  normalizePackBattleMaxPlayers,
  normalizePackBattleOpenCount,
  resolvePackBattleMatch,
  type PackBattleRoom,
} from './src/logic/packBattleEngine.ts';
import {
  CASINO_MAX_BET,
  CASINO_MIN_BET,
  cashoutMinesRound,
  cashoutRoadRound,
  createMinesRound,
  createRoadRound,
  normalizeCasinoBet,
  normalizeMineCount,
  normalizeRoadDifficulty,
  serializeMinesState,
  serializeRoadState,
  stepMinesRound,
  stepRoadRound,
} from './src/logic/casinoEngine.ts';

interface TelegramApiUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
}

interface TelegramApiMessage {
  message_id: number;
  caption?: string;
  photo?: Array<{ file_id: string }>;
  text?: string;
  chat?: {
    id: number;
    type: string;
  };
  from?: TelegramApiUser;
  guest_query_id?: string;
  guest_bot_caller_user?: TelegramApiUser;
  guest_bot_caller_chat?: {
    id: number;
    type: string;
    title?: string;
  };
  new_chat_members?: Array<{
    id: number;
    is_bot?: boolean;
    first_name?: string;
    username?: string;
  }>;
}

interface TelegramApiInlineQuery {
  id: string;
  from: TelegramApiUser;
  query: string;
  offset?: string;
  chat_type?: string;
}

interface TelegramApiChatMemberUpdated {
  chat: {
    id: number;
    type: string;
  };
  old_chat_member?: {
    status: string;
    user?: {
      id: number;
      is_bot?: boolean;
      username?: string;
    };
  };
  new_chat_member?: {
    status: string;
    user?: {
      id: number;
      is_bot?: boolean;
      username?: string;
    };
  };
}

interface TelegramApiCallbackQuery {
  id: string;
  from: TelegramApiUser;
  message?: {
    message_id: number;
    chat: {
      id: number;
      type: string;
    };
  };
  inline_message_id?: string;
  data?: string;
}

interface TelegramApiUpdate {
  update_id: number;
  message?: TelegramApiMessage;
  guest_message?: TelegramApiMessage;
  inline_query?: TelegramApiInlineQuery;
  chosen_inline_result?: {
    result_id: string;
    from: TelegramApiUser;
    query: string;
    inline_message_id?: string;
  };
  callback_query?: TelegramApiCallbackQuery;
  my_chat_member?: TelegramApiChatMemberUpdated;
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = (process.env.HOST || '0.0.0.0').trim() || '0.0.0.0';
const BOT_USERNAME = (process.env.TELEGRAM_BOT_USERNAME || 'CardsDF_bot').replace(/^@/, '');
const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
const ADMIN_TELEGRAM_IDS = new Set(
  (process.env.ADMIN_TELEGRAM_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter((id) => /^\d{1,20}$/.test(id))
);
const SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

function getAdminUnlockCodeHash(): string {
  const envHash = (process.env.ADMIN_UNLOCK_CODE_HASH || '').trim().toLowerCase();
  if (/^[0-9a-f]{64}$/.test(envHash)) return envHash;
  return '';
}

function checkSecretAdminCode(rawCode: string): boolean {
  const normalized = rawCode.trim().toLowerCase();
  if (!normalized || normalized.length > 128) return false;
  const expectedHash = getAdminUnlockCodeHash();
  if (!expectedHash) return false;
  const candidateHash = crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
  return verifyPasscodeConstantTime(candidateHash, expectedHash);
}

function signAdminToken(subject: string): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: subject, exp: Date.now() + 24 * 60 * 60 * 1000 }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): { sub: string } | null {
  const trimmed = token.trim();
  if (!trimmed) return null;
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = trimmed.slice(0, dotIdx);
  const sig = trimmed.slice(dotIdx + 1);
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (!verifyPasscodeConstantTime(sig, expectedSig)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: unknown;
      exp?: unknown;
    };
    if (typeof decoded.sub !== 'string' || typeof decoded.exp !== 'number') return null;
    if (decoded.exp <= Date.now()) return null;
    return { sub: decoded.sub };
  } catch {
    return null;
  }
}

interface VerifiedTelegramUser {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
}

function verifyTelegramInitData(initData: string, botToken: string): VerifiedTelegramUser | null {
  if (!initData || !botToken) return null;
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) return null;

    const pairs: string[] = [];
    for (const [k, v] of params.entries()) {
      if (k !== 'hash') {
        pairs.push(`${k}=${v}`);
      }
    }
    pairs.sort();
    const dataCheckString = pairs.join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const computedHash = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    if (!verifyPasscodeConstantTime(hash.toLowerCase(), computedHash.toLowerCase())) {
      return null;
    }

    const authDate = Number(params.get('auth_date'));
    if (Number.isFinite(authDate) && authDate > 0) {
      const ageSec = Math.floor(Date.now() / 1000) - authDate;
      if (ageSec > 7 * 24 * 60 * 60) return null;
    }

    const rawUser = params.get('user');
    if (!rawUser) return null;
    const userObj = JSON.parse(rawUser) as {
      id?: number;
      username?: string;
      first_name?: string;
      last_name?: string;
    };
    if (typeof userObj.id !== 'number' || !Number.isFinite(userObj.id)) return null;

    return {
      id: String(Math.floor(userObj.id)),
      username: typeof userObj.username === 'string' ? userObj.username.trim() : '',
      firstName:
        typeof userObj.first_name === 'string' && userObj.first_name.trim()
          ? userObj.first_name.trim().slice(0, 64)
          : 'Игрок',
      lastName: typeof userObj.last_name === 'string' ? userObj.last_name.trim().slice(0, 64) : '',
    };
  } catch {
    return null;
  }
}

interface RequestAuthInfo {
  tgUser: VerifiedTelegramUser | null;
  hasValidAdminToken: boolean;
  adminTokenSub: string | null;
  isAdmin: boolean;
  adminReason: 'telegram' | 'bot_unlock' | 'token' | null;
}

function getBearerOrHeaderToken(req: express.Request): string {
  const authHeader = String(req.headers.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return String(req.headers['x-admin-token'] || '').trim();
}

function resolveRequestAuth(
  req: express.Request,
  users: Record<string, { isAdminUnlocked?: boolean }>
): RequestAuthInfo {
  const rawInitData = String(req.headers['x-telegram-init-data'] || '').trim();
  const tgUser = rawInitData ? verifyTelegramInitData(rawInitData, getBotToken()) : null;
  const tokenPayload = verifyAdminToken(getBearerOrHeaderToken(req));
  if (tgUser) setEconomyActor(`tg:${tgUser.id}`);

  let isAdmin = false;
  let adminReason: RequestAuthInfo['adminReason'] = null;

  if (
    tgUser &&
    ((ADMIN_USERNAME && tgUser.username.toLowerCase() === ADMIN_USERNAME) ||
      ADMIN_TELEGRAM_IDS.has(tgUser.id))
  ) {
    isAdmin = true;
    adminReason = 'telegram';
  } else if (tgUser && users[tgUser.id]?.isAdminUnlocked === true) {
    isAdmin = true;
    adminReason = 'bot_unlock';
  } else if (tokenPayload) {
    isAdmin = true;
    adminReason = 'token';
  }

  return {
    tgUser,
    hasValidAdminToken: Boolean(tokenPayload),
    adminTokenSub: tokenPayload?.sub ?? null,
    isAdmin,
    adminReason,
  };
}

async function isAdminRequest(req: express.Request): Promise<{ auth: RequestAuthInfo }> {
  const store = await readStore();
  return { auth: resolveRequestAuth(req, store.users) };
}

function getBotToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

interface BotRuntimeState {
  configured: boolean;
  online: boolean;
  botUsername: string;
  botUserId: number | null;
  inlineEnabled: boolean;
  guestEnabled: boolean;
  lastError: string | null;
  lastPollAt: number | null;
}

const botRuntime: BotRuntimeState = {
  configured: Boolean(getBotToken()),
  online: false,
  botUsername: BOT_USERNAME,
  botUserId: null,
  inlineEnabled: false,
  guestEnabled: false,
  lastError: null,
  lastPollAt: null,
};

const cardPhotoFileIdCache = new Map<string, string>();
const userActionQueues = new Map<string, Promise<void>>();
const consumedPullNonces = new Map<string, number>();
const adminPromptSessions = new Map<
  string,
  | { mode: 'grant' | 'promo'; expiresAt: number }
  | { mode: 'card_field'; suggestionId: string; field: CardEditField; expiresAt: number }
>();

function enqueueUserAction(userId: string, fn: () => Promise<void>): Promise<void> {
  const key = userId || 'anon';
  const prev = userActionQueues.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn).finally(() => {
    if (userActionQueues.get(key) === next) {
      userActionQueues.delete(key);
    }
  });
  userActionQueues.set(key, next);
  return next;
}

function claimPullNonce(nonce: string | undefined): boolean {
  if (!nonce) return true;
  const now = Date.now();
  if (consumedPullNonces.size > 1500) {
    for (const [k, exp] of consumedPullNonces.entries()) {
      if (exp <= now) consumedPullNonces.delete(k);
    }
  }
  if (consumedPullNonces.has(nonce)) return false;
  consumedPullNonces.set(nonce, now + 30 * 60 * 1000);
  return true;
}

function makePullNonce(): string {
  return crypto.randomBytes(4).toString('hex');
}

function isBotAdminIdentity(
  identity: { telegramId: string; username?: string },
  userRecord?: BotUserRecord
): boolean {
  if (ADMIN_TELEGRAM_IDS.has(String(identity.telegramId))) return true;
  const uname = (identity.username || userRecord?.username || '').trim().toLowerCase();
  if (ADMIN_USERNAME && uname === ADMIN_USERNAME) return true;
  if (userRecord?.isAdminUnlocked === true) return true;
  return false;
}

function hydrateUserWithTwentyOne(
  store: { users: Record<string, BotUserRecord>; twentyOneProfiles: Record<string, TwentyOneProfile>; resetEpoch: number },
  tgId: string,
  identity: TelegramIdentity
): BotUserRecord {
  const now = Date.now();
  const existing = store.users[tgId];
  let user: BotUserRecord = existing
    ? {
        ...existing,
        username: (identity.username ?? existing.username).trim().slice(0, 64),
        firstName: (identity.firstName ?? existing.firstName).trim().slice(0, 64) || 'Игрок',
        lastName: (identity.lastName ?? existing.lastName).trim().slice(0, 64),
        ownedSerials: existing.ownedSerials ?? {},
      }
    : createNewBotUser(identity, now, store.resetEpoch ?? 0);

  user = sanitizeUserResetEpoch(user, now, store.resetEpoch ?? 0);

  const profile = store.twentyOneProfiles?.[`tg:${tgId}`];
  if (profile) {
    const pPlayed = (profile.wins ?? 0) + (profile.losses ?? 0) + (profile.draws ?? 0);
    const uPlayed = (user.twentyOneWins ?? 0) + (user.twentyOneLosses ?? 0) + (user.twentyOneDraws ?? 0);
    if (pPlayed > uPlayed || typeof user.rating !== 'number') {
      user.rating = Math.max(0, Math.floor(profile.rating ?? INITIAL_RATING));
      user.twentyOneWins = Math.max(0, Math.floor(profile.wins ?? 0));
      user.twentyOneLosses = Math.max(0, Math.floor(profile.losses ?? 0));
      user.twentyOneDraws = Math.max(0, Math.floor(profile.draws ?? 0));
      user.twentyOneStreak = Math.max(0, Math.floor(profile.streak ?? 0));
      user.twentyOneBestStreak = Math.max(0, Math.floor(profile.bestStreak ?? 0));
    }
  }
  return user;
}

function getMergedUsers(
  store: { users: Record<string, BotUserRecord>; twentyOneProfiles: Record<string, TwentyOneProfile> }
): BotUserRecord[] {
  return mergeUsersWithTwentyOneProfiles(Object.values(store.users), store.twentyOneProfiles);
}

function toTelegramIdentity(u: TelegramApiUser): TelegramIdentity {
  return {
    telegramId: String(u.id),
    username: u.username,
    firstName: u.first_name,
    lastName: u.last_name,
  };
}

const recentGroupWelcomes = new Map<number, number>();
const processedUpdateIds = new Map<number, number>();
const processedMessageKeys = new Map<string, number>();
const MAX_DEDUP_ENTRIES = 2000;

function pruneDedupMap<K>(map: Map<K, number>): void {
  if (map.size <= MAX_DEDUP_ENTRIES) return;
  const excess = map.size - MAX_DEDUP_ENTRIES;
  let removed = 0;
  for (const key of map.keys()) {
    map.delete(key);
    removed += 1;
    if (removed >= excess) break;
  }
}

function claimUpdateId(updateId: number | undefined): boolean {
  if (typeof updateId !== 'number' || !Number.isFinite(updateId)) return true;
  if (processedUpdateIds.has(updateId)) return false;
  processedUpdateIds.set(updateId, Date.now());
  pruneDedupMap(processedUpdateIds);
  return true;
}

function claimMessageKey(key: string): boolean {
  if (!key) return true;
  if (processedMessageKeys.has(key)) return false;
  processedMessageKeys.set(key, Date.now());
  pruneDedupMap(processedMessageKeys);
  return true;
}

async function syncGroupWelcomeOrSend(token: string, chatId: number): Promise<void> {
  const now = Date.now();
  const lastSent = recentGroupWelcomes.get(chatId) ?? 0;
  if (now - lastSent < 15_000) return;
  recentGroupWelcomes.set(chatId, now);

  await sendRichOrFallback(
    token,
    chatId,
    buildGuestWelcomeRich(botRuntime.botUsername, getPublicAppUrl())
  );
}

async function sendGroupWelcomeIfNeeded(token: string, chatId: number): Promise<void> {
  return syncGroupWelcomeOrSend(token, chatId);
}

async function callTelegramApi<T>(
  token: string,
  method: string,
  payload?: Record<string, unknown>
): Promise<T> {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
  });

  const data = (await response.json()) as {
    ok: boolean;
    result?: T;
    description?: string;
  };

  if (!response.ok || !data.ok || data.result === undefined) {
    throw new Error(data.description || `Telegram API HTTP ${response.status}`);
  }
  return data.result;
}

const syncedMenuChats = new Map<number, number>();
const MENU_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;
const MENU_BUTTON_TEXT = 'Играть';

function getPublicAppUrl(): string {
  const raw = (process.env.PUBLIC_APP_URL || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

async function syncPrivateChatMenuButton(token: string, chatId: number): Promise<void> {
  const url = getPublicAppUrl();
  if (!url || !Number.isFinite(chatId)) return;
  const now = Date.now();
  const last = syncedMenuChats.get(chatId) ?? 0;
  if (now - last < MENU_SYNC_INTERVAL_MS) return;
  syncedMenuChats.set(chatId, now);
  if (syncedMenuChats.size > 5000) {
    for (const key of syncedMenuChats.keys()) {
      syncedMenuChats.delete(key);
      if (syncedMenuChats.size <= 4000) break;
    }
  }
  try {
    await callTelegramApi(token, 'setChatMenuButton', {
      chat_id: chatId,
      menu_button: {
        type: 'web_app',
        text: MENU_BUTTON_TEXT,
        web_app: { url },
      },
    });
  } catch {
    // Ignore per-chat menu button sync failures
  }
}

const webpToJpegCache = new Map<string, Buffer>();

async function convertWebpBufferToJpeg(buffer: Buffer, cacheKey?: string): Promise<Buffer | null> {
  if (cacheKey) {
    const cached = webpToJpegCache.get(cacheKey);
    if (cached) return cached;
  }
  try {
    const converted = await sharp(buffer)
      .flatten({ background: { r: 16, g: 20, b: 14 } })
      .jpeg({ quality: 92 })
      .toBuffer();
    if (converted.length > 0 && cacheKey) {
      webpToJpegCache.set(cacheKey, converted);
    }
    return converted.length > 0 ? converted : null;
  } catch (err) {
    console.warn('[webp->jpeg] failed:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function resolveCardImageBuffer(
  imageUrl: string
): Promise<{ buffer: Buffer; mime: string; filename: string } | null> {
  const dataMatch = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(
    imageUrl.trim()
  );
  if (dataMatch) {
    const rawMime = dataMatch[1].toLowerCase();
    const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const buffer = Buffer.from(dataMatch[2], 'base64');
    if (buffer.length > 0) {
      if (mime === 'image/webp') {
        const jpgBuf = await convertWebpBufferToJpeg(buffer);
        if (jpgBuf) return { buffer: jpgBuf, mime: 'image/jpeg', filename: 'card.jpg' };
      }
      return { buffer, mime, filename: `card.${ext}` };
    }
    return null;
  }

  const localArt = CARD_ART_URL.exec(imageUrl);
  if (localArt) {
    try {
      return { buffer: await fsPromises.readFile(path.join(SUGGESTION_ART_DIR, `${localArt[1]}.jpg`)), mime: 'image/jpeg', filename: 'art.jpg' };
    } catch {
      return null;
    }
  }

  if (imageUrl.startsWith('/assets/')) {
    const publicDir = path.resolve(process.cwd(), 'public');
    const resolved = path.resolve(publicDir, imageUrl.replace(/^\/+/, ''));
    const rel = path.relative(publicDir, resolved);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      return null;
    }
    try {
      const buffer = await fsPromises.readFile(resolved);
      const ext = path.extname(resolved).toLowerCase();
      if (ext === '.webp') {
        const jpgBuf = await convertWebpBufferToJpeg(buffer, resolved);
        if (jpgBuf) {
          return {
            buffer: jpgBuf,
            mime: 'image/jpeg',
            filename: `${path.basename(resolved, '.webp')}.jpg`,
          };
        }
      }
      const mime =
        ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return {
        buffer,
        mime,
        filename: path.basename(resolved) || 'card.jpg',
      };
    } catch {
      return null;
    }
  }

  return null;
}

const renderedCards = new Map<string, Promise<{ buffer: Buffer; mime: string; filename: string } | null>>();

function resolveRenderedCard(card: CardDefinition) {
  const key = card.id;
  const cached = renderedCards.get(key);
  if (cached) return cached;
  const rendered = (async () => {
    const art = await resolveCardImageBuffer(card.imageUrl);
    if (!art) return null;
    return { buffer: await renderCard(card, art.buffer), mime: 'image/jpeg', filename: 'card.jpg' };
  })().catch(() => null);
  if (renderedCards.size >= 96) renderedCards.delete(renderedCards.keys().next().value!);
  renderedCards.set(key, rendered);
  void rendered.then((result) => { if (!result && renderedCards.get(key) === rendered) renderedCards.delete(key); });
  return rendered;
}

async function callTelegramApiMultipart<T>(
  token: string,
  method: string,
  payload: Record<string, unknown>,
  fileField?: { name: string; buffer: Buffer; mime: string; filename: string }
): Promise<{ ok: boolean; result?: T; description?: string; errorCode?: number }> {
  const form = new FormData();
  for (const [k, v] of Object.entries(payload)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'object') {
      form.append(k, JSON.stringify(v));
    } else {
      form.append(k, String(v));
    }
  }
  if (fileField) {
    form.append(
      fileField.name,
      new Blob([new Uint8Array(fileField.buffer)], { type: fileField.mime }),
      fileField.filename
    );
  }
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    body: form,
  });
  const data = (await response.json()) as {
    ok: boolean;
    result?: T;
    description?: string;
    error_code?: number;
  };
  return {
    ok: Boolean(response.ok && data.ok),
    result: data.result,
    description: data.description,
    errorCode: data.error_code ?? response.status,
  };
}

function extractFileIdFromRichResult(res: unknown): string | undefined {
  if (!res || typeof res !== 'object') return undefined;
  const obj = res as {
    photo?: Array<{ file_id?: string }>;
    rich_message?: { blocks?: Array<{ type?: string; photo?: { file_id?: string } | Array<{ file_id?: string }> }> };
  };
  if (Array.isArray(obj.photo) && obj.photo.length > 0) {
    return obj.photo[obj.photo.length - 1]?.file_id;
  }
  if (Array.isArray(obj.rich_message?.blocks)) {
    for (const block of obj.rich_message.blocks) {
      if (block.type === 'photo') {
        if (Array.isArray(block.photo) && block.photo.length > 0) {
          return block.photo[block.photo.length - 1]?.file_id;
        }
        if (block.photo && typeof block.photo === 'object' && 'file_id' in block.photo) {
          return (block.photo as { file_id?: string }).file_id;
        }
      }
    }
  }
  return undefined;
}

async function ensureCardPhotoFileId(_token: string, card: CardDefinition): Promise<string | undefined> {
  const cached = cardPhotoFileIdCache.get(card.id);
  if (cached) return cached;
  const publicUrl = getPublicAppUrl();
  if (publicUrl) {
    return `${publicUrl}${cardPhotoPath(card.id)}`;
  }
  return undefined;
}

async function sendRichOrFallback(
  token: string,
  chatId: number,
  rich: InputRichMessage,
  opts?: {
    replyToMessageId?: number;
    editMessageId?: number;
    cardForPhoto?: CardDefinition;
    attachFile?: { buffer: Buffer; mime: string; filename: string };
    removeReplyKeyboard?: boolean;
  }
): Promise<number | null> {
  const editMsgId = opts?.editMessageId;
  const attach = opts?.attachFile;

  const trySend = async (method: 'sendRichMessage' | 'editMessageText'): Promise<{ ok: boolean; msgId: number | null; desc: string; result?: unknown }> => {
    const payload: Record<string, unknown> =
      method === 'editMessageText'
        ? { chat_id: chatId, message_id: editMsgId, rich_message: rich }
        : {
            chat_id: chatId,
            rich_message: rich,
            ...(opts?.replyToMessageId ? { reply_to_message_id: opts.replyToMessageId } : {}),
          };

    try {
      if (attach) {
        const res = await callTelegramApiMultipart<{ message_id?: number }>(token, method, payload, {
          name: 'card_img',
          buffer: attach.buffer,
          mime: attach.mime,
          filename: attach.filename,
        });
        return {
          ok: res.ok,
          msgId: typeof res.result?.message_id === 'number' ? res.result.message_id : null,
          desc: res.description ?? '',
          result: res.result,
        };
      }
      const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as {
        ok: boolean;
        result?: { message_id?: number };
        description?: string;
      };
      return {
        ok: Boolean(response.ok && data.ok),
        msgId: typeof data.result?.message_id === 'number' ? data.result.message_id : null,
        desc: data.description ?? '',
        result: data.result,
      };
    } catch (err) {
      return { ok: false, msgId: null, desc: err instanceof Error ? err.message : '' };
    }
  };

  if (editMsgId) {
    const edited = await trySend('editMessageText');
    if (edited.ok) {
      if (opts?.cardForPhoto) {
        const fid = extractFileIdFromRichResult(edited.result);
        if (fid) cardPhotoFileIdCache.set(opts.cardForPhoto.id, fid);
      }
      return edited.msgId ?? editMsgId;
    }
    if (/not modified/i.test(edited.desc)) {
      return editMsgId;
    }
    // Fall through to sending a fresh RichMessage if editing failed (e.g. photo -> rich or deleted msg)
  }

  const sent = await trySend('sendRichMessage');
  if (sent.ok) {
    if (opts?.cardForPhoto) {
      const fid = extractFileIdFromRichResult(sent.result);
      if (fid) cardPhotoFileIdCache.set(opts.cardForPhoto.id, fid);
    }
    if (editMsgId && sent.msgId && sent.msgId !== editMsgId) {
      callTelegramApi(token, 'deleteMessage', { chat_id: chatId, message_id: editMsgId }).catch(() => undefined);
    }
    return sent.msgId;
  }

  // Fallback to classic Telegram API so users never get silence if a rich block is rejected
  console.warn('[telegramRich] RichMessage rejected, falling back:', sent.desc);
  const plainText = formatPlainFallback(rich);
  const legacyKb = extractLegacyInlineKeyboard(rich);
  const replyMarkup =
    legacyKb.length > 0
      ? { inline_keyboard: legacyKb }
      : opts?.removeReplyKeyboard
      ? { remove_keyboard: true }
      : undefined;

  if (opts?.cardForPhoto) {
    if (plainText.length <= 980) {
      await sendTelegramCardPhoto(
        token,
        chatId,
        opts.cardForPhoto,
        plainText,
        replyMarkup,
        opts?.replyToMessageId
      );
      if (editMsgId) {
        callTelegramApi(token, 'deleteMessage', { chat_id: chatId, message_id: editMsgId }).catch(() => undefined);
      }
      return null;
    }
    await sendTelegramCardPhoto(
      token,
      chatId,
      opts.cardForPhoto,
      `🃏 ${opts.cardForPhoto.name} (${starsStr(opts.cardForPhoto.stars)})`,
      undefined,
      opts?.replyToMessageId
    );
    const fullMsg = await callTelegramApi<{ message_id?: number }>(token, 'sendMessage', {
      chat_id: chatId,
      text: plainText,
      ...(opts?.replyToMessageId ? { reply_to_message_id: opts.replyToMessageId } : {}),
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
    if (editMsgId) {
      callTelegramApi(token, 'deleteMessage', { chat_id: chatId, message_id: editMsgId }).catch(() => undefined);
    }
    return typeof fullMsg.message_id === 'number' ? fullMsg.message_id : null;
  }
  if (attach) {
    const res = await callTelegramApiMultipart<{ message_id?: number }>(
      token,
      'sendPhoto',
      {
        chat_id: chatId,
        caption: plainText.slice(0, 1000),
        ...(opts?.replyToMessageId ? { reply_to_message_id: opts.replyToMessageId } : {}),
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      },
      {
        name: 'photo',
        buffer: attach.buffer,
        mime: attach.mime,
        filename: attach.filename,
      }
    );
    if (editMsgId && res.ok) {
      callTelegramApi(token, 'deleteMessage', { chat_id: chatId, message_id: editMsgId }).catch(() => undefined);
    }
    return typeof res.result?.message_id === 'number' ? res.result.message_id : null;
  }
  const msg = await callTelegramApi<{ message_id?: number }>(token, 'sendMessage', {
    chat_id: chatId,
    text: plainText,
    ...(opts?.replyToMessageId ? { reply_to_message_id: opts.replyToMessageId } : {}),
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
  return typeof msg.message_id === 'number' ? msg.message_id : null;
}

async function editInlineRichOrFallback(
  token: string,
  inlineMessageId: string,
  rich: InputRichMessage
): Promise<void> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inline_message_id: inlineMessageId,
        rich_message: rich,
      }),
    });
    const data = (await response.json()) as { ok: boolean; description?: string };
    if (response.ok && data.ok) return;
    if (/not modified/i.test(data.description ?? '')) return;
  } catch {
    // Fallback below
  }
  const legacyKb = extractLegacyInlineKeyboard(rich);
  await callTelegramApi(token, 'editMessageText', {
    inline_message_id: inlineMessageId,
    text: formatPlainFallback(rich),
    ...(legacyKb.length > 0 ? { reply_markup: { inline_keyboard: legacyKb } } : {}),
  }).catch(() => undefined);
}

async function prepareCardPhotoForRich(
  card: CardDefinition,
  allowAttach: boolean
): Promise<{
  media?: string;
  attachFile?: { buffer: Buffer; mime: string; filename: string };
}> {
  const cached = cardPhotoFileIdCache.get(card.id);
  if (cached) {
    return { media: cached };
  }
  if (!allowAttach) {
    const publicUrl = getPublicAppUrl();
    return publicUrl ? { media: `${publicUrl}${cardPhotoPath(card.id)}` } : {};
  }
  const buf = await resolveRenderedCard(card);
  if (!buf) return {};
  return {
    media: 'attach://card_img',
    attachFile: buf,
  };
}

function getCatalogCards(store: Pick<PersistedBotStore, 'customCards' | 'cardDropOverrides'>): CardDefinition[] {
  return applyCardDropOverrides([...STARTER_CARDS, ...store.customCards], store.cardDropOverrides);
}

function backfillExistingNftSerials(store: Awaited<ReturnType<typeof readStore>>): boolean {
  const allCards = getCatalogCards(store);
  let changed = false;

  for (const card of allCards) {
    if (!card.isNft && typeof card.maxSupply !== 'number') continue;

    let maxSerial = Math.max(0, Math.floor(store.limitedMinted[card.id] ?? 0));
    for (const u of Object.values(store.users)) {
      const existing = u.ownedSerials?.[card.id];
      if (Array.isArray(existing)) {
        for (const s of existing) {
          if (Number.isInteger(s) && s > maxSerial) maxSerial = s;
        }
      }
    }
    for (const l of store.marketListings) {
      if (l.cardId === card.id && typeof l.serialNumber === 'number' && l.serialNumber > maxSerial) {
        maxSerial = l.serialNumber;
      }
    }
    for (const w of Object.values(store.webWallets ?? {})) {
      const existing = w.ownedSerials?.[card.id];
      if (Array.isArray(existing)) {
        for (const s of existing) {
          if (Number.isInteger(s) && s > maxSerial) maxSerial = s;
        }
      }
    }

    const sortedUsers = Object.values(store.users).sort((a, b) =>
      a.startedAt !== b.startedAt
        ? a.startedAt - b.startedAt
        : a.telegramId.localeCompare(b.telegramId)
    );
    for (const u of sortedUsers) {
      const qty = Math.max(0, Math.floor(u.ownedCounts[card.id] ?? 0));
      const existingCount = Array.isArray(u.ownedSerials?.[card.id])
        ? u.ownedSerials![card.id].length
        : 0;
      if (qty > existingCount) {
        const missing = qty - existingCount;
        for (let i = 0; i < missing; i += 1) {
          if (typeof card.maxSupply === 'number' && maxSerial >= card.maxSupply) break;
          maxSerial += 1;
          u.ownedSerials = addSerial(u.ownedSerials, card.id, maxSerial);
          changed = true;
        }
      }
    }

    for (const w of Object.values(store.webWallets ?? {})) {
      const qty = Math.max(0, Math.floor(w.ownedCounts[card.id] ?? 0));
      const existingCount = Array.isArray(w.ownedSerials?.[card.id])
        ? w.ownedSerials[card.id].length
        : 0;
      if (qty > existingCount) {
        const missing = qty - existingCount;
        for (let i = 0; i < missing; i += 1) {
          if (typeof card.maxSupply === 'number' && maxSerial >= card.maxSupply) break;
          maxSerial += 1;
          w.ownedSerials = addSerial(w.ownedSerials, card.id, maxSerial);
          changed = true;
        }
      }
    }

    if (maxSerial > (store.limitedMinted[card.id] ?? 0)) {
      store.limitedMinted[card.id] = maxSerial;
      changed = true;
    }
  }

  return changed;
}

function grantCardToBotUser(
  store: Awaited<ReturnType<typeof readStore>>,
  telegramId: string,
  cardId: string,
  now: number = Date.now()
):
  | {
      ok: true;
      user: BotUserRecord;
      card: CardDefinition;
      serialNumber?: number;
    }
  | { ok: false; status: number; error: string } {
  const target = store.users[telegramId];
  if (!target) {
    return { ok: false, status: 404, error: 'Пользователь не найден.' };
  }
  const allCards = getCatalogCards(store);
  const card = allCards.find((c) => c.id === cardId);
  if (!card) {
    return { ok: false, status: 404, error: 'Карточка не найдена.' };
  }

  let serialNumber: number | undefined;
  if (typeof card.maxSupply === 'number' || card.isNft) {
    const curr = Math.max(0, Math.floor(store.limitedMinted[card.id] ?? 0));
    if (typeof card.maxSupply === 'number' && curr >= card.maxSupply) {
      return {
        ok: false,
        status: 409,
        error: `Все ${card.maxSupply} экз. лимитированной карты «${card.name}» уже выданы.`,
      };
    }
    serialNumber = curr + 1;
    store.limitedMinted[card.id] = serialNumber;
  }

  const prevIncome = calculateTotalIncomePerSecond(allCards, target.ownedCounts);
  const cp = checkpointBotUserIncome(target, allCards, now, store.resetEpoch);
  const updated: BotUserRecord = {
    ...cp,
    ownedCounts: {
      ...cp.ownedCounts,
      [card.id]: (cp.ownedCounts[card.id] ?? 0) + 1,
    },
    ownedSerials:
      typeof serialNumber === 'number'
        ? addSerial(cp.ownedSerials, card.id, serialNumber)
        : cp.ownedSerials ?? {},
    lastActiveAt: now,
    lastFarmClaimAt: prevIncome === 0 ? now : cp.lastFarmClaimAt,
  };
  store.users[telegramId] = updated;
  return { ok: true, user: updated, card, serialNumber };
}

function getEffectiveShopOffers(
  store: Pick<PersistedBotStore, 'customShopOffers' | 'customCards' | 'cardDropOverrides'>,
  catalogCards?: CardDefinition[]
): ShopOfferDefinition[] {
  const cards = catalogCards ?? getCatalogCards(store);
  const byId = new Set(cards.map((c) => c.id));
  return resolveShopOffers(store.customShopOffers).filter((offer) => byId.has(offer.cardId));
}

function getStoreShopPurchaseLimit(store: Pick<PersistedBotStore, 'shopPurchaseLimit'>): number {
  return normalizeShopPurchaseLimit(store.shopPurchaseLimit);
}

function getStoreShopResetEpoch(store: Pick<PersistedBotStore, 'shopResetEpoch'>): number {
  return typeof store.shopResetEpoch === 'number' &&
    Number.isFinite(store.shopResetEpoch) &&
    store.shopResetEpoch >= 0
    ? Math.floor(store.shopResetEpoch)
    : 0;
}

function getPlayerShopPurchasesUsed(
  store: Pick<PersistedBotStore, 'shopResetEpoch' | 'shopPurchases' | 'users'>,
  playerKey: string | null | undefined,
  userRecord?: BotUserRecord
): number {
  const epoch = getStoreShopResetEpoch(store);
  const record = playerKey ? store.shopPurchases?.[playerKey] : undefined;
  const fromShopMap =
    record && record.epoch === epoch && typeof record.count === 'number'
      ? Math.max(0, Math.floor(record.count))
      : 0;
  const fromUser = userRecord ? getUserShopPurchasesUsed(userRecord, epoch) : 0;
  return Math.max(fromShopMap, fromUser);
}

function getShopSelectedCard(
  allCards: CardDefinition[],
  shopOffers: ShopOfferDefinition[],
  selectedCardId?: string
): CardDefinition | undefined {
  const offers = shopOffers
    .map((o) => allCards.find((c) => c.id === o.cardId))
    .filter((c): c is CardDefinition => Boolean(c));
  if (offers.length === 0) {
    return (
      allCards.find((c) => c.id === SHOP_EPIK_CARD_ID) ??
      allCards.find((c) => c.name.trim().toLowerCase() === 'епик')
    );
  }
  return (selectedCardId ? offers.find((c) => c.id === selectedCardId) : undefined) ?? offers[0];
}

async function sendShopScreen(
  token: string,
  chatId: number,
  user: BotUserRecord,
  allCards: CardDefinition[],
  selectedCardId?: string,
  opts?: {
    preferEdit?: boolean;
    editMessageId?: number;
    replyToMessageId?: number;
    store?: PersistedBotStore;
  }
): Promise<void> {
  const shopStore = opts?.store ?? (await readStore());
  const shopOffers = getEffectiveShopOffers(shopStore, allCards);
  const shopPurchaseLimit = getStoreShopPurchaseLimit(shopStore);
  const shopResetEpoch = getStoreShopResetEpoch(shopStore);
  const shopPurchasesUsed = getPlayerShopPurchasesUsed(
    shopStore,
    `tg:${user.telegramId}`,
    user
  );
  const selectedCard = getShopSelectedCard(allCards, shopOffers, selectedCardId);
  const photo = selectedCard ? await prepareCardPhotoForRich(selectedCard, true) : {};
  await sendRichOrFallback(
    token,
    chatId,
    buildShopRich({
      user,
      epikCard: selectedCard,
      allCards,
      selectedCardId: selectedCard?.id,
      photoMedia: photo.media,
      shopOffers,
      shopPurchaseLimit,
      shopResetEpoch,
      shopPurchasesUsed,
    }),
    {
      editMessageId: opts?.preferEdit ? opts.editMessageId : undefined,
      replyToMessageId: opts?.replyToMessageId,
      cardForPhoto: selectedCard,
      attachFile: photo.attachFile,
    }
  );
}

let notifyOnlineLobbyUpdated: (() => Promise<void>) | null = null;

function ensureWebWallet(
  store: Awaited<ReturnType<typeof readStore>>,
  playerId: string,
  displayName?: string,
  now: number = Date.now()
) {
  if (!store.webWallets) store.webWallets = {};
  if (!store.webWallets[playerId]) {
    store.webWallets[playerId] = {
      playerId,
      credits: 600,
      ownedCounts: {},
      ownedSerials: {},
      updatedAt: now,
    };
  }
  const cleanName = typeof displayName === 'string' ? displayName.trim().slice(0, 24) : '';
  if (cleanName && cleanName !== 'Игрок') {
    if (!store.twentyOneProfiles) store.twentyOneProfiles = {};
    const existingProfile = store.twentyOneProfiles[playerId];
    if (!existingProfile) {
      store.twentyOneProfiles[playerId] = {
        playerId,
        displayName: cleanName,
        rating: INITIAL_RATING,
        wins: 0,
        losses: 0,
        draws: 0,
        streak: 0,
        bestStreak: 0,
        updatedAt: now,
      };
    } else if (existingProfile.displayName !== cleanName) {
      store.twentyOneProfiles[playerId] = {
        ...existingProfile,
        displayName: cleanName,
      };
    }
  }
  return store.webWallets[playerId];
}

function readPlayerTradeInventory(
  store: Awaited<ReturnType<typeof readStore>>,
  playerId: string,
  allCards: CardDefinition[],
  now: number
): TradeInventorySnapshot | null {
  if (playerId.startsWith('tg:')) {
    const tgId = playerId.slice(3);
    const rawUser = store.users[tgId];
    if (!rawUser) return null;
    const cp = checkpointBotUserIncome(rawUser, allCards, now, store.resetEpoch);
    store.users[tgId] = cp;
    return {
      playerId,
      displayName: formatTelegramDisplayName(cp),
      isTelegram: true,
      credits: Math.max(0, Math.floor(cp.credits ?? 0)),
      ownedCounts: { ...(cp.ownedCounts ?? {}) },
      ownedSerials: { ...(cp.ownedSerials ?? {}) },
    };
  }
  if (playerId.startsWith('web:')) {
    const wallet = store.webWallets?.[playerId];
    if (!wallet) return null;
    const profileName = store.twentyOneProfiles?.[playerId]?.displayName?.trim();
    return {
      playerId,
      displayName: profileName || `Игрок (${playerId.slice(4, 10)})`,
      isTelegram: false,
      credits: Math.max(0, Math.floor(wallet.credits ?? 0)),
      ownedCounts: { ...(wallet.ownedCounts ?? {}) },
      ownedSerials: { ...(wallet.ownedSerials ?? {}) },
    };
  }
  return null;
}

function writePlayerTradeInventory(
  store: Awaited<ReturnType<typeof readStore>>,
  snapshot: TradeInventorySnapshot,
  allCards: CardDefinition[],
  now: number
): void {
  if (snapshot.playerId.startsWith('tg:')) {
    const tgId = snapshot.playerId.slice(3);
    const existing = store.users[tgId];
    if (!existing) return;
    const prevIncome = calculateTotalIncomePerSecond(allCards, existing.ownedCounts);
    const nextIncome = calculateTotalIncomePerSecond(allCards, snapshot.ownedCounts);
    store.users[tgId] = {
      ...existing,
      credits: snapshot.credits,
      ownedCounts: snapshot.ownedCounts,
      ownedSerials: snapshot.ownedSerials,
      lastActiveAt: now,
      lastFarmClaimAt: prevIncome === 0 && nextIncome > 0 ? now : existing.lastFarmClaimAt,
    };
    return;
  }
  if (snapshot.playerId.startsWith('web:')) {
    if (!store.webWallets) store.webWallets = {};
    store.webWallets[snapshot.playerId] = {
      playerId: snapshot.playerId,
      credits: snapshot.credits,
      ownedCounts: snapshot.ownedCounts,
      ownedSerials: snapshot.ownedSerials,
      updatedAt: now,
    };
  }
}

function pruneStaleTrades(store: { tradeOffers?: TradeOffer[] }, maxResolved = 250): void {
  if (!Array.isArray(store.tradeOffers)) {
    store.tradeOffers = [];
    return;
  }
  const pending: TradeOffer[] = [];
  const resolved: TradeOffer[] = [];
  for (const t of store.tradeOffers) {
    if (t.status === 'pending') pending.push(t);
    else resolved.push(t);
  }
  if (resolved.length <= maxResolved) return;
  resolved.sort((a, b) => (b.resolvedAt ?? b.createdAt) - (a.resolvedAt ?? a.createdAt));
  store.tradeOffers = [...pending, ...resolved.slice(0, maxResolved)].sort(
    (a, b) => b.createdAt - a.createdAt
  );
}

function acceptTradeOfferInStore(
  store: Awaited<ReturnType<typeof readStore>>,
  tradeId: string,
  actorPlayerId: string,
  now: number = Date.now()
): { ok: true; trade: TradeOffer; allCards: CardDefinition[] } | { ok: false; status: number; error: string } {
  const idx = (store.tradeOffers ?? []).findIndex((t) => t.id === tradeId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Трейд не найден.' };
  }
  const trade = store.tradeOffers[idx];
  if (trade.toPlayerId !== actorPlayerId) {
    return { ok: false, status: 403, error: 'Принять трейд может только получатель предложения.' };
  }
  if (trade.status !== 'pending') {
    return { ok: false, status: 409, error: 'Этот трейд уже завершён или отменён.' };
  }

  const allCards = getCatalogCards(store);
  const fromInventory = readPlayerTradeInventory(store, trade.fromPlayerId, allCards, now);
  const toInventory = readPlayerTradeInventory(store, trade.toPlayerId, allCards, now);
  if (!fromInventory || !toInventory) {
    return { ok: false, status: 404, error: 'Один из участников трейда не найден на сервере.' };
  }

  const swapped = executeTradeInventorySwap({
    trade,
    fromInventory,
    toInventory,
    allCards,
  });
  if (!swapped.ok) {
    return { ok: false, status: 400, error: swapped.error };
  }

  writePlayerTradeInventory(store, swapped.nextFrom, allCards, now);
  writePlayerTradeInventory(store, swapped.nextTo, allCards, now);

  const updatedTrade: TradeOffer = {
    ...trade,
    status: 'accepted',
    resolvedAt: now,
  };
  store.tradeOffers[idx] = updatedTrade;
  pruneStaleTrades(store);
  return { ok: true, trade: updatedTrade, allCards };
}

function declineTradeOfferInStore(
  store: Awaited<ReturnType<typeof readStore>>,
  tradeId: string,
  actorPlayerId: string,
  now: number = Date.now()
): { ok: true; trade: TradeOffer } | { ok: false; status: number; error: string } {
  const idx = (store.tradeOffers ?? []).findIndex((t) => t.id === tradeId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Трейд не найден.' };
  }
  const trade = store.tradeOffers[idx];
  if (trade.toPlayerId !== actorPlayerId) {
    return { ok: false, status: 403, error: 'Отклонить трейд может только получатель.' };
  }
  if (trade.status !== 'pending') {
    return { ok: false, status: 409, error: 'Этот трейд уже завершён или отменён.' };
  }
  const updatedTrade: TradeOffer = { ...trade, status: 'declined', resolvedAt: now };
  store.tradeOffers[idx] = updatedTrade;
  pruneStaleTrades(store);
  return { ok: true, trade: updatedTrade };
}

function cancelTradeOfferInStore(
  store: Awaited<ReturnType<typeof readStore>>,
  tradeId: string,
  actorPlayerId: string,
  now: number = Date.now()
): { ok: true; trade: TradeOffer } | { ok: false; status: number; error: string } {
  const idx = (store.tradeOffers ?? []).findIndex((t) => t.id === tradeId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Трейд не найден.' };
  }
  const trade = store.tradeOffers[idx];
  if (trade.fromPlayerId !== actorPlayerId) {
    return { ok: false, status: 403, error: 'Отменить трейд может только его отправитель.' };
  }
  if (trade.status !== 'pending') {
    return { ok: false, status: 409, error: 'Этот трейд уже завершён или отменён.' };
  }
  const updatedTrade: TradeOffer = { ...trade, status: 'cancelled', resolvedAt: now };
  store.tradeOffers[idx] = updatedTrade;
  pruneStaleTrades(store);
  return { ok: true, trade: updatedTrade };
}

async function sendPullOutcomeRich(params: {
  token: string;
  chatId?: number;
  inlineMessageId?: string;
  replyToMessageId?: number;
  editMessageId?: number;
  preferEdit?: boolean;
  count: 1 | 5 | 25;
  label?: string;
  nextNonce: string;
  pullOutcome: {
    user: BotUserRecord;
    result: ReturnType<typeof performGachaPull>;
    creditsBefore: number;
    allCards: CardDefinition[];
  };
}): Promise<void> {
  const {
    token,
    chatId,
    inlineMessageId,
    replyToMessageId,
    editMessageId,
    preferEdit,
    count,
    label,
    nextNonce,
    pullOutcome,
  } = params;

  const doRender = async (
    rich: InputRichMessage,
    cardForPhoto?: CardDefinition,
    attachFile?: { buffer: Buffer; mime: string; filename: string }
  ) => {
    if (inlineMessageId && !chatId) {
      await editInlineRichOrFallback(token, inlineMessageId, rich);
      return;
    }
    if (!chatId) return;
    await sendRichOrFallback(token, chatId, rich, {
      editMessageId: preferEdit ? editMessageId : undefined,
      replyToMessageId,
      cardForPhoto,
      attachFile,
    });
  };

  if (count === 1) {
    const item = pullOutcome.result.items[0];
    const card = item.card;
    const photo = await prepareCardPhotoForRich(card, Boolean(chatId));
    await doRender(
      buildSinglePullRich({
        user: pullOutcome.user,
        allCards: pullOutcome.allCards,
        result: pullOutcome.result,
        creditsBefore: pullOutcome.creditsBefore,
        photoMedia: photo.media,
        ...(label ? { label } : {}),
        nextNonce,
      }),
      card,
      photo.attachFile
    );
    return;
  }

  const nftItems = pullOutcome.result.items.filter((it) => it.card.isNft);
  const featuredNft =
    nftItems.length > 0
      ? [...nftItems].sort((a, b) => b.card.stars - a.card.stars)[0]
      : undefined;
  const featuredPhoto = featuredNft
    ? await prepareCardPhotoForRich(featuredNft.card, Boolean(chatId))
    : {};
  const featuredBadge =
    featuredNft && typeof featuredNft.serialNumber === 'number'
      ? ` ${formatSerialBadge(featuredNft.serialNumber, featuredNft.card.maxSupply)}`
      : '';
  const photoCaption = featuredNft
    ? `✦ NFT-дроп: ${featuredNft.card.name}${featuredBadge} (${starsStr(featuredNft.card.stars)})`
    : undefined;

  await doRender(
    buildMultiPullRich({
      user: pullOutcome.user,
      allCards: pullOutcome.allCards,
      result: pullOutcome.result,
      creditsBefore: pullOutcome.creditsBefore,
      photoMedia: featuredPhoto.media,
      photoCaption,
      nextNonce,
    }),
    featuredNft?.card,
    featuredPhoto.attachFile
  );

  // If 2+ NFTs dropped in the same multi-pull, attach individual photos for up to 5 extra NFT drops
  if (chatId && nftItems.length > 1) {
    const extraNfts = nftItems.filter((it) => it !== featuredNft).slice(0, 5);
    for (const extra of extraNfts) {
      const badge =
        typeof extra.serialNumber === 'number'
          ? ` ${formatSerialBadge(extra.serialNumber, extra.card.maxSupply)}`
          : '';
      const caption =
        `✦ NFT-дроп: ${extra.card.name}${badge} (${starsStr(extra.card.stars)})\n` +
        `⚔️ ${extra.card.damage} · 🛡️ ${extra.card.defense} · ⚡ +${calculateTotalIncomePerSecond([extra.card], { [extra.card.id]: 1 })}/с` +
        (extra.card.ability ? `\n✨ ${extra.card.ability}` : '');
      await sendTelegramCardPhoto(
        token,
        chatId,
        extra.card,
        caption,
        { inline_keyboard: [[{ text: `🔍 ${extra.card.name}`, callback_data: `inspect:${extra.card.id}` }]] },
        replyToMessageId
      );
    }
  }
}

function markGameVisit(store: PersistedBotStore, user: BotUserRecord, now = Date.now()) {
  const firstVisit = user.dailyProgression?.day !== questDay(now);
  const catalog = getCatalogCards(store);
  const daily = visitProgression(user, catalog, now);
  if (firstVisit) {
    user.lastActiveAt = now;
    recordEconomyDetail(store, { type: 'check_in', playerId: `tg:${user.telegramId}`, day: daily.day, streak: daily.streak });
  }
  return daily;
}

function getListedCardIds(store: PersistedBotStore, telegramId: string): Set<string> {
  return new Set(
    store.marketListings
      .filter((listing) => listing.status === 'active' && listing.sellerId === `tg:${telegramId}`)
      .map((listing) => listing.cardId)
  );
}

function progressionView(store: PersistedBotStore, user: BotUserRecord, now: number) {
  const daily = markGameVisit(store, user, now);
  return {
    ...questBoard(daily),
    exchanges: exchangeBoard(user, getCatalogCards(store), getListedCardIds(store, user.telegramId), daily)
      .map(({ sources: _sources, ...recipe }) => recipe),
  };
}

const QUEST_PROMO_ID = 'progression:launch-v1';
const QUEST_PROMO_CODE = 'CARDSQUEST';

async function seedQuestPromo() {
  const snapshot = await readStore();
  if (snapshot.progressionPromoSeeded) return;
  await withEconomyReason(() => 'system:progression_launch_promo', () => mutateStore((store) => {
    if (store.progressionPromoSeeded) return;
    if (store.promoCodes.some((promo) => normalizePromoCode(promo.code) === QUEST_PROMO_CODE)) {
      console.warn('[progression] Launch promo code already exists; existing promo retained.');
    } else {
      store.promoCodes.push({
        id: QUEST_PROMO_ID,
        code: QUEST_PROMO_CODE,
        rewardType: 'credits',
        creditsAmount: 300,
        telegramOnly: true,
        usedBy: [],
        expiresAt: null,
        createdAt: Date.now(),
        createdBy: 'system',
      });
    }
    store.progressionPromoSeeded = true;
  }));
}

function buildQuestNotice(board: ReturnType<typeof progressionView>): InputRichMessage {
  const labels = { visit: 'Зайти в игру', pull: 'Открыть карт', farm: 'Собрать кредитов на ферме' };
  const openApp = getPublicAppUrl();
  return buildNoticeRich({
    title: `🔥 Квесты · ${board.streak} дн. подряд`,
    body: [
      `×${board.multiplier} к наградам. ×1,2 с 5-го дня, ×1,5 с 14-го. Новый день в 00:00 UTC.`,
      ...board.quests.map((quest) =>
        `${labels[quest.id]} · ${quest.progress}/${quest.target} · +${quest.reward} кр.${quest.claimed ? ' ✓' : ''}`
      ),
      'Обмен дублей доступен в разделе «Квесты» мини-приложения.',
    ].join('\n'),
    buttons: [
      ...board.quests.filter((quest) => !quest.claimed && quest.progress >= quest.target).map((quest) =>
        btn(`Забрать +${quest.reward} кр.`, { cb: `quest:claim:${quest.id}:${board.day}` })
      ),
      ...(openApp ? [btn('🎮 Открыть игру', { webAppUrl: openApp })] : []),
      btn('🏠 Меню', { cb: 'nav:home' }),
    ],
  });
}

function claimQuest(store: PersistedBotStore, user: BotUserRecord, id: string, day: number, now: number) {
  const daily = markGameVisit(store, user, now);
  const quest = questBoard(daily).quests.find((item) => item.id === id);
  if (daily.day !== day || !quest || quest.claimed || quest.progress < quest.target) return null;
  daily.claimed.push(quest.id);
  user.credits += quest.reward;
  user.lastActiveAt = now;
  recordEconomyDetail(store, { type: 'quest_reward', playerId: `tg:${user.telegramId}`, quest: quest.id, day, credits: quest.reward });
  return quest.reward;
}

function collectFarm(store: PersistedBotStore, user: BotUserRecord, catalog: CardDefinition[], now: number) {
  const daily = markGameVisit(store, user, now);
  const accrued = accrueBotUserIncome(user, catalog, now, store.resetEpoch);
  daily.farmed += accrued.farmedCredits;
  if (accrued.farmedCredits > 0) {
    recordEconomyDetail(store, { type: 'farm_claim', playerId: `tg:${user.telegramId}`, credits: accrued.farmedCredits });
  }
  return accrued;
}

function recordPull(
  store: PersistedBotStore,
  user: BotUserRecord,
  result: ReturnType<typeof performGachaPull>,
  now: number,
) {
  const daily = markGameVisit(store, user, now);
  daily.pulled += result.items.length;
  recordEconomyDetail(store, {
    type: 'pull',
    playerId: `tg:${user.telegramId}`,
    spentCredits: result.spentCredits,
    refundedCredits: result.refundedCredits,
    pityBefore: user.pityCounter,
    pityAfter: result.newPityCounter,
    drops: result.items.map(({ card, serialNumber, isNew, duplicateRefund }) => ({
      cardId: card.id, stars: card.stars, serialNumber, isNew, duplicateRefund,
    })),
  });
  return daily;
}

async function executeUserPull(
  store: Awaited<ReturnType<typeof readStore>>,
  identity: TelegramIdentity,
  count: 1 | 5 | 25,
  now: number = Date.now()
): Promise<
  | {
      ok: true;
      user: BotUserRecord;
      result: ReturnType<typeof performGachaPull>;
      creditsBefore: number;
      allCards: CardDefinition[];
    }
  | {
      ok: false;
      title: string;
      body: string;
      waitSec?: string;
    }
> {
  const allCards = getCatalogCards(store);
  const baseUser = hydrateUserWithTwentyOne(store, identity.telegramId, identity);
  const cost =
    count === 25 ? PULL_COST_TWENTYFIVE : count === 5 ? PULL_COST_FIVE : PULL_COST_SINGLE;
  const cooldownMs =
    count === 25 ? PULL25_COOLDOWN_MS : count === 5 ? PULL5_COOLDOWN_MS : CARDSDF_COOLDOWN_MS;
  const blockedUntil = Math.max(
    baseUser.nextPullAllowedAt ?? 0,
    (baseUser.lastGroupPullAt ?? 0) + CARDSDF_COOLDOWN_MS,
    (baseUser.lastPullAt ?? 0) + CARDSDF_COOLDOWN_MS
  );
  if (now < blockedUntil) {
    const waitSec = Math.max(0.1, (blockedUntil - now) / 1000).toFixed(1);
    return {
      ok: false,
      title: '⏳ Подожди секунду',
      body: `Не спамь открытиями! Можно снова через ${waitSec} сек.`,
      waitSec,
    };
  }
  if (baseUser.credits < cost) {
    const farm = getPendingFarmPreview(baseUser, allCards, now, store.resetEpoch);
    const farmHint =
      farm.pendingCredits > 0
        ? `\n💰 На ферме уже готово к сбору: +${fmtCredits(farm.pendingCredits)}!`
        : '';
    const bonusHint = baseUser.bonusClaimed ? '' : '\n🎁 Доступен разовый бонус +500 кр.!';
    return {
      ok: false,
      title: '⚠️ Недостаточно кредитов',
      body: `Нужно ${fmtCredits(cost)}, а у тебя ${fmtCredits(baseUser.credits)}.${farmHint}${bonusHint}`,
    };
  }

  const workingMinted = { ...(store.limitedMinted ?? {}) };
  const gachaPool = allCards.filter((c) => !c.isHiddenInGacha && !isCardSoldOut(c, workingMinted));
  const result = performGachaPull({
    pool: gachaPool,
    count,
    currentCredits: baseUser.credits,
    ownedCounts: baseUser.ownedCounts,
    pityCounter: baseUser.pityCounter,
    limitedMinted: workingMinted,
  });
  recordPull(store, baseUser, result, now);

  // Checkpoint old-rate farm BEFORE changing ownedCounts (fixes Bug #1)
  const checkpointed = checkpointBotUserIncome(baseUser, allCards, now, store.resetEpoch);
  const prevIncome = calculateTotalIncomePerSecond(allCards, checkpointed.ownedCounts);
  const creditsBefore = checkpointed.credits;
  const creditsAfter = Math.max(0, creditsBefore - result.spentCredits + result.refundedCredits);
  const nextOwned = { ...checkpointed.ownedCounts };
  let nextSerials = { ...(checkpointed.ownedSerials ?? {}) };

  for (const item of result.items) {
    nextOwned[item.card.id] = (nextOwned[item.card.id] ?? 0) + 1;
    if (typeof item.serialNumber === 'number') {
      workingMinted[item.card.id] = Math.max(workingMinted[item.card.id] ?? 0, item.serialNumber);
      nextSerials = addSerial(nextSerials, item.card.id, item.serialNumber);
    }
  }

  const updatedUser: BotUserRecord = {
    ...checkpointed,
    credits: creditsAfter,
    totalPulls: checkpointed.totalPulls + count,
    pityCounter: result.newPityCounter,
    ownedCounts: nextOwned,
    ownedSerials: nextSerials,
    lastActiveAt: now,
    lastGroupPullAt: now,
    lastPullAt: now,
    nextPullAllowedAt: now + cooldownMs,
    lastCommand: count === 25 ? '/pull25' : count === 5 ? '/pull5' : '/cardsdf',
    lastFarmClaimAt: prevIncome === 0 ? now : checkpointed.lastFarmClaimAt,
    commandCount: checkpointed.commandCount + 1,
  };

  store.users[identity.telegramId] = updatedUser;
  store.limitedMinted = workingMinted;
  store.totalMessagesProcessed += 1;

  return { ok: true, user: updatedUser, result, creditsBefore, allCards };
}

async function registerBotSettingsAndCommands(token: string): Promise<{ inlineOk: boolean; guestOk: boolean; guestError?: string }> {
  let inlineOk = botRuntime.inlineEnabled;
  let guestOk = botRuntime.guestEnabled;
  let guestError: string | undefined;

  // 1. Enable inline mode separately so guest-mode requirements never block it
  try {
    await callTelegramApi(token, 'setMySettings', {
      supports_inline_queries: true,
      inline_query_placeholder: 'Карта, профиль, топ, рынок...',
    });
    inlineOk = true;
  } catch (err) {
    console.warn('[setMySettings inline] failed:', err instanceof Error ? err.message : err);
  }

  // 2. Try enabling guest mode (Telegram requires a Fragment username for bots)
  try {
    await callTelegramApi(token, 'setMySettings', {
      supports_guest_queries: true,
    });
    guestOk = true;
  } catch (err) {
    guestError = err instanceof Error ? err.message : String(err);
    guestOk = false;
    console.warn('[setMySettings guest] not enabled:', guestError);
  }

  try {
    const me = await callTelegramApi<{
      id?: number;
      username?: string;
      supports_inline_queries?: boolean;
      supports_guest_queries?: boolean;
    }>(token, 'getMe');
    if (typeof me.id === 'number') botRuntime.botUserId = me.id;
    if (me.username) botRuntime.botUsername = me.username;
    if (typeof me.supports_inline_queries === 'boolean') inlineOk = me.supports_inline_queries;
    if (typeof me.supports_guest_queries === 'boolean') guestOk = me.supports_guest_queries;
  } catch {
    // ignore
  }

  botRuntime.inlineEnabled = inlineOk;
  botRuntime.guestEnabled = guestOk;

  const privateCommands = [
    { command: 'start', description: 'Меню с кнопками и профиль' },
    { command: 'quests', description: 'Квесты, огонёк и обмен дублей' },
    { command: 'suggestcard', description: 'Предложить свою карту' },
    { command: 'daily', description: 'Ежедневный бонус +300–500 кр.' },
    { command: 'cardsdf', description: `Открыть 1 карту (${PULL_COST_SINGLE} кр.)` },
    { command: 'pull5', description: `Открыть 5 карт (${PULL_COST_FIVE} кр.)` },
    { command: 'pull25', description: `Открыть 25 карт (${PULL_COST_TWENTYFIVE} кр.)` },
    { command: 'balance', description: 'Профиль, доход и рейтинг 21' },
    { command: 'farm', description: 'Собрать накопленный фарм' },
    { command: 'cards', description: 'Мои открытые карты' },
    { command: 'holders', description: 'Поиск карты у игроков' },
    { command: 'trade', description: 'Трейды картами и кредитами' },
    { command: 'shop', description: 'Магазин (Епик и TeleCrystal)' },
    { command: 'market', description: 'Рынок игроков (4★+)' },
    { command: 'top', description: 'Таблица лидеров' },
    { command: 'help', description: 'Справка и режимы' },
  ];
  const groupCommands = [
    { command: 'cardsdf', description: `Открыть 1 карту (${PULL_COST_SINGLE} кр.)` },
    { command: 'pull5', description: `Открыть 5 карт (${PULL_COST_FIVE} кр.)` },
    { command: 'pull25', description: `Открыть 25 карт (${PULL_COST_TWENTYFIVE} кр.)` },
    { command: 'balance', description: 'Профиль и рейтинг 21' },
    { command: 'farm', description: 'Собрать фарм' },
    { command: 'holders', description: 'Поиск карты у игроков' },
    { command: 'trade', description: 'Трейды картами и кредитами' },
    { command: 'top', description: 'Таблица лидеров' },
    { command: 'market', description: 'Рынок (4★+)' },
    { command: 'help', description: 'Помощь' },
  ];
  const adminCommands = [
    ...privateCommands,
    { command: 'admin', description: 'Админ-панель бота' },
    { command: 'cardsuggest', description: 'Рассмотреть предложенные карты' },
    { command: 'newcard', description: 'Создать карту от админа' },
  ];

  await callTelegramApi(token, 'setMyCommands', {
    commands: privateCommands,
    scope: { type: 'default' },
  }).catch(() => undefined);
  await callTelegramApi(token, 'setMyCommands', {
    commands: groupCommands,
    scope: { type: 'all_group_chats' },
  }).catch(() => undefined);
  for (const adminId of ADMIN_TELEGRAM_IDS) {
    await callTelegramApi(token, 'setMyCommands', {
      commands: adminCommands,
      scope: { type: 'chat', chat_id: Number(adminId) },
    }).catch(() => undefined);
  }

  return { inlineOk, guestOk, guestError };
}

async function buildAdminHomeScreenFromStore(): Promise<InputRichMessage> {
  const store = await readStore();
  const merged = getMergedUsers(store);
  const allCards = getCatalogCards(store);
  void allCards;
  const users = Object.values(store.users);
  return buildAdminHomeRich({
    botUsername: botRuntime.botUsername,
    inlineEnabled: botRuntime.inlineEnabled,
    guestEnabled: botRuntime.guestEnabled,
    publicAppUrl: getPublicAppUrl(),
    usersCount: users.length,
    totalCredits: users.reduce((s, u) => s + (u.credits ?? 0), 0),
    totalStars: users.reduce((s, u) => s + (u.starsCurrency ?? 0), 0),
    totalPulls: users.reduce((s, u) => s + (u.totalPulls ?? 0), 0),
    promosCount: store.promoCodes.length,
    activeListingsCount: store.marketListings.filter((l) => l.status === 'active').length,
    twentyOneCount: merged.filter((u) => (u.twentyOneWins ?? 0) + (u.twentyOneLosses ?? 0) + (u.twentyOneDraws ?? 0) > 0).length,
    lastPollAt: botRuntime.lastPollAt ?? store.lastPollAt,
  });
}

async function handleAdminTextPrompt(
  token: string,
  chatId: number,
  identity: TelegramIdentity,
  rawText: string
): Promise<boolean> {
  const session = adminPromptSessions.get(identity.telegramId);
  if (!session || session.expiresAt < Date.now()) {
    adminPromptSessions.delete(identity.telegramId);
    return false;
  }
  const trimmed = rawText.trim();
  if (trimmed.toLowerCase() === 'отмена' || trimmed.toLowerCase() === '/cancel') {
    adminPromptSessions.delete(identity.telegramId);
    if (session.mode === 'card_field') {
      await openSuggestionReview(token, chatId, session.suggestionId, identity.telegramId);
    } else {
      await sendRichOrFallback(token, chatId, await buildAdminHomeScreenFromStore());
    }
    return true;
  }

  if (session.mode === 'card_field') {
    const snapshot = await readStore();
    const existing = snapshot.cardSuggestions?.[session.suggestionId];
    if (!existing || existing.status !== 'pending') {
      adminPromptSessions.delete(identity.telegramId);
      await sendRichOrFallback(token, chatId, buildNoticeRich({
        title: '⚠️ Заявка недоступна',
        body: 'Эта заявка уже рассмотрена или не найдена.',
        buttons: [btn('📋 Очередь', { cb: 'adm:sq:0', style: 'primary' }), btn('🛡 Админка', { cb: 'adm:home' })],
      }));
      return true;
    }
    const updated = await mutateStore((store) => {
      const item = store.cardSuggestions?.[session.suggestionId];
      if (!item || item.status !== 'pending') return { error: 'Эта заявка уже рассмотрена или не найдена.' };
      const revised = updateSuggestionCardField(item.card, session.field, trimmed);
      if (revised.error || !revised.card) return { error: revised.error ?? 'Некорректное значение.' };
      item.card = revised.card;
      item.revision = (item.revision ?? 0) + 1;
      return { ok: true as const };
    });
    if ('error' in updated && updated.error) {
      await sendRichOrFallback(token, chatId, buildSuggestionCustomPromptRich({
        entry: existing,
        field: session.field,
        error: updated.error,
      }));
      return true;
    }
    adminPromptSessions.delete(identity.telegramId);
    await openSuggestionReview(token, chatId, session.suggestionId, identity.telegramId);
    return true;
  }

  if (session.mode === 'grant') {
    // Format: "@username 1000" | "123456 1000" | "@username 10 stars" | "@username карта <название>"
    const cardMatch = /^(@?[a-zA-Z0-9_]{3,64})\s+(?:карта|card)\s+(.+)$/i.exec(trimmed);
    if (cardMatch) {
      const targetRef = cardMatch[1].replace(/^@/, '').toLowerCase();
      const cardQuery = cardMatch[2].trim().toLowerCase();
      const outcome = await mutateStore((store) => {
        const target =
          store.users[targetRef] ??
          Object.values(store.users).find((u) => u.username?.toLowerCase() === targetRef);
        if (!target) {
          return { ok: false as const, error: `Не нашёл игрока «${cardMatch[1]}» в базе бота.` };
        }
        const allCards = getCatalogCards(store);
        const matchedCard = findBestCardByQuery(allCards, cardQuery);
        if (!matchedCard) {
          return { ok: false as const, error: `Карта «${cardMatch[2].trim()}» не найдена.` };
        }
        return grantCardToBotUser(store, target.telegramId, matchedCard.id);
      });
      adminPromptSessions.delete(identity.telegramId);
      if (!outcome.ok) {
        await sendRichOrFallback(
          token,
          chatId,
          buildNoticeRich({
            title: '❌ Не удалось выдать карту',
            body: outcome.error,
            buttons: [btn('🔄 Попробовать ещё', { cb: 'adm:grant' }), btn('🔙 Админка', { cb: 'adm:home' })],
          })
        );
        return true;
      }
      const serialPart =
        typeof outcome.serialNumber === 'number'
          ? ` (${formatSerialBadge(outcome.serialNumber, outcome.card.maxSupply)})`
          : '';
      await sendRichOrFallback(
        token,
        chatId,
        buildNoticeRich({
          title: '✅ Карта выдана!',
          body: `Игрок: ${fmtUserLabel(outcome.user)}\nКарта: ${outcome.card.name} (${outcome.card.stars}★)${serialPart}\nВ наличии у игрока: ${outcome.user.ownedCounts[outcome.card.id] ?? 1} шт.`,
          buttons: [btn('💰 Выдать ещё', { cb: 'adm:grant' }), btn('🔙 Админка', { cb: 'adm:home' })],
        })
      );
      return true;
    }

    const m = /^(@?[a-zA-Z0-9_]{1,64})\s+([+-=]?\d+)(?:\s+(stars?|зв(?:ёзд|езд|ёзды|\.)?))?$/i.exec(trimmed);
    if (!m) {
      await sendRichOrFallback(
        token,
        chatId,
        buildNoticeRich({
          title: '💰 Выдача валюты или карты',
          body:
            'Формат:\n' +
            '• @username 50000 — выдать кредиты (до 10 000 000)\n' +
            '• @username -1000 — списать кредиты\n' +
            '• @username =25000 — установить точный баланс\n' +
            '• @username 10 зв — выдать звёзды\n' +
            '• @username карта Богатый бак NFT — выдать карту\n' +
            'Либо напиши «отмена».',
          buttons: [btn('🔙 Админка', { cb: 'adm:home' })],
        })
      );
      return true;
    }
    const targetRef = m[1].replace(/^@/, '').toLowerCase();
    const rawAmountToken = m[2];
    const mode: 'add' | 'subtract' | 'set' = rawAmountToken.startsWith('-')
      ? 'subtract'
      : rawAmountToken.startsWith('=')
      ? 'set'
      : 'add';
    const numericVal = Math.abs(Number(rawAmountToken.replace(/^[+-=]/, '')));
    const amount = Math.max(mode === 'set' ? 0 : 1, Math.min(10_000_000, numericVal));
    const isStars = Boolean(m[3]);
    const res = await mutateStore((store) => {
      const target =
        store.users[targetRef] ??
        Object.values(store.users).find((u) => u.username?.toLowerCase() === targetRef);
      if (!target) return null;
      if (isStars) {
        const cur = target.starsCurrency ?? 0;
        target.starsCurrency =
          mode === 'set' ? amount : mode === 'subtract' ? Math.max(0, cur - amount) : cur + amount;
      } else {
        target.credits =
          mode === 'set'
            ? amount
            : mode === 'subtract'
            ? Math.max(0, target.credits - amount)
            : target.credits + amount;
      }
      store.users[target.telegramId] = target;
      return target;
    });
    adminPromptSessions.delete(identity.telegramId);
    if (!res) {
      await sendRichOrFallback(
        token,
        chatId,
        buildNoticeRich({
          title: '❌ Игрок не найден',
          body: `Не нашёл игрока «${m[1]}» в базе бота.`,
          buttons: [btn('🔄 Попробовать ещё', { cb: 'adm:grant' }), btn('🔙 Админка', { cb: 'adm:home' })],
        })
      );
      return true;
    }
    const formattedDelta = isStars ? fmtStars(amount) : fmtCredits(amount);
    const actionLabel =
      mode === 'set' ? `Установлен баланс: ${formattedDelta}` : mode === 'subtract' ? `Списано: -${formattedDelta}` : `Начислено: +${formattedDelta}`;
    await sendRichOrFallback(
      token,
      chatId,
      buildNoticeRich({
        title: '✅ Баланс обновлён!',
        body: `Игрок: ${fmtUserLabel(res)}\n${actionLabel}\nНовый баланс: ${fmtCredits(res.credits)} · ${fmtStars(res.starsCurrency ?? 0)}`,
        buttons: [btn('💰 Выдать ещё', { cb: 'adm:grant' }), btn('🔙 Админка', { cb: 'adm:home' })],
      })
    );
    return true;
  }

  if (session.mode === 'promo') {
    // Format: "CODE credits 1000 [maxUses]" | "CODE stars 5 [maxUses]" | "CODE card <название> [maxUses]"
    const parts = trimmed.split(/\s+/);
    if (parts.length < 3) {
      await sendRichOrFallback(
        token,
        chatId,
        buildNoticeRich({
          title: '🎟 Создание промокода',
          body: 'Формат:\n• BONUS1000 кредиты 1000 [лимит]\n• VIPSTARS звезды 5 [лимит]\n• GIFT карта Епик [лимит]\nИли «отмена».',
          buttons: [btn('🔙 Промокоды', { cb: 'adm:promos:0' })],
        })
      );
      return true;
    }
    const rawCode = parts[0];
    const kindRaw = parts[1].toLowerCase();
    const rewardType: PromoRewardType =
      kindRaw.startsWith('зв') || kindRaw.startsWith('star')
        ? 'stars'
        : kindRaw.startsWith('карт') || kindRaw.startsWith('card')
        ? 'card'
        : 'credits';
    const createdBy = identity.username ? `@${identity.username}` : identity.firstName || 'admin';
    const outcome = await mutateStore((store) => {
      const allCards = getCatalogCards(store);
      let creditsAmount: number | undefined;
      let starsAmount: number | undefined;
      let cardId: string | undefined;
      let maxUses: number | null = null;
      if (rewardType === 'card') {
        const last = parts[parts.length - 1];
        let nameParts = parts.slice(2);
        if (nameParts.length > 1 && /^\d+$/.test(last)) {
          maxUses = Number(last);
          nameParts = nameParts.slice(0, -1);
        }
        const q = nameParts.join(' ').trim();
        const card = findBestCardByQuery(allCards, q);
        cardId = card?.id;
      } else {
        const amount = Number(parts[2]);
        if (rewardType === 'stars') starsAmount = amount;
        else creditsAmount = amount;
        if (parts[3] && /^\d+$/.test(parts[3])) {
          maxUses = Number(parts[3]);
        }
      }
      const validation = validateNewPromoInput({
        code: rawCode,
        rewardType,
        creditsAmount,
        starsAmount,
        cardId,
        allCards,
        maxUses,
        expiresAt: null,
      });
      if (!validation.valid) {
        return { ok: false as const, error: validation.error || 'Некорректный промокод.' };
      }
      if (store.promoCodes.some((p) => normalizePromoCode(p.code) === validation.normalizedCode)) {
        return { ok: false as const, error: 'Такой промокод уже существует.' };
      }
      const promo: PromoCodeRecord = {
        id: `pr-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
        code: validation.normalizedCode,
        rewardType,
        ...(rewardType === 'credits' ? { creditsAmount: validation.creditsAmount } : {}),
        ...(rewardType === 'stars' ? { starsAmount: validation.starsAmount } : {}),
        ...(rewardType === 'card' && validation.card
          ? { cardId: validation.card.id, cardName: validation.card.name }
          : {}),
        ...(validation.maxUses !== undefined ? { maxUses: validation.maxUses } : {}),
        usedBy: [],
        expiresAt: null,
        createdAt: Date.now(),
        createdBy,
      };
      store.promoCodes.unshift(promo);
      return { ok: true as const, promo };
    });
    adminPromptSessions.delete(identity.telegramId);
    if (!outcome.ok) {
      await sendRichOrFallback(
        token,
        chatId,
        buildNoticeRich({
          title: '❌ Ошибка создания',
          body: outcome.error,
          buttons: [btn('➕ Повторить', { cb: 'adm:pnew' }), btn('🔙 Промокоды', { cb: 'adm:promos:0' })],
        })
      );
      return true;
    }
    const storeNow = await readStore();
    await sendRichOrFallback(token, chatId, buildAdminPromosRich({ promos: storeNow.promoCodes, page: 0 }));
    return true;
  }

  return false;
}

const GAME_COMMANDS = new Set([
  '/start', '/menu', '/quests', '/cardsdf', '/pull', '/pull1', '/pull5', '/pull25', '/open25',
  '/daily', '/farm', '/balance', '/profile', '/cards', '/album', '/holders', '/find', '/findcard', '/кто',
  '/trade', '/trades', '/shop', '/market', '/top', '/leaders', '/leaderboard',
  '/sell', '/buy', '/cancel', '/promo', '/bonus', '/help',
]);

async function checkInExistingTelegramPlayer(identity: TelegramIdentity) {
  const store = await readStore();
  const user = store.users[identity.telegramId];
  if (user && user.dailyProgression?.day !== questDay(Date.now())) {
    await mutateStore((working) => {
      const current = working.users[identity.telegramId];
      if (current) markGameVisit(working, current);
    });
  }
}

async function handleIncomingTelegramMessage(msg: TelegramApiMessage, token: string): Promise<void> {
  const command = msg.text?.trim().toLowerCase().split(/[\s@]/, 1)[0] ?? '';
  return withEconomyReason(
    () => `telegram:message:${GAME_COMMANDS.has(command) ? command.slice(1) : 'other'}`,
    () => processIncomingTelegramMessage(msg, token),
    msg.from ? `tg:${msg.from.id}` : undefined
  );
}

interface SuggestionDraft {
  stage: 'awaiting_photo' | 'awaiting_name' | 'preview' | 'renaming';
  expiresAt: number;
  admin?: boolean;
  entry?: CardSuggestion;
  art?: Buffer;
}
const drafts = new Map<string, SuggestionDraft>();
const DRAFT_TTL = 15 * 60_000;
const ART_LIMIT = 8 * 1024 * 1024;
const SUGGESTION_FIELD_MENU_SET = new Set<string>(['name', 'stars', 'class', 'col', 'dmg', 'def', 'fin', 'abi', 'nft']);
const SUGGESTION_CUSTOM_FIELDS = new Set<string>([
  'name', 'stars', 'cardClass', 'collection', 'frameFinish',
  'damage', 'defense', 'ability', 'isNft', 'maxSupply', 'isHiddenInGacha',
]);

function getDraft(id: string) {
  const draft = drafts.get(id);
  if (draft && draft.expiresAt > Date.now()) return draft;
  drafts.delete(id);
}

function getProposerDisplayLabel(store: Awaited<ReturnType<typeof readStore>>, proposerId: string): string {
  const user = store.users[proposerId];
  if (!user) return `id:${proposerId}`;
  return fmtUserLabel(user);
}

async function startSuggestion(
  token: string,
  chatId: number,
  identity: TelegramIdentity,
  admin = false,
  editMessageId?: number
) {
  const now = Date.now();
  const error = admin ? undefined : suggestionEligibility(await readStore(), identity.telegramId, now);
  if (!error) {
    adminPromptSessions.delete(identity.telegramId);
    for (const [id, draft] of drafts) if (draft.expiresAt <= now) drafts.delete(id);
    if (drafts.size >= 50 && !drafts.has(identity.telegramId)) {
      await sendRichOrFallback(token, chatId, buildNoticeRich({
        title: '⏳ Слишком много черновиков',
        body: 'Сейчас много активных заявок. Попробуй снова через пару минут.',
        buttons: [btn('🏠 Меню', { cb: 'nav:home' })],
      }), { editMessageId });
      return;
    }
    drafts.set(identity.telegramId, { stage: 'awaiting_photo', expiresAt: now + DRAFT_TTL, admin });
  }
  await sendRichOrFallback(token, chatId, buildSuggestionStartRich({ admin, error }), { editMessageId });
}

async function downloadSuggestionPhoto(token: string, fileId: string): Promise<Buffer> {
  const file = await callTelegramApi<{ file_path?: string; file_size?: number }>(token, 'getFile', { file_id: fileId });
  const filePath = file?.file_path ?? '';
  if (!/^photos\/[A-Za-z0-9_.-]+\.(?:jpg|jpeg|png|webp)$/i.test(filePath) || (file.file_size ?? 0) > ART_LIMIT) {
    throw new Error('Unsupported art attachment');
  }
  const response = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`, {
    redirect: 'error', signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok || !response.body) throw new Error('Photo unavailable');
  const chunks: Buffer[] = [];
  let length = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > ART_LIMIT) throw new Error('Photo too large');
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  return sharp(Buffer.concat(chunks), { limitInputPixels: 25_000_000 })
    .rotate().resize(1400, 1400, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#181610' }).jpeg({ quality: 88 }).toBuffer();
}

function createSuggestionEntry(id: string, identity: TelegramIdentity, name: string, isAdminDraft: boolean, now: number): CardSuggestion {
  return {
    id,
    proposerId: identity.telegramId,
    createdAt: now,
    fee: isAdminDraft ? 0 : SUGGESTION_FEE,
    status: 'pending',
    ...(isAdminDraft ? { origin: 'admin' as const } : {}),
    card: {
      id: `suggestion-${id}`,
      name,
      stars: 2,
      ...CARD_CLASSES.standard,
      collection: 'Сообщество',
      frameMode: 'tactical-frame',
      frameFinish: 'gold',
      isCustom: true,
      imageUrl: `/api/card-art/${id}.jpg`,
      createdAt: now,
    },
  };
}

async function sendSuggestionPreview(
  token: string,
  chatId: number,
  entry: CardSuggestion,
  artwork: Buffer,
  review: boolean,
  opts?: { proposerLabel?: string; isSelfReview?: boolean; editMessageId?: number }
) {
  const preview = await renderCard(entry.card, artwork);
  const rich = review
    ? buildSuggestionReviewRich({
        entry,
        photoMedia: 'attach://card_img',
        proposerLabel: opts?.proposerLabel,
        isSelfReview: opts?.isSelfReview,
      })
    : buildSuggestionDraftPreviewRich({
        entry,
        photoMedia: 'attach://card_img',
      });
  await sendRichOrFallback(token, chatId, rich, {
    editMessageId: opts?.editMessageId,
    attachFile: { buffer: preview, mime: 'image/jpeg', filename: 'card-preview.jpg' },
  });
}

async function receiveSuggestionPhoto(token: string, chatId: number, identity: TelegramIdentity, message: TelegramApiMessage) {
  const draft = getDraft(identity.telegramId);
  const photo = message.photo?.at(-1);
  if (!draft || !photo) return false;
  const rawName = message.caption?.trim() ?? '';
  try {
    const art = await downloadSuggestionPhoto(token, photo.file_id);
    const now = Date.now();
    if (!rawName) {
      drafts.set(identity.telegramId, {
        stage: 'awaiting_name',
        expiresAt: now + DRAFT_TTL,
        admin: draft.admin,
        art,
      });
      await sendRichOrFallback(token, chatId, buildSuggestionAskNameRich());
      return true;
    }
    if (rawName.length > 48 || /[\r\n]/.test(rawName)) {
      drafts.set(identity.telegramId, {
        stage: 'awaiting_name',
        expiresAt: now + DRAFT_TTL,
        admin: draft.admin,
        art,
      });
      await sendRichOrFallback(token, chatId, buildSuggestionAskNameRich({
        error: 'Название должно быть до 48 символов в одну строку. Фото я уже сохранил — просто отправь название текстом!',
      }));
      return true;
    }
    const id = draft.entry?.id ?? crypto.randomBytes(6).toString('hex');
    const entry = createSuggestionEntry(id, identity, rawName, Boolean(draft.admin), now);
    drafts.set(identity.telegramId, { stage: 'preview', expiresAt: now + DRAFT_TTL, admin: draft.admin, entry, art });
    await sendSuggestionPreview(token, chatId, entry, art, false);
  } catch {
    await sendRichOrFallback(token, chatId, buildNoticeRich({
      title: '⚠️ Не удалось подготовить фото',
      body: 'Пришли изображение ещё раз как обычную фотографию размером до 8 МБ (JPG, PNG или WebP).',
      buttons: [btn('✖️ Отмена', { cb: 'suggest:abort', style: 'danger' }), btn('🏠 Меню', { cb: 'nav:home' })],
    }));
  }
  return true;
}

async function receiveSuggestionText(token: string, chatId: number, identity: TelegramIdentity, text: string): Promise<boolean> {
  const draft = getDraft(identity.telegramId);
  if (!draft || (draft.stage !== 'awaiting_name' && draft.stage !== 'renaming')) return false;
  const trimmed = text.trim();
  if (trimmed.toLowerCase() === 'отмена' || trimmed.toLowerCase() === '/cancel') {
    drafts.delete(identity.telegramId);
    await sendRichOrFallback(token, chatId, buildNoticeRich({
      title: '✖️ Подача отменена',
      body: 'Черновик удалён. Кредиты не списывались.',
      buttons: [btn('🎨 Попробовать снова', { cb: 'nav:suggest', style: 'primary' }), btn('🏠 Меню', { cb: 'nav:home' })],
    }));
    return true;
  }
  if (!trimmed || trimmed.length > 48 || /[\r\n]/.test(trimmed)) {
    await sendRichOrFallback(token, chatId, buildSuggestionAskNameRich({
      renaming: draft.stage === 'renaming',
      currentName: draft.entry?.card.name,
      error: 'Название должно быть от 1 до 48 символов в одну строку. Попробуй ещё раз.',
    }));
    return true;
  }
  if (!draft.art) {
    drafts.delete(identity.telegramId);
    await sendRichOrFallback(token, chatId, buildSuggestionStartRich({ admin: draft.admin }));
    return true;
  }
  const now = Date.now();
  const entry = draft.entry
    ? { ...draft.entry, card: { ...draft.entry.card, name: trimmed } }
    : createSuggestionEntry(crypto.randomBytes(6).toString('hex'), identity, trimmed, Boolean(draft.admin), now);
  drafts.set(identity.telegramId, { stage: 'preview', expiresAt: now + DRAFT_TTL, admin: draft.admin, entry, art: draft.art });
  await sendSuggestionPreview(token, chatId, entry, draft.art, false);
  return true;
}

async function openSuggestionReview(
  token: string,
  chatId: number,
  id: string,
  reviewerId?: string,
  editMessageId?: number
) {
  const store = await readStore();
  const entry = store.cardSuggestions?.[id];
  if (!entry || entry.status !== 'pending') {
    await sendRichOrFallback(token, chatId, buildNoticeRich({
      title: '⚠️ Заявка недоступна',
      body: 'Заявка уже закрыта или не найдена.',
      buttons: [btn('📋 Очередь', { cb: 'adm:sq:0', style: 'primary' }), btn('🛡 Админка', { cb: 'adm:home' })],
    }), { editMessageId });
    return;
  }
  try {
    const art = await fsPromises.readFile(path.join(SUGGESTION_ART_DIR, `${entry.id}.jpg`));
    await sendSuggestionPreview(token, chatId, entry, art, true, {
      proposerLabel: getProposerDisplayLabel(store, entry.proposerId),
      isSelfReview: Boolean(reviewerId && reviewerId === entry.proposerId && entry.origin !== 'admin'),
      editMessageId,
    });
  } catch {
    await sendRichOrFallback(token, chatId, buildNoticeRich({
      title: '⚠️ Ошибка изображения',
      body: 'Не удалось загрузить изображение заявки. Решение не принято.',
      buttons: [btn('📋 Очередь', { cb: 'adm:sq:0', style: 'primary' }), btn('🛡 Админка', { cb: 'adm:home' })],
    }), { editMessageId });
  }
}

async function showSuggestionQueue(token: string, chatId: number, page: number, editMessageId?: number) {
  const store = await readStore();
  const queue = Object.values(store.cardSuggestions ?? {})
    .filter((entry) => entry.status === 'pending')
    .sort((a, b) => a.createdAt - b.createdAt);
  const proposerLabels: Record<string, string> = {};
  for (const entry of queue) {
    proposerLabels[entry.proposerId] = getProposerDisplayLabel(store, entry.proposerId);
  }
  await sendRichOrFallback(token, chatId, buildSuggestionQueueRich({ queue, page, proposerLabels }), { editMessageId });
}

async function processIncomingTelegramMessage(msg: TelegramApiMessage, token: string): Promise<void> {
  if (!msg.chat) return;
  const chatId = msg.chat.id;
  const isGroup = msg.chat.type === 'group' || msg.chat.type === 'supergroup';
  const isPrivate = msg.chat.type === 'private';

  if (isGroup && Array.isArray(msg.new_chat_members) && msg.new_chat_members.length > 0) {
    const botJoined = msg.new_chat_members.some(
      (member) =>
        (botRuntime.botUserId !== null && member.id === botRuntime.botUserId) ||
        (member.is_bot &&
          member.username &&
          member.username.toLowerCase() === botRuntime.botUsername.toLowerCase())
    );
    if (botJoined) {
      await sendGroupWelcomeIfNeeded(token, chatId);
    }
  }

  if (!isPrivate && !isGroup) return;
  if (!msg.from || msg.from.is_bot) return;
  if (!claimMessageKey(`msg:${chatId}:${msg.message_id}`)) return;
  const text = typeof msg.text === 'string' ? msg.text : '';
  if (!text.trim() && !(isPrivate && msg.photo?.length)) return;

  if (isGroup) {
    const trimmed = text.trim();
    if (!trimmed.startsWith('/')) return;
    const firstToken = trimmed.split(/\s+/)[0] ?? '';
    const mentionIndex = firstToken.indexOf('@');
    if (mentionIndex !== -1) {
      const targetBot = firstToken.slice(mentionIndex + 1).toLowerCase();
      if (targetBot && targetBot !== botRuntime.botUsername.toLowerCase()) {
        return;
      }
    }
  }

  const identity = toTelegramIdentity(msg.from);
  await enqueueUserAction(identity.telegramId, async () => {
    if (isPrivate && msg.photo?.length) {
      await receiveSuggestionPhoto(token, chatId, identity, msg);
      return;
    }
    const lowerText = text.trim().toLowerCase();
    const firstWord = lowerText.split(/\s+/)[0]?.split('@')[0] ?? '';
    if (GAME_COMMANDS.has(firstWord)) await checkInExistingTelegramPlayer(identity);

    if (isPrivate && firstWord === '/suggestcard') {
      await startSuggestion(token, chatId, identity);
      return;
    }
    if (isPrivate && (firstWord === '/cardsuggest' || firstWord === '/cardedit' || firstWord === '/newcard')) {
      const current = await readStore();
      if (!isBotAdminIdentity(identity, current.users[identity.telegramId])) return;
      if (firstWord === '/newcard') {
        await startSuggestion(token, chatId, identity, true);
        return;
      }
      if (firstWord === '/cardsuggest') {
        await showSuggestionQueue(token, chatId, 0);
        return;
      }
      const match = /^\/cardedit(?:@\w+)?\s+([a-f0-9]{12})\s+(.+)$/is.exec(text.trim());
      const saved = match ? await mutateStore((store) => {
        const entry = store.cardSuggestions?.[match[1]];
        if (!entry || entry.status !== 'pending') return { error: 'Заявка уже закрыта или не найдена.' };
        const revised = editSuggestionCard(entry.card, match[2]);
        if (revised.card) {
          entry.card = revised.card;
          entry.revision = (entry.revision ?? 0) + 1;
        }
        return revised;
      }) : { error: 'Формат: /cardedit ID название | звёзды | урон | защита | коллекция | способность' };
      if (saved.error) {
        await sendRichOrFallback(token, chatId, buildNoticeRich({
          title: '⚠️ Не удалось изменить карту',
          body: saved.error,
          buttons: [
            ...(match ? [btn('🔙 К карточке', { cb: `adm:sv:${match[1]}`, style: 'primary' })] : []),
            btn('📋 Очередь', { cb: 'adm:sq:0' }),
          ],
        }));
      } else if (match) {
        await openSuggestionReview(token, chatId, match[1], identity.telegramId);
      }
      return;
    }

    if (isPrivate && firstWord === '/quests') {
      const progress = await mutateStore((store) => {
        const user = hydrateUserWithTwentyOne(store, identity.telegramId, identity);
        const board = progressionView(store, user, Date.now());
        store.users[identity.telegramId] = user;
        return board;
      });
      await sendRichOrFallback(token, chatId, buildQuestNotice(progress));
      return;
    }

    // Check active admin text prompt in DM (allow /cancel as well)
    if (isPrivate && (!firstWord.startsWith('/') || firstWord === '/cancel')) {
      const snapshotForAdmin = await readStore();
      const userRec = snapshotForAdmin.users[identity.telegramId];
      if (isBotAdminIdentity(identity, userRec)) {
        const handled = await handleAdminTextPrompt(token, chatId, identity, text);
        if (handled) return;
      }
      const handledDraftText = await receiveSuggestionText(token, chatId, identity, text);
      if (handledDraftText) return;
    }

    // /admin command (strictly private DM & admin verified)
    if (firstWord === '/admin') {
      const snapshot = await readStore();
      const userRec = snapshot.users[identity.telegramId];
      if (!isPrivate || !isBotAdminIdentity(identity, userRec)) {
        await sendRichOrFallback(
          token,
          chatId,
          buildNoticeRich({
            title: '⛔ Доступ ограничен',
            body: isPrivate
              ? 'Админ-панель доступна только администраторам.'
              : 'Открой админ-панель командой /admin в личных сообщениях с ботом.',
            buttons: [btn('🏠 Меню', { cb: 'nav:home' })],
          }),
          { replyToMessageId: isGroup ? msg.message_id : undefined }
        );
        return;
      }
      await sendRichOrFallback(token, chatId, await buildAdminHomeScreenFromStore());
      return;
    }

    // /start / /menu / меню -> clean RichMessage hub with buttons inside text
    if (firstWord === '/start' || firstWord === '/menu' || lowerText === 'меню' || lowerText === 'старт' || lowerText === 'начать') {
      const outcome = await mutateStore((store) => {
        const isNewStart = !store.users[identity.telegramId];
        const user = hydrateUserWithTwentyOne(store, identity.telegramId, identity);
        markGameVisit(store, user);
        user.lastActiveAt = Date.now();
        user.commandCount += 1;
        user.lastCommand = '/start';
        store.users[identity.telegramId] = user;
        store.totalMessagesProcessed += 1;
        return {
          user,
          isNewStart,
          allCards: getCatalogCards(store),
          resetEpoch: store.resetEpoch,
          isAdmin: isBotAdminIdentity(identity, user),
        };
      });
      await sendRichOrFallback(
        token,
        chatId,
        buildHomeMenuRich({
          user: outcome.user,
          allCards: outcome.allCards,
          isNewStart: outcome.isNewStart,
          isAdmin: outcome.isAdmin,
          isGroup,
          publicAppUrl: getPublicAppUrl(),
          resetEpoch: outcome.resetEpoch,
        }),
        { replyToMessageId: isGroup ? msg.message_id : undefined, removeReplyKeyboard: isPrivate }
      );
      return;
    }

    // /balance / /profile
    if (firstWord === '/balance' || firstWord === '/profile' || lowerText === 'баланс' || lowerText === 'профиль') {
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      const lb = buildLeaderboard(getMergedUsers(snapshot), allCards, 'rating', Math.max(Object.keys(snapshot.users).length, 10));
      const pos = lb.find((e) => e.telegramId === identity.telegramId)?.rank;
      await sendRichOrFallback(
        token,
        chatId,
        buildProfileRich({
          user,
          allCards,
          rankPos: pos,
          totalPlayers: lb.length,
          publicAppUrl: getPublicAppUrl(),
          resetEpoch: snapshot.resetEpoch,
        }),
        { replyToMessageId: isGroup ? msg.message_id : undefined }
      );
      return;
    }

    const isSlashCmd = firstWord.startsWith('/');

    // /top / /leaders / /leaderboard
    if (
      firstWord === '/top' ||
      firstWord === '/leaders' ||
      firstWord === '/leaderboard' ||
      (!isSlashCmd &&
        (lowerText === 'топ' ||
          lowerText === 'лидеры' ||
          lowerText === 'рейтинг' ||
          lowerText.includes('таблица лидеров')))
    ) {
      const argPart = lowerText.split(/\s+/).slice(1).join(' ');
      const metric = normalizeLeaderboardMetric(argPart);
      const snapshot = await readStore();
      const allCards = getCatalogCards(snapshot);
      await sendRichOrFallback(
        token,
        chatId,
        buildLeaderboardRich({
          users: getMergedUsers(snapshot),
          allCards,
          metric,
          viewerTelegramId: identity.telegramId,
        }),
        { replyToMessageId: isGroup ? msg.message_id : undefined }
      );
      return;
    }

    // /cardsdf / /pull / /pull5 / /pull25 -> RichMessage with embedded card photo & exact balance math
    const isPull25 =
      firstWord === '/pull25' ||
      firstWord === '/open25' ||
      (!isSlashCmd &&
        (lowerText.includes('открыть 25') ||
          lowerText.includes('открыть ×25') ||
          lowerText.includes('открыть x25') ||
          lowerText.includes('крутить 25') ||
          lowerText === '25'));
    const isPull5 =
      !isPull25 &&
      (firstWord === '/pull5' ||
        (!isSlashCmd &&
          (lowerText.includes('открыть 5') || lowerText.includes('крутить 5') || lowerText === '5')));
    const isPull1 =
      !isPull25 &&
      !isPull5 &&
      (firstWord === '/cardsdf' ||
        firstWord === '/pull' ||
        (!isSlashCmd &&
          (lowerText.includes('открыть 1') ||
            lowerText.includes('крутить 1') ||
            lowerText === 'открыть' ||
            lowerText === '1')));

    if (isPull1 || isPull5 || isPull25) {
      const count: 1 | 5 | 25 = isPull25 ? 25 : isPull5 ? 5 : 1;
      const pullOutcome = await mutateStore((store) => executeUserPull(store, identity, count));
      if (!pullOutcome.ok) {
        await sendRichOrFallback(
          token,
          chatId,
          buildNoticeRich({
            title: pullOutcome.title,
            body: pullOutcome.body,
            buttons: [
              btn('💰 Фарм', { cb: 'act:farm', style: 'success' }),
              btn('🏠 Меню', { cb: 'nav:home' }),
            ],
          }),
          { replyToMessageId: isGroup ? msg.message_id : undefined }
        );
        return;
      }
      const nextNonce = makePullNonce();
      await sendPullOutcomeRich({
        token,
        chatId,
        replyToMessageId: isGroup ? msg.message_id : undefined,
        count,
        label: count === 1 ? (firstWord === '/cardsdf' ? '🎴 /cardsdf' : '🎴 Открытие ×1') : undefined,
        nextNonce,
        pullOutcome,
      });
      return;
    }

    // /daily
    if (
      firstWord === '/daily' ||
      (!isSlashCmd &&
        (lowerText === 'дейли' || lowerText === 'ежедневка' || lowerText === 'ежедневный бонус'))
    ) {
      const outcome = await mutateStore((store) => {
        const user = hydrateUserWithTwentyOne(store, identity.telegramId, identity);
        const res = processDailyClaim(user, Date.now());
        if (res.ok) {
          store.users[identity.telegramId] = res.user;
          store.totalMessagesProcessed += 1;
        }
        return res;
      });
      await sendRichOrFallback(
        token,
        chatId,
        buildDailyRich(outcome),
        { replyToMessageId: isGroup ? msg.message_id : undefined }
      );
      return;
    }

    // /farm
    if (
      firstWord === '/farm' ||
      (!isSlashCmd && (lowerText.includes('собрать фарм') || lowerText === 'фарм'))
    ) {
      const outcome = await mutateStore((store) => {
        const user = hydrateUserWithTwentyOne(store, identity.telegramId, identity);
        const now = Date.now();
        const safeLastCmd =
          typeof user.lastFarmCommandAt === 'number' && Number.isFinite(user.lastFarmCommandAt) && user.lastFarmCommandAt > 0
            ? Math.min(user.lastFarmCommandAt, now)
            : 0;
        if (now - safeLastCmd < FARM_COOLDOWN_MS) {
          const waitSec = Math.max(0.1, (FARM_COOLDOWN_MS - (now - safeLastCmd)) / 1000).toFixed(1);
          return { cooldown: waitSec };
        }
        const allCards = getCatalogCards(store);
        const accrued = collectFarm(store, user, allCards, now);
        const nextUser: BotUserRecord = {
          ...accrued.updatedUser,
          lastActiveAt: now,
          lastFarmCommandAt: now,
          lastCommand: '/farm',
          commandCount: user.commandCount + 1,
        };
        store.users[identity.telegramId] = nextUser;
        store.totalMessagesProcessed += 1;
        return {
          user: nextUser,
          farmedCredits: accrued.farmedCredits,
          incomePerSecond: accrued.incomePerSecond,
        };
      });
      if ('cooldown' in outcome) {
        await sendRichOrFallback(
          token,
          chatId,
          buildNoticeRich({
            title: '⏳ Подожди секунду',
            body: `Не спамь фармом! Попробуй снова через ${outcome.cooldown} сек.`,
            buttons: [btn('🏠 Меню', { cb: 'nav:home' })],
          }),
          { replyToMessageId: isGroup ? msg.message_id : undefined }
        );
        return;
      }
      await sendRichOrFallback(
        token,
        chatId,
        buildFarmRich({
          user: outcome.user,
          farmedCredits: outcome.farmedCredits,
          incomePerSecond: outcome.incomePerSecond,
        }),
        { replyToMessageId: isGroup ? msg.message_id : undefined }
      );
      return;
    }

    // /cards
    if (
      firstWord === '/cards' ||
      firstWord === '/album' ||
      (!isSlashCmd &&
        (lowerText.includes('мои карты') || lowerText === 'карты' || lowerText === 'альбом'))
    ) {
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      await sendRichOrFallback(
        token,
        chatId,
        buildCardListRich({ user, allCards, page: 0 }),
        { replyToMessageId: isGroup ? msg.message_id : undefined }
      );
      return;
    }

    // /shop
    if (
      firstWord === '/shop' ||
      (!isSlashCmd && (lowerText.includes('магазин') || lowerText.includes('лавка')))
    ) {
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      await sendShopScreen(token, chatId, user, allCards, undefined, {
        replyToMessageId: isGroup ? msg.message_id : undefined,
        store: snapshot,
      });
      return;
    }

    // /market
    if (firstWord === '/market' || (!isSlashCmd && lowerText.includes('рынок'))) {
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      await sendRichOrFallback(
        token,
        chatId,
        buildMarketRich({
          user,
          allCards,
          listings: snapshot.marketListings,
          page: 0,
          publicAppUrl: getPublicAppUrl(),
        }),
        { replyToMessageId: isGroup ? msg.message_id : undefined }
      );
      return;
    }

    // /trade / /trades / трейд / трейды
    if (
      firstWord === '/trade' ||
      firstWord === '/trades' ||
      (!isSlashCmd && (lowerText === 'трейд' || lowerText === 'трейды'))
    ) {
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      const buckets = filterTradesForPlayer(snapshot.tradeOffers, `tg:${identity.telegramId}`);
      await sendRichOrFallback(
        token,
        chatId,
        buildTradesRich({
          user,
          allCards,
          incoming: buckets.incoming,
          outgoing: buckets.outgoing,
          publicAppUrl: getPublicAppUrl(),
        }),
        { replyToMessageId: isGroup ? msg.message_id : undefined }
      );
      return;
    }

    // /help
    if (firstWord === '/help' || (!isSlashCmd && lowerText.includes('помощь'))) {
      const snapshot = await readStore();
      const user = snapshot.users[identity.telegramId];
      await sendRichOrFallback(
        token,
        chatId,
        buildHelpRich({
          botUsername: botRuntime.botUsername,
          isAdmin: isBotAdminIdentity(identity, user),
          isGroup,
          publicAppUrl: getPublicAppUrl(),
        }),
        { replyToMessageId: isGroup ? msg.message_id : undefined }
      );
      return;
    }

    // /holders / /find / поиск карты у игроков
    const isHoldersCmd =
      firstWord === '/holders' ||
      firstWord === '/find' ||
      firstWord === '/findcard' ||
      firstWord === '/кто' ||
      (!isSlashCmd &&
        (lowerText.startsWith('поиск карты') ||
          lowerText.startsWith('найти карту') ||
          lowerText.startsWith('кто владеет')));
    if (isHoldersCmd) {
      const holdersQuery = text
        .replace(/^\/(?:holders|findcard|find|кто)(?:@[a-z0-9_]+)?\s*/i, '')
        .replace(/^(?:поиск карты|найти карту|кто владеет)\s*/i, '')
        .trim();
      const snapshot = await readStore();
      const allCards = getCatalogCards(snapshot);
      const groups = holdersQuery
        ? searchCardHolders({
            users: Object.values(snapshot.users),
            allCards,
            query: holdersQuery,
            limitCards: 5,
            limitHoldersPerCard: 20,
          })
        : [];
      await sendRichOrFallback(
        token,
        chatId,
        buildCardHoldersRich({ groups, query: holdersQuery }),
        { replyToMessageId: isGroup ? msg.message_id : undefined }
      );
      return;
    }

    // Remaining commands (/sell, /buy, /cancel, /promo, /bonus) via processBotTextMessage -> wrapped in RichMessage
    const reply = await mutateStore((store) => {
      const existing = store.users[identity.telegramId]
        ? hydrateUserWithTwentyOne(store, identity.telegramId, identity)
        : undefined;
      const allCards = getCatalogCards(store);
      const outcome = processBotTextMessage({
        existingUser: existing,
        identity,
        rawText: text,
        allCards,
        allUsers: Object.values(store.users),
        limitedMinted: store.limitedMinted,
        marketListings: store.marketListings,
        promoCodes: store.promoCodes,
        resetEpoch: store.resetEpoch,
        checkSecretUnlock: checkSecretAdminCode,
      });
      if (outcome.pullResult || outcome.farmedCredits) {
        const now = Date.now();
        const before = existing ?? createNewBotUser(identity, now, store.resetEpoch);
        if (outcome.pullResult) {
          outcome.user.dailyProgression = recordPull(store, before, outcome.pullResult, now);
        } else if (outcome.farmedCredits) {
          const daily = markGameVisit(store, before, now);
          daily.farmed += outcome.farmedCredits;
          outcome.user.dailyProgression = daily;
          recordEconomyDetail(store, { type: 'farm_claim', playerId: `tg:${identity.telegramId}`, credits: outcome.farmedCredits });
        }
      }
      store.users[identity.telegramId] = outcome.user;
      if (outcome.updatedLimitedMinted) store.limitedMinted = outcome.updatedLimitedMinted;
      if (outcome.updatedListings) store.marketListings = outcome.updatedListings;
      if (outcome.updatedPromoCodes) store.promoCodes = outcome.updatedPromoCodes;
      store.totalMessagesProcessed += 1;
      return outcome;
    });

    if (reply.photoCard) {
      const photo = await prepareCardPhotoForRich(reply.photoCard, true);
      await sendRichOrFallback(
        token,
        chatId,
        buildCardInspectRich({
          card: reply.photoCard,
          user: reply.user,
          photoMedia: photo.media,
        }),
        {
          replyToMessageId: isGroup ? msg.message_id : undefined,
          cardForPhoto: reply.photoCard,
          attachFile: photo.attachFile,
        }
      );
      if (reply.text && reply.text.includes('Промокод')) {
        await sendRichOrFallback(
          token,
          chatId,
          buildNoticeRich({
            title: '🎟 Промокод активирован!',
            body: reply.text,
            buttons: [btn('🏠 Меню', { cb: 'nav:home' })],
          }),
          { replyToMessageId: isGroup ? msg.message_id : undefined }
        );
      }
      return;
    }

    await sendRichOrFallback(
      token,
      chatId,
      buildNoticeRich({
        title: '🎮 DroneflamesBruh',
        body: reply.text,
        buttons: [
          btn('🏪 Рынок', { cb: 'nav:market:0' }),
          btn('🏠 Меню', { cb: 'nav:home' }),
        ],
      }),
      { replyToMessageId: isGroup ? msg.message_id : undefined }
    );
  });
}

async function handleGuestMessage(msg: TelegramApiMessage, token: string): Promise<void> {
  const actor = msg.guest_bot_caller_user ?? msg.from;
  return withEconomyReason(
    () => 'telegram:guest',
    () => processGuestMessage(msg, token),
    actor ? `tg:${actor.id}` : undefined
  );
}

async function processGuestMessage(msg: TelegramApiMessage, token: string): Promise<void> {
  const guestQueryId = typeof msg.guest_query_id === 'string' ? msg.guest_query_id.trim() : '';
  const caller = msg.guest_bot_caller_user ?? msg.from;
  if (!guestQueryId || !caller || caller.is_bot) return;
  if (!claimMessageKey(`guest:${guestQueryId}`)) return;

  const identity = toTelegramIdentity(caller);
  const rawText = (msg.text ?? '')
    .replace(new RegExp(`@${botRuntime.botUsername}\\b`, 'gi'), '')
    .trim();
  const lower = rawText.toLowerCase();

  let rich: InputRichMessage;

  if (!lower || lower === 'help' || lower === 'помощь' || lower === 'меню' || lower === 'menu') {
    rich = buildGuestWelcomeRich(botRuntime.botUsername, getPublicAppUrl());
  } else if (lower.startsWith('топ') || lower.startsWith('top') || lower.startsWith('рейтинг') || lower.startsWith('rating')) {
    const arg = lower.split(/\s+/).slice(1).join(' ');
    const metric = normalizeLeaderboardMetric(arg);
    const snapshot = await readStore();
    const allCards = getCatalogCards(snapshot);
    rich = buildLeaderboardRich({
      users: getMergedUsers(snapshot),
      allCards,
      metric,
      viewerTelegramId: identity.telegramId,
    });
  } else if (lower === 'профиль' || lower === 'profile' || lower === 'баланс' || lower === 'balance') {
    const snapshot = await readStore();
    const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
    const allCards = getCatalogCards(snapshot);
    const lb = buildLeaderboard(getMergedUsers(snapshot), allCards, 'rating', Math.max(Object.keys(snapshot.users).length, 10));
    const pos = lb.find((e) => e.telegramId === identity.telegramId)?.rank;
    rich = buildProfileRich({
      user,
      allCards,
      rankPos: pos,
      totalPlayers: lb.length,
      isInline: true,
      publicAppUrl: getPublicAppUrl(),
      resetEpoch: snapshot.resetEpoch,
    });
  } else if (lower === 'карты' || lower === 'cards' || lower === 'альбом') {
    const snapshot = await readStore();
    const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
    const allCards = getCatalogCards(snapshot);
    rich = buildCardListRich({ user, allCards, page: 0 });
  } else if (lower === 'рынок' || lower === 'market') {
    const snapshot = await readStore();
    const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
    const allCards = getCatalogCards(snapshot);
    rich = buildMarketRich({
      user,
      allCards,
      listings: snapshot.marketListings,
      page: 0,
      publicAppUrl: getPublicAppUrl(),
    });
  } else if (lower === 'фарм' || lower === 'farm') {
    const outcome = await mutateStore((store) => {
      const user = hydrateUserWithTwentyOne(store, identity.telegramId, identity);
      const allCards = getCatalogCards(store);
      const accrued = collectFarm(store, user, allCards, Date.now());
      const nextUser: BotUserRecord = { ...accrued.updatedUser, lastActiveAt: Date.now(), lastCommand: 'guest:farm' };
      store.users[identity.telegramId] = nextUser;
      store.totalMessagesProcessed += 1;
      return { user: nextUser, ...accrued };
    });
    rich = buildFarmRich({
      user: outcome.user,
      farmedCredits: outcome.farmedCredits,
      incomePerSecond: outcome.incomePerSecond,
    });
  } else if (
    lower === 'открыть' ||
    lower === 'крутить' ||
    lower === 'pull' ||
    lower === '/cardsdf' ||
    lower === 'cardsdf'
  ) {
    const pullOutcome = await mutateStore((store) => executeUserPull(store, identity, 1));
    if (!pullOutcome.ok) {
      rich = buildNoticeRich({
        title: pullOutcome.title,
        body: pullOutcome.body,
        buttons: [btn('💰 Фарм', { cb: 'act:farm' }), btn('👤 Профиль', { cb: 'nav:profile' })],
      });
    } else {
      const card = pullOutcome.result.items[0].card;
      const photoMedia = await ensureCardPhotoFileId(token, card);
      rich = buildSinglePullRich({
        user: pullOutcome.user,
        allCards: pullOutcome.allCards,
        result: pullOutcome.result,
        creditsBefore: pullOutcome.creditsBefore,
        photoMedia,
        label: '🎴 Гостевой дроп',
        nextNonce: makePullNonce(),
      });
    }
  } else if (
    lower.startsWith('кто ') ||
    lower.startsWith('holders ') ||
    lower.startsWith('найти ') ||
    lower.startsWith('поиск ')
  ) {
    const queryClean = rawText
      .replace(/^(?:кто(?:\s+владеет)?|holders|найти(?:\s+карту)?|поиск(?:\s+карты)?)\s+/i, '')
      .trim();
    const snapshot = await readStore();
    const allCards = getCatalogCards(snapshot);
    const groups = searchCardHolders({
      users: Object.values(snapshot.users),
      allCards,
      query: queryClean,
      limitCards: 4,
      limitHoldersPerCard: 15,
    });
    rich = buildCardHoldersRich({ groups, query: queryClean });
  } else {
    // Card search by name or query
    const queryClean = lower.replace(/^(?:карта|card)\s+/i, '').trim();
    const snapshot = await readStore();
    const allCards = getCatalogCards(snapshot);
    const match =
      allCards.find((c) => c.name.trim().toLowerCase() === queryClean) ??
      allCards.find((c) => c.name.toLowerCase().includes(queryClean));
    if (match) {
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const photoMedia = await ensureCardPhotoFileId(token, match);
      rich = buildCardInspectRich({
        card: match,
        user,
        limitedMinted: snapshot.limitedMinted,
        photoMedia,
        isInline: true,
      });
    } else {
      rich = buildGuestWelcomeRich(botRuntime.botUsername, getPublicAppUrl());
    }
  }

  try {
    await callTelegramApi(token, 'answerGuestQuery', {
      guest_query_id: guestQueryId,
      result: {
        type: 'article',
        id: `guest-${Date.now().toString(36)}`,
        title: 'DroneflamesBruh',
        input_message_content: {
          rich_message: rich,
        },
      },
    });
  } catch (err) {
    // Fallback to plain text guest reply if RichMessage fails
    console.warn('[answerGuestQuery] Rich failed, falling back:', err instanceof Error ? err.message : err);
    await callTelegramApi(token, 'answerGuestQuery', {
      guest_query_id: guestQueryId,
      result: {
        type: 'article',
        id: `guest-fb-${Date.now().toString(36)}`,
        title: 'DroneflamesBruh',
        input_message_content: {
          message_text: formatPlainFallback(rich),
        },
      },
    }).catch(() => undefined);
  }
}

async function handleInlineQuery(iq: TelegramApiInlineQuery, token: string): Promise<void> {
  if (!iq.id || iq.from.is_bot) return;
  const identity = toTelegramIdentity(iq.from);
  const rawQuery = (iq.query ?? '').trim();
  const q = rawQuery.toLowerCase();

  const snapshot = await readStore();
  const allCards = getCatalogCards(snapshot);
  const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
  const mergedUsers = getMergedUsers(snapshot);
  const publicAppUrl = getPublicAppUrl();
  const thumbFallback = publicAppUrl ? `${publicAppUrl}/assets/df/icon.png` : undefined;

  const lbRating = buildLeaderboard(mergedUsers, allCards, 'rating', Math.max(mergedUsers.length, 10));
  const myRatingPos = lbRating.find((e) => e.telegramId === identity.telegramId)?.rank;
  const profileRich = buildProfileRich({
    user,
    allCards,
    rankPos: myRatingPos,
    totalPlayers: lbRating.length,
    isInline: true,
    publicAppUrl,
    resetEpoch: snapshot.resetEpoch,
  });

  const results: Array<Record<string, unknown>> = [];

  const profileResult = {
    type: 'article',
    id: `profile-${identity.telegramId}`,
    title: `👤 Мой профиль (${fmtCredits(user.credits)})`,
    description: `⚡ ${fmtIncome(calculateTotalIncomePerSecond(allCards, user.ownedCounts))} · ♠ ${Math.floor(user.rating ?? INITIAL_RATING)} RP · 🃏 ${allCards.filter((c) => (user.ownedCounts[c.id] ?? 0) > 0).length}/${allCards.length}`,
    ...(thumbFallback ? { thumbnail_url: thumbFallback } : {}),
    input_message_content: {
      rich_message: profileRich,
    },
  };

  const openerResult = {
    type: 'article',
    id: 'action-pull-card',
    title: `🎴 Открыть карту (${PULL_COST_SINGLE} кр.)`,
    description: 'Отправить кнопку быстрого открытия карты прямо в чат',
    ...(thumbFallback ? { thumbnail_url: thumbFallback } : {}),
    input_message_content: {
      rich_message: buildNoticeRich({
        title: '🎴 DroneflamesBruh · Быстрое открытие',
        body: 'Жми кнопку ниже, чтобы выбить случайную карту (списывается у того, кто нажал)!',
        buttons: [
          btn(`🎴 Открыть ×1 (${PULL_COST_SINGLE})`, { cb: 'act:pull1', style: 'success' }),
          btn(`📦 ×5 (${PULL_COST_FIVE})`, { cb: 'act:pull5', style: 'primary' }),
          btn(`⚡ ×25 (${PULL_COST_TWENTYFIVE})`, { cb: 'act:pull25', style: 'primary' }),
        ],
      }),
    },
  };

  const makeTopResult = (metric: LeaderboardMetric, title: string, desc: string) => ({
    type: 'article',
    id: `top-${metric}`,
    title,
    description: desc,
    ...(thumbFallback ? { thumbnail_url: thumbFallback } : {}),
    input_message_content: {
      rich_message: buildLeaderboardRich({
        users: mergedUsers,
        allCards,
        metric,
        viewerTelegramId: identity.telegramId,
      }),
    },
  });

  const marketResult = {
    type: 'article',
    id: 'market-active',
    title: `🏪 Рынок карт (${snapshot.marketListings.filter((l) => l.status === 'active').length} лотов)`,
    description: 'Активные предложения редких карт 4★–5★',
    ...(thumbFallback ? { thumbnail_url: thumbFallback } : {}),
    input_message_content: {
      rich_message: buildMarketRich({
        user,
        allCards,
        listings: snapshot.marketListings,
        page: 0,
        publicAppUrl,
      }),
    },
  };

  const isTopQuery = /^(?:топ|top|рейтинг|rating|лидер|доход|карты)/i.test(q);
  const isMarketQuery = /^(?:рынок|market|лот)/i.test(q);
  const isProfileQuery = /^(?:профиль|profile|баланс|balance|мой|me|stat)/i.test(q);

  if (isTopQuery) {
    const metric = normalizeLeaderboardMetric(q.replace(/^(?:топ|top)\s*/i, ''));
    results.push(
      makeTopResult(metric, `🏆 Таблица лидеров (${metric === 'rating' ? '21 RP' : metric === 'income' ? 'доход' : metric === 'cards' ? 'карты' : 'деньги'})`, 'Актуальный топ игроков с кнопками переключения'),
      makeTopResult('rating', '♠ Топ рейтинга 21', 'Лучшие игроки в 21 на картах'),
      makeTopResult('credits', '💰 Топ по деньгам', 'Самые богатые игроки')
    );
  } else if (isMarketQuery) {
    results.push(marketResult, profileResult);
  } else if (isProfileQuery) {
    results.push(profileResult, openerResult, makeTopResult('rating', '🏆 Топ рейтинга 21', 'Сравнить свой RP с лидерами'));
  } else if (!q) {
    results.push(
      profileResult,
      openerResult,
      makeTopResult('rating', '🏆 Топ рейтинга 21', 'Лучшие игроки в 21 на картах'),
      makeTopResult('credits', '💰 Топ по кредитам', 'Лидеры по балансу'),
      marketResult
    );
  }

  // Card results (filtered by name / class / collection / stars)
  const starMatch = /^([1-7])\s*★?$/.exec(q);
  const matchingCards = allCards.filter((c) => {
    if (!q || isTopQuery || isMarketQuery || isProfileQuery) return true;
    if (starMatch) return c.stars === Number(starMatch[1]);
    return (
      c.name.toLowerCase().includes(q) ||
      c.collection.toLowerCase().includes(q) ||
      c.cardClass.toLowerCase().includes(q) ||
      (c.ability ?? '').toLowerCase().includes(q)
    );
  });

  // Sort user's owned cards & higher rarity first
  const sortedCards = [...matchingCards].sort((a, b) => {
    const aOwned = (user.ownedCounts[a.id] ?? 0) > 0 ? 1 : 0;
    const bOwned = (user.ownedCounts[b.id] ?? 0) > 0 ? 1 : 0;
    if (bOwned !== aOwned) return bOwned - aOwned;
    return b.stars - a.stars;
  });

  for (const card of sortedCards.slice(0, Math.max(0, 20 - results.length))) {
    const cachedFileId = cardPhotoFileIdCache.get(card.id);
    const ownedQty = user.ownedCounts[card.id] ?? 0;
    const caption =
      `🃏 ${card.name} (${starsStr(card.stars)})\n` +
      `⚔️ ${card.damage} | 🛡️ ${card.defense} | 📦 ${card.collection}\n` +
      `⚡ +${calculateTotalIncomePerSecond([card], { [card.id]: 1 })} кр./с` +
      (card.ability ? `\n✨ ${card.ability}` : '') +
      (ownedQty > 0 ? `\n🎒 У меня: ${ownedQty} шт.` : '');

    if (cachedFileId) {
      results.push({
        type: 'photo',
        id: `card-${card.id}`,
        photo_file_id: cachedFileId,
        title: `${starsStr(card.stars)} ${card.name}`,
        description: `${card.collection}${ownedQty > 0 ? ` · есть ×${ownedQty}` : ''}`,
        caption: caption.slice(0, 1024),
        reply_markup: {
          inline_keyboard: [[{ text: '🎴 Открыть карту', callback_data: 'act:pull1' }]],
        },
      });
    } else {
      const cardPhotoUrl = publicAppUrl
        ? `${publicAppUrl}${cardPhotoPath(card.id)}`
        : null;
      if (cardPhotoUrl) {
        results.push({
          type: 'photo',
          id: `card-${card.id}`,
          photo_url: cardPhotoUrl,
          thumbnail_url: cardPhotoUrl,
          title: `${starsStr(card.stars)} ${card.name}`,
          description: `${card.collection}${ownedQty > 0 ? ` · есть ×${ownedQty}` : ''}`,
          caption: caption.slice(0, 1024),
          reply_markup: {
            inline_keyboard: [[{ text: '🎴 Открыть карту', callback_data: 'act:pull1' }]],
          },
        });
      } else {
        results.push({
          type: 'article',
          id: `card-${card.id}`,
          title: `${starsStr(card.stars)} ${card.name}`,
          description: `${card.collection}${ownedQty > 0 ? ` · есть ×${ownedQty}` : ''}`,
          ...(thumbFallback ? { thumbnail_url: thumbFallback } : {}),
          input_message_content: {
            rich_message: buildCardInspectRich({
              card,
              user,
              limitedMinted: snapshot.limitedMinted,
              isInline: true,
            }),
          },
        });
      }
    }
  }

  const payload: Record<string, unknown> = {
    inline_query_id: iq.id,
    results: results.slice(0, 25),
    cache_time: 5,
    is_personal: true,
  };
  if (publicAppUrl) {
    payload.button = {
      text: '🎮 Открыть DroneflamesBruh',
      web_app: { url: publicAppUrl },
    };
  }

  await callTelegramApi(token, 'answerInlineQuery', payload).catch((err) => {
    console.warn('[answerInlineQuery] failed:', err instanceof Error ? err.message : err);
  });
}

async function sendTelegramCardPhoto(
  token: string,
  chatId: number,
  card: CardDefinition,
  caption: string,
  replyMarkup?: Record<string, unknown>,
  replyToMessageId?: number
): Promise<void> {
  const sendTextFallback = () =>
    callTelegramApi(token, 'sendMessage', {
      chat_id: chatId,
      text: caption,
      ...(replyToMessageId ? { reply_to_message_id: replyToMessageId } : {}),
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });

  // Fast path: reuse cached Telegram file_id (~80ms instead of re-uploading image bytes)
  const cachedFileId = cardPhotoFileIdCache.get(card.id);
  if (cachedFileId) {
    try {
      await callTelegramApi(token, 'sendPhoto', {
        chat_id: chatId,
        photo: cachedFileId,
        caption,
        ...(replyToMessageId ? { reply_to_message_id: replyToMessageId } : {}),
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      });
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      // Only evict and re-upload on explicit Telegram rejection (not ambiguous network timeout)
      if (/wrong file|invalid file|file reference|bad request|400/i.test(msg)) {
        cardPhotoFileIdCache.delete(card.id);
      } else {
        return;
      }
    }
  }

  const image = await resolveRenderedCard(card);
  if (!image) {
    await sendTextFallback();
    return;
  }

  let explicitTelegramReject = false;
  try {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('caption', caption);
    if (replyToMessageId) {
      form.append('reply_to_message_id', String(replyToMessageId));
    }
    if (replyMarkup) {
      form.append('reply_markup', JSON.stringify(replyMarkup));
    }
    const bytes = new Uint8Array(image.buffer);
    form.append('photo', new Blob([bytes], { type: image.mime }), image.filename);

    const response = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: 'POST',
      body: form,
    });
    const data = (await response.json()) as {
      ok: boolean;
      description?: string;
      result?: { photo?: Array<{ file_id?: string }> };
    };
    if (!response.ok || !data.ok) {
      explicitTelegramReject = response.status >= 400 && response.status < 500;
      throw new Error(data.description || `Telegram sendPhoto HTTP ${response.status}`);
    }
    const photos = data.result?.photo;
    const bestFileId = Array.isArray(photos) ? photos[photos.length - 1]?.file_id : undefined;
    if (bestFileId) {
      cardPhotoFileIdCache.set(card.id, bestFileId);
    }
  } catch {
    // Only fall back to sendMessage when Telegram explicitly rejected the upload before delivering
    if (explicitTelegramReject) {
      await sendTextFallback();
    }
  }
}

async function handleMyChatMemberUpdate(
  update: TelegramApiChatMemberUpdated,
  token: string
): Promise<void> {
  const isGroup = update.chat.type === 'group' || update.chat.type === 'supergroup';
  if (!isGroup) return;
  const oldStatus = update.old_chat_member?.status ?? '';
  const newStatus = update.new_chat_member?.status ?? '';
  const joined =
    (oldStatus === 'left' || oldStatus === 'kicked' || oldStatus === '') &&
    (newStatus === 'member' || newStatus === 'administrator');
  if (!joined) return;
  await sendGroupWelcomeIfNeeded(token, update.chat.id);
}

async function handleIncomingCallbackQuery(cb: TelegramApiCallbackQuery, token: string): Promise<void> {
  const category = cb.data?.split(':', 1)[0];
  const reason = category && ['nav', 'act', 'market', 'shop', 'quest', 'adm', 'top', 'inspect', 'trd'].includes(category)
    ? category : 'other';
  return withEconomyReason(
    () => `telegram:callback:${reason}`,
    () => processIncomingCallbackQuery(cb, token),
    `tg:${cb.from.id}`
  );
}

async function processIncomingCallbackQuery(
  cb: TelegramApiCallbackQuery,
  token: string
): Promise<void> {
  const data = typeof cb.data === 'string' ? cb.data.trim() : '';
  const chatId = cb.message?.chat.id;
  const messageId = cb.message?.message_id;
  const inlineMessageId = typeof cb.inline_message_id === 'string' ? cb.inline_message_id.trim() : '';
  const isGroup = cb.message?.chat.type === 'group' || cb.message?.chat.type === 'supergroup';
  const isPrivate = cb.message?.chat.type === 'private';

  const ack = async (text?: string, showAlert = false) => {
    try {
      await callTelegramApi(token, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        ...(text ? { text: text.slice(0, 190), show_alert: showAlert } : {}),
      });
    } catch {
      // Ignore expired callback query ack errors
    }
  };

  if (cb.from.is_bot || (!chatId && !inlineMessageId)) {
    await ack();
    return;
  }
  if (!claimMessageKey(`cb:${cb.id}`)) {
    await ack();
    return;
  }

  const identity = toTelegramIdentity(cb.from);
  const render = async (
    rich: InputRichMessage,
    opts?: {
      preferEdit?: boolean;
      cardForPhoto?: CardDefinition;
      attachFile?: { buffer: Buffer; mime: string; filename: string };
    }
  ) => {
    if (inlineMessageId && !chatId) {
      await editInlineRichOrFallback(token, inlineMessageId, rich);
      return;
    }
    if (!chatId) return;
    await sendRichOrFallback(token, chatId, rich, {
      editMessageId: opts?.preferEdit && typeof messageId === 'number' ? messageId : undefined,
      cardForPhoto: opts?.cardForPhoto,
      attachFile: opts?.attachFile,
    });
  };

  await enqueueUserAction(identity.telegramId, async () => {
    if (isPrivate && data === 'nav:suggest') {
      await ack();
      await startSuggestion(token, chatId!, identity, false, messageId);
      return;
    }
    if (isPrivate && data === 'suggest:abort') {
      drafts.delete(identity.telegramId);
      await ack('Подача отменена');
      await render(buildNoticeRich({
        title: '✖️ Подача отменена',
        body: 'Черновик удалён. Кредиты не списывались.',
        buttons: [btn('🎨 Предложить карту', { cb: 'nav:suggest', style: 'primary' }), btn('🏠 Меню', { cb: 'nav:home' })],
      }), { preferEdit: true });
      return;
    }
    if (isPrivate && /^suggest:(send|cancel|rename):[a-f0-9]{12}$/.test(data)) {
      const [, action, id] = data.split(':');
      const draft = getDraft(identity.telegramId);
      if (!draft?.entry || !draft.art || draft.entry.id !== id) {
        await ack('Черновик истёк. Начни заново через /suggestcard.', true);
        return;
      }
      if (action === 'cancel') {
        drafts.delete(identity.telegramId);
        await ack('Черновик отменён');
        await render(buildNoticeRich({
          title: '✖️ Черновик отменён',
          body: 'Заявка не отправлена, кредиты не списывались.',
          buttons: [btn('🎨 Предложить карту', { cb: 'nav:suggest', style: 'primary' }), btn('🏠 Меню', { cb: 'nav:home' })],
        }), { preferEdit: true });
        return;
      }
      if (action === 'rename') {
        drafts.set(identity.telegramId, { ...draft, stage: 'renaming', expiresAt: Date.now() + DRAFT_TTL });
        await ack();
        await render(buildSuggestionAskNameRich({ renaming: true, currentName: draft.entry.card.name }), { preferEdit: true });
        return;
      }
      const entry = draft.entry;
      const filename = path.join(SUGGESTION_ART_DIR, `${id}.jpg`);
      let isAdminUser = false;
      try {
        await fsPromises.mkdir(SUGGESTION_ART_DIR, { recursive: true, mode: 0o700 });
        await fsPromises.writeFile(filename, draft.art, { mode: 0o600 });
        const result = await mutateStore((store) => {
          const adminNow = isBotAdminIdentity(identity, store.users[identity.telegramId]);
          if (entry.origin === 'admin' && !adminNow) return { error: 'Доступ запрещён.', isAdminUser: false };
          return { error: submitSuggestion(store, entry, Date.now()), isAdminUser: adminNow };
        });
        isAdminUser = result.isAdminUser;
        if (result.error) {
          if (!(await readStore()).cardSuggestions?.[id]) await fsPromises.unlink(filename).catch(() => undefined);
          await ack(result.error, true);
          return;
        }
        drafts.delete(identity.telegramId);
      } catch {
        await ack('Не удалось сохранить заявку. Проверь баланс и статус перед повтором.', true);
        return;
      }
      await ack(entry.origin === 'admin' ? 'Черновик сохранён' : 'Карта отправлена на рассмотрение');
      if (entry.origin === 'admin') {
        await openSuggestionReview(token, chatId!, id, identity.telegramId, messageId);
        return;
      }
      await render(buildSuggestionSubmittedRich({ entry, isAdmin: isAdminUser }), { preferEdit: true });
      return;
    }
    if (isPrivate && (data === 'nav:quests' || data.startsWith('quest:claim:'))) {
      const [, , id, day] = data.split(':');
      const result = await mutateStore((store) => {
        const now = Date.now();
        const user = hydrateUserWithTwentyOne(store, identity.telegramId, identity);
        const reward = data === 'nav:quests' ? undefined : claimQuest(store, user, id, Number(day), now);
        const board = progressionView(store, user, now);
        store.users[identity.telegramId] = user;
        return { reward, board };
      });
      await ack(result.reward === null ? 'Награда пока недоступна' : result.reward ? `+${result.reward} кр.` : undefined);
      await render(buildQuestNotice(result.board), { preferEdit: true });
      return;
    }
    if (/^(nav|act|top|market|shop|quest|trd):/.test(data)) {
      await checkInExistingTelegramPlayer(identity);
    }
    // 1. Navigation screens (home, profile, cards, market, shop, help, sell_help)
    if (data === 'nav:home') {
      await ack();
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      await render(
        buildHomeMenuRich({
          user,
          allCards,
          isAdmin: isPrivate && isBotAdminIdentity(identity, user),
          isGroup,
          isInline: Boolean(inlineMessageId && !chatId),
          publicAppUrl: getPublicAppUrl(),
          resetEpoch: snapshot.resetEpoch,
        }),
        { preferEdit: true }
      );
      return;
    }

    if (data === 'nav:profile') {
      await ack();
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      const merged = getMergedUsers(snapshot);
      const lb = buildLeaderboard(merged, allCards, 'rating', Math.max(merged.length, 10));
      const pos = lb.find((e) => e.telegramId === identity.telegramId)?.rank;
      await render(
        buildProfileRich({
          user,
          allCards,
          rankPos: pos,
          totalPlayers: lb.length,
          isInline: Boolean(inlineMessageId && !chatId),
          publicAppUrl: getPublicAppUrl(),
          resetEpoch: snapshot.resetEpoch,
        }),
        { preferEdit: true }
      );
      return;
    }

    if (data.startsWith('nav:cards:')) {
      await ack();
      const page = Number(data.slice('nav:cards:'.length)) || 0;
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      await render(buildCardListRich({ user, allCards, page }), { preferEdit: true });
      return;
    }

    if (data === 'nav:shop') {
      await ack();
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      const shopOffers = getEffectiveShopOffers(snapshot, allCards);
      const shopPurchaseLimit = getStoreShopPurchaseLimit(snapshot);
      const shopResetEpoch = getStoreShopResetEpoch(snapshot);
      const shopPurchasesUsed = getPlayerShopPurchasesUsed(
        snapshot,
        `tg:${identity.telegramId}`,
        user
      );
      if (!chatId) {
        const selected = getShopSelectedCard(allCards, shopOffers);
        await render(
          buildShopRich({
            user,
            epikCard: selected,
            allCards,
            selectedCardId: selected?.id,
            shopOffers,
            shopPurchaseLimit,
            shopResetEpoch,
            shopPurchasesUsed,
          }),
          { preferEdit: true }
        );
        return;
      }
      await sendShopScreen(token, chatId, user, allCards, undefined, {
        preferEdit: false,
        store: snapshot,
      });
      return;
    }

    if (data.startsWith('shop_view:')) {
      const cardId = data.slice('shop_view:'.length).trim();
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      const shopOffers = getEffectiveShopOffers(snapshot, allCards);
      const shopPurchaseLimit = getStoreShopPurchaseLimit(snapshot);
      const shopResetEpoch = getStoreShopResetEpoch(snapshot);
      const shopPurchasesUsed = getPlayerShopPurchasesUsed(
        snapshot,
        `tg:${identity.telegramId}`,
        user
      );
      const selected = getShopSelectedCard(allCards, shopOffers, cardId);
      await ack(selected ? `Выбрано: ${selected.name}` : undefined);
      if (!chatId) {
        await render(
          buildShopRich({
            user,
            epikCard: selected,
            allCards,
            selectedCardId: selected?.id,
            shopOffers,
            shopPurchaseLimit,
            shopResetEpoch,
            shopPurchasesUsed,
          }),
          { preferEdit: true }
        );
        return;
      }
      await sendShopScreen(token, chatId, user, allCards, cardId, {
        preferEdit: true,
        editMessageId: typeof messageId === 'number' ? messageId : undefined,
        store: snapshot,
      });
      return;
    }

    if (data.startsWith('nav:market:')) {
      await ack();
      const page = Number(data.slice('nav:market:'.length)) || 0;
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      await render(
        buildMarketRich({
          user,
          allCards,
          listings: snapshot.marketListings,
          page,
          publicAppUrl: getPublicAppUrl(),
        }),
        { preferEdit: true }
      );
      return;
    }

    if (data === 'nav:sell_help') {
      await ack();
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      const eligible = allCards.filter((c) => c.stars >= 4 && (user.ownedCounts[c.id] ?? 0) > 0);
      const body =
        eligible.length === 0
          ? 'На рынке можно продавать только карты от 4★. У тебя пока нет таких карт.'
          : `Твои карты 4★+:\n${eligible.map((c) => `• ${c.name} (${starsStr(c.stars)}) ×${user.ownedCounts[c.id] ?? 0}`).join('\n')}\n\nЧтобы выставить, напиши:\n/sell <название> <цена>\nНапример: /sell ${eligible[0].name} 5000`;
      await render(
        buildNoticeRich({
          title: '🏷 Продажа карт 4★+',
          body,
          buttons: [btn('🏪 К рынку', { cb: 'nav:market:0' }), btn('🏠 Меню', { cb: 'nav:home' })],
        }),
        { preferEdit: true }
      );
      return;
    }

    if (data === 'nav:help') {
      await ack();
      const snapshot = await readStore();
      const user = snapshot.users[identity.telegramId];
      await render(
        buildHelpRich({
          botUsername: botRuntime.botUsername,
          isAdmin: isPrivate && isBotAdminIdentity(identity, user),
          isGroup,
          publicAppUrl: getPublicAppUrl(),
        }),
        { preferEdit: true }
      );
      return;
    }

    // 2. Gameplay actions (pull1, pull5, pull25 with nonce protection, farm, bonus)
    if (
      data.startsWith('act:pull1') ||
      data.startsWith('act:pull5') ||
      data.startsWith('act:pull25')
    ) {
      const parts = data.split(':');
      const count: 1 | 5 | 25 = parts[1] === 'pull25' ? 25 : parts[1] === 'pull5' ? 5 : 1;
      const nonce = parts[2];
      if (nonce && !claimPullNonce(`${identity.telegramId}:${nonce}`)) {
        await ack('Это открытие уже выполнено!', true);
        return;
      }
      const pullOutcome = await mutateStore((store) => executeUserPull(store, identity, count));
      if (!pullOutcome.ok) {
        await ack(pullOutcome.waitSec ? `Подожди ${pullOutcome.waitSec} сек.` : 'Недостаточно кредитов', true);
        await render(
          buildNoticeRich({
            title: pullOutcome.title,
            body: pullOutcome.body,
            buttons: [btn('💰 Фарм', { cb: 'act:farm', style: 'success' }), btn('🏠 Меню', { cb: 'nav:home' })],
          }),
          { preferEdit: false }
        );
        return;
      }
      await ack(
        count === 25
          ? 'Открыто 25 карт!'
          : count === 5
          ? 'Открыто 5 карт!'
          : `Выпала карта: ${pullOutcome.result.items[0].card.name}`
      );
      const nextNonce = makePullNonce();
      await sendPullOutcomeRich({
        token,
        chatId,
        inlineMessageId,
        editMessageId: typeof messageId === 'number' ? messageId : undefined,
        preferEdit: Boolean(inlineMessageId && !chatId),
        count,
        nextNonce,
        pullOutcome,
      });
      return;
    }

    if (data === 'act:farm') {
      const outcome = await mutateStore((store) => {
        const user = hydrateUserWithTwentyOne(store, identity.telegramId, identity);
        const now = Date.now();
        const safeLastCmd =
          typeof user.lastFarmCommandAt === 'number' && Number.isFinite(user.lastFarmCommandAt) && user.lastFarmCommandAt > 0
            ? Math.min(user.lastFarmCommandAt, now)
            : 0;
        if (now - safeLastCmd < FARM_COOLDOWN_MS) {
          return { cooldown: Math.max(0.1, (FARM_COOLDOWN_MS - (now - safeLastCmd)) / 1000).toFixed(1) };
        }
        const allCards = getCatalogCards(store);
        const accrued = collectFarm(store, user, allCards, now);
        const nextUser: BotUserRecord = {
          ...accrued.updatedUser,
          lastActiveAt: now,
          lastFarmCommandAt: now,
          lastCommand: '/farm',
          commandCount: user.commandCount + 1,
        };
        store.users[identity.telegramId] = nextUser;
        store.totalMessagesProcessed += 1;
        return { user: nextUser, ...accrued };
      });
      if ('cooldown' in outcome) {
        await ack(`Подожди ${outcome.cooldown} сек.`, true);
        return;
      }
      await ack(outcome.farmedCredits > 0 ? `+${outcome.farmedCredits} кр. собрано!` : 'Фарм ещё копится');
      await render(
        buildFarmRich({
          user: outcome.user,
          farmedCredits: outcome.farmedCredits,
          incomePerSecond: outcome.incomePerSecond,
        }),
        { preferEdit: true }
      );
      return;
    }

    if (data === 'act:daily') {
      const outcome = await mutateStore((store) => {
        const user = hydrateUserWithTwentyOne(store, identity.telegramId, identity);
        const res = processDailyClaim(user, Date.now());
        if (res.ok) {
          store.users[identity.telegramId] = res.user;
          store.totalMessagesProcessed += 1;
        }
        return res;
      });
      await ack(
        outcome.ok ? `+${outcome.reward} кр. (день ${outcome.streak})!` : 'Сегодня уже получено!',
        !outcome.ok
      );
      await render(buildDailyRich(outcome), { preferEdit: true });
      return;
    }

    if (data === 'act:bonus') {
      const outcome = await mutateStore((store) => {
        const user = hydrateUserWithTwentyOne(store, identity.telegramId, identity);
        if (user.bonusClaimed) return { already: true as const, user };
        const nextUser: BotUserRecord = {
          ...user,
          credits: user.credits + 500,
          bonusClaimed: true,
          lastActiveAt: Date.now(),
          lastCommand: '/bonus',
        };
        store.users[identity.telegramId] = nextUser;
        return { already: false as const, user: nextUser };
      });
      await ack(outcome.already ? 'Бонус уже получен!' : '+500 кр. начислено!', outcome.already);
      await render(
        buildNoticeRich({
          title: outcome.already ? '🎁 Бонус уже получен' : '🎉 Бонус +500 кр. начислен!',
          body: `Твой баланс: ${fmtCredits(outcome.user.credits)} · ${fmtStars(outcome.user.starsCurrency ?? 0)}`,
          buttons: [
            btn(`🎴 Открыть ×1 (${PULL_COST_SINGLE})`, { cb: 'act:pull1', style: 'success' }),
            btn('🏠 Меню', { cb: 'nav:home' }),
          ],
        }),
        { preferEdit: true }
      );
      return;
    }

    // 3. Leaderboard tabs
    if (data.startsWith('top:')) {
      await ack();
      const metric = normalizeLeaderboardMetric(data.slice('top:'.length));
      const snapshot = await readStore();
      const allCards = getCatalogCards(snapshot);
      await render(
        buildLeaderboardRich({
          users: getMergedUsers(snapshot),
          allCards,
          metric,
          viewerTelegramId: identity.telegramId,
        }),
        { preferEdit: true }
      );
      return;
    }

    // 4. Card inspect
    if (data.startsWith('inspect:')) {
      await ack();
      const cardId = data.slice('inspect:'.length).trim();
      const store = await readStore();
      const allCards = getCatalogCards(store);
      const card = allCards.find((c) => c.id === cardId);
      if (!card) {
        await render(buildNoticeRich({ title: '❌ Карта не найдена', body: 'Карта была удалена.' }));
        return;
      }
      const user = store.users[identity.telegramId]
        ? hydrateUserWithTwentyOne(store, identity.telegramId, identity)
        : undefined;
      const photo = await prepareCardPhotoForRich(card, Boolean(chatId));
      await render(
        buildCardInspectRich({
          card,
          user,
          limitedMinted: store.limitedMinted,
          photoMedia: photo.media,
          isInline: Boolean(inlineMessageId && !chatId),
        }),
        {
          preferEdit: Boolean(inlineMessageId && !chatId),
          cardForPhoto: card,
          attachFile: photo.attachFile,
        }
      );
      return;
    }

    // 4b. Card holders lookup from card inspect
    if (data.startsWith('holders:')) {
      await ack();
      const cardId = data.slice('holders:'.length).trim();
      const store = await readStore();
      const allCards = getCatalogCards(store);
      const card = allCards.find((c) => c.id === cardId);
      if (!card) {
        await render(buildNoticeRich({ title: '❌ Карта не найдена', body: 'Карта была удалена.' }));
        return;
      }
      const groups = searchCardHolders({
        users: Object.values(store.users),
        allCards,
        cardId: card.id,
        limitCards: 1,
        limitHoldersPerCard: 30,
      });
      await render(
        buildCardHoldersRich({
          groups,
          query: card.name,
          backCardId: card.id,
        }),
        { preferEdit: true }
      );
      return;
    }

    // 5. Shop purchases (supports legacy 'shop_buy:stars|credits' and 'shop_buy:<cardId>:stars|credits')
    if (data.startsWith('shop_buy:')) {
      const parts = data.split(':');
      const cardId = parts.length >= 3 ? parts[1] : SHOP_EPIK_CARD_ID;
      const currency: 'stars' | 'credits' =
        (parts.length >= 3 ? parts[2] : parts[1]) === 'stars' ? 'stars' : 'credits';
      const purchase = await mutateStore((store) => {
        const existing = store.users[identity.telegramId]
          ? hydrateUserWithTwentyOne(store, identity.telegramId, identity)
          : undefined;
        const allCards = getCatalogCards(store);
        const shopOffers = getEffectiveShopOffers(store, allCards);
        const shopPurchaseLimit = getStoreShopPurchaseLimit(store);
        const shopResetEpoch = getStoreShopResetEpoch(store);
        const usedFromStore = getPlayerShopPurchasesUsed(
          store,
          `tg:${identity.telegramId}`,
          existing
        );
        const preparedUser = existing
          ? {
              ...existing,
              shopPurchasesCount: usedFromStore,
              shopResetEpoch,
            }
          : undefined;
        const outcome = processBotShopPurchase({
          existingUser: preparedUser,
          identity,
          currency,
          cardId,
          allCards,
          resetEpoch: store.resetEpoch,
          shopOffers,
          shopPurchaseLimit,
          shopResetEpoch,
          limitedMinted: store.limitedMinted,
        });
        store.users[identity.telegramId] = outcome.user;
        if (outcome.ok) {
          if (!store.shopPurchases) store.shopPurchases = {};
          store.shopPurchases[`tg:${identity.telegramId}`] = {
            epoch: shopResetEpoch,
            count: outcome.shopPurchasesUsed,
          };
          if (typeof outcome.serialNumber === 'number' && outcome.card) {
            store.limitedMinted[outcome.card.id] = outcome.serialNumber;
          }
        }
        return outcome;
      });
      await ack(
        purchase.ok
          ? 'Покупка успешна!'
          : purchase.shopPurchasesUsed >= purchase.shopPurchaseLimit
          ? 'Лимит покупок исчерпан!'
          : 'Не удалось купить',
        !purchase.ok
      );
      await render(
        buildNoticeRich({
          title: purchase.ok ? '🛍 Покупка успешна!' : '⚠️ Не удалось купить',
          body: purchase.text,
          buttons: [btn('🛍 Магазин', { cb: `shop_view:${cardId}` }), btn('🏠 Меню', { cb: 'nav:home' })],
        }),
        { preferEdit: false }
      );
      return;
    }

    // 6. Market buy/cancel
    if (data.startsWith('market_buy:')) {
      const listingId = data.slice('market_buy:'.length).trim();
      const tx = await mutateStore((store) => {
        const buyer = hydrateUserWithTwentyOne(store, identity.telegramId, identity);
        const listing = store.marketListings.find((l) => l.id === listingId);
        if (!listing) {
          return { ok: false, text: '❌ Лот не найден.', notifySellerId: undefined as string | undefined, notifySellerText: '' };
        }
        const sellerTgId = listing.sellerId.startsWith('tg:') ? listing.sellerId.slice(3) : undefined;
        const seller = sellerTgId ? store.users[sellerTgId] : undefined;
        const allCards = getCatalogCards(store);
        const outcome = processBotMarketPurchase({ buyer, seller, listing, allCards });
        store.users[identity.telegramId] = outcome.buyer;
        if (outcome.ok) {
          store.marketListings = store.marketListings.map((l) =>
            l.id === listing.id ? outcome.listing : l
          );
          if (sellerTgId && outcome.seller) {
            store.users[sellerTgId] = outcome.seller;
          } else if (outcome.creditWebSellerId) {
            store.pendingPayouts[outcome.creditWebSellerId] =
              (store.pendingPayouts[outcome.creditWebSellerId] ?? 0) + listing.price;
          }
        }
        return {
          ok: outcome.ok,
          text: outcome.text,
          notifySellerId: outcome.ok && sellerTgId ? sellerTgId : undefined,
          notifySellerText:
            `💰 Твой лот #${listing.shortCode} (${listing.cardName}) куплен игроком ${outcome.listing.buyerName || 'игрок'}!\n` +
            `Начислено: +${fmtCredits(listing.price)}`,
        };
      });
      await ack(tx.ok ? 'Лот куплен!' : 'Не удалось купить', !tx.ok);
      await render(
        buildNoticeRich({
          title: tx.ok ? '✅ Покупка на рынке' : '⚠️ Рынок',
          body: tx.text,
          buttons: [btn('🏪 К рынку', { cb: 'nav:market:0' }), btn('🏠 Меню', { cb: 'nav:home' })],
        }),
        { preferEdit: true }
      );
      if (tx.notifySellerId) {
        await sendRichOrFallback(
          token,
          Number(tx.notifySellerId),
          buildNoticeRich({
            title: '💰 Продажа на рынке!',
            body: tx.notifySellerText,
            buttons: [btn('🏪 Рынок', { cb: 'nav:market:0' }), btn('🏠 Меню', { cb: 'nav:home' })],
          })
        ).catch(() => undefined);
      }
      return;
    }

    if (data.startsWith('market_cancel:')) {
      const listingId = data.slice('market_cancel:'.length).trim();
      const resCancel = await mutateStore((store) => {
        const allCards = getCatalogCards(store);
        const requester = checkpointBotUserIncome(
          hydrateUserWithTwentyOne(store, identity.telegramId, identity),
          allCards,
          Date.now(),
          store.resetEpoch
        );
        const listing = store.marketListings.find((l) => l.id === listingId);
        if (!listing) return { ok: false, text: '❌ Лот не найден.' };
        const outcome = processBotMarketCancel({ requester, listing });
        if (outcome.ok) {
          store.users[identity.telegramId] = outcome.requester;
          store.marketListings = store.marketListings.map((l) =>
            l.id === listing.id ? outcome.listing : l
          );
        }
        return outcome;
      });
      await ack(resCancel.ok ? 'Лот снят!' : 'Ошибка', !resCancel.ok);
      await render(
        buildNoticeRich({
          title: resCancel.ok ? '✅ Лот снят' : '⚠️ Ошибка',
          body: resCancel.text,
          buttons: [btn('🏪 К рынку', { cb: 'nav:market:0' }), btn('🏠 Меню', { cb: 'nav:home' })],
        }),
        { preferEdit: true }
      );
      return;
    }

    // 6b. Player-to-player Trades navigation & actions (nav:trades, trd:acc:, trd:dec:, trd:can:)
    if (data === 'nav:trades') {
      await ack();
      const snapshot = await readStore();
      const user = hydrateUserWithTwentyOne(snapshot, identity.telegramId, identity);
      const allCards = getCatalogCards(snapshot);
      const buckets = filterTradesForPlayer(snapshot.tradeOffers, `tg:${identity.telegramId}`);
      await render(
        buildTradesRich({
          user,
          allCards,
          incoming: buckets.incoming,
          outgoing: buckets.outgoing,
          publicAppUrl: getPublicAppUrl(),
        }),
        { preferEdit: true }
      );
      return;
    }

    if (data.startsWith('trd:acc:') || data.startsWith('trd:dec:') || data.startsWith('trd:can:')) {
      const parts = data.split(':');
      const action = parts[1];
      const tradeId = parts.slice(2).join(':').trim();
      const actorPlayerId = `tg:${identity.telegramId}`;

      const tx = await mutateStore((store) => {
        hydrateUserWithTwentyOne(store, identity.telegramId, identity);
        if (action === 'acc') {
          return { action, res: acceptTradeOfferInStore(store, tradeId, actorPlayerId) };
        }
        if (action === 'dec') {
          return { action, res: declineTradeOfferInStore(store, tradeId, actorPlayerId) };
        }
        return { action, res: cancelTradeOfferInStore(store, tradeId, actorPlayerId) };
      });

      if (!tx.res.ok) {
        await ack(tx.res.error, true);
        await render(
          buildNoticeRich({
            title: '⚠️ Трейд недоступен',
            body: tx.res.error,
            buttons: [btn('🤝 К трейдам', { cb: 'nav:trades' }), btn('🏠 Меню', { cb: 'nav:home' })],
          }),
          { preferEdit: true }
        );
        return;
      }

      if (notifyOnlineLobbyUpdated) {
        void notifyOnlineLobbyUpdated();
      }

      const trade = tx.res.trade;
      const storeNow = await readStore();
      const allCards = getCatalogCards(storeNow);
      if (tx.action === 'acc') {
        await ack('Трейд выполнен!');
        await render(
          buildNoticeRich({
            title: `✅ Трейд #${trade.shortCode} выполнен!`,
            body:
              `С игроком ${trade.fromDisplayName}\n` +
              `Получено: ${formatTradeSideSummary(trade.offer, allCards)}\n` +
              `Отдано: ${formatTradeSideSummary(trade.request, allCards)}`,
            buttons: [btn('🤝 К трейдам', { cb: 'nav:trades' }), btn('🏠 Меню', { cb: 'nav:home' })],
          }),
          { preferEdit: true }
        );
        if (trade.fromPlayerId.startsWith('tg:')) {
          const senderTgId = trade.fromPlayerId.slice(3);
          await sendRichOrFallback(
            token,
            Number(senderTgId),
            buildNoticeRich({
              title: `🤝 Трейд #${trade.shortCode} принят!`,
              body:
                `${trade.toDisplayName} принял твоё предложение.\n` +
                `Получено: ${formatTradeSideSummary(trade.request, allCards)}\n` +
                `Отдано: ${formatTradeSideSummary(trade.offer, allCards)}`,
              buttons: [btn('🤝 Мои трейды', { cb: 'nav:trades' }), btn('🏠 Меню', { cb: 'nav:home' })],
            })
          ).catch(() => undefined);
        }
      } else if (tx.action === 'dec') {
        await ack('Трейд отклонён');
        await render(
          buildNoticeRich({
            title: `❌ Трейд #${trade.shortCode} отклонён`,
            body: `Предложение от ${trade.fromDisplayName} отклонено.`,
            buttons: [btn('🤝 К трейдам', { cb: 'nav:trades' }), btn('🏠 Меню', { cb: 'nav:home' })],
          }),
          { preferEdit: true }
        );
        if (trade.fromPlayerId.startsWith('tg:')) {
          const senderTgId = trade.fromPlayerId.slice(3);
          await sendRichOrFallback(
            token,
            Number(senderTgId),
            buildNoticeRich({
              title: `❌ Трейд #${trade.shortCode} отклонён`,
              body: `${trade.toDisplayName} отклонил твоё предложение трейда.`,
              buttons: [btn('🤝 Мои трейды', { cb: 'nav:trades' })],
            })
          ).catch(() => undefined);
        }
      } else {
        await ack('Трейд отменён');
        await render(
          buildNoticeRich({
            title: `🚫 Трейд #${trade.shortCode} отменён`,
            body: `Предложение для ${trade.toDisplayName} отменено.`,
            buttons: [btn('🤝 К трейдам', { cb: 'nav:trades' }), btn('🏠 Меню', { cb: 'nav:home' })],
          }),
          { preferEdit: true }
        );
      }
      return;
    }

    // 7. Admin panel callbacks (STRICTLY private DM + verified admin only!)
    if (data.startsWith('adm:')) {
      const snapshot = await readStore();
      const userRec = snapshot.users[identity.telegramId];
      if (!isPrivate || !isBotAdminIdentity(identity, userRec)) {
        await ack('⛔ Доступ запрещён', true);
        return;
      }

      if (data === 'adm:home') {
        adminPromptSessions.delete(identity.telegramId);
        await ack();
        await render(await buildAdminHomeScreenFromStore(), { preferEdit: true });
        return;
      }

      if (data === 'adm:newcard') {
        adminPromptSessions.delete(identity.telegramId);
        await ack();
        await startSuggestion(token, chatId!, identity, true, messageId);
        return;
      }

      if (data.startsWith('adm:sq:')) {
        adminPromptSessions.delete(identity.telegramId);
        await ack();
        await showSuggestionQueue(token, chatId!, Math.floor(Number(data.split(':')[2]) || 0), messageId);
        return;
      }

      const menuMatch = /^adm:sm:([a-z]+):([a-f0-9]{12})$/.exec(data);
      if (menuMatch && SUGGESTION_FIELD_MENU_SET.has(menuMatch[1])) {
        const [, menu, id] = menuMatch;
        const entry = snapshot.cardSuggestions?.[id];
        if (!entry || entry.status !== 'pending') {
          await ack('Предложение уже рассмотрено.', true);
          return;
        }
        adminPromptSessions.delete(identity.telegramId);
        await ack();
        const catalog = [...STARTER_CARDS, ...snapshot.customCards];
        await render(buildSuggestionFieldMenuRich({
          entry,
          menu: menu as SuggestionFieldMenu,
          catalogClasses: listCatalogClasses(catalog),
          catalogCollections: listCatalogCollections(catalog),
        }), { preferEdit: true });
        return;
      }

      const inputMatch = /^adm:si:([a-f0-9]{12}):([A-Za-z]+)$/.exec(data);
      if (inputMatch && SUGGESTION_CUSTOM_FIELDS.has(inputMatch[2])) {
        const [, id, field] = inputMatch;
        const entry = snapshot.cardSuggestions?.[id];
        if (!entry || entry.status !== 'pending') {
          await ack('Предложение уже рассмотрено.', true);
          return;
        }
        adminPromptSessions.set(identity.telegramId, {
          mode: 'card_field',
          suggestionId: id,
          field: field as CardEditField,
          expiresAt: Date.now() + 10 * 60_000,
        });
        await ack();
        await render(buildSuggestionCustomPromptRich({ entry, field: field as CardEditField }), { preferEdit: true });
        return;
      }

      const cancelInputMatch = /^adm:sxin:([a-f0-9]{12})$/.exec(data);
      if (cancelInputMatch) {
        adminPromptSessions.delete(identity.telegramId);
        await ack();
        await openSuggestionReview(token, chatId!, cancelInputMatch[1], identity.telegramId, messageId);
        return;
      }

      const patchMatch = /^adm:sp:([a-f0-9]{12}):(cls|cx|col|st|dg|df|fn|ab|nf|hd|sp):([a-z0-9]+)$/.exec(data);
      if (patchMatch) {
        const [, id, key, val] = patchMatch;
        const stayInNftMenu = key === 'nf' || key === 'hd' || key === 'sp';
        const outcome = await mutateStore((store) => {
          const item = store.cardSuggestions?.[id];
          if (!item || item.status !== 'pending') return { ok: false as const, error: 'Предложение уже рассмотрено.' };
          const catalog = [...STARTER_CARDS, ...store.customCards];
          let nextCard: CardDefinition | undefined;
          let error: string | undefined;
          if (key === 'cls') {
            if (!Object.hasOwn(CARD_CLASSES, val)) return { ok: false as const, error: 'Неизвестный класс.' };
            nextCard = { ...item.card, ...CARD_CLASSES[val as keyof typeof CARD_CLASSES] };
          } else if (key === 'cx') {
            const label = listCatalogClasses(catalog)[Number(val)];
            if (!label) return { ok: false as const, error: 'Класс не найден.' };
            ({ card: nextCard, error } = updateSuggestionCardField(item.card, 'cardClass', label));
          } else if (key === 'col') {
            const label = listCatalogCollections(catalog)[Number(val)];
            if (!label) return { ok: false as const, error: 'Коллекция не найдена.' };
            ({ card: nextCard, error } = updateSuggestionCardField(item.card, 'collection', label));
          } else if (key === 'st') {
            ({ card: nextCard, error } = updateSuggestionCardField(item.card, 'stars', val));
          } else if (key === 'dg') {
            ({ card: nextCard, error } = updateSuggestionCardField(item.card, 'damage', val));
          } else if (key === 'df') {
            ({ card: nextCard, error } = updateSuggestionCardField(item.card, 'defense', val));
          } else if (key === 'fn') {
            ({ card: nextCard, error } = updateSuggestionCardField(item.card, 'frameFinish', val));
          } else if (key === 'ab') {
            ({ card: nextCard, error } = updateSuggestionCardField(item.card, 'ability', val === 'clear' ? '' : val));
          } else if (key === 'nf') {
            ({ card: nextCard, error } = updateSuggestionCardField(item.card, 'isNft', val === '1' ? 'да' : 'нет'));
          } else if (key === 'hd') {
            ({ card: nextCard, error } = updateSuggestionCardField(item.card, 'isHiddenInGacha', val === '1' ? 'да' : 'нет'));
          } else if (key === 'sp') {
            ({ card: nextCard, error } = updateSuggestionCardField(item.card, 'maxSupply', val));
          }
          if (error || !nextCard) return { ok: false as const, error: error ?? 'Изменение не сохранено.' };
          item.card = nextCard;
          item.revision = (item.revision ?? 0) + 1;
          return { ok: true as const, entry: item, catalog };
        });
        if (!outcome.ok) {
          await ack(outcome.error, true);
          return;
        }
        await ack('Карточка обновлена');
        if (stayInNftMenu) {
          await render(buildSuggestionFieldMenuRich({
            entry: outcome.entry,
            menu: 'nft',
            catalogClasses: listCatalogClasses(outcome.catalog),
            catalogCollections: listCatalogCollections(outcome.catalog),
          }), { preferEdit: true });
        } else {
          await openSuggestionReview(token, chatId!, id, identity.telegramId, messageId);
        }
        return;
      }

      const suggestion = /^adm:(sv|sc|sf|se|sa|sr|sx):([a-f0-9]{12})(?::([a-z0-9]+))?$/.exec(data);
      if (suggestion) {
        const [, action, id, value] = suggestion;
        const entry = snapshot.cardSuggestions?.[id];
        if (!entry || entry.status !== 'pending') {
          await ack('Предложение уже рассмотрено.', true);
          return;
        }
        if (action === 'sv') {
          adminPromptSessions.delete(identity.telegramId);
          await ack();
          await openSuggestionReview(token, chatId!, id, identity.telegramId, messageId);
        } else if (action === 'se') {
          await ack();
          await render(buildSuggestionFieldMenuRich({
            entry,
            menu: 'class',
            catalogClasses: listCatalogClasses([...STARTER_CARDS, ...snapshot.customCards]),
            catalogCollections: listCatalogCollections([...STARTER_CARDS, ...snapshot.customCards]),
          }), { preferEdit: true });
        } else if (action === 'sc' || action === 'sf') {
          const updated = await mutateStore((store) => {
            const item = store.cardSuggestions?.[id];
            if (!item || item.status !== 'pending') return false;
            if (action === 'sc' && value && Object.hasOwn(CARD_CLASSES, value)) {
              Object.assign(item.card, CARD_CLASSES[value as keyof typeof CARD_CLASSES]);
            } else if (action === 'sf' && value && Object.hasOwn(CARD_FINISHES, value)) {
              item.card.frameFinish = value as keyof typeof CARD_FINISHES;
            } else return false;
            item.revision = (item.revision ?? 0) + 1;
            return true;
          });
          await ack(updated ? 'Карточка обновлена' : 'Изменение не сохранено', !updated);
          if (updated) await openSuggestionReview(token, chatId!, id, identity.telegramId, messageId);
        } else if (action === 'sr') {
          await ack();
          await render(buildSuggestionRejectConfirmRich({ entry, rev: value ?? String(entry.revision ?? 0) }), {
            preferEdit: true,
          });
        } else {
          const result = await mutateStore((store) => {
            const latest = store.cardSuggestions?.[id];
            if (!latest || String(latest.revision ?? 0) !== value) {
              return { error: 'Черновик обновился. Открой актуальный предпросмотр.' };
            }
            return decideSuggestion(store, id, identity.telegramId, action === 'sa', [...STARTER_CARDS, ...store.customCards], Date.now());
          });
          if (result.error || !result.entry) {
            await ack(result.error ?? 'Не удалось сохранить решение.', true);
            return;
          }
          const item = result.entry;
          const isSelfReview = item.proposerId === identity.telegramId && item.origin !== 'admin';
          await ack(action === 'sa' ? 'Карта добавлена в каталог' : 'Заявка отклонена');
          await render(buildSuggestionDecisionRich({ entry: item, approved: action === 'sa', isSelfReview }), {
            preferEdit: true,
          });
          if (item.origin === 'admin' || isSelfReview) return;
          const authorPhoto = item.status === 'approved' ? await prepareCardPhotoForRich(item.card, true) : {};
          await sendRichOrFallback(
            token,
            Number(item.proposerId),
            buildSuggestionAuthorNoticeRich({
              entry: item,
              approved: item.status === 'approved',
              photoMedia: authorPhoto.media,
            }),
            { attachFile: authorPhoto.attachFile }
          ).catch(() => undefined);
        }
        return;
      }

      if (data.startsWith('adm:users:')) {
        await ack();
        const page = Number(data.slice('adm:users:'.length)) || 0;
        const allCards = getCatalogCards(snapshot);
        await render(buildAdminUsersRich({ users: getMergedUsers(snapshot).filter((u) => !u.telegramId.startsWith('web:')), allCards, page }), {
          preferEdit: true,
        });
        return;
      }

      if (data.startsWith('adm:gc:') || data.startsWith('adm:gs:')) {
        const parts = data.split(':');
        const isStars = parts[1] === 'gs';
        const targetId = parts[2];
        const amount = Math.max(1, Math.min(10_000_000, Number(parts[3]) || 0));
        const updated = await mutateStore((store) => {
          const target = store.users[targetId];
          if (!target) return null;
          if (isStars) target.starsCurrency = Math.max(0, (target.starsCurrency ?? 0) + amount);
          else target.credits = Math.max(0, target.credits + amount);
          store.users[targetId] = target;
          return target;
        });
        await ack(updated ? `+${amount} ${isStars ? 'зв.' : 'кр.'} → ${fmtUserLabel(updated)}` : 'Игрок не найден', !updated);
        const fresh = await readStore();
        const allCards = getCatalogCards(fresh);
        await render(buildAdminUsersRich({ users: getMergedUsers(fresh).filter((u) => !u.telegramId.startsWith('web:')), allCards, page: 0 }), {
          preferEdit: true,
        });
        return;
      }

      if (data === 'adm:grant') {
        adminPromptSessions.set(identity.telegramId, { mode: 'grant', expiresAt: Date.now() + 5 * 60_000 });
        await ack();
        await render(
          buildNoticeRich({
            title: '💰 Выдача валюты или карты',
            body:
              'Отправь сообщение в формате:\n' +
              '• @username 50000 — выдать кредиты (любая сумма)\n' +
              '• @username -1000 — списать кредиты\n' +
              '• @username =25000 — установить точный баланс\n' +
              '• @username 10 зв — выдать звёзды\n' +
              '• @username карта Богатый бак NFT — выдать карту (NFT получает #номер)\n' +
              '• 123456789 500 — по Telegram ID\n\n' +
              'Для отмены напиши «отмена».',
            buttons: [btn('🔙 Админка', { cb: 'adm:home' })],
          }),
          { preferEdit: true }
        );
        return;
      }

      if (data.startsWith('adm:promos:')) {
        adminPromptSessions.delete(identity.telegramId);
        await ack();
        const page = Number(data.slice('adm:promos:'.length)) || 0;
        await render(buildAdminPromosRich({ promos: snapshot.promoCodes, page }), { preferEdit: true });
        return;
      }

      if (data === 'adm:pnew') {
        adminPromptSessions.set(identity.telegramId, { mode: 'promo', expiresAt: Date.now() + 5 * 60_000 });
        await ack();
        await render(
          buildNoticeRich({
            title: '➕ Новый промокод',
            body: 'Отправь сообщение в одном из форматов:\n• BONUS1000 кредиты 1000 [лимит]\n• VIPSTARS звезды 5 [лимит]\n• GIFT карта Епик [лимит]\n\nДля отмены напиши «отмена».',
            buttons: [btn('🔙 Промокоды', { cb: 'adm:promos:0' })],
          }),
          { preferEdit: true }
        );
        return;
      }

      if (data.startsWith('adm:pdel:')) {
        const promoId = data.slice('adm:pdel:'.length).trim();
        await mutateStore((store) => {
          store.promoCodes = store.promoCodes.filter((p) => p.id !== promoId);
        });
        await ack('Промокод удалён');
        const fresh = await readStore();
        await render(buildAdminPromosRich({ promos: fresh.promoCodes, page: 0 }), { preferEdit: true });
        return;
      }

      if (data === 'adm:sync_bot') {
        const res = await registerBotSettingsAndCommands(token);
        const guestMsg = res.guestOk
          ? 'Guest: ON'
          : /FRAGMENT/i.test(res.guestError ?? '')
          ? 'Guest: нужен Fragment-юзернейм'
          : 'Guest: OFF';
        await ack(`Inline: ${res.inlineOk ? 'ON' : 'OFF'} · ${guestMsg}`, !res.guestOk);
        await render(await buildAdminHomeScreenFromStore(), { preferEdit: true });
        return;
      }

      if (data === 'adm:reset_ask' || data === 'adm:reset_confirm') {
        await ack('Сброс отключён в админ-панели.', true);
        await render(await buildAdminHomeScreenFromStore(), { preferEdit: true });
        return;
      }
    }

    await ack();
  });
}

let pollingActive = false;

async function startTelegramBotPolling(): Promise<void> {
  if (String(process.env.DISABLE_BOT_POLLING || '').toLowerCase() === 'true') {
    botRuntime.configured = Boolean(getBotToken());
    botRuntime.online = false;
    botRuntime.lastError = 'Опрос бота отключён (DISABLE_BOT_POLLING=true)';
    return;
  }

  const isDev = process.env.NODE_ENV !== 'production';
  const explicitlyEnabledInDev = String(process.env.ENABLE_BOT_POLLING || '').toLowerCase() === 'true';
  if (isDev && !explicitlyEnabledInDev) {
    botRuntime.configured = Boolean(getBotToken());
    botRuntime.online = false;
    botRuntime.lastError =
      'Опрос бота в режиме превью отключён, чтобы не двоиться с опубликованным сайтом.';
    console.log('Telegram bot polling skipped in development (set ENABLE_BOT_POLLING=true to enable).');
    return;
  }

  const token = getBotToken();
  if (!token) {
    botRuntime.configured = false;
    botRuntime.online = false;
    botRuntime.lastError = null;
    return;
  }

  botRuntime.configured = true;
  if (pollingActive) return;
  pollingActive = true;

  try {
    const me = await callTelegramApi<{ id?: number; username?: string }>(token, 'getMe');
    if (typeof me.id === 'number') {
      botRuntime.botUserId = me.id;
    }
    if (me.username) {
      botRuntime.botUsername = me.username;
    }
    await callTelegramApi(token, 'deleteWebhook', { drop_pending_updates: false });
    await registerBotSettingsAndCommands(token);
    botRuntime.online = true;
    botRuntime.lastError = null;
  } catch (err) {
    botRuntime.online = false;
    botRuntime.lastError = err instanceof Error ? err.message : 'Ошибка подключения к Telegram';
    pollingActive = false;
    return;
  }

  const pollLoop = async () => {
    while (pollingActive) {
      try {
        const currentStore = await readStore();
        const offset = currentStore.lastUpdateId > 0 ? currentStore.lastUpdateId + 1 : 0;
        const updates = await callTelegramApi<TelegramApiUpdate[]>(token, 'getUpdates', {
          offset,
          timeout: 20,
          allowed_updates: [
            'message',
            'guest_message',
            'inline_query',
            'chosen_inline_result',
            'callback_query',
            'my_chat_member',
          ],
        });

        botRuntime.lastPollAt = Date.now();

        if (updates.length > 0) {
          for (const upd of updates) {
            if (!claimUpdateId(upd.update_id)) continue;

            const isFresh = await mutateStore((store) => {
              store.lastPollAt = botRuntime.lastPollAt;
              if (upd.update_id <= store.lastUpdateId) return false;
              store.lastUpdateId = upd.update_id;
              return true;
            });
            if (!isFresh) continue;

            // Dispatch non-blocking across users; per-user mutations stay strictly ordered
            void (async () => {
              try {
                if (upd.my_chat_member) {
                  if (upd.my_chat_member.chat.type === 'private') {
                    void syncPrivateChatMenuButton(token, upd.my_chat_member.chat.id);
                  }
                  await handleMyChatMemberUpdate(upd.my_chat_member, token);
                }
                if (upd.guest_message) {
                  await handleGuestMessage(upd.guest_message, token);
                }
                if (upd.inline_query) {
                  await handleInlineQuery(upd.inline_query, token);
                }
                if (upd.message?.chat) {
                  if (upd.message.chat.type === 'private') {
                    void syncPrivateChatMenuButton(token, upd.message.chat.id);
                  }
                  await handleIncomingTelegramMessage(upd.message, token);
                }
                if (upd.callback_query) {
                  const callbackChat = upd.callback_query.message?.chat;
                  if (callbackChat?.type === 'private') {
                    void syncPrivateChatMenuButton(token, callbackChat.id);
                  }
                  await handleIncomingCallbackQuery(upd.callback_query, token);
                }
              } catch (handlerErr) {
                botRuntime.lastError =
                  handlerErr instanceof Error ? handlerErr.message : 'Ошибка обработки обновления';
              }
            })();
          }
        }
        botRuntime.online = true;
        botRuntime.lastError = null;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Сбой опроса Telegram';
        const isConflict = /409|conflict|terminated by other getUpdates/i.test(msg);
        botRuntime.online = false;
        botRuntime.lastError = isConflict
          ? 'Конфликт: запущено несколько копий бота с одним токеном (разные базы).'
          : msg;
        await new Promise((r) => setTimeout(r, isConflict ? 10000 : 2500));
      }
    }
  };

  void pollLoop();
}

async function createServer() {
  await mutateStore((store) => backfillExistingNftSerials(store));

  const app = express();
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const wsClients = new Map<WebSocket, { playerId: string | null }>();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));
  app.use((req, _res, next) => withEconomyReason(() => `http:${req.method}:${req.route?.path ?? 'unmatched'}`, next));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.get('/api/card-art/:id.jpg', async (req, res) => {
    const id = req.params.id;
    if (!/^[a-f0-9]{12}$/.test(id) || !(await readStore()).customCards.some((card) => card.imageUrl === `/api/card-art/${id}.jpg`)) {
      res.sendStatus(404);
      return;
    }
    res.sendFile(path.join(SUGGESTION_ART_DIR, `${id}.jpg`));
  });

  app.get('/api/card-photo/:cardId.jpg', async (req, res) => {
    const cardId = String(req.params.cardId || '').trim();
    const store = await readStore();
    const allCards = getCatalogCards(store);
    const card = allCards.find((c) => c.id === cardId);
    if (!card) {
      res.status(404).end();
      return;
    }
    const img = await resolveRenderedCard(card);
    if (!img) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', img.mime);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(img.buffer);
  });

  const buildOnlineLobbyPayload = (
    store: Awaited<ReturnType<typeof readStore>>,
    viewerPlayerId: string
  ) => {
    const now = Date.now();
    const packBattleRooms = Object.values(store.packBattleRooms ?? {})
      .filter((r) => r.status !== 'finished' || !r.finishedAt || now - r.finishedAt < 15 * 60_000)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 30);

    const trades = filterTradesForPlayer(store.tradeOffers, viewerPlayerId);
    return { packBattleRooms, trades };
  };

  const broadcastOnlineSync = async () => {
    if (wsClients.size === 0) return;
    const store = await readStore();
    for (const [client, meta] of wsClients.entries()) {
      if (client.readyState !== WebSocket.OPEN) continue;
      try {
        const snapshot = buildOnlineLobbyPayload(store, meta.playerId ?? '');
        client.send(JSON.stringify({ type: 'online:sync', ...snapshot }));
      } catch {
        // Ignore broken socket sends
      }
    }
  };
  notifyOnlineLobbyUpdated = broadcastOnlineSync;

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws') {
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    wsClients.set(ws, { playerId: null });

    ws.on('message', async (raw) => {
      try {
        const parsed = JSON.parse(String(raw)) as {
          type?: string;
          playerId?: string;
          initData?: string;
        };
        if (parsed.type === 'subscribe') {
          const rawPid = typeof parsed.playerId === 'string' ? parsed.playerId.trim().slice(0, 64) : '';
          const rawInit = typeof parsed.initData === 'string' ? parsed.initData.trim() : '';
          let verifiedPid: string | null = null;
          if (rawPid.startsWith('tg:')) {
            const tgUser = rawInit ? verifyTelegramInitData(rawInit, getBotToken()) : null;
            if (tgUser && tgUser.id === rawPid.slice(3)) {
              verifiedPid = rawPid;
            }
          } else if (/^web:[a-zA-Z0-9_-]{6,40}$/.test(rawPid)) {
            verifiedPid = rawPid;
          }
          wsClients.set(ws, { playerId: verifiedPid });
          const store = await readStore();
          const snapshot = buildOnlineLobbyPayload(store, verifiedPid ?? '');
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'online:sync', ...snapshot }));
          }
        } else if (parsed.type === 'ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'pong' }));
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      wsClients.delete(ws);
    });
    ws.on('error', () => {
      wsClients.delete(ws);
    });
  });

  // Auth & Telegram Mini App identity check
  app.get('/api/auth/me', async (req, res) => {
    let store = await readStore();
    const auth = resolveRequestAuth(req, store.users);
    if (auth.tgUser) {
      const tgIdentity = {
        telegramId: auth.tgUser.id,
        username: auth.tgUser.username,
        firstName: auth.tgUser.firstName,
        lastName: auth.tgUser.lastName,
      };
      if (!store.users[auth.tgUser.id]) {
        await mutateStore((mut) => {
          if (!mut.users[tgIdentity.telegramId]) {
            mut.users[tgIdentity.telegramId] = hydrateUserWithTwentyOne(
              mut,
              tgIdentity.telegramId,
              tgIdentity
            );
          }
        });
        store = await readStore();
      }
      const allCards = getCatalogCards(store);
      const existing = hydrateUserWithTwentyOne(store, auth.tgUser.id, tgIdentity);
      const incomePerSecond = calculateTotalIncomePerSecond(allCards, existing.ownedCounts);
      const displayName = existing.username ? `@${existing.username}` : existing.firstName;
      const shopPurchaseLimit = getStoreShopPurchaseLimit(store);
      const shopResetEpoch = getStoreShopResetEpoch(store);
      const shopPurchasesUsed = getPlayerShopPurchasesUsed(
        store,
        `tg:${auth.tgUser.id}`,
        existing
      );
      res.json({
        isAdmin: auth.isAdmin,
        adminReason: auth.adminReason,
        isTelegramUser: true,
        playerId: `tg:${auth.tgUser.id}`,
        displayName,
        resetEpoch: store.resetEpoch ?? 0,
        shopPurchaseLimit,
        shopResetEpoch,
        shopPurchasesUsed,
        tgUser: {
          telegramId: auth.tgUser.id,
          username: auth.tgUser.username,
          firstName: auth.tgUser.firstName,
          credits: existing.credits,
          starsCurrency: existing.starsCurrency ?? 0,
          ownedCounts: existing.ownedCounts,
          ownedSerials: existing.ownedSerials ?? {},
          totalPulls: existing.totalPulls,
          pityCounter: existing.pityCounter,
          bonusClaimed: Boolean(existing.bonusClaimed),
          incomePerSecond,
        },
      });
      return;
    }

    const reqPlayerId =
      typeof req.query.playerId === 'string' && /^web:[a-zA-Z0-9_-]{6,40}$/.test(req.query.playerId.trim())
        ? req.query.playerId.trim()
        : null;
    res.json({
      isAdmin: auth.isAdmin,
      adminReason: auth.adminReason,
      isTelegramUser: false,
      playerId: null,
      displayName: null,
      resetEpoch: store.resetEpoch ?? 0,
      shopPurchaseLimit: getStoreShopPurchaseLimit(store),
      shopResetEpoch: getStoreShopResetEpoch(store),
      shopPurchasesUsed: reqPlayerId ? getPlayerShopPurchasesUsed(store, reqPlayerId) : 0,
    });
  });

  async function updateProgression(req: express.Request, res: express.Response) {
    const snapshot = await readStore();
    const { tgUser } = resolveRequestAuth(req, snapshot.users);
    if (!tgUser) {
      res.status(401).json({ error: 'Открой игру из Telegram, чтобы продолжить.' });
      return;
    }
    const { action } = req.params;
    if (action !== 'visit' && action !== 'claim' && action !== 'exchange') {
      res.status(404).json({ error: 'Действие не найдено.' });
      return;
    }
    const body = req.body as { day?: number; quest?: string; cardId?: string } | undefined;
    const existing = snapshot.users[tgUser.id];
    const requestedAt = Date.now();
    if (action === 'visit' && existing?.dailyProgression?.day === questDay(requestedAt)) {
      res.json({ board: progressionView(snapshot, existing, requestedAt) });
      return;
    }
    const result = await mutateStore((store) => {
      const now = Date.now();
      const user = hydrateUserWithTwentyOne(store, tgUser.id, {
        telegramId: tgUser.id, username: tgUser.username, firstName: tgUser.firstName, lastName: tgUser.lastName,
      });
      store.users[tgUser.id] = user;
      markGameVisit(store, user, now);
      let error: string | undefined;
      let message: string | undefined;
      if (action !== 'visit' && body?.day !== questDay(now)) {
        error = 'Начался новый игровой день. Проверь обновлённые задания и обмены.';
      } else if (action === 'claim') {
        const reward = claimQuest(store, user, body?.quest ?? '', questDay(now), now);
        if (reward === null) error = 'Квест ещё не выполнен или награда уже получена.';
        else message = `Получено ${reward} кр.`;
      } else if (action === 'exchange') {
        const catalog = getCatalogCards(store);
        const cardId = body?.cardId ?? '';
        const updated = exchangeDuplicates(user, catalog, getListedCardIds(store, tgUser.id), cardId, now, store.resetEpoch);
        if (!updated) {
          error = 'Этот обмен больше недоступен. Проверь количество дублей и доступные карты.';
        } else {
          store.users[tgUser.id] = updated;
          recordEconomyDetail(store, { type: 'exchange', playerId: `tg:${tgUser.id}`, cardId });
          message = `В коллекции новая карта: ${catalog.find((card) => card.id === cardId)?.name}.`;
        }
      }
      return { board: progressionView(store, store.users[tgUser.id], now), error, message };
    });
    res.status(result.error ? 409 : 200).json(result);
  }
  app.post('/api/progression/:action', (req, res, next) => {
    void updateProgression(req, res).catch(next);
  });

  // Promocode redemption endpoint (also handles secret admin unlock without echoing code)
  app.post('/api/promos/redeem', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawCode = typeof body.code === 'string' ? body.code.trim() : '';
    const webPlayerId = typeof body.playerId === 'string' ? body.playerId.trim() : '';

    if (!rawCode) {
      res.status(400).json({ error: 'Введите промокод.' });
      return;
    }

    const rawInitData = String(req.headers['x-telegram-init-data'] || '').trim();
    const tgUser = rawInitData ? verifyTelegramInitData(rawInitData, getBotToken()) : null;

    if (checkSecretAdminCode(rawCode)) {
      const subject = tgUser ? `tg:${tgUser.id}` : (webPlayerId || 'web-unlock');
      const adminToken = signAdminToken(subject);
      if (tgUser) {
        await mutateStore((store) => {
          const user = store.users[tgUser.id] ?? createNewBotUser({
            telegramId: tgUser.id,
            username: tgUser.username,
            firstName: tgUser.firstName,
            lastName: tgUser.lastName,
          });
          user.isAdminUnlocked = true;
          user.lastActiveAt = Date.now();
          store.users[tgUser.id] = user;
        });
      }
      res.json({
        ok: true,
        adminUnlocked: true,
        adminToken,
        message: 'Специальный доступ активирован.',
      });
      return;
    }

    let redeemerId = '';
    if (tgUser) {
      redeemerId = `tg:${tgUser.id}`;
    } else if (/^web:[a-zA-Z0-9_-]{6,40}$/.test(webPlayerId)) {
      redeemerId = webPlayerId;
    } else {
      res.status(400).json({ error: 'Не удалось определить профиль игрока.' });
      return;
    }

    const codeNorm = normalizePromoCode(rawCode);
    const result = await mutateStore((store) => {
      const idx = store.promoCodes.findIndex((p) => normalizePromoCode(p.code) === codeNorm);
      const promo = idx >= 0 ? store.promoCodes[idx] : undefined;
      const eligibility = checkPromoEligibility(promo, redeemerId, Date.now());
      if (!eligibility.ok || !promo) {
        return {
          ok: false as const,
          status: 400,
          error: eligibility.error || 'Промокод недействителен.',
        };
      }

      const allCards = getCatalogCards(store);
      let grantedSerial: number | undefined;
      let grantedCard: CardDefinition | undefined;

      if (promo.rewardType === 'card') {
        grantedCard = allCards.find((c) => c.id === promo.cardId);
        if (!grantedCard) {
          return {
            ok: false as const,
            status: 404,
            error: 'Карточка для этого промокода больше не найдена.',
          };
        }
        if (typeof grantedCard.maxSupply === 'number' || grantedCard.isNft) {
          const minted = Math.max(0, Math.floor(store.limitedMinted[grantedCard.id] ?? 0));
          if (typeof grantedCard.maxSupply === 'number' && minted >= grantedCard.maxSupply) {
            return {
              ok: false as const,
              status: 409,
              error: `Все ${grantedCard.maxSupply} экз. карты «${grantedCard.name}» уже разобраны.`,
            };
          }
          grantedSerial = minted + 1;
          store.limitedMinted[grantedCard.id] = grantedSerial;
        }
      }

      const updatedPromo: PromoCodeRecord = {
        ...promo,
        usedBy: [...promo.usedBy, redeemerId],
      };
      store.promoCodes[idx] = updatedPromo;

      let syncedUser: {
        credits: number;
        starsCurrency: number;
        ownedCounts: Record<string, number>;
        ownedSerials: Record<string, number[]>;
        incomePerSecond: number;
      } | undefined;

      if (tgUser) {
        const user = store.users[tgUser.id] ?? createNewBotUser({
          telegramId: tgUser.id,
          username: tgUser.username,
          firstName: tgUser.firstName,
          lastName: tgUser.lastName,
        });
        const prevIncome = calculateTotalIncomePerSecond(allCards, user.ownedCounts);
        if (promo.rewardType === 'credits') {
          user.credits += Math.max(0, Math.floor(promo.creditsAmount ?? 0));
        } else if (promo.rewardType === 'stars') {
          user.starsCurrency = (user.starsCurrency ?? 0) + Math.max(0, Math.floor(promo.starsAmount ?? 0));
        } else if (grantedCard) {
          const cp = checkpointBotUserIncome(user, allCards, Date.now(), store.resetEpoch);
          Object.assign(user, cp);
          user.ownedCounts[grantedCard.id] = (user.ownedCounts[grantedCard.id] ?? 0) + 1;
          if (typeof grantedSerial === 'number') {
            user.ownedSerials = addSerial(user.ownedSerials, grantedCard.id, grantedSerial);
          }
          if (prevIncome === 0) {
            user.lastFarmClaimAt = Date.now();
          }
        }
        user.lastActiveAt = Date.now();
        store.users[tgUser.id] = user;
        syncedUser = {
          credits: user.credits,
          starsCurrency: user.starsCurrency ?? 0,
          ownedCounts: user.ownedCounts,
          ownedSerials: user.ownedSerials ?? {},
          incomePerSecond: calculateTotalIncomePerSecond(allCards, user.ownedCounts),
        };
      } else if (/^web:[a-zA-Z0-9_-]{6,40}$/.test(redeemerId)) {
        const now = Date.now();
        const existingWallet = ensureWebWallet(store, redeemerId, undefined, now);
        if (promo.rewardType === 'credits' && (promo.creditsAmount ?? 0) > 0) {
          existingWallet.credits += Math.floor(promo.creditsAmount ?? 0);
          existingWallet.updatedAt = now;
        }
        if (grantedCard) {
          existingWallet.ownedCounts[grantedCard.id] =
            (existingWallet.ownedCounts[grantedCard.id] ?? 0) + 1;
          if (typeof grantedSerial === 'number') {
            existingWallet.ownedSerials = addSerial(
              existingWallet.ownedSerials,
              grantedCard.id,
              grantedSerial
            );
          }
          existingWallet.updatedAt = now;
        }
      }

      const rewardPayload = {
        type: promo.rewardType,
        creditsAmount: promo.rewardType === 'credits' ? Math.max(0, Math.floor(promo.creditsAmount ?? 0)) : undefined,
        starsAmount: promo.rewardType === 'stars' ? Math.max(0, Math.floor(promo.starsAmount ?? 0)) : undefined,
        card: grantedCard,
        serialNumber: grantedSerial,
      };

      const message =
        promo.rewardType === 'credits'
          ? `Промокод ${promo.code} активирован! Начислено +${(rewardPayload.creditsAmount ?? 0).toLocaleString('ru-RU')} кр.`
          : promo.rewardType === 'stars'
          ? `Промокод ${promo.code} активирован! Начислено +${rewardPayload.starsAmount ?? 0} зв.`
          : `Промокод ${promo.code} активирован! Получена карта «${grantedCard?.name ?? promo.cardName}»` +
            (grantedSerial ? ` (${formatSerialBadge(grantedSerial, grantedCard?.maxSupply)})` : '');

      return {
        ok: true as const,
        code: promo.code,
        reward: rewardPayload,
        message,
        syncedUser,
        limitedMinted: { ...store.limitedMinted },
      };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json(result);
  });

  // Shared custom cards, drop overrides & shop catalog/limit API (syncs browser with server/Telegram bot)
  app.get('/api/cards', async (req, res) => {
    const store = await readStore();
    const allCards = getCatalogCards(store);
    const shopOffers = getEffectiveShopOffers(store, allCards);
    const shopPurchaseLimit = getStoreShopPurchaseLimit(store);
    const shopResetEpoch = getStoreShopResetEpoch(store);

    const rawInitData = String(req.headers['x-telegram-init-data'] || '').trim();
    const tgUser = rawInitData ? verifyTelegramInitData(rawInitData, getBotToken()) : null;
    const reqPlayerId =
      typeof req.query.playerId === 'string' && /^web:[a-zA-Z0-9_-]{6,40}$/.test(req.query.playerId.trim())
        ? req.query.playerId.trim()
        : null;
    const playerKey = tgUser ? `tg:${tgUser.id}` : reqPlayerId;
    const tgRecord = tgUser ? store.users[tgUser.id] : undefined;
    const shopPurchasesUsed = playerKey
      ? getPlayerShopPurchasesUsed(store, playerKey, tgRecord)
      : 0;

    res.json({
      customCards: store.customCards,
      cardDropOverrides: store.cardDropOverrides ?? {},
      resetEpoch: store.resetEpoch ?? 0,
      shopOffers,
      customShopOffers: store.customShopOffers ?? [],
      shopPurchaseLimit,
      shopResetEpoch,
      shopPurchasesUsed,
      limitedMinted: store.limitedMinted ?? {},
    });
  });

  // Public Leaderboard API (credits | income | cards | rating)
  app.get('/api/leaderboard', async (req, res) => {
    const metric = normalizeLeaderboardMetric(req.query.metric);
    const store = await readStore();
    const allCards = getCatalogCards(store);
    const mergedUsers = getMergedUsers(store);

    if (metric === 'rating') {
      const entries = buildLeaderboard(mergedUsers, allCards, 'rating', 50).map((entry) => ({
        ...entry,
        isWebOnly: entry.telegramId.startsWith('web:'),
      }));
      res.json({
        metric,
        totalPlayers: entries.length,
        totalCatalogCards: allCards.length,
        entries,
      });
      return;
    }

    const entries = buildLeaderboard(
      mergedUsers.filter((u) => !u.telegramId.startsWith('web:')),
      allCards,
      metric,
      50
    );
    res.json({
      metric,
      totalPlayers: Object.keys(store.users).length,
      totalCatalogCards: allCards.length,
      entries,
    });
  });

  // Search which players own matching cards (by query q or exact cardId)
  app.get('/api/cards/holders', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const cardId = typeof req.query.cardId === 'string' ? req.query.cardId.trim() : '';
    const store = await readStore();
    const allCards = getCatalogCards(store);
    const webUsers: BotUserRecord[] = Object.values(store.webWallets ?? {})
      .filter((w) => Object.values(w.ownedCounts ?? {}).some((qty) => qty > 0))
      .map((w) => ({
        telegramId: w.playerId,
        username: '',
        firstName: store.twentyOneProfiles?.[w.playerId]?.displayName || 'Веб-игрок',
        lastName: '',
        startedAt: w.updatedAt,
        lastActiveAt: w.updatedAt,
        lastFarmClaimAt: w.updatedAt,
        credits: Math.max(0, Math.floor(w.credits ?? 0)),
        starsCurrency: 0,
        totalPulls: 0,
        pityCounter: 0,
        ownedCounts: w.ownedCounts ?? {},
        ownedSerials: w.ownedSerials ?? {},
        battlesWon: 0,
        battlesPlayed: 0,
        commandCount: 0,
        lastCommand: '',
      }));
    const users = [...Object.values(store.users), ...webUsers];

    const groups = searchCardHolders({
      users,
      allCards,
      query,
      cardId: cardId || undefined,
      limitCards: cardId ? 1 : 25,
      limitHoldersPerCard: 50,
    });

    const { tgUser } = resolveRequestAuth(req, store.users);
    res.json({
      query,
      cardId: cardId || null,
      totalPlayers: users.length,
      totalCatalogCards: allCards.length,
      groups: groups.map((group) => ({
        ...group,
        holders: group.holders.map(({ telegramId, ...holder }) => ({
          ...holder,
          isViewer: Boolean(tgUser && (telegramId === tgUser.id || telegramId === `tg:${tgUser.id}`)),
        })),
      })),
    });
  });

  // Server-authoritative 21 card game endpoints (uses all catalog cards)
  const resolveTwentyOnePlayer = (
    req: express.Request,
    rawPlayerId: string,
    rawDisplayName: string,
    users: Record<string, import('./src/logic/telegramBotEngine.ts').BotUserRecord>
  ): { playerId: string; displayName: string; tgId: string | null } | null => {
    const auth = resolveRequestAuth(req, users);
    if (auth.tgUser) {
      const tgRecord = users[auth.tgUser.id];
      const name = tgRecord?.username
        ? `@${tgRecord.username}`
        : auth.tgUser.username
        ? `@${auth.tgUser.username}`
        : (tgRecord?.firstName || auth.tgUser.firstName || 'Игрок').trim();
      return {
        playerId: `tg:${auth.tgUser.id}`,
        displayName: name.slice(0, 32),
        tgId: auth.tgUser.id,
      };
    }

    const cleanedId = rawPlayerId.trim();
    if (/^web:[a-zA-Z0-9_-]{6,40}$/.test(cleanedId)) {
      const name = rawDisplayName.trim().slice(0, 24) || 'Игрок';
      return { playerId: cleanedId, displayName: name, tgId: null };
    }
    return null;
  };

  const getOrInitTwentyOneProfile = (
    store: Awaited<ReturnType<typeof readStore>>,
    player: { playerId: string; displayName: string; tgId: string | null }
  ): TwentyOneProfile => {
    const existingProfile = store.twentyOneProfiles?.[player.playerId];
    const tgUser = player.tgId ? store.users[player.tgId] : undefined;
    const pPlayed = existingProfile
      ? Math.max(0, Math.floor(existingProfile.wins ?? 0)) +
        Math.max(0, Math.floor(existingProfile.losses ?? 0)) +
        Math.max(0, Math.floor(existingProfile.draws ?? 0))
      : -1;
    const uPlayed = tgUser
      ? Math.max(0, Math.floor(tgUser.twentyOneWins ?? 0)) +
        Math.max(0, Math.floor(tgUser.twentyOneLosses ?? 0)) +
        Math.max(0, Math.floor(tgUser.twentyOneDraws ?? 0))
      : -1;
    if (existingProfile && pPlayed >= uPlayed) {
      return { ...existingProfile, displayName: player.displayName || existingProfile.displayName };
    }
    if (tgUser && typeof tgUser.rating === 'number') {
      return {
        playerId: player.playerId,
        displayName: player.displayName,
        rating: Math.max(0, Math.floor(tgUser.rating)),
        wins: Math.max(0, Math.floor(tgUser.twentyOneWins ?? 0)),
        losses: Math.max(0, Math.floor(tgUser.twentyOneLosses ?? 0)),
        draws: Math.max(0, Math.floor(tgUser.twentyOneDraws ?? 0)),
        streak: Math.max(0, Math.floor(tgUser.twentyOneStreak ?? 0)),
        bestStreak: Math.max(0, Math.floor(tgUser.twentyOneBestStreak ?? 0)),
        updatedAt: existingProfile?.updatedAt ?? tgUser.lastActiveAt ?? Date.now(),
      };
    }
    return {
      playerId: player.playerId,
      displayName: player.displayName,
      rating: INITIAL_RATING,
      wins: 0,
      losses: 0,
      draws: 0,
      streak: 0,
      bestStreak: 0,
      updatedAt: Date.now(),
    };
  };

  const saveTwentyOneProfile = (
    store: Awaited<ReturnType<typeof readStore>>,
    profile: TwentyOneProfile,
    tgId: string | null
  ) => {
    if (!store.twentyOneProfiles) store.twentyOneProfiles = {};
    store.twentyOneProfiles[profile.playerId] = profile;
    if (tgId && store.users[tgId]) {
      store.users[tgId].rating = profile.rating;
      store.users[tgId].twentyOneWins = profile.wins;
      store.users[tgId].twentyOneLosses = profile.losses;
      store.users[tgId].twentyOneDraws = profile.draws;
      store.users[tgId].twentyOneStreak = profile.streak;
      store.users[tgId].twentyOneBestStreak = profile.bestStreak;
    }
  };

  const serializeMatch = (match: TwentyOneMatchRecord) => {
    const isPlaying = match.phase === 'playing';
    return {
      matchId: match.matchId,
      phase: match.phase,
      playerHand: match.playerHand,
      // Keep bot's hole card hidden until the round ends
      botHand: isPlaying ? match.botHand.slice(0, 1) : match.botHand,
      botHiddenCount: isPlaying ? Math.max(0, match.botHand.length - 1) : 0,
      deckRemaining: match.deckCardIds.length,
      outcome: match.outcome,
      ratingDelta: match.ratingDelta,
      ratingAfter: match.ratingAfter,
      botDrawsCount: match.botDrawsCount,
    };
  };

  app.get('/api/game/21/state', async (req, res) => {
    const rawPlayerId = typeof req.query.playerId === 'string' ? req.query.playerId : '';
    const rawName = typeof req.query.playerName === 'string' ? req.query.playerName : '';
    const store = await readStore();
    const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
    if (!player) {
      res.status(400).json({ error: 'Не указан корректный идентификатор игрока.' });
      return;
    }
    const profile = getOrInitTwentyOneProfile(store, player);
    const activeMatch = store.twentyOneMatches?.[player.playerId] ?? null;
    res.json({
      profile,
      match: activeMatch ? serializeMatch(activeMatch) : null,
      deckSize: STARTER_CARDS.length + store.customCards.length,
    });
  });

  app.post('/api/game/21/start', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';

    const payload = await mutateStore((store) => {
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return null;

      const allCards = getCatalogCards(store);
      const cardMap = new Map(allCards.map((c) => [c.id, c]));
      const deckCardIds = buildShuffledDeckIds(allCards);

      const playerHand = [
        drawNextCardId(deckCardIds, allCards),
        drawNextCardId(deckCardIds, allCards),
      ];
      const botHand = [
        drawNextCardId(deckCardIds, allCards),
        drawNextCardId(deckCardIds, allCards),
      ];

      const pScore = scoreTwentyOneHand(
        playerHand.map((id) => cardMap.get(id)).filter((c): c is CardDefinition => Boolean(c))
      );

      let profile = getOrInitTwentyOneProfile(store, player);
      const now = Date.now();
      const match: TwentyOneMatchRecord = {
        matchId: crypto.randomUUID(),
        playerId: player.playerId,
        deckCardIds,
        playerHand,
        botHand,
        phase: 'playing',
        outcome: null,
        ratingDelta: 0,
        ratingAfter: null,
        startedAt: now,
        finishedAt: null,
        botDrawsCount: 0,
      };

      // Instant natural 21 resolution
      let creditsReward = 0;
      let creditsAfter: number | null = null;
      if (pScore.isBlackjack) {
        const pCards = playerHand.map((id) => cardMap.get(id)).filter((c): c is CardDefinition => Boolean(c));
        const bCards = botHand.map((id) => cardMap.get(id)).filter((c): c is CardDefinition => Boolean(c));
        const outcome = resolveTwentyOneOutcome(pCards, bCards);
        const delta = calculateRatingDelta({
          outcome,
          playerTotal: pScore.total,
          currentStreak: profile.streak,
        });
        creditsReward = calculateCreditReward({
          outcome,
          playerTotal: pScore.total,
          currentStreak: profile.streak,
        });
        profile = applyMatchResultToProfile(profile, outcome, delta, now);
        saveTwentyOneProfile(store, profile, player.tgId);
        if (creditsReward > 0) {
          if (player.tgId && store.users[player.tgId]) {
            store.users[player.tgId].credits += creditsReward;
            creditsAfter = store.users[player.tgId].credits;
          } else if (!player.tgId) {
            const w = ensureWebWallet(store, player.playerId, player.displayName, now);
            w.credits += creditsReward;
            w.updatedAt = now;
          }
        }
        match.phase = 'finished';
        match.outcome = outcome;
        match.ratingDelta = delta;
        match.ratingAfter = profile.rating;
        match.finishedAt = now;
      }

      if (!store.twentyOneMatches) store.twentyOneMatches = {};
      store.twentyOneMatches[player.playerId] = match;

      return { profile, match: serializeMatch(match), creditsReward, creditsAfter };
    });

    if (!payload) {
      res.status(400).json({ error: 'Не удалось начать партию.' });
      return;
    }
    res.json(payload);
  });

  app.post('/api/game/21/hit', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';

    const payload = await mutateStore((store) => {
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return { error: 'Некорректный игрок.', status: 400 as const };
      const match = store.twentyOneMatches?.[player.playerId];
      if (!match || match.phase !== 'playing') {
        return { error: 'Нет активной партии. Начни новую раздачу.', status: 409 as const };
      }

      const allCards = getCatalogCards(store);
      const cardMap = new Map(allCards.map((c) => [c.id, c]));
      const nextCardId = drawNextCardId(match.deckCardIds, allCards);
      match.playerHand.push(nextCardId);

      const pCards = match.playerHand
        .map((id) => cardMap.get(id))
        .filter((c): c is CardDefinition => Boolean(c));
      const pScore = scoreTwentyOneHand(pCards);

      let profile = getOrInitTwentyOneProfile(store, player);
      if (pScore.isBust) {
        const now = Date.now();
        const delta = calculateRatingDelta({
          outcome: 'loss',
          playerTotal: pScore.total,
          currentStreak: profile.streak,
        });
        profile = applyMatchResultToProfile(profile, 'loss', delta, now);
        saveTwentyOneProfile(store, profile, player.tgId);
        match.phase = 'finished';
        match.outcome = 'loss';
        match.ratingDelta = delta;
        match.ratingAfter = profile.rating;
        match.finishedAt = now;
      }

      return { profile, match: serializeMatch(match), drawnCardId: nextCardId };
    });

    if ('error' in payload) {
      res.status(payload.status ?? 400).json({ error: payload.error });
      return;
    }
    res.json(payload);
  });

  app.post('/api/game/21/stand', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';

    const payload = await mutateStore((store) => {
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return { error: 'Некорректный игрок.', status: 400 as const };
      const match = store.twentyOneMatches?.[player.playerId];
      if (!match || match.phase !== 'playing') {
        return { error: 'Нет активной партии. Начни новую раздачу.', status: 409 as const };
      }

      const allCards = getCatalogCards(store);
      const cardMap = new Map(allCards.map((c) => [c.id, c]));
      const pCards = match.playerHand
        .map((id) => cardMap.get(id))
        .filter((c): c is CardDefinition => Boolean(c));
      const pScore = scoreTwentyOneHand(pCards);

      const { drawsCount } = runBotTurn({
        botHandIds: match.botHand,
        deckCardIds: match.deckCardIds,
        cardMap,
        allCards,
      });

      const bCards = match.botHand
        .map((id) => cardMap.get(id))
        .filter((c): c is CardDefinition => Boolean(c));
      const outcome = resolveTwentyOneOutcome(pCards, bCards);

      let profile = getOrInitTwentyOneProfile(store, player);
      const now = Date.now();
      const delta = calculateRatingDelta({
        outcome,
        playerTotal: pScore.total,
        currentStreak: profile.streak,
      });
      const creditsReward = calculateCreditReward({
        outcome,
        playerTotal: pScore.total,
        currentStreak: profile.streak,
      });
      profile = applyMatchResultToProfile(profile, outcome, delta, now);
      saveTwentyOneProfile(store, profile, player.tgId);

      let creditsAfter: number | null = null;
      if (creditsReward > 0) {
        if (player.tgId && store.users[player.tgId]) {
          store.users[player.tgId].credits += creditsReward;
          creditsAfter = store.users[player.tgId].credits;
        } else if (!player.tgId) {
          const w = ensureWebWallet(store, player.playerId, player.displayName, now);
          w.credits += creditsReward;
          w.updatedAt = now;
        }
      }

      match.phase = 'finished';
      match.outcome = outcome;
      match.ratingDelta = delta;
      match.ratingAfter = profile.rating;
      match.botDrawsCount = drawsCount;
      match.finishedAt = now;

      return { profile, match: serializeMatch(match), creditsReward, creditsAfter };
    });

    if ('error' in payload) {
      res.status(payload.status ?? 400).json({ error: payload.error });
      return;
    }
    res.json(payload);
  });

  // --------------------------------------------------------------------------
  // Real-time Online Multiplayer: Online 21 (PvP) & Pack Opening Battles
  // --------------------------------------------------------------------------

  const pruneStaleOnlineRooms = (store: Awaited<ReturnType<typeof readStore>>, now: number) => {
    if (!store.packBattleRooms) store.packBattleRooms = {};
    if (!store.webWallets) store.webWallets = {};

    for (const [id, r] of Object.entries(store.packBattleRooms)) {
      const age = now - (r.finishedAt ?? r.createdAt);
      if (r.status === 'finished' && age > 20 * 60_000) {
        delete store.packBattleRooms[id];
      } else if (r.status === 'waiting' && age > 2 * 3600_000) {
        for (const p of r.players) {
          if (p.entryPaid > 0) {
            if (p.tgId && store.users[p.tgId]) {
              store.users[p.tgId].credits += p.entryPaid;
            } else if (store.webWallets[p.playerId]) {
              store.webWallets[p.playerId].credits += p.entryPaid;
            }
          }
        }
        delete store.packBattleRooms[id];
      }
    }
  };

  const getPlayerPackCredits = (
    store: Awaited<ReturnType<typeof readStore>>,
    player: { playerId: string; tgId: string | null },
    _clientCredits?: number
  ): number => {
    if (player.tgId) {
      return store.users[player.tgId]?.credits ?? 600;
    }
    if (!store.webWallets) store.webWallets = {};
    if (!store.webWallets[player.playerId]) {
      store.webWallets[player.playerId] = {
        playerId: player.playerId,
        credits: 600,
        ownedCounts: {},
        ownedSerials: {},
        updatedAt: Date.now(),
      };
    }
    return store.webWallets[player.playerId].credits;
  };

  const debitPlayerPackCredits = (
    store: Awaited<ReturnType<typeof readStore>>,
    player: { playerId: string; displayName: string; tgId: string | null },
    amount: number,
    now: number,
    clientCredits?: number
  ): boolean => {
    if (player.tgId) {
      if (!store.users[player.tgId]) {
        store.users[player.tgId] = createNewBotUser(
          {
            telegramId: player.tgId,
            username: player.displayName.startsWith('@') ? player.displayName.slice(1) : '',
            firstName: player.displayName,
          },
          now,
          store.resetEpoch ?? 0
        );
      }
      const user = store.users[player.tgId];
      if (user.credits < amount) return false;
      user.credits -= amount;
      return true;
    }

    const available = getPlayerPackCredits(store, player, clientCredits);
    const wallet = store.webWallets[player.playerId];
    if (available < amount) return false;
    wallet.credits = available - amount;
    wallet.updatedAt = now;
    return true;
  };

  const refundPlayerPackCredits = (
    store: Awaited<ReturnType<typeof readStore>>,
    player: { playerId: string; tgId: string | null },
    amount: number,
    now: number
  ) => {
    if (amount <= 0) return;
    if (player.tgId && store.users[player.tgId]) {
      store.users[player.tgId].credits += amount;
      return;
    }
    if (!store.webWallets) store.webWallets = {};
    if (store.webWallets[player.playerId]) {
      store.webWallets[player.playerId].credits += amount;
      store.webWallets[player.playerId].updatedAt = now;
    }
  };

  const finishPackBattleRoom = (
    store: Awaited<ReturnType<typeof readStore>>,
    room: PackBattleRoom,
    allCards: CardDefinition[],
    now: number
  ) => {
    const resolved = resolvePackBattleMatch({
      players: room.players,
      openCount: room.openCount,
      allCards,
      limitedMinted: store.limitedMinted ?? {},
      rng: () => crypto.randomInt(0, 1_000_000) / 1_000_000,
    });

    store.limitedMinted = resolved.updatedLimitedMinted;
    room.results = resolved.results;
    room.winnerId = resolved.winnerId;
    room.winnerName = resolved.winnerName;
    room.winReason = resolved.winReason;
    room.wheel = resolved.wheel;
    room.totalPotCardsCount = resolved.allDrops.length;
    room.status = 'finished';
    room.finishedAt = now;
    recordEconomyDetail(store, {
      type: 'pack_battle',
      roomId: room.roomId,
      winnerId: resolved.winnerId,
      results: resolved.results.map(({ playerId, drops }) => ({
        playerId,
        drops: drops.map(({ roundIndex, cardId, serialNumber }) => ({ roundIndex, cardId, serialNumber })),
      })),
    });

    for (const participant of room.players) {
      if (participant.tgId && store.users[participant.tgId]) {
        const u = store.users[participant.tgId];
        u.battlesPlayed = (u.battlesPlayed ?? 0) + 1;
        if (participant.playerId === resolved.winnerId) {
          store.users[participant.tgId] = checkpointBotUserIncome(
            u,
            allCards,
            now,
            store.resetEpoch ?? 0
          );
          const winnerUser = store.users[participant.tgId];
          winnerUser.battlesWon = (winnerUser.battlesWon ?? 0) + 1;
          for (const drop of resolved.allDrops) {
            winnerUser.ownedCounts[drop.cardId] =
              (winnerUser.ownedCounts[drop.cardId] ?? 0) + 1;
            if (typeof drop.serialNumber === 'number') {
              winnerUser.ownedSerials = addSerial(
                winnerUser.ownedSerials,
                drop.cardId,
                drop.serialNumber
              );
            }
          }
        }
      }
    }

    if (!resolved.winnerId.startsWith('tg:')) {
      if (!store.webWallets) store.webWallets = {};
      if (!store.webWallets[resolved.winnerId]) {
        store.webWallets[resolved.winnerId] = {
          playerId: resolved.winnerId,
          credits: 600,
          ownedCounts: {},
          ownedSerials: {},
          updatedAt: now,
        };
      }
      const w = store.webWallets[resolved.winnerId];
      for (const drop of resolved.allDrops) {
        w.ownedCounts[drop.cardId] = (w.ownedCounts[drop.cardId] ?? 0) + 1;
        if (typeof drop.serialNumber === 'number') {
          w.ownedSerials = addSerial(w.ownedSerials, drop.cardId, drop.serialNumber);
        }
      }
      w.updatedAt = now;
    }
  };

  // --- Server-authoritative Casino: Mines & Road Crossing ---
  const cryptoRng = () => crypto.randomInt(0, 1_000_000) / 1_000_000;

  app.get('/api/game/casino/state', async (req, res) => {
    const rawPlayerId = typeof req.query.playerId === 'string' ? req.query.playerId : '';
    const rawName = typeof req.query.playerName === 'string' ? req.query.playerName : '';
    const store = await readStore();
    const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
    if (!player) {
      res.status(400).json({ error: 'Не указан корректный идентификатор игрока.' });
      return;
    }
    const mines = store.casinoMines?.[player.playerId];
    const road = store.casinoRoad?.[player.playerId];
    const credits = player.tgId
      ? store.users[player.tgId]?.credits ?? 600
      : store.webWallets?.[player.playerId]?.credits ?? 600;
    res.json({
      credits,
      mines: mines ? serializeMinesState(mines) : null,
      road: road ? serializeRoadState(road) : null,
    });
  });

  app.post('/api/game/casino/mines/start', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';
    const bet = normalizeCasinoBet(body.bet);
    const mineCount = normalizeMineCount(body.mineCount);
    if (bet === null) {
      res.status(400).json({
        error: `Ставка должна быть от ${CASINO_MIN_BET} до ${CASINO_MAX_BET.toLocaleString('ru-RU')} кр.`,
      });
      return;
    }

    const payload = await mutateStore((store) => {
      const now = Date.now();
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return { error: 'Некорректный идентификатор игрока.', status: 400 as const };

      if (!store.casinoMines) store.casinoMines = {};
      const existing = store.casinoMines[player.playerId];
      if (existing && existing.status === 'playing') {
        return {
          error: 'У вас уже идёт раунд в Минах — завершите его или заберите выигрыш.',
          status: 409 as const,
        };
      }

      if (!debitPlayerPackCredits(store, player, bet, now)) {
        const available = getPlayerPackCredits(store, player);
        return {
          error: `Недостаточно кредитов (нужно ${bet} кр., у вас ${available} кр.).`,
          status: 400 as const,
        };
      }

      const round = createMinesRound({
        roundId: crypto.randomUUID(),
        playerId: player.playerId,
        bet,
        mineCount,
        now,
        rng: cryptoRng,
      });
      store.casinoMines[player.playerId] = round;
      recordEconomyDetail(store, {
        type: 'casino_mines_start',
        playerId: player.playerId,
        bet,
        mineCount,
      });

      const creditsAfter = getPlayerPackCredits(store, player);
      return {
        mines: serializeMinesState(round),
        creditsAfter,
        creditsDelta: -bet,
      };
    });

    if ('error' in payload) {
      res.status(payload.status ?? 400).json({ error: payload.error });
      return;
    }
    res.json(payload);
  });

  app.post('/api/game/casino/mines/reveal', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';
    const cellIndex = Number(body.cellIndex);

    const payload = await mutateStore((store) => {
      const now = Date.now();
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return { error: 'Некорректный игрок.', status: 400 as const };

      const current = store.casinoMines?.[player.playerId];
      if (!current || current.status !== 'playing') {
        return { error: 'Нет активного раунда в Минах. Сделайте ставку.', status: 409 as const };
      }

      const stepRes = stepMinesRound(current, cellIndex, now);
      if (!stepRes.ok) {
        return { error: stepRes.error, status: 400 as const };
      }

      store.casinoMines[player.playerId] = stepRes.round;
      let creditsDelta = 0;
      if (stepRes.round.status === 'won' && stepRes.round.payout > 0) {
        refundPlayerPackCredits(store, player, stepRes.round.payout, now);
        creditsDelta = stepRes.round.payout;
        recordEconomyDetail(store, {
          type: 'casino_mines_win',
          playerId: player.playerId,
          payout: stepRes.round.payout,
          multiplier: stepRes.round.multiplier,
        });
      } else if (stepRes.hitMine) {
        recordEconomyDetail(store, {
          type: 'casino_mines_bust',
          playerId: player.playerId,
          bet: stepRes.round.bet,
        });
      }

      const creditsAfter = getPlayerPackCredits(store, player);
      return {
        mines: serializeMinesState(stepRes.round),
        hitMine: stepRes.hitMine,
        creditsAfter,
        creditsDelta,
      };
    });

    if ('error' in payload) {
      res.status(payload.status ?? 400).json({ error: payload.error });
      return;
    }
    res.json(payload);
  });

  app.post('/api/game/casino/mines/cashout', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';

    const payload = await mutateStore((store) => {
      const now = Date.now();
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return { error: 'Некорректный игрок.', status: 400 as const };

      const current = store.casinoMines?.[player.playerId];
      if (!current) {
        return { error: 'Нет активного раунда в Минах.', status: 409 as const };
      }

      const cashRes = cashoutMinesRound(current, now);
      if (!cashRes.ok) {
        return { error: cashRes.error, status: 400 as const };
      }

      store.casinoMines[player.playerId] = cashRes.round;
      if (cashRes.round.payout > 0) {
        refundPlayerPackCredits(store, player, cashRes.round.payout, now);
        recordEconomyDetail(store, {
          type: 'casino_mines_cashout',
          playerId: player.playerId,
          payout: cashRes.round.payout,
          multiplier: cashRes.round.multiplier,
        });
      }

      const creditsAfter = getPlayerPackCredits(store, player);
      return {
        mines: serializeMinesState(cashRes.round),
        creditsAfter,
        creditsDelta: cashRes.round.payout,
      };
    });

    if ('error' in payload) {
      res.status(payload.status ?? 400).json({ error: payload.error });
      return;
    }
    res.json(payload);
  });

  app.post('/api/game/casino/road/start', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';
    const bet = normalizeCasinoBet(body.bet);
    const difficulty = normalizeRoadDifficulty(body.difficulty);
    if (bet === null) {
      res.status(400).json({
        error: `Ставка должна быть от ${CASINO_MIN_BET} до ${CASINO_MAX_BET.toLocaleString('ru-RU')} кр.`,
      });
      return;
    }

    const payload = await mutateStore((store) => {
      const now = Date.now();
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return { error: 'Некорректный идентификатор игрока.', status: 400 as const };

      if (!store.casinoRoad) store.casinoRoad = {};
      const existing = store.casinoRoad[player.playerId];
      if (existing && existing.status === 'playing') {
        return {
          error: 'У вас уже идёт переход дороги — завершите его или заберите выигрыш.',
          status: 409 as const,
        };
      }

      if (!debitPlayerPackCredits(store, player, bet, now)) {
        const available = getPlayerPackCredits(store, player);
        return {
          error: `Недостаточно кредитов (нужно ${bet} кр., у вас ${available} кр.).`,
          status: 400 as const,
        };
      }

      const round = createRoadRound({
        roundId: crypto.randomUUID(),
        playerId: player.playerId,
        bet,
        difficulty,
        now,
        rng: cryptoRng,
      });
      store.casinoRoad[player.playerId] = round;
      recordEconomyDetail(store, {
        type: 'casino_road_start',
        playerId: player.playerId,
        bet,
        difficulty,
      });

      const creditsAfter = getPlayerPackCredits(store, player);
      return {
        road: serializeRoadState(round),
        creditsAfter,
        creditsDelta: -bet,
      };
    });

    if ('error' in payload) {
      res.status(payload.status ?? 400).json({ error: payload.error });
      return;
    }
    res.json(payload);
  });

  app.post('/api/game/casino/road/step', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';

    const payload = await mutateStore((store) => {
      const now = Date.now();
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return { error: 'Некорректный игрок.', status: 400 as const };

      const current = store.casinoRoad?.[player.playerId];
      if (!current || current.status !== 'playing') {
        return { error: 'Нет активного перехода. Сделайте ставку.', status: 409 as const };
      }

      const stepRes = stepRoadRound(current, now);
      if (!stepRes.ok) {
        return { error: stepRes.error, status: 400 as const };
      }

      store.casinoRoad[player.playerId] = stepRes.round;
      let creditsDelta = 0;
      if (stepRes.round.status === 'won' && stepRes.round.payout > 0) {
        refundPlayerPackCredits(store, player, stepRes.round.payout, now);
        creditsDelta = stepRes.round.payout;
        recordEconomyDetail(store, {
          type: 'casino_road_win',
          playerId: player.playerId,
          payout: stepRes.round.payout,
          multiplier: stepRes.round.multiplier,
        });
      } else if (stepRes.crashed) {
        recordEconomyDetail(store, {
          type: 'casino_road_bust',
          playerId: player.playerId,
          bet: stepRes.round.bet,
          lane: stepRes.steppedLane,
        });
      }

      const creditsAfter = getPlayerPackCredits(store, player);
      return {
        road: serializeRoadState(stepRes.round),
        crashed: stepRes.crashed,
        creditsAfter,
        creditsDelta,
      };
    });

    if ('error' in payload) {
      res.status(payload.status ?? 400).json({ error: payload.error });
      return;
    }
    res.json(payload);
  });

  app.post('/api/game/casino/road/cashout', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';

    const payload = await mutateStore((store) => {
      const now = Date.now();
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return { error: 'Некорректный игрок.', status: 400 as const };

      const current = store.casinoRoad?.[player.playerId];
      if (!current) {
        return { error: 'Нет активного перехода.', status: 409 as const };
      }

      const cashRes = cashoutRoadRound(current, now);
      if (!cashRes.ok) {
        return { error: cashRes.error, status: 400 as const };
      }

      store.casinoRoad[player.playerId] = cashRes.round;
      if (cashRes.round.payout > 0) {
        refundPlayerPackCredits(store, player, cashRes.round.payout, now);
        recordEconomyDetail(store, {
          type: 'casino_road_cashout',
          playerId: player.playerId,
          payout: cashRes.round.payout,
          multiplier: cashRes.round.multiplier,
        });
      }

      const creditsAfter = getPlayerPackCredits(store, player);
      return {
        road: serializeRoadState(cashRes.round),
        creditsAfter,
        creditsDelta: cashRes.round.payout,
      };
    });

    if ('error' in payload) {
      res.status(payload.status ?? 400).json({ error: payload.error });
      return;
    }
    res.json(payload);
  });

  // Web & Mini App Shop endpoint (supports both Telegram users and Web players)
  app.post('/api/shop/buy', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const cardId = typeof body.cardId === 'string' ? body.cardId.trim() : SHOP_EPIK_CARD_ID;
    const currency: 'stars' | 'credits' = body.currency === 'stars' ? 'stars' : 'credits';
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId.trim() : '';
    const rawPlayerName =
      typeof body.playerName === 'string' && body.playerName.trim()
        ? body.playerName.trim().slice(0, 24)
        : 'Игрок';
    const rawClientCredits = Number(body.clientCredits);
    const rawClientStars = Number(body.clientStars);
    const rawInitData = String(req.headers['x-telegram-init-data'] || '').trim();
    const tgUser = rawInitData ? verifyTelegramInitData(rawInitData, getBotToken()) : null;

    if (tgUser) {
      const identity: TelegramIdentity = {
        telegramId: tgUser.id,
        username: tgUser.username,
        firstName: tgUser.firstName,
        lastName: tgUser.lastName,
      };
      const outcome = await mutateStore((store) => {
        const existing = store.users[identity.telegramId]
          ? hydrateUserWithTwentyOne(store, identity.telegramId, identity)
          : undefined;
        const allCards = getCatalogCards(store);
        const shopOffers = getEffectiveShopOffers(store, allCards);
        const shopPurchaseLimit = getStoreShopPurchaseLimit(store);
        const shopResetEpoch = getStoreShopResetEpoch(store);
        const usedFromStore = getPlayerShopPurchasesUsed(
          store,
          `tg:${identity.telegramId}`,
          existing
        );
        const preparedUser = existing
          ? {
              ...existing,
              shopPurchasesCount: usedFromStore,
              shopResetEpoch,
            }
          : undefined;
        const result = processBotShopPurchase({
          existingUser: preparedUser,
          identity,
          currency,
          cardId,
          allCards,
          resetEpoch: store.resetEpoch,
          shopOffers,
          shopPurchaseLimit,
          shopResetEpoch,
          limitedMinted: store.limitedMinted,
        });
        if (result.ok) {
          store.users[identity.telegramId] = result.user;
          if (!store.shopPurchases) store.shopPurchases = {};
          store.shopPurchases[`tg:${identity.telegramId}`] = {
            epoch: shopResetEpoch,
            count: result.shopPurchasesUsed,
          };
          if (typeof result.serialNumber === 'number' && result.card) {
            store.limitedMinted[result.card.id] = result.serialNumber;
          }
        }
        return {
          ...result,
          limitedMinted: { ...store.limitedMinted },
        };
      });

      if (!outcome.ok) {
        res.status(400).json({
          error: outcome.text,
          shopPurchasesUsed: outcome.shopPurchasesUsed,
          shopPurchaseLimit: outcome.shopPurchaseLimit,
        });
        return;
      }

      res.json({
        ok: true,
        message: outcome.text,
        card: outcome.card,
        serialNumber: outcome.serialNumber,
        credits: outcome.user.credits,
        starsCurrency: outcome.user.starsCurrency ?? 0,
        ownedCounts: outcome.user.ownedCounts,
        ownedSerials: outcome.user.ownedSerials ?? {},
        shopPurchasesUsed: outcome.shopPurchasesUsed,
        shopPurchaseLimit: outcome.shopPurchaseLimit,
        limitedMinted: outcome.limitedMinted,
      });
      return;
    }

    if (!/^web:[a-zA-Z0-9_-]{6,40}$/.test(rawPlayerId)) {
      res.status(400).json({
        error: 'Некорректный ID веб-игрока.',
      });
      return;
    }

    const webOutcome = await mutateStore((store) => {
      const now = Date.now();
      const allCards = getCatalogCards(store);
      const shopOffers = getEffectiveShopOffers(store, allCards);
      const shopPurchaseLimit = getStoreShopPurchaseLimit(store);
      const shopResetEpoch = getStoreShopResetEpoch(store);
      const usedBefore = getPlayerShopPurchasesUsed(store, rawPlayerId);

      const offer = shopOffers.find((o) => o.cardId === cardId);
      if (!offer) {
        return {
          ok: false as const,
          status: 404,
          error: 'Эта карта сейчас не продаётся в магазине.',
          shopPurchasesUsed: usedBefore,
          shopPurchaseLimit,
        };
      }
      const targetCard = allCards.find((c) => c.id === offer.cardId);
      if (!targetCard) {
        return {
          ok: false as const,
          status: 404,
          error: 'Товар временно недоступен.',
          shopPurchasesUsed: usedBefore,
          shopPurchaseLimit,
        };
      }
      if (usedBefore >= shopPurchaseLimit) {
        return {
          ok: false as const,
          status: 400,
          error: `Достигнут лимит покупок в магазине (${usedBefore}/${shopPurchaseLimit}). Дождитесь обновления лимита в админ-панели.`,
          shopPurchasesUsed: usedBefore,
          shopPurchaseLimit,
        };
      }
      if (isCardSoldOut(targetCard, store.limitedMinted)) {
        return {
          ok: false as const,
          status: 400,
          error: `Тираж карты «${targetCard.name}» полностью исчерпан.`,
          shopPurchasesUsed: usedBefore,
          shopPurchaseLimit,
        };
      }

      const wallet = ensureWebWallet(store, rawPlayerId, rawPlayerName, now);
      const safeClientCredits =
        Number.isFinite(rawClientCredits) && rawClientCredits >= 0
          ? Math.min(100_000_000, Math.floor(rawClientCredits))
          : 0;
      const safeClientStars =
        Number.isFinite(rawClientStars) && rawClientStars >= 0
          ? Math.min(1_000_000, Math.floor(rawClientStars))
          : 0;

      if (currency === 'stars') {
        const availableStars = Math.max(wallet.starsCurrency ?? 0, safeClientStars);
        if (availableStars < offer.costStars) {
          return {
            ok: false as const,
            status: 400,
            error: `Недостаточно звёзд. Нужно ${offer.costStars} зв., у вас ${availableStars} зв.`,
            shopPurchasesUsed: usedBefore,
            shopPurchaseLimit,
          };
        }
        wallet.starsCurrency = Math.max(0, availableStars - offer.costStars);
      } else {
        const availableCredits = Math.max(wallet.credits, safeClientCredits);
        if (availableCredits < offer.costCredits) {
          return {
            ok: false as const,
            status: 400,
            error: `Недостаточно кредитов. Нужно ${offer.costCredits.toLocaleString('ru-RU')} кр., у вас ${availableCredits.toLocaleString('ru-RU')} кр.`,
            shopPurchasesUsed: usedBefore,
            shopPurchaseLimit,
          };
        }
        wallet.credits = Math.max(0, availableCredits - offer.costCredits);
      }

      wallet.ownedCounts[targetCard.id] = (wallet.ownedCounts[targetCard.id] ?? 0) + 1;
      let serialNumber: number | undefined;
      if (targetCard.isNft || typeof targetCard.maxSupply === 'number') {
        serialNumber = Math.max(0, Math.floor(store.limitedMinted[targetCard.id] ?? 0)) + 1;
        store.limitedMinted[targetCard.id] = serialNumber;
        wallet.ownedSerials = addSerial(wallet.ownedSerials, targetCard.id, serialNumber);
      }
      wallet.updatedAt = now;

      const usedAfter = usedBefore + 1;
      if (!store.shopPurchases) store.shopPurchases = {};
      store.shopPurchases[rawPlayerId] = {
        epoch: shopResetEpoch,
        count: usedAfter,
      };

      return {
        ok: true as const,
        card: targetCard,
        serialNumber,
        credits: wallet.credits,
        starsCurrency: wallet.starsCurrency ?? 0,
        ownedCounts: { ...wallet.ownedCounts },
        ownedSerials: { ...wallet.ownedSerials },
        shopPurchasesUsed: usedAfter,
        shopPurchaseLimit,
        limitedMinted: { ...store.limitedMinted },
      };
    });

    if (!webOutcome.ok) {
      res.status(webOutcome.status).json({
        error: webOutcome.error,
        shopPurchasesUsed: webOutcome.shopPurchasesUsed,
        shopPurchaseLimit: webOutcome.shopPurchaseLimit,
      });
      return;
    }

    res.json({
      ok: true,
      card: webOutcome.card,
      serialNumber: webOutcome.serialNumber,
      credits: webOutcome.credits,
      starsCurrency: webOutcome.starsCurrency,
      ownedCounts: webOutcome.ownedCounts,
      ownedSerials: webOutcome.ownedSerials,
      shopPurchasesUsed: webOutcome.shopPurchasesUsed,
      shopPurchaseLimit: webOutcome.shopPurchaseLimit,
      limitedMinted: webOutcome.limitedMinted,
      message: `Куплено: ${webOutcome.card.name}! Покупок в магазине: ${webOutcome.shopPurchasesUsed}/${webOutcome.shopPurchaseLimit}.`,
    });
  });

  app.get('/api/online/lobby', async (req, res) => {
    const rawPlayerId = typeof req.query.playerId === 'string' ? req.query.playerId : '';
    const rawName = typeof req.query.playerName === 'string' ? req.query.playerName : '';
    let store = await readStore();
    const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
    if (player && !player.tgId) {
      const hasWallet = Boolean(store.webWallets?.[player.playerId]);
      const cleanName = player.displayName.trim();
      const currentProfileName = store.twentyOneProfiles?.[player.playerId]?.displayName?.trim() ?? '';
      const needsNameSync = Boolean(cleanName && cleanName !== 'Игрок' && currentProfileName !== cleanName);
      if (!hasWallet || needsNameSync) {
        await mutateStore((mut) => {
          ensureWebWallet(mut, player.playerId, player.displayName);
        });
        store = await readStore();
      }
    }
    const viewerId = player?.playerId ?? '';
    const lobby = buildOnlineLobbyPayload(store, viewerId);
    const webWallet =
      player && !player.tgId ? store.webWallets?.[player.playerId] ?? null : null;
    res.json({ ...lobby, viewerId, webWallet });
  });

  // --- Online Pack Opening Battles / Case Battle (with Tie-Breaker Fortune Wheel) ---
  app.post('/api/online/pack-battle/rooms', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';
    const openCount = normalizePackBattleOpenCount(body.openCount);
    const maxPlayers = normalizePackBattleMaxPlayers(body.maxPlayers);
    const clientCredits = typeof body.clientCredits === 'number' ? body.clientCredits : undefined;
    const entryCost = getPackBattleEntryCost(openCount);

    const payload = await mutateStore((store) => {
      const now = Date.now();
      pruneStaleOnlineRooms(store, now);
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return { error: 'Некорректный идентификатор игрока.', status: 400 as const };

      if (!debitPlayerPackCredits(store, player, entryCost, now, clientCredits)) {
        const currentCredits = getPlayerPackCredits(store, player, clientCredits);
        return {
          error: `Недостаточно кредитов (нужно ${entryCost} кр., у вас ${currentCredits} кр.).`,
          status: 400 as const,
        };
      }

      const roomId = crypto.randomBytes(3).toString('hex').toUpperCase();
      const room: PackBattleRoom = {
        roomId,
        hostId: player.playerId,
        openCount,
        maxPlayers,
        entryCost,
        status: 'waiting',
        players: [
          {
            playerId: player.playerId,
            displayName: player.displayName,
            tgId: player.tgId,
            entryPaid: entryCost,
            joinedAt: now,
          },
        ],
        results: [],
        winnerId: null,
        winnerName: null,
        winReason: null,
        wheel: null,
        totalPotCardsCount: 0,
        createdAt: now,
        finishedAt: null,
      };

      store.packBattleRooms[roomId] = room;
      const creditsAfter = getPlayerPackCredits(store, player);
      return { room, creditsAfter, creditsDelta: -entryCost };
    });

    if ('error' in payload) {
      res.status(payload.status ?? 400).json({ error: payload.error });
      return;
    }
    void broadcastOnlineSync();
    res.json(payload);
  });

  app.post('/api/online/pack-battle/rooms/:roomId/join', async (req, res) => {
    const roomId = String(req.params.roomId || '').trim().toUpperCase();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';
    const clientCredits = typeof body.clientCredits === 'number' ? body.clientCredits : undefined;

    const payload = await mutateStore((store) => {
      const now = Date.now();
      pruneStaleOnlineRooms(store, now);
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return { error: 'Некорректный идентификатор игрока.', status: 400 as const };

      const room = store.packBattleRooms[roomId];
      if (!room) return { error: 'Комната не найдена.', status: 404 as const };
      if (room.players.some((p) => p.playerId === player.playerId)) {
        return { room, creditsAfter: getPlayerPackCredits(store, player), creditsDelta: 0 };
      }
      if (room.status !== 'waiting' || room.players.length >= room.maxPlayers) {
        return { error: 'Комната уже заполнена или завершилась.', status: 409 as const };
      }

      if (!debitPlayerPackCredits(store, player, room.entryCost, now, clientCredits)) {
        const currentCredits = getPlayerPackCredits(store, player, clientCredits);
        return {
          error: `Недостаточно кредитов (нужно ${room.entryCost} кр., у вас ${currentCredits} кр.).`,
          status: 400 as const,
        };
      }

      room.players.push({
        playerId: player.playerId,
        displayName: player.displayName,
        tgId: player.tgId,
        entryPaid: room.entryCost,
        joinedAt: now,
      });

      if (room.players.length >= room.maxPlayers) {
        const allCards = getCatalogCards(store);
        finishPackBattleRoom(store, room, allCards, now);
      }

      const creditsAfter = getPlayerPackCredits(store, player);
      return { room, creditsAfter, creditsDelta: -room.entryCost };
    });

    if ('error' in payload) {
      res.status(payload.status ?? 400).json({ error: payload.error });
      return;
    }
    void broadcastOnlineSync();
    res.json(payload);
  });

  app.post('/api/online/pack-battle/rooms/:roomId/start', async (req, res) => {
    const roomId = String(req.params.roomId || '').trim().toUpperCase();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';

    const payload = await mutateStore((store) => {
      const now = Date.now();
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return { error: 'Некорректный игрок.', status: 400 as const };

      const room = store.packBattleRooms[roomId];
      if (!room) return { error: 'Комната не найдена.', status: 404 as const };
      if (room.hostId !== player.playerId) {
        return { error: 'Только создатель может запустить досрочно.', status: 403 as const };
      }
      if (room.status !== 'waiting' || room.players.length < 2) {
        return { error: 'Для старта нужно минимум 2 игрока.', status: 409 as const };
      }

      const allCards = getCatalogCards(store);
      finishPackBattleRoom(store, room, allCards, now);
      return { room };
    });

    if ('error' in payload) {
      res.status(payload.status ?? 400).json({ error: payload.error });
      return;
    }
    void broadcastOnlineSync();
    res.json(payload);
  });

  app.post('/api/online/pack-battle/rooms/:roomId/leave', async (req, res) => {
    const roomId = String(req.params.roomId || '').trim().toUpperCase();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';

    const payload = await mutateStore((store) => {
      const now = Date.now();
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return { creditsAfter: null, creditsDelta: 0 };

      const room = store.packBattleRooms[roomId];
      if (!room || room.status !== 'waiting') {
        return { creditsAfter: getPlayerPackCredits(store, player), creditsDelta: 0 };
      }

      const idx = room.players.findIndex((p) => p.playerId === player.playerId);
      if (idx === -1) {
        return { creditsAfter: getPlayerPackCredits(store, player), creditsDelta: 0 };
      }

      const [removed] = room.players.splice(idx, 1);
      refundPlayerPackCredits(store, removed, removed.entryPaid, now);

      if (room.players.length === 0) {
        delete store.packBattleRooms[roomId];
      } else if (room.hostId === player.playerId) {
        room.hostId = room.players[0].playerId;
      }

      return { creditsAfter: getPlayerPackCredits(store, player), creditsDelta: removed.entryPaid };
    });

    void broadcastOnlineSync();
    res.json({ ok: true, ...payload });
  });

  app.post('/api/cards', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const damage = Number(body.damage);
    const defense = Number(body.defense);
    const stars = Number(body.stars) as StarRarity;
    const cardClass = typeof body.cardClass === 'string' ? body.cardClass.trim() : '';
    const collection = typeof body.collection === 'string' ? body.collection.trim() : '';
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    const frameMode: CardFrameMode =
      body.frameMode === 'raw-card' ||
      body.frameMode === 'tactical-frame' ||
      body.frameMode === 'kawaii-frame'
        ? body.frameMode
        : 'raw-card';
    const ability =
      typeof body.ability === 'string' && body.ability.trim()
        ? body.ability.trim().slice(0, 140)
        : undefined;

    const validation = validateNewCardInput({
      name,
      damage,
      defense,
      stars,
      cardClass,
      collection,
      imageUrl,
      frameMode,
    });

    if (!validation.valid) {
      res.status(400).json({ error: validation.errors.join(' ') });
      return;
    }

    const isSafeImage =
      /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(imageUrl) ||
      imageUrl.startsWith('/assets/');
    if (!isSafeImage || imageUrl.length > 3_500_000) {
      res.status(400).json({ error: 'Неподдерживаемый формат или размер изображения карточки.' });
      return;
    }

    const requestedId = typeof body.id === 'string' ? body.id.trim() : '';
    const safeId = /^[a-zA-Z0-9_-]{4,48}$/.test(requestedId)
      ? requestedId
      : `c-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;

    const rawMaxSupply = Number(body.maxSupply);
    const maxSupply =
      Number.isInteger(rawMaxSupply) && rawMaxSupply >= 1 && rawMaxSupply <= 10000
        ? rawMaxSupply
        : undefined;
    const isNft = Boolean(body.isNft);

    const newCard: CardDefinition = {
      id: safeId,
      name,
      stars,
      damage,
      defense,
      cardClass,
      collection,
      ...(ability ? { ability } : {}),
      ...(isNft ? { isNft: true } : {}),
      ...(typeof maxSupply === 'number' ? { maxSupply } : {}),
      imageUrl,
      frameMode,
      isCustom: true,
      createdAt:
        typeof body.createdAt === 'number' && Number.isFinite(body.createdAt)
          ? body.createdAt
          : Date.now(),
    };

    const stored = await mutateStore((store) => {
      const existing = store.customCards.find((c) => c.id === newCard.id);
      if (existing) return existing;
      store.customCards = [newCard, ...store.customCards];
      return newCard;
    });

    res.status(201).json({ card: stored });
  });

  app.delete('/api/cards/:cardId', async (req, res) => {
    const cardId = String(req.params.cardId || '').trim();
    if (!/^[a-zA-Z0-9_-]{3,48}$/.test(cardId)) {
      res.status(400).json({ error: 'Некорректный ID карточки' });
      return;
    }

    const removed = await mutateStore((store) => {
      const before = store.customCards.length;
      store.customCards = store.customCards.filter((c) => c.id !== cardId);
      return store.customCards.length !== before;
    });

    if (!removed) {
      res.status(404).json({ error: 'Карточка не найдена' });
      return;
    }
    res.json({ ok: true });
  });

  // Global limited card supply tracking & atomic minting
  app.get('/api/limited-status', async (_req, res) => {
    const store = await readStore();
    res.json({ limitedMinted: store.limitedMinted });
  });

  app.post('/api/limited/mint', async (req, res) => {
    const cardId = typeof req.body?.cardId === 'string' ? req.body.cardId.trim() : '';
    const count = Math.max(1, Math.min(5, Math.floor(Number(req.body?.count) || 1)));
    const storeNow = await readStore();
    const allCards = getCatalogCards(storeNow);
    const card = allCards.find((c) => c.id === cardId);

    if (!card || (typeof card.maxSupply !== 'number' && !card.isNft)) {
      res.status(400).json({ error: 'Карта не имеет серийного номера' });
      return;
    }

    const result = await mutateStore((store) => {
      const currentMinted = Math.max(0, Math.floor(store.limitedMinted[cardId] ?? 0));
      const hasSupplyCap = typeof card.maxSupply === 'number';
      const remaining = hasSupplyCap ? Math.max(0, card.maxSupply! - currentMinted) : count;
      if (hasSupplyCap && remaining <= 0) {
        return {
          mintedSerials: [] as number[],
          limitedMinted: { ...store.limitedMinted },
          soldOut: true,
        };
      }
      const grantCount = Math.min(count, remaining);
      const mintedSerials: number[] = [];
      for (let i = 1; i <= grantCount; i++) {
        mintedSerials.push(currentMinted + i);
      }
      store.limitedMinted[cardId] = currentMinted + grantCount;
      return {
        mintedSerials,
        limitedMinted: { ...store.limitedMinted },
        soldOut: hasSupplyCap && store.limitedMinted[cardId] >= card.maxSupply!,
      };
    });

    res.json(result);
  });

  // Shared Player Market API (4★+ cards only; supports both web players and verified Telegram Mini App users)
  app.get('/api/market', async (req, res) => {
    const playerId = typeof req.query.playerId === 'string' ? req.query.playerId.trim() : '';
    const store = await readStore();
    const activeListings = store.marketListings
      .filter((l) => l.status === 'active')
      .sort((a, b) => b.createdAt - a.createdAt);
    const recentSales = store.marketListings
      .filter((l) => l.status === 'sold')
      .sort((a, b) => (b.soldAt ?? b.createdAt) - (a.soldAt ?? a.createdAt))
      .slice(0, 12);
    const pendingPayout =
      playerId && /^web:[a-zA-Z0-9_-]{6,40}$/.test(playerId)
        ? Math.max(0, Math.floor(store.pendingPayouts[playerId] ?? 0))
        : 0;

    res.json({
      listings: activeListings,
      recentSales,
      limitedMinted: store.limitedMinted,
      pendingPayout,
    });
  });

  app.post('/api/market/listings', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const cardId = typeof body.cardId === 'string' ? body.cardId.trim() : '';
    const requestedSellerId = typeof body.sellerId === 'string' ? body.sellerId.trim() : '';
    const rawSellerName =
      typeof body.sellerName === 'string' && body.sellerName.trim()
        ? body.sellerName.trim().slice(0, 24)
        : 'Игрок';
    const rawPrice = Number(body.price);
    const rawSerial =
      body.serialNumber !== undefined && body.serialNumber !== null && body.serialNumber !== ''
        ? Number(body.serialNumber)
        : undefined;

    const rawInitData = String(req.headers['x-telegram-init-data'] || '').trim();
    const tgUser = rawInitData ? verifyTelegramInitData(rawInitData, getBotToken()) : null;
    const isTgSeller = Boolean(tgUser);
    const sellerId = tgUser ? `tg:${tgUser.id}` : requestedSellerId;
    const sellerName = tgUser
      ? (tgUser.username ? `@${tgUser.username}` : tgUser.firstName)
      : rawSellerName;

    if (!isTgSeller && !/^web:[a-zA-Z0-9_-]{6,40}$/.test(sellerId)) {
      res.status(400).json({ error: 'Некорректный ID продавца.' });
      return;
    }

    const result = await mutateStore((store) => {
      const allCards = getCatalogCards(store);
      const card = allCards.find((c) => c.id === cardId);

      let ownedCountForCheck = 1;
      let ownedSerialsForCheck =
        rawSerial !== undefined && Number.isInteger(rawSerial) && rawSerial > 0
          ? [rawSerial]
          : [];

      let tgSellerRecord = tgUser ? store.users[tgUser.id] : undefined;
      if (tgUser && !tgSellerRecord) {
        tgSellerRecord = hydrateUserWithTwentyOne(store, tgUser.id, {
          telegramId: tgUser.id,
          username: tgUser.username,
          firstName: tgUser.firstName,
          lastName: tgUser.lastName,
        });
        store.users[tgUser.id] = tgSellerRecord;
      }
      if (tgUser && tgSellerRecord) {
        ownedCountForCheck = tgSellerRecord.ownedCounts[cardId] ?? 0;
        ownedSerialsForCheck = tgSellerRecord.ownedSerials?.[cardId] ?? [];
      }

      const check = validateMarketListingInput({
        card,
        price: rawPrice,
        ownedCount: ownedCountForCheck,
        ownedSerials: ownedSerialsForCheck,
        serialNumber: rawSerial,
      });

      if (!check.valid || !card) {
        return { ok: false as const, error: check.error || 'Не удалось создать лот.' };
      }

      if (typeof check.serialNumber === 'number') {
        const alreadyListed = store.marketListings.some(
          (l) =>
            l.status === 'active' &&
            l.cardId === card.id &&
            l.serialNumber === check.serialNumber
        );
        if (alreadyListed) {
          return {
            ok: false as const,
            error: `Экземпляр #${check.serialNumber} уже выставлен на рынке.`,
          };
        }
      }

      if (tgUser && tgSellerRecord) {
        const cp = checkpointBotUserIncome(tgSellerRecord, allCards, Date.now(), store.resetEpoch);
        Object.assign(tgSellerRecord, cp);
        const nextQty = Math.max(0, (tgSellerRecord.ownedCounts[card.id] ?? 0) - 1);
        if (nextQty > 0) tgSellerRecord.ownedCounts[card.id] = nextQty;
        else delete tgSellerRecord.ownedCounts[card.id];
        tgSellerRecord.ownedSerials = removeOneSerial(
          tgSellerRecord.ownedSerials,
          card.id,
          check.serialNumber
        );
        tgSellerRecord.lastActiveAt = Date.now();
        store.users[tgUser.id] = tgSellerRecord;
      } else if (!tgUser && sellerId.startsWith('web:') && store.webWallets?.[sellerId]) {
        const w = store.webWallets[sellerId];
        if ((w.ownedCounts[card.id] ?? 0) > 0) {
          const nextQty = Math.max(0, (w.ownedCounts[card.id] ?? 0) - 1);
          if (nextQty > 0) w.ownedCounts[card.id] = nextQty;
          else delete w.ownedCounts[card.id];
          w.ownedSerials = removeOneSerial(w.ownedSerials, card.id, check.serialNumber);
          w.updatedAt = Date.now();
        }
      }

      const listing: MarketListing = {
        id: `m-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
        shortCode: nextShortCode(store.marketListings),
        cardId: card.id,
        cardName: card.name,
        stars: card.stars,
        ...(check.serialNumber !== undefined ? { serialNumber: check.serialNumber } : {}),
        sellerId,
        sellerName,
        price: check.price,
        createdAt: Date.now(),
        status: 'active',
      };
      store.marketListings.unshift(listing);
      return { ok: true as const, listing };
    });

    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ listing: result.listing });
  });

  app.post('/api/market/listings/:id/buy', async (req, res) => {
    const listingId = String(req.params.id || '').trim();
    const requestedBuyerId = typeof req.body?.buyerId === 'string' ? req.body.buyerId.trim() : '';
    const rawBuyerName =
      typeof req.body?.buyerName === 'string' && req.body.buyerName.trim()
        ? req.body.buyerName.trim().slice(0, 24)
        : 'Игрок';
    const requestedBuyerCredits = Number(req.body?.buyerCredits);

    const rawInitData = String(req.headers['x-telegram-init-data'] || '').trim();
    const tgUser = rawInitData ? verifyTelegramInitData(rawInitData, getBotToken()) : null;
    const isTgBuyer = Boolean(tgUser);
    const buyerId = tgUser ? `tg:${tgUser.id}` : requestedBuyerId;
    const buyerName = tgUser
      ? (tgUser.username ? `@${tgUser.username}` : tgUser.firstName)
      : rawBuyerName;

    if (!isTgBuyer && !/^web:[a-zA-Z0-9_-]{6,40}$/.test(buyerId)) {
      res.status(400).json({ error: 'Некорректный ID покупателя.' });
      return;
    }

    const result = await mutateStore((store) => {
      const idx = store.marketListings.findIndex((l) => l.id === listingId);
      if (idx === -1) {
        return { ok: false as const, status: 404, error: 'Лот не найден.' };
      }
      const listing = store.marketListings[idx];
      if (listing.status !== 'active') {
        return { ok: false as const, status: 409, error: 'Лот уже продан или снят с продажи.' };
      }
      if (listing.sellerId === buyerId) {
        return { ok: false as const, status: 400, error: 'Нельзя купить собственный лот.' };
      }

      const allCards = getCatalogCards(store);
      if (tgUser) {
        const buyerRecord = store.users[tgUser.id] ?? createNewBotUser({
          telegramId: tgUser.id,
          username: tgUser.username,
          firstName: tgUser.firstName,
          lastName: tgUser.lastName,
        });
        if (buyerRecord.credits < listing.price) {
          return { ok: false as const, status: 400, error: 'Недостаточно кредитов для покупки.' };
        }
        const prevIncome = calculateTotalIncomePerSecond(allCards, buyerRecord.ownedCounts);
        const cp = checkpointBotUserIncome(buyerRecord, allCards, Date.now(), store.resetEpoch);
        Object.assign(buyerRecord, cp);
        buyerRecord.credits = Math.max(0, buyerRecord.credits - listing.price);
        buyerRecord.ownedCounts[listing.cardId] = (buyerRecord.ownedCounts[listing.cardId] ?? 0) + 1;
        buyerRecord.ownedSerials = addSerial(
          buyerRecord.ownedSerials,
          listing.cardId,
          listing.serialNumber
        );
        buyerRecord.lastActiveAt = Date.now();
        if (prevIncome === 0) buyerRecord.lastFarmClaimAt = Date.now();
        store.users[tgUser.id] = buyerRecord;
      } else if (!Number.isFinite(requestedBuyerCredits) || requestedBuyerCredits < listing.price) {
        return { ok: false as const, status: 400, error: 'Недостаточно кредитов для покупки.' };
      } else {
        const buyerWallet = ensureWebWallet(store, buyerId, buyerName);
        if (buyerWallet.credits >= listing.price) {
          buyerWallet.credits = Math.max(0, buyerWallet.credits - listing.price);
        }
        buyerWallet.ownedCounts[listing.cardId] =
          (buyerWallet.ownedCounts[listing.cardId] ?? 0) + 1;
        buyerWallet.ownedSerials = addSerial(
          buyerWallet.ownedSerials,
          listing.cardId,
          listing.serialNumber
        );
        buyerWallet.updatedAt = Date.now();
      }

      const soldListing: MarketListing = {
        ...listing,
        status: 'sold',
        buyerId,
        buyerName,
        soldAt: Date.now(),
      };
      store.marketListings[idx] = soldListing;

      let notifySellerId: string | undefined;
      if (listing.sellerId.startsWith('tg:')) {
        const tgId = listing.sellerId.slice(3);
        const seller = store.users[tgId];
        if (seller) {
          seller.credits += listing.price;
          notifySellerId = tgId;
        }
      } else {
        store.pendingPayouts[listing.sellerId] =
          (store.pendingPayouts[listing.sellerId] ?? 0) + listing.price;
      }

      const card = allCards.find((c) => c.id === listing.cardId);

      return {
        ok: true as const,
        listing: soldListing,
        card,
        paidCredits: listing.price,
        notifySellerId,
      };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    const token = getBotToken();
    if (token && result.notifySellerId) {
      try {
        await callTelegramApi(token, 'sendMessage', {
          chat_id: Number(result.notifySellerId),
          text:
            `💰 Твой лот #${result.listing.shortCode} (${result.listing.cardName}) куплен игроком ${buyerName}!\n` +
            `Начислено: +${result.paidCredits.toLocaleString('ru-RU')} кр.`,
        });
      } catch {
        // Ignore DM error if seller blocked bot
      }
    }

    res.json({
      listing: result.listing,
      card: result.card,
      paidCredits: result.paidCredits,
    });
  });

  app.post('/api/market/listings/:id/cancel', async (req, res) => {
    const listingId = String(req.params.id || '').trim();
    const requestedId = typeof req.body?.requesterId === 'string' ? req.body.requesterId.trim() : '';

    const rawInitData = String(req.headers['x-telegram-init-data'] || '').trim();
    const tgUser = rawInitData ? verifyTelegramInitData(rawInitData, getBotToken()) : null;
    const isTgRequester = Boolean(tgUser);
    const requesterId = tgUser ? `tg:${tgUser.id}` : requestedId;

    if (!isTgRequester && !/^web:[a-zA-Z0-9_-]{6,40}$/.test(requesterId)) {
      res.status(400).json({ error: 'Некорректный ID игрока.' });
      return;
    }

    const result = await mutateStore((store) => {
      const idx = store.marketListings.findIndex((l) => l.id === listingId);
      if (idx === -1) {
        return { ok: false as const, status: 404, error: 'Лот не найден.' };
      }
      const listing = store.marketListings[idx];
      if (listing.status !== 'active') {
        return { ok: false as const, status: 409, error: 'Лот уже не активен.' };
      }
      if (listing.sellerId !== requesterId) {
        return { ok: false as const, status: 403, error: 'Можно снимать только свои лоты.' };
      }
      if (tgUser) {
        const owner = store.users[tgUser.id];
        if (owner) {
          const allCards = getCatalogCards(store);
          const cp = checkpointBotUserIncome(owner, allCards, Date.now(), store.resetEpoch);
          Object.assign(owner, cp);
          owner.ownedCounts[listing.cardId] = (owner.ownedCounts[listing.cardId] ?? 0) + 1;
          owner.ownedSerials = addSerial(owner.ownedSerials, listing.cardId, listing.serialNumber);
          store.users[tgUser.id] = owner;
        }
      } else if (requesterId.startsWith('web:')) {
        const ownerWallet = ensureWebWallet(store, requesterId);
        ownerWallet.ownedCounts[listing.cardId] =
          (ownerWallet.ownedCounts[listing.cardId] ?? 0) + 1;
        ownerWallet.ownedSerials = addSerial(
          ownerWallet.ownedSerials,
          listing.cardId,
          listing.serialNumber
        );
        ownerWallet.updatedAt = Date.now();
      }
      const cancelled: MarketListing = { ...listing, status: 'cancelled' };
      store.marketListings[idx] = cancelled;
      return { ok: true as const, listing: cancelled };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ listing: result.listing });
  });

  app.post('/api/market/claim-payout', async (req, res) => {
    const playerId = typeof req.body?.playerId === 'string' ? req.body.playerId.trim() : '';
    if (!/^web:[a-zA-Z0-9_-]{6,40}$/.test(playerId)) {
      res.status(400).json({ error: 'Некорректный ID игрока.' });
      return;
    }
    const claimed = await mutateStore((store) => {
      const amount = Math.max(0, Math.floor(store.pendingPayouts[playerId] ?? 0));
      if (amount > 0) {
        delete store.pendingPayouts[playerId];
        const wallet = ensureWebWallet(store, playerId);
        wallet.credits += amount;
        wallet.updatedAt = Date.now();
      }
      return amount;
    });
    res.json({ claimedCredits: claimed });
  });

  // --- Player-to-Player Asynchronous Trades (Cards & Credits) ---
  app.get('/api/trades/players', async (req, res) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q : '';
    const rawPlayerId = typeof req.query.playerId === 'string' ? req.query.playerId : '';
    const store = await readStore();
    const caller = resolveTwentyOnePlayer(req, rawPlayerId, '', store.users);
    const allCards = getCatalogCards(store);
    const players = buildTradePlayerDirectory({
      users: store.users,
      webWallets: store.webWallets,
      profiles: store.twentyOneProfiles,
      allCards,
      excludePlayerId: caller?.playerId,
      query: rawQuery,
      limit: 40,
    });
    res.json({ players });
  });

  app.get('/api/trades', async (req, res) => {
    const rawPlayerId = typeof req.query.playerId === 'string' ? req.query.playerId : '';
    const store = await readStore();
    const caller = resolveTwentyOnePlayer(req, rawPlayerId, '', store.users);
    if (!caller) {
      res.json({ incoming: [], outgoing: [], history: [] });
      return;
    }
    res.json(filterTradesForPlayer(store.tradeOffers, caller.playerId));
  });

  app.post('/api/trades', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawFromPlayerId = typeof body.fromPlayerId === 'string' ? body.fromPlayerId : '';
    const rawFromName = typeof body.fromPlayerName === 'string' ? body.fromPlayerName : '';
    const toPlayerId = typeof body.toPlayerId === 'string' ? body.toPlayerId.trim() : '';
    const rawNote = typeof body.note === 'string' ? body.note.trim().slice(0, MAX_TRADE_NOTE_LENGTH) : '';

    if (!/^((tg:\d{1,20})|(web:[a-zA-Z0-9_-]{6,40}))$/.test(toPlayerId)) {
      res.status(400).json({ error: 'Выберите корректного получателя трейда.' });
      return;
    }

    const result = await mutateStore((store) => {
      const now = Date.now();
      const caller = resolveTwentyOnePlayer(req, rawFromPlayerId, rawFromName, store.users);
      if (!caller) {
        return { ok: false as const, status: 401, error: 'Не удалось определить профиль отправителя.' };
      }
      if (caller.playerId === toPlayerId) {
        return { ok: false as const, status: 400, error: 'Нельзя отправить трейд самому себе.' };
      }

      if (!Array.isArray(store.tradeOffers)) store.tradeOffers = [];
      const pendingOutgoingCount = store.tradeOffers.filter(
        (t) => t.status === 'pending' && t.fromPlayerId === caller.playerId
      ).length;
      if (pendingOutgoingCount >= MAX_PENDING_TRADES_OUTGOING) {
        return {
          ok: false as const,
          status: 400,
          error: `У вас уже максимум активных исходящих трейдов (${MAX_PENDING_TRADES_OUTGOING}).`,
        };
      }

      const allCards = getCatalogCards(store);
      if (caller.tgId && !store.users[caller.tgId]) {
        const rawInit = String(req.headers['x-telegram-init-data'] || '').trim();
        const verifiedTg = rawInit ? verifyTelegramInitData(rawInit, getBotToken()) : null;
        if (verifiedTg && verifiedTg.id === caller.tgId) {
          store.users[caller.tgId] = hydrateUserWithTwentyOne(store, caller.tgId, {
            telegramId: verifiedTg.id,
            username: verifiedTg.username,
            firstName: verifiedTg.firstName,
            lastName: verifiedTg.lastName,
          });
        }
      }
      if (!caller.tgId && /^web:[a-zA-Z0-9_-]{6,40}$/.test(caller.playerId)) {
        ensureWebWallet(store, caller.playerId, caller.displayName, now);
      }
      const fromInventory = readPlayerTradeInventory(store, caller.playerId, allCards, now);
      if (!fromInventory) {
        return {
          ok: false as const,
          status: 400,
          error: caller.tgId
            ? 'Профиль в боте не найден. Сначала откройте бота и нажмите /start.'
            : 'Не удалось инициализировать инвентарь игрока.',
        };
      }
      const toInventory = readPlayerTradeInventory(store, toPlayerId, allCards, now);
      if (!toInventory) {
        return { ok: false as const, status: 404, error: 'Получатель не найден.' };
      }

      const offerSide = validateAndResolveTradeSide({
        rawCredits: body.offerCredits,
        rawCardId: typeof body.offerCardId === 'string' ? body.offerCardId : undefined,
        rawSerialNumber:
          typeof body.offerSerialNumber === 'number' ? body.offerSerialNumber : undefined,
        allCards,
        inventory: fromInventory,
        ownerLabel: 'yours',
      });
      if (!offerSide.ok) {
        return { ok: false as const, status: 400, error: offerSide.error };
      }

      const requestSide = validateAndResolveTradeSide({
        rawCredits: body.requestCredits,
        rawCardId: typeof body.requestCardId === 'string' ? body.requestCardId : undefined,
        rawSerialNumber:
          typeof body.requestSerialNumber === 'number' ? body.requestSerialNumber : undefined,
        allCards,
        inventory: toInventory,
        ownerLabel: 'target',
      });
      if (!requestSide.ok) {
        return { ok: false as const, status: 400, error: requestSide.error };
      }

      if (!hasTradeSideAsset(offerSide.side) || !hasTradeSideAsset(requestSide.side)) {
        return {
          ok: false as const,
          status: 400,
          error: 'С обеих сторон трейда должна быть выбрана хотя бы карта или сумма кредитов > 0.',
        };
      }

      const trade: TradeOffer = {
        id: `tr-${now.toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
        shortCode: nextTradeShortCode(store.tradeOffers),
        fromPlayerId: caller.playerId,
        fromDisplayName: fromInventory.displayName || caller.displayName,
        toPlayerId: toInventory.playerId,
        toDisplayName: toInventory.displayName,
        offer: offerSide.side,
        request: requestSide.side,
        ...(rawNote ? { note: rawNote } : {}),
        status: 'pending',
        createdAt: now,
      };
      store.tradeOffers.unshift(trade);
      pruneStaleTrades(store);
      return { ok: true as const, trade, allCards };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    void broadcastOnlineSync();
    const token = getBotToken();
    if (token && result.trade.toPlayerId.startsWith('tg:')) {
      const targetTgId = result.trade.toPlayerId.slice(3);
      await sendRichOrFallback(
        token,
        Number(targetTgId),
        buildTradeOfferDmRich({
          trade: result.trade,
          allCards: result.allCards,
          publicAppUrl: getPublicAppUrl(),
        })
      ).catch(() => undefined);
    }

    res.status(201).json({ trade: result.trade });
  });

  app.post('/api/trades/:tradeId/accept', async (req, res) => {
    const tradeId = String(req.params.tradeId || '').trim();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';

    const outcome = await mutateStore((store) => {
      const caller = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!caller) {
        return { ok: false as const, status: 401, error: 'Не удалось определить игрока.' };
      }
      return acceptTradeOfferInStore(store, tradeId, caller.playerId);
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    void broadcastOnlineSync();
    const token = getBotToken();
    if (token && outcome.trade.fromPlayerId.startsWith('tg:')) {
      const senderTgId = outcome.trade.fromPlayerId.slice(3);
      await sendRichOrFallback(
        token,
        Number(senderTgId),
        buildNoticeRich({
          title: `🤝 Трейд #${outcome.trade.shortCode} принят!`,
          body:
            `${outcome.trade.toDisplayName} принял твоё предложение.\n` +
            `Получено: ${formatTradeSideSummary(outcome.trade.request, outcome.allCards)}\n` +
            `Отдано: ${formatTradeSideSummary(outcome.trade.offer, outcome.allCards)}`,
          buttons: [btn('🤝 Мои трейды', { cb: 'nav:trades' })],
        })
      ).catch(() => undefined);
    }

    res.json({ trade: outcome.trade });
  });

  app.post('/api/trades/:tradeId/decline', async (req, res) => {
    const tradeId = String(req.params.tradeId || '').trim();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';

    const outcome = await mutateStore((store) => {
      const caller = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!caller) {
        return { ok: false as const, status: 401, error: 'Не удалось определить игрока.' };
      }
      return declineTradeOfferInStore(store, tradeId, caller.playerId);
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    void broadcastOnlineSync();
    const token = getBotToken();
    if (token && outcome.trade.fromPlayerId.startsWith('tg:')) {
      const senderTgId = outcome.trade.fromPlayerId.slice(3);
      await sendRichOrFallback(
        token,
        Number(senderTgId),
        buildNoticeRich({
          title: `❌ Трейд #${outcome.trade.shortCode} отклонён`,
          body: `${outcome.trade.toDisplayName} отклонил твоё предложение трейда.`,
          buttons: [btn('🤝 Мои трейды', { cb: 'nav:trades' })],
        })
      ).catch(() => undefined);
    }

    res.json({ trade: outcome.trade });
  });

  app.post('/api/trades/:tradeId/cancel', async (req, res) => {
    const tradeId = String(req.params.tradeId || '').trim();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlayerId = typeof body.playerId === 'string' ? body.playerId : '';
    const rawName = typeof body.playerName === 'string' ? body.playerName : '';

    const outcome = await mutateStore((store) => {
      const caller = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!caller) {
        return { ok: false as const, status: 401, error: 'Не удалось определить игрока.' };
      }
      return cancelTradeOfferInStore(store, tradeId, caller.playerId);
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    void broadcastOnlineSync();
    res.json({ trade: outcome.trade });
  });

  // Admin Overview: all /start users + stats (STRICTLY PROTECTED)
  app.get('/api/admin/overview', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const store = await readStore();
    const allCards = getCatalogCards(store);
    const rawUsers = Object.values(store.users).sort((a, b) => b.lastActiveAt - a.lastActiveAt);

    const users = rawUsers.map((u) => {
      const ownedUnique = allCards.filter((c) => (u.ownedCounts[c.id] ?? 0) > 0).length;
      const incomePerSecond = calculateTotalIncomePerSecond(allCards, u.ownedCounts);
      return {
        ...u,
        ownedUnique,
        totalPoolCount: allCards.length,
        incomePerSecond,
      };
    });

    const summary = {
      totalUsers: users.length,
      totalPulls: users.reduce((s, u) => s + u.totalPulls, 0),
      totalCredits: users.reduce((s, u) => s + u.credits, 0),
      totalStars: users.reduce((s, u) => s + (u.starsCurrency ?? 0), 0),
      totalIncomePerSecond: Math.round(users.reduce((s, u) => s + u.incomePerSecond, 0) * 10) / 10,
      totalMessagesProcessed: store.totalMessagesProcessed,
      lastPollAt: botRuntime.lastPollAt ?? store.lastPollAt,
    };

    const shopOffers = getEffectiveShopOffers(store, allCards);
    const shopPurchaseLimit = getStoreShopPurchaseLimit(store);
    const shopResetEpoch = getStoreShopResetEpoch(store);
    let shopPurchasesInEpoch = 0;
    for (const counter of Object.values(store.shopPurchases ?? {})) {
      if (counter && counter.epoch === shopResetEpoch && counter.count > 0) {
        shopPurchasesInEpoch += counter.count;
      }
    }

    res.json({
      bot: {
        configured: Boolean(getBotToken()),
        online: botRuntime.online,
        botUsername: botRuntime.botUsername,
        lastError: botRuntime.lastError,
      },
      summary,
      users,
      customCards: store.customCards,
      cardDropOverrides: store.cardDropOverrides ?? {},
      limitedMinted: store.limitedMinted ?? {},
      promoCodes: [...store.promoCodes].sort((a, b) => b.createdAt - a.createdAt),
      shopOffers,
      customShopOffers: store.customShopOffers ?? [],
      shopPurchaseLimit,
      shopResetEpoch,
      shopPurchasesInEpoch,
    });
  });

  // Admin Action: grant credits or stars to a bot user (STRICTLY PROTECTED)
  app.post('/api/admin/users/:telegramId/grant', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const telegramId = String(req.params.telegramId || '').trim();
    const amount = Number(req.body?.amount);
    const currency = req.body?.currency === 'stars' ? 'stars' : 'credits';
    const mode: 'add' | 'subtract' | 'set' =
      req.body?.mode === 'subtract'
        ? 'subtract'
        : req.body?.mode === 'set'
        ? 'set'
        : 'add';

    if (!/^\d{1,20}$/.test(telegramId)) {
      res.status(400).json({ error: 'Некорректный Telegram ID' });
      return;
    }
    const minAmount = mode === 'set' ? 0 : 1;
    if (!Number.isInteger(amount) || amount < minAmount || amount > 10_000_000) {
      res.status(400).json({
        error: `Сумма должна быть целым числом от ${minAmount} до 10 000 000`,
      });
      return;
    }

    const updated = await mutateStore((store) => {
      const target = store.users[telegramId];
      if (!target) return null;
      if (currency === 'stars') {
        const cur = target.starsCurrency ?? 0;
        target.starsCurrency =
          mode === 'set' ? amount : mode === 'subtract' ? Math.max(0, cur - amount) : cur + amount;
      } else {
        target.credits =
          mode === 'set'
            ? amount
            : mode === 'subtract'
            ? Math.max(0, target.credits - amount)
            : target.credits + amount;
      }
      store.users[telegramId] = target;
      return target;
    });

    if (!updated) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }

    res.json({ user: updated, currency, mode, grantedAmount: amount });
  });

  app.post('/api/admin/web-wallet/grant', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const playerId = typeof req.body?.playerId === 'string' ? req.body.playerId.trim() : '';
    const amount = Number(req.body?.amount);
    const currency = req.body?.currency === 'stars' ? 'stars' : 'credits';
    if (!/^web:[a-zA-Z0-9_-]{6,40}$/.test(playerId)) {
      res.status(400).json({ error: 'Некорректный ID веб-игрока.' });
      return;
    }
    if (!Number.isInteger(amount) || amount < 1 || amount > 10_000_000) {
      res.status(400).json({ error: 'Сумма должна быть целым числом от 1 до 10 000 000.' });
      return;
    }
    if (currency !== 'credits') {
      res.json({ ok: true, credits: null });
      return;
    }

    const wallet = await mutateStore((store) => {
      const now = Date.now();
      const target = ensureWebWallet(store, playerId, undefined, now);
      target.credits += amount;
      target.updatedAt = now;
      return target;
    });

    res.json({ ok: true, wallet });
  });

  // Admin Action: grant a specific card (automatically assigns sequential serial # for NFT / limited cards)
  app.post('/api/admin/users/:telegramId/grant-card', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const telegramId = String(req.params.telegramId || '').trim();
    const cardId = typeof req.body?.cardId === 'string' ? req.body.cardId.trim() : '';

    if (!/^\d{1,20}$/.test(telegramId)) {
      res.status(400).json({ error: 'Некорректный Telegram ID' });
      return;
    }
    if (!cardId) {
      res.status(400).json({ error: 'Укажите карточку для выдачи.' });
      return;
    }

    const outcome = await mutateStore((store) => grantCardToBotUser(store, telegramId, cardId));
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    const freshStore = await readStore();
    res.json({
      user: outcome.user,
      card: outcome.card,
      serialNumber: outcome.serialNumber,
      limitedMinted: freshStore.limitedMinted,
    });
  });

  // Admin Action: configure drop restrictions for any card (forbid drop, maxSupply limit, custom weight)
  app.post('/api/admin/cards/:cardId/drop-settings', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const cardId = String(req.params.cardId || '').trim();
    if (!cardId || !/^[a-zA-Z0-9_-]{2,64}$/.test(cardId)) {
      res.status(400).json({ error: 'Некорректный ID карточки.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const wantsReset = body.reset === true;

    const outcome = await mutateStore((store) => {
      const baseCatalog = [...STARTER_CARDS, ...store.customCards];
      const baseCard = baseCatalog.find((c) => c.id === cardId);
      if (!baseCard) {
        return { ok: false as const, status: 404, error: 'Карточка не найдена.' };
      }

      const nextOverrides: Record<string, CardDropOverride> = {
        ...(store.cardDropOverrides ?? {}),
      };

      if (wantsReset) {
        delete nextOverrides[cardId];
      } else {
        const nextOv: CardDropOverride = { ...(nextOverrides[cardId] ?? {}) };

        if ('isHiddenInGacha' in body) {
          if (body.isHiddenInGacha === null) {
            delete nextOv.isHiddenInGacha;
          } else if (typeof body.isHiddenInGacha === 'boolean') {
            nextOv.isHiddenInGacha = body.isHiddenInGacha;
          } else {
            return { ok: false as const, status: 400, error: 'Некорректный флаг запрета выпадения.' };
          }
        }

        if ('maxSupply' in body) {
          if (body.maxSupply === null || body.maxSupply === '') {
            nextOv.maxSupply = typeof baseCard.maxSupply === 'number' ? null : undefined;
            if (nextOv.maxSupply === undefined) delete nextOv.maxSupply;
          } else {
            const parsedMax = Number(body.maxSupply);
            if (!Number.isInteger(parsedMax) || parsedMax < 1 || parsedMax > 10000) {
              return {
                ok: false as const,
                status: 400,
                error: 'Лимит тиража должен быть целым числом от 1 до 10 000.',
              };
            }
            nextOv.maxSupply = parsedMax;
          }
        }

        if ('dropWeightOverride' in body) {
          if (body.dropWeightOverride === null || body.dropWeightOverride === '') {
            nextOv.dropWeightOverride =
              typeof baseCard.dropWeightOverride === 'number' ? null : undefined;
            if (nextOv.dropWeightOverride === undefined) delete nextOv.dropWeightOverride;
          } else {
            const parsedWeight = Number(body.dropWeightOverride);
            if (!Number.isFinite(parsedWeight) || parsedWeight <= 0 || parsedWeight > 10000) {
              return {
                ok: false as const,
                status: 400,
                error: 'Вес шанса выпадения должен быть числом от 0.0001 до 10 000.',
              };
            }
            nextOv.dropWeightOverride = Math.round(parsedWeight * 10000) / 10000;
          }
        }

        if (Object.keys(nextOv).length === 0) {
          delete nextOverrides[cardId];
        } else {
          nextOverrides[cardId] = nextOv;
        }
      }

      const resultingCatalog = applyCardDropOverrides(baseCatalog, nextOverrides);
      const hasPullableCard = resultingCatalog.some(
        (c) => !c.isHiddenInGacha && !isCardSoldOut(c, store.limitedMinted)
      );
      if (!hasPullableCard) {
        return {
          ok: false as const,
          status: 400,
          error: 'Нельзя ограничить все карты — в паках должна оставаться хотя бы 1 доступная карта.',
        };
      }

      store.cardDropOverrides = nextOverrides;
      const updatedCard = resultingCatalog.find((c) => c.id === cardId)!;
      return {
        ok: true as const,
        card: updatedCard,
        cardDropOverrides: nextOverrides,
        limitedMinted: store.limitedMinted ?? {},
      };
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    res.json({
      ok: true,
      card: outcome.card,
      cardDropOverrides: outcome.cardDropOverrides,
      limitedMinted: outcome.limitedMinted,
    });
  });

  app.delete('/api/admin/cards/:cardId/drop-settings', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const cardId = String(req.params.cardId || '').trim();
    const outcome = await mutateStore((store) => {
      const baseCatalog = [...STARTER_CARDS, ...store.customCards];
      if (!baseCatalog.some((c) => c.id === cardId)) {
        return { ok: false as const, status: 404, error: 'Карточка не найдена.' };
      }
      const nextOverrides = { ...(store.cardDropOverrides ?? {}) };
      delete nextOverrides[cardId];
      const resultingCatalog = applyCardDropOverrides(baseCatalog, nextOverrides);
      if (!resultingCatalog.some((c) => !c.isHiddenInGacha && !isCardSoldOut(c, store.limitedMinted))) {
        return {
          ok: false as const,
          status: 400,
          error: 'Нельзя сбросить ограничение: в паках не останется доступных карт.',
        };
      }
      store.cardDropOverrides = nextOverrides;
      return {
        ok: true as const,
        card: resultingCatalog.find((c) => c.id === cardId)!,
        cardDropOverrides: nextOverrides,
      };
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json({ ok: true, card: outcome.card, cardDropOverrides: outcome.cardDropOverrides });
  });

  // Admin Action: configure shop purchase limit (up to 10) and/or reset purchase counters for all players
  app.post('/api/admin/shop/limit', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const wantsReset = body.resetPurchases === true;
    const hasLimit = 'limit' in body && body.limit !== undefined && body.limit !== null;
    let parsedLimit: number | undefined;
    if (hasLimit) {
      parsedLimit = Number(body.limit);
      if (
        !Number.isInteger(parsedLimit) ||
        parsedLimit < MIN_SHOP_PURCHASE_LIMIT ||
        parsedLimit > MAX_SHOP_PURCHASE_LIMIT
      ) {
        res.status(400).json({
          error: `Лимит покупок в магазине должен быть целым числом от ${MIN_SHOP_PURCHASE_LIMIT} до ${MAX_SHOP_PURCHASE_LIMIT}.`,
        });
        return;
      }
    }

    if (!wantsReset && parsedLimit === undefined) {
      res.status(400).json({ error: 'Укажите новый лимит (1–10) или выберите обновление лимита.' });
      return;
    }

    const result = await mutateStore((store) => {
      if (parsedLimit !== undefined) {
        store.shopPurchaseLimit = normalizeShopPurchaseLimit(parsedLimit);
      }
      if (wantsReset) {
        const nextEpoch = getStoreShopResetEpoch(store) + 1;
        store.shopResetEpoch = nextEpoch;
        store.shopPurchases = {};
        for (const user of Object.values(store.users)) {
          if (user) {
            user.shopPurchasesCount = 0;
            user.shopResetEpoch = nextEpoch;
          }
        }
      }
      const shopResetEpoch = getStoreShopResetEpoch(store);
      let shopPurchasesInEpoch = 0;
      for (const counter of Object.values(store.shopPurchases ?? {})) {
        if (counter && counter.epoch === shopResetEpoch) {
          shopPurchasesInEpoch += counter.count;
        }
      }
      return {
        shopPurchaseLimit: getStoreShopPurchaseLimit(store),
        shopResetEpoch,
        shopPurchasesInEpoch,
      };
    });

    res.json({ ok: true, ...result });
  });

  // Admin Action: add or update a card offer in the shop
  app.post('/api/admin/shop/offers', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const cardId = typeof body.cardId === 'string' ? body.cardId.trim() : '';
    const costStars = Number(body.costStars);
    const costCredits = Number(body.costCredits);

    if (!cardId || !/^[a-zA-Z0-9_-]{2,64}$/.test(cardId)) {
      res.status(400).json({ error: 'Некорректный ID карточки.' });
      return;
    }
    if (!Number.isInteger(costStars) || costStars < 1 || costStars > 100_000) {
      res.status(400).json({ error: 'Цена в звёздах должна быть целым числом от 1 до 100 000.' });
      return;
    }
    if (!Number.isInteger(costCredits) || costCredits < 100 || costCredits > 100_000_000) {
      res.status(400).json({
        error: 'Цена в кредитах должна быть целым числом от 100 до 100 000 000.',
      });
      return;
    }

    const outcome = await mutateStore((store) => {
      const allCards = getCatalogCards(store);
      const card = allCards.find((c) => c.id === cardId);
      if (!card) {
        return { ok: false as const, status: 404, error: 'Карточка не найдена в каталоге.' };
      }

      const nextCustom = [...(store.customShopOffers ?? [])];
      const existingIdx = nextCustom.findIndex((o) => o.cardId === cardId);
      const entry: ShopOfferConfig = {
        cardId,
        costStars,
        costCredits,
        isCustomShopOffer: !SHOP_OFFERS.some((b) => b.cardId === cardId),
        addedAt: existingIdx >= 0 ? nextCustom[existingIdx].addedAt : Date.now(),
      };
      if (existingIdx >= 0) {
        nextCustom[existingIdx] = entry;
      } else {
        nextCustom.push(entry);
      }
      store.customShopOffers = nextCustom;
      return {
        ok: true as const,
        card,
        shopOffers: getEffectiveShopOffers(store, allCards),
        customShopOffers: nextCustom,
      };
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    res.json({
      ok: true,
      card: outcome.card,
      shopOffers: outcome.shopOffers,
      customShopOffers: outcome.customShopOffers,
    });
  });

  // Admin Action: remove a custom-added card (or price override) from the shop
  app.delete('/api/admin/shop/offers/:cardId', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const cardId = String(req.params.cardId || '').trim();
    const outcome = await mutateStore((store) => {
      const current = store.customShopOffers ?? [];
      if (!current.some((o) => o.cardId === cardId)) {
        return {
          ok: false as const,
          status: 400,
          error: 'Можно удалить только карту или цену, добавленную через админ-панель.',
        };
      }
      store.customShopOffers = current.filter((o) => o.cardId !== cardId);
      const allCards = getCatalogCards(store);
      return {
        ok: true as const,
        shopOffers: getEffectiveShopOffers(store, allCards),
        customShopOffers: store.customShopOffers,
      };
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    res.json({
      ok: true,
      shopOffers: outcome.shopOffers,
      customShopOffers: outcome.customShopOffers,
    });
  });

  // Admin Action: full progress wipe (preserves lastUpdateId so old Telegram updates never replay)
  app.post('/api/admin/reset', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const newResetEpoch = Date.now();
    await mutateStore((store) => {
      store.users = {};
      store.webWallets = {};
      store.customCards = [];
      store.cardDropOverrides = {};
      store.customShopOffers = [];
      store.shopPurchaseLimit = DEFAULT_SHOP_PURCHASE_LIMIT;
      store.shopResetEpoch = 0;
      store.shopPurchases = {};
      store.limitedMinted = {};
      store.marketListings = [];
      store.tradeOffers = [];
      store.pendingPayouts = {};
      store.promoCodes = [];
      store.twentyOneProfiles = {};
      store.twentyOneMatches = {};
      store.packBattleRooms = {};
      store.casinoMines = {};
      store.casinoRoad = {};
      store.totalMessagesProcessed = 0;
      store.resetEpoch = newResetEpoch;
    });
    processedMessageKeys.clear();
    recentGroupWelcomes.clear();
    consumedPullNonces.clear();
    adminPromptSessions.clear();
    void broadcastOnlineSync();

    res.json({ ok: true, resetEpoch: newResetEpoch });
  });

  // Admin Action: remove a saved bot user record (STRICTLY PROTECTED)
  app.delete('/api/admin/users/:telegramId', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const telegramId = String(req.params.telegramId || '').trim();
    if (!/^\d{1,20}$/.test(telegramId)) {
      res.status(400).json({ error: 'Некорректный Telegram ID' });
      return;
    }

    const removed = await mutateStore((store) => {
      if (!store.users[telegramId]) return false;
      delete store.users[telegramId];
      return true;
    });

    if (!removed) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }

    res.json({ ok: true });
  });

  // Admin Promocodes CRUD (STRICTLY PROTECTED)
  app.get('/api/admin/promos', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }
    const store = await readStore();
    const sorted = [...store.promoCodes].sort((a, b) => b.createdAt - a.createdAt);
    res.json({ promoCodes: sorted });
  });

  app.post('/api/admin/promos', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawCode = typeof body.code === 'string' ? body.code : '';
    const rewardType: PromoRewardType =
      body.rewardType === 'card' || body.rewardType === 'stars' ? body.rewardType : 'credits';
    const creditsAmount = body.creditsAmount !== undefined ? Number(body.creditsAmount) : undefined;
    const starsAmount = body.starsAmount !== undefined ? Number(body.starsAmount) : undefined;
    const cardId = typeof body.cardId === 'string' ? body.cardId.trim() : undefined;
    const maxUses =
      body.maxUses === null || body.maxUses === undefined || body.maxUses === ''
        ? null
        : Number(body.maxUses);
    const expiresAt =
      body.expiresAt === null || body.expiresAt === undefined || body.expiresAt === ''
        ? null
        : Number(body.expiresAt);

    if (checkSecretAdminCode(rawCode)) {
      res.status(400).json({ error: 'Этот код зарезервирован системой.' });
      return;
    }

    const createdBy = auth.tgUser
      ? (auth.tgUser.username ? `@${auth.tgUser.username}` : auth.tgUser.firstName)
      : 'admin';

    const result = await mutateStore((store) => {
      const allCards = getCatalogCards(store);
      const validation = validateNewPromoInput({
        code: rawCode,
        rewardType,
        creditsAmount,
        starsAmount,
        cardId,
        allCards,
        maxUses,
        expiresAt,
      });

      if (!validation.valid) {
        return { ok: false as const, status: 400, error: validation.error || 'Некорректный промокод.' };
      }

      const duplicate = store.promoCodes.some(
        (p) => normalizePromoCode(p.code) === validation.normalizedCode
      );
      if (duplicate) {
        return { ok: false as const, status: 409, error: 'Промокод с таким кодом уже существует.' };
      }

      const newPromo: PromoCodeRecord = {
        id: `pr-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
        code: validation.normalizedCode,
        rewardType,
        ...(rewardType === 'credits' ? { creditsAmount: validation.creditsAmount } : {}),
        ...(rewardType === 'stars' ? { starsAmount: validation.starsAmount } : {}),
        ...(rewardType === 'card' && validation.card
          ? { cardId: validation.card.id, cardName: validation.card.name }
          : {}),
        ...(validation.maxUses !== undefined ? { maxUses: validation.maxUses } : {}),
        usedBy: [],
        expiresAt: validation.expiresAt,
        createdAt: Date.now(),
        createdBy,
      };
      store.promoCodes.unshift(newPromo);
      return { ok: true as const, promo: newPromo };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ promo: result.promo });
  });

  app.delete('/api/admin/promos/:id', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const promoId = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{3,48}$/.test(promoId)) {
      res.status(400).json({ error: 'Некорректный ID промокода.' });
      return;
    }

    const removed = await mutateStore((store) => {
      const before = store.promoCodes.length;
      store.promoCodes = store.promoCodes.filter((p) => p.id !== promoId);
      return store.promoCodes.length !== before;
    });

    if (!removed) {
      res.status(404).json({ error: 'Промокод не найден.' });
      return;
    }
    res.json({ ok: true });
  });

  // Optional Telegram Webhook endpoint protected by HMAC-derived secret header
  app.post('/api/telegram/webhook', async (req, res) => {
    const token = getBotToken();
    if (!token) {
      res.status(503).json({ error: 'Bot token not configured' });
      return;
    }

    const expectedSecret = crypto
      .createHmac('sha256', token)
      .update('droneflames-webhook')
      .digest('hex');
    const providedSecret = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    if (!verifyPasscodeConstantTime(providedSecret, expectedSecret)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const update = req.body as TelegramApiUpdate | undefined;
    if (update && typeof update.update_id === 'number' && !claimUpdateId(update.update_id)) {
      res.json({ ok: true, duplicate: true });
      return;
    }
    if (update?.my_chat_member) {
      try {
        await handleMyChatMemberUpdate(update.my_chat_member, token);
      } catch (err) {
        botRuntime.lastError = err instanceof Error ? err.message : 'Chat member update error';
      }
    }
    if (update?.guest_message) {
      try {
        await handleGuestMessage(update.guest_message, token);
      } catch (err) {
        botRuntime.lastError = err instanceof Error ? err.message : 'Guest message error';
      }
    }
    if (update?.inline_query) {
      try {
        await handleInlineQuery(update.inline_query, token);
      } catch (err) {
        botRuntime.lastError = err instanceof Error ? err.message : 'Inline query error';
      }
    }
    if (update?.message?.chat) {
      try {
        await handleIncomingTelegramMessage(update.message, token);
      } catch (err) {
        botRuntime.lastError = err instanceof Error ? err.message : 'Webhook handling error';
      }
    }
    if (update?.callback_query) {
      try {
        await handleIncomingCallbackQuery(update.callback_query, token);
      } catch (err) {
        botRuntime.lastError = err instanceof Error ? err.message : 'Callback query error';
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/firebase-sync', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const user = await getOrCreateUser(uid, email);
      res.json({ user });
    } catch (error: unknown) {
      console.error('Failed to sync authenticated user:', error);
      const message = error instanceof Error ? error.message : 'Failed to sync user';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Not built');
      }
    });
  }

  await seedQuestPromo();
  httpServer.listen(PORT, HOST, () => {
    console.log(`DroneflamesBruh server listening on http://${HOST}:${PORT}`);
    void startTelegramBotPolling();
  });
}

void createServer();
