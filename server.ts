import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { STARTER_CARDS } from './src/catalog/starterCards.ts';
import {
  calculateTotalIncomePerSecond,
  validateNewCardInput,
} from './src/logic/gachaEngine.ts';
import {
  buildBotCardInspection,
  createNewBotUser,
  getGroupWelcomeText,
  processBotMarketCancel,
  processBotMarketPurchase,
  processBotShopPurchase,
  processBotTextMessage,
  type TelegramIdentity,
} from './src/logic/telegramBotEngine.ts';
import {
  addSerial,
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
  formatBotLeaderboardText,
  getLeaderboardInlineKeyboard,
  normalizeLeaderboardMetric,
} from './src/logic/leaderboardEngine.ts';
import type {
  CardDefinition,
  CardFrameMode,
  MarketListing,
  PromoCodeRecord,
  PromoRewardType,
  StarRarity,
} from './src/types/gacha.ts';
import {
  mutateStore,
  readStore,
  verifyPasscodeConstantTime,
} from './server/botStore.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { getOrCreateUser } from './src/db/users.ts';
import {
  INITIAL_RATING,
  applyMatchResultToProfile,
  buildShuffledDeckIds,
  calculateRatingDelta,
  drawNextCardId,
  normalizeTwentyOneDifficulty,
  resolveTwentyOneOutcome,
  runBotTurn,
  scoreTwentyOneHand,
  type TwentyOneMatchRecord,
  type TwentyOneProfile,
} from './src/logic/twentyOneEngine.ts';

interface TelegramApiMessage {
  message_id: number;
  text?: string;
  chat: {
    id: number;
    type: string;
  };
  from?: {
    id: number;
    is_bot?: boolean;
    first_name?: string;
    last_name?: string;
    username?: string;
  };
  new_chat_members?: Array<{
    id: number;
    is_bot?: boolean;
    first_name?: string;
    username?: string;
  }>;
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
  from: {
    id: number;
    is_bot?: boolean;
    first_name?: string;
    last_name?: string;
    username?: string;
  };
  message?: {
    message_id: number;
    chat: {
      id: number;
      type: string;
    };
  };
  data?: string;
}

interface TelegramApiUpdate {
  update_id: number;
  message?: TelegramApiMessage;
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
  lastError: string | null;
  lastPollAt: number | null;
}

const botRuntime: BotRuntimeState = {
  configured: Boolean(getBotToken()),
  online: false,
  botUsername: BOT_USERNAME,
  botUserId: null,
  lastError: null,
  lastPollAt: null,
};

const cardPhotoFileIdCache = new Map<string, string>();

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

async function sendGroupWelcomeIfNeeded(token: string, chatId: number): Promise<void> {
  const now = Date.now();
  const lastSent = recentGroupWelcomes.get(chatId) ?? 0;
  if (now - lastSent < 15_000) return;
  recentGroupWelcomes.set(chatId, now);

  await callTelegramApi(token, 'sendMessage', {
    chat_id: chatId,
    text: getGroupWelcomeText(),
  });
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
      return { buffer, mime, filename: `card.${ext}` };
    }
    return null;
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
  const cachedFileId = cardPhotoFileIdCache.get(card.imageUrl);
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
        cardPhotoFileIdCache.delete(card.imageUrl);
      } else {
        return;
      }
    }
  }

  const image = await resolveCardImageBuffer(card.imageUrl);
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
      cardPhotoFileIdCache.set(card.imageUrl, bestFileId);
    }
  } catch {
    // Only fall back to sendMessage when Telegram explicitly rejected the upload before delivering
    if (explicitTelegramReject) {
      await sendTextFallback();
    }
  }
}

async function handleIncomingTelegramMessage(msg: TelegramApiMessage, token: string): Promise<void> {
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
      await sendGroupWelcomeIfNeeded(token, msg.chat.id);
    }
  }

  if (!isPrivate && !isGroup) return;
  if (!msg.from || msg.from.is_bot) return;
  if (!claimMessageKey(`msg:${msg.chat.id}:${msg.message_id}`)) return;
  const text = typeof msg.text === 'string' ? msg.text : '';
  if (!text.trim()) return;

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

  const identity: TelegramIdentity = {
    telegramId: String(msg.from.id),
    username: msg.from.username,
    firstName: msg.from.first_name,
    lastName: msg.from.last_name,
  };

  const lowerText = text.trim().toLowerCase();
  const firstWord = lowerText.split(/\s+/)[0]?.split('@')[0] ?? '';
  const isTopCommand =
    firstWord === '/top' ||
    firstWord === '/leaders' ||
    firstWord === '/leaderboard' ||
    lowerText === 'топ' ||
    lowerText === 'лидеры' ||
    lowerText === 'рейтинг' ||
    lowerText.includes('таблица лидеров');

  if (isTopCommand) {
    const argPart = lowerText.split(/\s+/).slice(1).join(' ');
    const metric = normalizeLeaderboardMetric(argPart);
    const snapshot = await readStore();
    const allCards = [...STARTER_CARDS, ...snapshot.customCards];
    const lbText = formatBotLeaderboardText({
      users: Object.values(snapshot.users),
      allCards,
      metric,
      viewerTelegramId: identity.telegramId,
    });
    await callTelegramApi(token, 'sendMessage', {
      chat_id: msg.chat.id,
      text: lbText,
      ...(isGroup ? { reply_to_message_id: msg.message_id } : {}),
      reply_markup: {
        inline_keyboard: getLeaderboardInlineKeyboard(metric),
      },
    });
    return;
  }

  const reply = await mutateStore((store) => {
    const existing = store.users[identity.telegramId];
    const allCards = [...STARTER_CARDS, ...store.customCards];
    const outcome = processBotTextMessage({
      existingUser: existing,
      identity,
      rawText: text,
      allCards,
      limitedMinted: store.limitedMinted,
      marketListings: store.marketListings,
      promoCodes: store.promoCodes,
      checkSecretUnlock: checkSecretAdminCode,
    });
    store.users[identity.telegramId] = outcome.user;
    if (outcome.updatedLimitedMinted) {
      store.limitedMinted = outcome.updatedLimitedMinted;
    }
    if (outcome.updatedListings) {
      store.marketListings = outcome.updatedListings;
    }
    if (outcome.updatedPromoCodes) {
      store.promoCodes = outcome.updatedPromoCodes;
    }
    store.totalMessagesProcessed += 1;
    return outcome;
  });

  const replyMarkup =
    reply.inlineKeyboard && reply.inlineKeyboard.length > 0
      ? { inline_keyboard: reply.inlineKeyboard }
      : isPrivate
      ? {
          keyboard: reply.keyboard.map((row) => row.map((label) => ({ text: label }))),
          resize_keyboard: true,
        }
      : undefined;

  if (reply.photoCard) {
    await sendTelegramCardPhoto(
      token,
      msg.chat.id,
      reply.photoCard,
      reply.text,
      replyMarkup,
      isGroup ? msg.message_id : undefined
    );
    return;
  }

  await callTelegramApi(token, 'sendMessage', {
    chat_id: msg.chat.id,
    text: reply.text,
    ...(isGroup ? { reply_to_message_id: msg.message_id } : {}),
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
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

async function handleIncomingCallbackQuery(
  cb: TelegramApiCallbackQuery,
  token: string
): Promise<void> {
  const data = typeof cb.data === 'string' ? cb.data.trim() : '';
  const chatId = cb.message?.chat.id;

  try {
    await callTelegramApi(token, 'answerCallbackQuery', {
      callback_query_id: cb.id,
    });
  } catch {
    // Ignore expired callback query ack errors
  }

  if (!chatId || cb.from.is_bot) return;
  if (!claimMessageKey(`cb:${cb.id}`)) return;

  if (data === 'shop_buy:stars' || data === 'shop_buy:credits') {
    const currency: 'stars' | 'credits' = data === 'shop_buy:stars' ? 'stars' : 'credits';
    const identity: TelegramIdentity = {
      telegramId: String(cb.from.id),
      username: cb.from.username,
      firstName: cb.from.first_name,
      lastName: cb.from.last_name,
    };

    const purchase = await mutateStore((store) => {
      const existing = store.users[identity.telegramId];
      const allCards = [...STARTER_CARDS, ...store.customCards];
      const outcome = processBotShopPurchase({
        existingUser: existing,
        identity,
        currency,
        allCards,
      });
      store.users[identity.telegramId] = outcome.user;
      return outcome;
    });

    await callTelegramApi(token, 'sendMessage', {
      chat_id: chatId,
      text: purchase.text,
    });
    return;
  }

  if (data.startsWith('market_buy:')) {
    const listingId = data.slice('market_buy:'.length).trim();
    const identity: TelegramIdentity = {
      telegramId: String(cb.from.id),
      username: cb.from.username,
      firstName: cb.from.first_name,
      lastName: cb.from.last_name,
    };

    const tx = await mutateStore((store) => {
      const buyer = store.users[identity.telegramId] ?? createNewBotUser(identity);
      const listing = store.marketListings.find((l) => l.id === listingId);
      if (!listing) {
        return { ok: false, text: '❌ Лот не найден.', notifySellerId: undefined as string | undefined, notifySellerText: '' };
      }
      const sellerTgId = listing.sellerId.startsWith('tg:') ? listing.sellerId.slice(3) : undefined;
      const seller = sellerTgId ? store.users[sellerTgId] : undefined;
      const allCards = [...STARTER_CARDS, ...store.customCards];
      const outcome = processBotMarketPurchase({
        buyer,
        seller,
        listing,
        allCards,
      });
      if (outcome.ok) {
        store.users[identity.telegramId] = outcome.buyer;
        store.marketListings = store.marketListings.map((l) =>
          l.id === listing.id ? outcome.listing : l
        );
        if (sellerTgId && outcome.seller) {
          store.users[sellerTgId] = outcome.seller;
        } else if (outcome.creditWebSellerId) {
          store.pendingPayouts[outcome.creditWebSellerId] =
            (store.pendingPayouts[outcome.creditWebSellerId] ?? 0) + listing.price;
        }
      } else {
        store.users[identity.telegramId] = outcome.buyer;
      }
      return {
        ok: outcome.ok,
        text: outcome.text,
        notifySellerId: outcome.ok && sellerTgId ? sellerTgId : undefined,
        notifySellerText:
          `💰 Твой лот #${listing.shortCode} (${listing.cardName}) куплен игроком ${outcome.listing.buyerName || 'игрок'}!\n` +
          `Начислено: +${listing.price.toLocaleString('ru-RU')} кр.`,
      };
    });

    await callTelegramApi(token, 'sendMessage', {
      chat_id: chatId,
      text: tx.text,
    });
    if (tx.notifySellerId) {
      try {
        await callTelegramApi(token, 'sendMessage', {
          chat_id: Number(tx.notifySellerId),
          text: tx.notifySellerText,
        });
      } catch {
        // Seller may have blocked bot DMs
      }
    }
    return;
  }

  if (data.startsWith('market_cancel:')) {
    const listingId = data.slice('market_cancel:'.length).trim();
    const identity: TelegramIdentity = {
      telegramId: String(cb.from.id),
      username: cb.from.username,
      firstName: cb.from.first_name,
      lastName: cb.from.last_name,
    };

    const resCancel = await mutateStore((store) => {
      const requester = store.users[identity.telegramId] ?? createNewBotUser(identity);
      const listing = store.marketListings.find((l) => l.id === listingId);
      if (!listing) {
        return { ok: false, text: '❌ Лот не найден.' };
      }
      const outcome = processBotMarketCancel({ requester, listing });
      if (outcome.ok) {
        store.users[identity.telegramId] = outcome.requester;
        store.marketListings = store.marketListings.map((l) =>
          l.id === listing.id ? outcome.listing : l
        );
      }
      return outcome;
    });

    await callTelegramApi(token, 'sendMessage', {
      chat_id: chatId,
      text: resCancel.text,
    });
    return;
  }

  if (data.startsWith('top:')) {
    const metric = normalizeLeaderboardMetric(data.slice('top:'.length));
    const snapshot = await readStore();
    const allCards = [...STARTER_CARDS, ...snapshot.customCards];
    const lbText = formatBotLeaderboardText({
      users: Object.values(snapshot.users),
      allCards,
      metric,
      viewerTelegramId: String(cb.from.id),
    });
    const inlineKeyboard = getLeaderboardInlineKeyboard(metric);
    const messageId = cb.message?.message_id;
    if (typeof messageId === 'number') {
      try {
        await callTelegramApi(token, 'editMessageText', {
          chat_id: chatId,
          message_id: messageId,
          text: lbText,
          reply_markup: { inline_keyboard: inlineKeyboard },
        });
        return;
      } catch {
        // Fallback to sending a new message if editMessageText rejects unchanged text
      }
    }
    await callTelegramApi(token, 'sendMessage', {
      chat_id: chatId,
      text: lbText,
      reply_markup: { inline_keyboard: inlineKeyboard },
    });
    return;
  }

  if (data.startsWith('inspect:')) {
    const cardId = data.slice('inspect:'.length).trim();
    const store = await readStore();
    const allCards = [...STARTER_CARDS, ...store.customCards];
    const user = store.users[String(cb.from.id)];
    const inspection = buildBotCardInspection(user, cardId, allCards, store.limitedMinted);

    if (inspection.found && inspection.card) {
      await sendTelegramCardPhoto(token, chatId, inspection.card, inspection.caption);
    } else {
      await callTelegramApi(token, 'sendMessage', {
        chat_id: chatId,
        text: inspection.caption,
      });
    }
  }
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
    try {
      await callTelegramApi(token, 'setMyCommands', {
        commands: [
          { command: 'cardsdf', description: 'Открыть 1 карту (раз в 1.5 сек.)' },
          { command: 'balance', description: 'Баланс, звёзды, доход и гарант' },
          { command: 'cards', description: 'Мои открытые карты' },
          { command: 'farm', description: 'Собрать накопленный фарм' },
          { command: 'shop', description: 'Магазин (Епик 5★)' },
          { command: 'market', description: 'Рынок игроков (карты от 4★)' },
          { command: 'sell', description: 'Выставить карту 4★+ на рынок' },
          { command: 'promo', description: 'Активировать промокод' },
          { command: 'top', description: 'Таблица лидеров' },
          { command: 'bonus', description: 'Единоразовый бонус +500 кр.' },
          { command: 'help', description: 'Справка по командам' },
        ],
      });
    } catch {
      // Ignore command menu registration error
    }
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
          allowed_updates: ['message', 'callback_query', 'my_chat_member'],
        });

        botRuntime.lastPollAt = Date.now();

        if (updates.length > 0) {
          for (const upd of updates) {
            if (!claimUpdateId(upd.update_id)) continue;

            // Advance lastUpdateId in memory + single atomic write inside poll loop
            const isFresh = await mutateStore((store) => {
              store.lastPollAt = botRuntime.lastPollAt;
              if (upd.update_id <= store.lastUpdateId) return false;
              store.lastUpdateId = upd.update_id;
              return true;
            });
            if (!isFresh) continue;

            // Dispatch non-blocking so one user's photo upload never stalls other users
            void (async () => {
              try {
                if (upd.my_chat_member) {
                  if (upd.my_chat_member.chat.type === 'private') {
                    void syncPrivateChatMenuButton(token, upd.my_chat_member.chat.id);
                  }
                  await handleMyChatMemberUpdate(upd.my_chat_member, token);
                }
                if (upd.message) {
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
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  // Auth & Telegram Mini App identity check
  app.get('/api/auth/me', async (req, res) => {
    const store = await readStore();
    const auth = resolveRequestAuth(req, store.users);
    if (auth.tgUser) {
      const existing = store.users[auth.tgUser.id] ?? createNewBotUser({
        telegramId: auth.tgUser.id,
        username: auth.tgUser.username,
        firstName: auth.tgUser.firstName,
        lastName: auth.tgUser.lastName,
      });
      const allCards = [...STARTER_CARDS, ...store.customCards];
      const incomePerSecond = calculateTotalIncomePerSecond(allCards, existing.ownedCounts);
      const displayName = existing.username ? `@${existing.username}` : existing.firstName;
      res.json({
        isAdmin: auth.isAdmin,
        adminReason: auth.adminReason,
        isTelegramUser: true,
        playerId: `tg:${auth.tgUser.id}`,
        displayName,
        resetEpoch: store.resetEpoch ?? 0,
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

    res.json({
      isAdmin: auth.isAdmin,
      adminReason: auth.adminReason,
      isTelegramUser: false,
      playerId: null,
      displayName: null,
      resetEpoch: store.resetEpoch ?? 0,
    });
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

      const allCards = [...STARTER_CARDS, ...store.customCards];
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
        if (typeof grantedCard.maxSupply === 'number') {
          const minted = Math.max(0, Math.floor(store.limitedMinted[grantedCard.id] ?? 0));
          if (minted >= grantedCard.maxSupply) {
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
            (grantedSerial ? ` (#${grantedSerial}/${grantedCard?.maxSupply ?? ''})` : '');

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

  // Shared custom cards API (syncs browser-uploaded cards with Telegram bot)
  app.get('/api/cards', async (_req, res) => {
    const store = await readStore();
    res.json({ customCards: store.customCards, resetEpoch: store.resetEpoch ?? 0 });
  });

  // Public Leaderboard API (credits | income | cards | rating)
  app.get('/api/leaderboard', async (req, res) => {
    const metric = normalizeLeaderboardMetric(req.query.metric);
    const store = await readStore();
    const allCards = [...STARTER_CARDS, ...store.customCards];

    if (metric === 'rating') {
      const mergedUsers = [...Object.values(store.users)];
      const existingTgIds = new Set(mergedUsers.map((u) => String(u.telegramId)));
      for (const profile of Object.values(store.twentyOneProfiles ?? {})) {
        const played = profile.wins + profile.losses + profile.draws;
        if (played <= 0) continue;
        if (profile.playerId.startsWith('tg:')) {
          const tgId = profile.playerId.slice(3);
          if (existingTgIds.has(tgId)) continue;
        }
        mergedUsers.push({
          telegramId: profile.playerId,
          username: '',
          firstName: profile.displayName || 'Игрок',
          lastName: '',
          startedAt: profile.updatedAt,
          lastActiveAt: profile.updatedAt,
          lastFarmClaimAt: profile.updatedAt,
          credits: 0,
          starsCurrency: 0,
          totalPulls: 0,
          pityCounter: 0,
          ownedCounts: {},
          battlesWon: 0,
          battlesPlayed: 0,
          commandCount: 0,
          lastCommand: '',
          rating: profile.rating,
          twentyOneWins: profile.wins,
          twentyOneLosses: profile.losses,
          twentyOneDraws: profile.draws,
          twentyOneStreak: profile.streak,
          twentyOneBestStreak: profile.bestStreak,
        });
      }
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

    const entries = buildLeaderboard(Object.values(store.users), allCards, metric, 50);
    res.json({
      metric,
      totalPlayers: Object.keys(store.users).length,
      totalCatalogCards: allCards.length,
      entries,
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
    if (existingProfile) {
      return { ...existingProfile, displayName: player.displayName || existingProfile.displayName };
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
      difficulty: match.difficulty,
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
    const difficulty = normalizeTwentyOneDifficulty(body.difficulty);

    const payload = await mutateStore((store) => {
      const player = resolveTwentyOnePlayer(req, rawPlayerId, rawName, store.users);
      if (!player) return null;

      const allCards = [...STARTER_CARDS, ...store.customCards];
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
        difficulty,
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
      if (pScore.isBlackjack) {
        const pCards = playerHand.map((id) => cardMap.get(id)).filter((c): c is CardDefinition => Boolean(c));
        const bCards = botHand.map((id) => cardMap.get(id)).filter((c): c is CardDefinition => Boolean(c));
        const outcome = resolveTwentyOneOutcome(pCards, bCards);
        const delta = calculateRatingDelta({
          outcome,
          difficulty,
          playerTotal: pScore.total,
          currentStreak: profile.streak,
        });
        profile = applyMatchResultToProfile(profile, outcome, delta, now);
        saveTwentyOneProfile(store, profile, player.tgId);
        match.phase = 'finished';
        match.outcome = outcome;
        match.ratingDelta = delta;
        match.ratingAfter = profile.rating;
        match.finishedAt = now;
      }

      if (!store.twentyOneMatches) store.twentyOneMatches = {};
      store.twentyOneMatches[player.playerId] = match;

      return { profile, match: serializeMatch(match) };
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

      const allCards = [...STARTER_CARDS, ...store.customCards];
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
          difficulty: match.difficulty,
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

      const allCards = [...STARTER_CARDS, ...store.customCards];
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
        difficulty: match.difficulty,
        playerTotal: pScore.total,
      });

      const bCards = match.botHand
        .map((id) => cardMap.get(id))
        .filter((c): c is CardDefinition => Boolean(c));
      const outcome = resolveTwentyOneOutcome(pCards, bCards);

      let profile = getOrInitTwentyOneProfile(store, player);
      const now = Date.now();
      const delta = calculateRatingDelta({
        outcome,
        difficulty: match.difficulty,
        playerTotal: pScore.total,
        currentStreak: profile.streak,
      });
      profile = applyMatchResultToProfile(profile, outcome, delta, now);
      saveTwentyOneProfile(store, profile, player.tgId);

      match.phase = 'finished';
      match.outcome = outcome;
      match.ratingDelta = delta;
      match.ratingAfter = profile.rating;
      match.botDrawsCount = drawsCount;
      match.finishedAt = now;

      return { profile, match: serializeMatch(match) };
    });

    if ('error' in payload) {
      res.status(payload.status ?? 400).json({ error: payload.error });
      return;
    }
    res.json(payload);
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

    const newCard: CardDefinition = {
      id: safeId,
      name,
      stars,
      damage,
      defense,
      cardClass,
      collection,
      ...(ability ? { ability } : {}),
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
    const allCards = [...STARTER_CARDS, ...storeNow.customCards];
    const card = allCards.find((c) => c.id === cardId);

    if (!card || typeof card.maxSupply !== 'number') {
      res.status(400).json({ error: 'Карта не является лимитированной' });
      return;
    }

    const result = await mutateStore((store) => {
      const currentMinted = Math.max(0, Math.floor(store.limitedMinted[cardId] ?? 0));
      const remaining = Math.max(0, card.maxSupply! - currentMinted);
      if (remaining <= 0) {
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
        soldOut: store.limitedMinted[cardId] >= card.maxSupply!,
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
      const allCards = [...STARTER_CARDS, ...store.customCards];
      const card = allCards.find((c) => c.id === cardId);

      let ownedCountForCheck = 1;
      let ownedSerialsForCheck =
        rawSerial !== undefined && Number.isInteger(rawSerial) && rawSerial > 0
          ? [rawSerial]
          : [];

      const tgSellerRecord = tgUser ? store.users[tgUser.id] : undefined;
      if (tgUser) {
        if (!tgSellerRecord) {
          return { ok: false as const, error: 'Профиль в боте не найден. Напишите /start боту.' };
        }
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

      const allCards = [...STARTER_CARDS, ...store.customCards];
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
          owner.ownedCounts[listing.cardId] = (owner.ownedCounts[listing.cardId] ?? 0) + 1;
          owner.ownedSerials = addSerial(owner.ownedSerials, listing.cardId, listing.serialNumber);
          store.users[tgUser.id] = owner;
        }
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
      }
      return amount;
    });
    res.json({ claimedCredits: claimed });
  });

  // Admin Overview: all /start users + stats (STRICTLY PROTECTED)
  app.get('/api/admin/overview', async (req, res) => {
    const { auth } = await isAdminRequest(req);
    if (!auth.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён.' });
      return;
    }

    const store = await readStore();
    const allCards = [...STARTER_CARDS, ...store.customCards];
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
      promoCodes: [...store.promoCodes].sort((a, b) => b.createdAt - a.createdAt),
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

    if (!/^\d{1,20}$/.test(telegramId)) {
      res.status(400).json({ error: 'Некорректный Telegram ID' });
      return;
    }
    if (!Number.isInteger(amount) || amount < 1 || amount > 100000) {
      res.status(400).json({ error: 'Сумма должна быть целым числом от 1 до 100000' });
      return;
    }

    const updated = await mutateStore((store) => {
      const target = store.users[telegramId];
      if (!target) return null;
      if (currency === 'stars') {
        target.starsCurrency = Math.max(0, (target.starsCurrency ?? 0) + amount);
      } else {
        target.credits = Math.max(0, target.credits + amount);
      }
      return target;
    });

    if (!updated) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }

    res.json({ user: updated, currency, grantedAmount: amount });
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
      store.customCards = [];
      store.limitedMinted = {};
      store.marketListings = [];
      store.pendingPayouts = {};
      store.promoCodes = [];
      store.twentyOneProfiles = {};
      store.twentyOneMatches = {};
      store.totalMessagesProcessed = 0;
      store.resetEpoch = newResetEpoch;
    });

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
      const allCards = [...STARTER_CARDS, ...store.customCards];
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
    if (update?.message) {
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

  app.listen(PORT, HOST, () => {
    console.log(`DroneflamesBruh server listening on http://${HOST}:${PORT}`);
    void startTelegramBotPolling();
  });
}

void createServer();
