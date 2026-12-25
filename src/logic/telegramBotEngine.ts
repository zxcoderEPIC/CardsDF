import type {
  CardDefinition,
  MarketListing,
  PromoCodeRecord,
  ShopOfferConfig,
  TradeOffer,
} from '../types/gacha.ts';
import {
  PITY_THRESHOLD,
  PULL_COST_FIVE,
  PULL_COST_SINGLE,
  PULL_COST_TWENTYFIVE,
  calculateTotalIncomePerSecond,
  getCardIncomePerSecond,
  getPullCost,
  isCardSoldOut,
  performGachaPull,
} from './gachaEngine.ts';
import {
  MIN_MARKET_STARS,
  addSerial,
  formatMarketListingLine,
  formatSerialBadge,
  nextShortCode,
  removeOneSerial,
  validateMarketListingInput,
} from './marketEngine.ts';
import { checkPromoEligibility, normalizePromoCode } from './promoEngine.ts';
import { formatBotCardHoldersText, searchCardHolders } from './leaderboardEngine.ts';
import { filterTradesForPlayer, formatTradeSideSummary } from './tradeEngine.ts';

import type { DailyProgression } from './progressionEngine.ts';

export interface BotUserRecord {
  telegramId: string;
  username: string;
  firstName: string;
  lastName: string;
  startedAt: number;
  lastActiveAt: number;
  lastFarmClaimAt: number;
  pendingFarmCredits?: number;
  resetEpoch?: number;
  credits: number;
  starsCurrency: number;
  totalPulls: number;
  pityCounter: number;
  ownedCounts: Record<string, number>;
  ownedSerials?: Record<string, number[]>;
  battlesWon: number;
  battlesPlayed: number;
  commandCount: number;
  lastCommand: string;
  bonusClaimed?: boolean;
  lastDailyClaimAt?: number;
  dailyStreak?: number;
  dailyProgression?: DailyProgression;
  lastGroupPullAt?: number;
  lastPullAt?: number;
  nextPullAllowedAt?: number;
  lastFarmCommandAt?: number;
  isAdminUnlocked?: boolean;
  rating?: number;
  twentyOneWins?: number;
  twentyOneLosses?: number;
  twentyOneDraws?: number;
  twentyOneStreak?: number;
  twentyOneBestStreak?: number;
  shopPurchasesCount?: number;
  shopResetEpoch?: number;
}

export interface TelegramIdentity {
  telegramId: string;
  username?: string;
  firstName?: string;
  lastName?: string;
}

export interface InlineKeyboardButton {
  text: string;
  callback_data: string;
}

export const SHOP_EPIK_CARD_ID = 'starter-epik-ss';
export const SHOP_EPIK_COST_STARS = 10;
export const SHOP_EPIK_COST_CREDITS = 69000;
export const SHOP_TELECRYSTAL_CARD_ID = 'starter-telecrystal';
export const SHOP_TELECRYSTAL_COST_STARS = Math.round(35 * 1.4); // 49
export const SHOP_TELECRYSTAL_COST_CREDITS = Math.round(100000 * 1.4); // 140000
export const SHOP_ETA_TI_CARD_ID = 'starter-eta-ti-no-pizdec';
export const SHOP_ETA_TI_COST_STARS = Math.round(50 * 1.4); // 70
export const SHOP_ETA_TI_COST_CREDITS = Math.round(150000 * 1.4); // 210000

export const MIN_SHOP_PURCHASE_LIMIT = 1;
export const MAX_SHOP_PURCHASE_LIMIT = 10;
export const DEFAULT_SHOP_PURCHASE_LIMIT = 10;

export interface ShopOfferDefinition extends ShopOfferConfig {
  cardId: string;
  costStars: number;
  costCredits: number;
  isCustomShopOffer?: boolean;
  addedAt?: number;
}

export const SHOP_OFFERS: ShopOfferDefinition[] = [
  {
    cardId: SHOP_EPIK_CARD_ID,
    costStars: SHOP_EPIK_COST_STARS,
    costCredits: SHOP_EPIK_COST_CREDITS,
  },
  {
    cardId: SHOP_TELECRYSTAL_CARD_ID,
    costStars: SHOP_TELECRYSTAL_COST_STARS,
    costCredits: SHOP_TELECRYSTAL_COST_CREDITS,
  },
  {
    cardId: SHOP_ETA_TI_CARD_ID,
    costStars: SHOP_ETA_TI_COST_STARS,
    costCredits: SHOP_ETA_TI_COST_CREDITS,
  },
];

export function normalizeShopPurchaseLimit(limit?: number): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) {
    return DEFAULT_SHOP_PURCHASE_LIMIT;
  }
  return Math.max(
    MIN_SHOP_PURCHASE_LIMIT,
    Math.min(MAX_SHOP_PURCHASE_LIMIT, Math.floor(limit))
  );
}

export function resolveShopOffers(customOffers?: ShopOfferConfig[]): ShopOfferDefinition[] {
  const byCardId = new Map<string, ShopOfferDefinition>();
  for (const base of SHOP_OFFERS) {
    byCardId.set(base.cardId, { ...base, isCustomShopOffer: false });
  }
  if (Array.isArray(customOffers)) {
    for (const raw of customOffers) {
      if (!raw || typeof raw.cardId !== 'string' || !raw.cardId.trim()) continue;
      const cardId = raw.cardId.trim();
      const costStars = Math.max(1, Math.min(100_000, Math.floor(Number(raw.costStars) || 1)));
      const costCredits = Math.max(
        100,
        Math.min(100_000_000, Math.floor(Number(raw.costCredits) || 100))
      );
      const isDefault = SHOP_OFFERS.some((b) => b.cardId === cardId);
      byCardId.set(cardId, {
        cardId,
        costStars,
        costCredits,
        isCustomShopOffer: !isDefault,
        addedAt: typeof raw.addedAt === 'number' ? raw.addedAt : undefined,
      });
    }
  }
  return [...byCardId.values()];
}

export function getUserShopPurchasesUsed(
  user: Pick<BotUserRecord, 'shopPurchasesCount' | 'shopResetEpoch'> | undefined,
  shopResetEpoch: number = 0
): number {
  if (!user) return 0;
  const userShopEpoch =
    typeof user.shopResetEpoch === 'number' && Number.isFinite(user.shopResetEpoch)
      ? user.shopResetEpoch
      : 0;
  if (userShopEpoch !== shopResetEpoch) return 0;
  return typeof user.shopPurchasesCount === 'number' && Number.isFinite(user.shopPurchasesCount)
    ? Math.max(0, Math.floor(user.shopPurchasesCount))
    : 0;
}

export const DAILY_BASE_CREDITS = 300;
export const DAILY_STREAK_STEP = 50;
export const DAILY_MAX_CREDITS = 500;
export const DAILY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const DAILY_STREAK_WINDOW_MS = 48 * 60 * 60 * 1000;
export const CARDSDF_COOLDOWN_MS = 1500;
export const PULL5_COOLDOWN_MS = 2000;
export const PULL25_COOLDOWN_MS = 2500;
export const FARM_COOLDOWN_MS = 1500;

export function getDailyRewardStatus(
  user: Pick<BotUserRecord, 'lastDailyClaimAt' | 'dailyStreak'>,
  now: number = Date.now()
): { available: boolean; waitMs: number; nextReward: number; nextStreak: number } {
  const last =
    typeof user.lastDailyClaimAt === 'number' &&
    Number.isFinite(user.lastDailyClaimAt) &&
    user.lastDailyClaimAt > 0
      ? Math.min(user.lastDailyClaimAt, now)
      : 0;
  const elapsed = now - last;
  if (last > 0 && elapsed < DAILY_COOLDOWN_MS) {
    return {
      available: false,
      waitMs: DAILY_COOLDOWN_MS - elapsed,
      nextReward: Math.min(DAILY_MAX_CREDITS, DAILY_BASE_CREDITS + Math.max(0, (user.dailyStreak ?? 1) - 1) * DAILY_STREAK_STEP),
      nextStreak: user.dailyStreak ?? 1,
    };
  }
  const keepStreak = last > 0 && elapsed <= DAILY_STREAK_WINDOW_MS;
  const nextStreak = keepStreak ? (user.dailyStreak ?? 0) + 1 : 1;
  const nextReward = Math.min(
    DAILY_MAX_CREDITS,
    DAILY_BASE_CREDITS + (nextStreak - 1) * DAILY_STREAK_STEP
  );
  return { available: true, waitMs: 0, nextReward, nextStreak };
}

export function processDailyClaim(
  user: BotUserRecord,
  now: number = Date.now()
): { ok: boolean; user: BotUserRecord; reward: number; streak: number; waitMs: number } {
  const status = getDailyRewardStatus(user, now);
  if (!status.available) {
    return { ok: false, user, reward: 0, streak: user.dailyStreak ?? 0, waitMs: status.waitMs };
  }
  const updatedUser: BotUserRecord = {
    ...user,
    credits: user.credits + status.nextReward,
    lastDailyClaimAt: now,
    dailyStreak: status.nextStreak,
    lastActiveAt: now,
    lastCommand: '/daily',
  };
  return { ok: true, user: updatedUser, reward: status.nextReward, streak: status.nextStreak, waitMs: 0 };
}

export function getGroupWelcomeText(): string {
  return (
    `🤖 Привет! Бот DroneflamesBruh добавлен в чат.\n\n` +
    `Доступные команды (общий профиль с ЛС бота):\n` +
    `• /cardsdf — открыть 1 карту (${PULL_COST_SINGLE} кр., перезарядка 1.5 сек.)\n` +
    `• /pull5 — открыть 5 карт (${PULL_COST_FIVE} кр.)\n` +
    `• /pull25 — открыть 25 карт (${PULL_COST_TWENTYFIVE} кр.)\n` +
    `• /balance — твой баланс, звёзды, доход и гарант\n` +
    `• /cards — список твоих открытых карт\n` +
    `• /farm — собрать накопленный фарм с карт\n` +
    `• /shop — магазин эксклюзивных карт (5★)\n` +
    `• /market — рынок игроков (карты от 4★)\n` +
    `• /sell — выставить карту 4★+ на рынок\n` +
    `• /trade — обмены картами и кредитами с игроками\n` +
    `• /promo <код> — активировать промокод\n` +
    `• /holders <карта> — найти, у каких игроков есть карта\n` +
    `• /top — таблица лидеров\n` +
    `• /bonus — единоразовый бонус +500 кр.\n` +
    `• /help — справка по командам`
  );
}

export interface BotReply {
  text: string;
  user: BotUserRecord;
  isNewStart: boolean;
  keyboard: string[][];
  inlineKeyboard?: InlineKeyboardButton[][];
  photoCard?: CardDefinition;
  updatedLimitedMinted?: Record<string, number>;
  updatedListings?: MarketListing[];
  updatedPromoCodes?: PromoCodeRecord[];
  pullResult?: ReturnType<typeof performGachaPull>;
  farmedCredits?: number;
}

export function getBotKeyboard(bonusClaimed: boolean): string[][] {
  return [
    [
      `🎴 Открыть 1 (${PULL_COST_SINGLE} кр.)`,
      `📦 Открыть 5 (${PULL_COST_FIVE} кр.)`,
      `⚡ Открыть 25 (${PULL_COST_TWENTYFIVE} кр.)`,
    ],
    ['🃏 Мои карты', '💰 Собрать фарм', '🤝 Трейды'],
    bonusClaimed
      ? ['🛍 Магазин', '🏪 Рынок', '❓ Помощь']
      : ['🛍 Магазин', '🏪 Рынок', '🎁 Бонус +500'],
  ];
}

export const BOT_KEYBOARD = getBotKeyboard(false);

export function createNewBotUser(
  identity: TelegramIdentity,
  now: number = Date.now(),
  resetEpoch: number = 0
): BotUserRecord {
  return {
    telegramId: String(identity.telegramId),
    username: (identity.username ?? '').trim().slice(0, 64),
    firstName: (identity.firstName ?? 'Игрок').trim().slice(0, 64) || 'Игрок',
    lastName: (identity.lastName ?? '').trim().slice(0, 64),
    startedAt: now,
    lastActiveAt: now,
    lastFarmClaimAt: now,
    pendingFarmCredits: 0,
    resetEpoch,
    credits: 600,
    starsCurrency: 0,
    totalPulls: 0,
    pityCounter: 0,
    ownedCounts: {},
    ownedSerials: {},
    battlesWon: 0,
    battlesPlayed: 0,
    commandCount: 0,
    lastCommand: '/start',
    bonusClaimed: false,
  };
}

export const MAX_OFFLINE_FARM_SECONDS = 60 * 60; // 1 hour max offline stash

export function sanitizeUserResetEpoch(
  user: BotUserRecord,
  now: number,
  currentResetEpoch?: number
): BotUserRecord {
  if (
    typeof currentResetEpoch === 'number' &&
    Number.isFinite(currentResetEpoch) &&
    currentResetEpoch > 0 &&
    (user.resetEpoch ?? 0) < currentResetEpoch
  ) {
    return {
      ...user,
      lastFarmClaimAt: now,
      pendingFarmCredits: 0,
      resetEpoch: currentResetEpoch,
    };
  }
  return user;
}

export function getPendingFarmPreview(
  user: BotUserRecord,
  allCards: CardDefinition[],
  now: number = Date.now(),
  currentResetEpoch?: number
): { pendingCredits: number; incomePerSecond: number; cappedSeconds: number } {
  const safeUser = sanitizeUserResetEpoch(user, now, currentResetEpoch);
  const incomePerSecond = calculateTotalIncomePerSecond(allCards, safeUser.ownedCounts);
  const banked =
    typeof safeUser.pendingFarmCredits === 'number' && Number.isFinite(safeUser.pendingFarmCredits)
      ? Math.max(0, Math.floor(safeUser.pendingFarmCredits))
      : 0;
  if (incomePerSecond <= 0) {
    return { pendingCredits: banked, incomePerSecond: 0, cappedSeconds: 0 };
  }
  const safeLastClaim =
    typeof safeUser.lastFarmClaimAt === 'number' &&
    Number.isFinite(safeUser.lastFarmClaimAt) &&
    safeUser.lastFarmClaimAt > 0
      ? Math.min(safeUser.lastFarmClaimAt, now)
      : now;
  const elapsedSec = Math.max(0, Math.floor((now - safeLastClaim) / 1000));
  const cappedElapsedSec = Math.min(elapsedSec, MAX_OFFLINE_FARM_SECONDS);
  const newlyAccrued = Math.max(0, Math.floor(incomePerSecond * cappedElapsedSec + 1e-9));
  return {
    pendingCredits: banked + newlyAccrued,
    incomePerSecond,
    cappedSeconds: cappedElapsedSec,
  };
}

/**
 * Bank any currently accrued farm credits at the user's OLD income rate before
 * mutating ownedCounts, so newly obtained cards never retroactively multiply old
 * elapsed time (and stale pre-reset anchors are discarded).
 */
export function checkpointBotUserIncome(
  user: BotUserRecord,
  allCards: CardDefinition[],
  now: number = Date.now(),
  currentResetEpoch?: number
): BotUserRecord {
  const safeUser = sanitizeUserResetEpoch(user, now, currentResetEpoch);
  const incomePerSecond = calculateTotalIncomePerSecond(allCards, safeUser.ownedCounts);
  const banked =
    typeof safeUser.pendingFarmCredits === 'number' && Number.isFinite(safeUser.pendingFarmCredits)
      ? Math.max(0, Math.floor(safeUser.pendingFarmCredits))
      : 0;

  if (incomePerSecond <= 0) {
    return {
      ...safeUser,
      lastFarmClaimAt: now,
      pendingFarmCredits: banked,
      ...(typeof currentResetEpoch === 'number' ? { resetEpoch: currentResetEpoch } : {}),
    };
  }

  const safeLastClaim =
    typeof safeUser.lastFarmClaimAt === 'number' &&
    Number.isFinite(safeUser.lastFarmClaimAt) &&
    safeUser.lastFarmClaimAt > 0
      ? Math.min(safeUser.lastFarmClaimAt, now)
      : now;
  const elapsedSec = Math.max(0, Math.floor((now - safeLastClaim) / 1000));
  const cappedElapsedSec = Math.min(elapsedSec, MAX_OFFLINE_FARM_SECONDS);
  const newlyAccrued = Math.max(0, Math.floor(incomePerSecond * cappedElapsedSec + 1e-9));
  const maxBank = Math.max(banked, Math.ceil(incomePerSecond * MAX_OFFLINE_FARM_SECONDS));

  const nextBanked = newlyAccrued > 0 ? Math.min(maxBank + banked, banked + newlyAccrued) : banked;
  const shouldAdvanceAnchor = newlyAccrued > 0 || safeLastClaim !== safeUser.lastFarmClaimAt;

  return {
    ...safeUser,
    pendingFarmCredits: nextBanked,
    lastFarmClaimAt: shouldAdvanceAnchor ? now : safeLastClaim,
    ...(typeof currentResetEpoch === 'number' ? { resetEpoch: currentResetEpoch } : {}),
  };
}

export function accrueBotUserIncome(
  user: BotUserRecord,
  allCards: CardDefinition[],
  now: number = Date.now(),
  currentResetEpoch?: number
): { updatedUser: BotUserRecord; farmedCredits: number; incomePerSecond: number } {
  const safeUser = sanitizeUserResetEpoch(user, now, currentResetEpoch);
  const incomePerSecond = calculateTotalIncomePerSecond(allCards, safeUser.ownedCounts);
  const banked =
    typeof safeUser.pendingFarmCredits === 'number' && Number.isFinite(safeUser.pendingFarmCredits)
      ? Math.max(0, Math.floor(safeUser.pendingFarmCredits))
      : 0;

  if (incomePerSecond <= 0) {
    return {
      updatedUser: {
        ...safeUser,
        credits: safeUser.credits + banked,
        pendingFarmCredits: 0,
        lastFarmClaimAt: now,
        ...(typeof currentResetEpoch === 'number' ? { resetEpoch: currentResetEpoch } : {}),
      },
      farmedCredits: banked,
      incomePerSecond: 0,
    };
  }

  const safeLastClaim =
    typeof safeUser.lastFarmClaimAt === 'number' &&
    Number.isFinite(safeUser.lastFarmClaimAt) &&
    safeUser.lastFarmClaimAt > 0
      ? Math.min(safeUser.lastFarmClaimAt, now)
      : now;

  const elapsedSec = Math.max(0, Math.floor((now - safeLastClaim) / 1000));
  const cappedElapsedSec = Math.min(elapsedSec, MAX_OFFLINE_FARM_SECONDS);
  const newlyAccrued = Math.max(0, Math.floor(incomePerSecond * cappedElapsedSec + 1e-9));
  const farmedCredits = banked + newlyAccrued;

  const shouldResetAnchor =
    farmedCredits > 0 || safeLastClaim !== safeUser.lastFarmClaimAt || banked > 0;

  return {
    updatedUser: {
      ...safeUser,
      credits: safeUser.credits + farmedCredits,
      pendingFarmCredits: 0,
      lastFarmClaimAt: shouldResetAnchor ? now : safeLastClaim,
      ...(typeof currentResetEpoch === 'number' ? { resetEpoch: currentResetEpoch } : {}),
    },
    farmedCredits,
    incomePerSecond,
  };
}

function normalizeCommand(rawText: string): string {
  const trimmed = rawText.trim().toLowerCase();
  if (!trimmed) return 'help';
  const firstToken = trimmed.split(/\s+/)[0] ?? '';
  const isSlashCmd = firstToken.startsWith('/');
  const baseSlashCmd = isSlashCmd ? firstToken.split('@')[0] : '';

  if (baseSlashCmd === '/start' || (!isSlashCmd && (trimmed === 'старт' || trimmed === 'начать'))) {
    return 'start';
  }
  if (baseSlashCmd === '/cardsdf') return 'cardsdf';
  if (baseSlashCmd === '/balance' || (!isSlashCmd && trimmed === 'баланс')) return 'balance';
  if (
    baseSlashCmd === '/pull25' ||
    baseSlashCmd === '/open25' ||
    (!isSlashCmd &&
      (trimmed.includes('открыть 25') ||
        trimmed.includes('открыть ×25') ||
        trimmed.includes('открыть x25') ||
        trimmed.includes('крутить 25') ||
        trimmed === '25'))
  ) {
    return 'pull25';
  }
  if (
    baseSlashCmd === '/pull5' ||
    (!isSlashCmd && (trimmed.includes('открыть 5') || trimmed.includes('крутить 5') || trimmed === '5'))
  ) {
    return 'pull5';
  }
  if (
    baseSlashCmd === '/pull' ||
    (!isSlashCmd &&
      (trimmed.includes('открыть 1') ||
        trimmed.includes('крутить 1') ||
        trimmed === 'открыть' ||
        trimmed === '1'))
  ) {
    return 'pull1';
  }
  if (
    baseSlashCmd === '/cards' ||
    baseSlashCmd === '/album' ||
    (!isSlashCmd && (trimmed.includes('мои карты') || trimmed === 'карты' || trimmed === 'альбом'))
  ) {
    return 'cards';
  }
  if (
    baseSlashCmd === '/farm' ||
    (!isSlashCmd && (trimmed.includes('собрать фарм') || trimmed === 'фарм'))
  ) {
    return 'farm';
  }
  if (
    baseSlashCmd === '/shop' ||
    (!isSlashCmd && (trimmed.includes('магазин') || trimmed.includes('лавка')))
  ) {
    return 'shop';
  }
  if (baseSlashCmd === '/market' || (!isSlashCmd && trimmed.includes('рынок'))) {
    return 'market';
  }
  if (baseSlashCmd === '/sell') {
    return 'sell';
  }
  if (baseSlashCmd === '/buy') {
    return 'buy';
  }
  if (baseSlashCmd === '/cancel') {
    return 'cancel';
  }
  if (
    baseSlashCmd === '/trade' ||
    baseSlashCmd === '/trades' ||
    (!isSlashCmd && (trimmed === 'трейд' || trimmed === 'трейды'))
  ) {
    return 'trade';
  }
  if (baseSlashCmd === '/promo' || (!isSlashCmd && trimmed.startsWith('промокод'))) {
    return 'promo';
  }
  if (baseSlashCmd === '/bonus' || (!isSlashCmd && trimmed.includes('бонус'))) {
    return 'bonus';
  }
  if (
    baseSlashCmd === '/holders' ||
    baseSlashCmd === '/find' ||
    baseSlashCmd === '/findcard' ||
    baseSlashCmd === '/кто' ||
    (!isSlashCmd &&
      (trimmed.startsWith('кто владеет') ||
        trimmed.startsWith('найти карту') ||
        trimmed.startsWith('поиск карты')))
  ) {
    return 'holders';
  }
  if (
    baseSlashCmd === '/top' ||
    baseSlashCmd === '/leaders' ||
    baseSlashCmd === '/leaderboard' ||
    (!isSlashCmd &&
      (trimmed === 'топ' ||
        trimmed === 'лидеры' ||
        trimmed === 'рейтинг' ||
        trimmed.includes('таблица лидеров')))
  ) {
    return 'top';
  }
  if (baseSlashCmd === '/help' || (!isSlashCmd && trimmed.includes('помощь'))) {
    return 'help';
  }
  return 'unknown';
}

export function processBotTextMessage(params: {
  existingUser?: BotUserRecord;
  identity: TelegramIdentity;
  rawText: string;
  allCards: CardDefinition[];
  allUsers?: BotUserRecord[];
  limitedMinted?: Record<string, number>;
  marketListings?: MarketListing[];
  tradeOffers?: TradeOffer[];
  promoCodes?: PromoCodeRecord[];
  resetEpoch?: number;
  checkSecretUnlock?: (rawCode: string) => boolean;
  now?: number;
  rng?: () => number;
}): BotReply {
  const {
    existingUser,
    identity,
    rawText,
    allCards,
    allUsers,
    limitedMinted,
    marketListings,
    tradeOffers,
    promoCodes,
    resetEpoch,
    checkSecretUnlock,
    now = Date.now(),
    rng = Math.random,
  } = params;
  const workingMinted: Record<string, number> = { ...(limitedMinted ?? {}) };
  const isNewStart = !existingUser;
  const rawBaseUser: BotUserRecord = existingUser
    ? {
        ...existingUser,
        username: (identity.username ?? existingUser.username).trim().slice(0, 64),
        firstName: (identity.firstName ?? existingUser.firstName).trim().slice(0, 64) || 'Игрок',
        lastName: (identity.lastName ?? existingUser.lastName).trim().slice(0, 64),
        ownedSerials: existingUser.ownedSerials ?? {},
      }
    : createNewBotUser(identity, now, resetEpoch ?? 0);
  const baseUser = sanitizeUserResetEpoch(rawBaseUser, now, resetEpoch);

  const incomePerSecond = calculateTotalIncomePerSecond(allCards, baseUser.ownedCounts);

  let user: BotUserRecord = {
    ...baseUser,
    lastActiveAt: now,
    commandCount: baseUser.commandCount + 1,
    lastCommand: rawText.trim().slice(0, 100) || '/start',
  };

  const cmd = normalizeCommand(rawText);
  const ownedUnique = allCards.filter((c) => (user.ownedCounts[c.id] ?? 0) > 0).length;

  const bonusClaimed = Boolean(user.bonusClaimed);
  const keyboard = getBotKeyboard(bonusClaimed);
  const bonusCommandHint = bonusClaimed ? '' : '\n• /bonus — получить +500 кр. (1 раз)';

  if (cmd === 'start') {
    const statusLine = isNewStart
      ? '✅ Ты зарегистрирован в DroneflamesBruh! На старте начислено 600 кр.'
      : '👋 С возвращением в DroneflamesBruh!';
    return {
      isNewStart,
      user,
      keyboard,
      text:
        `${statusLine}\n\n` +
        `💳 Кредиты: ${user.credits} кр.\n` +
        `⭐ Звёзды: ${user.starsCurrency ?? 0}\n` +
        `⚡ Доход карт: +${incomePerSecond} кр./с\n` +
        `🃏 Открыто карт: ${ownedUnique} из ${allCards.length}\n\n` +
        `Команды текстом:\n` +
        `• /cardsdf — открыть 1 карту (раз в 1.5 сек.)\n` +
        `• /balance — баланс, звёзды и доход\n` +
        `• /pull — открыть 1 карту (${PULL_COST_SINGLE} кр.)\n` +
        `• /pull5 — открыть 5 карт (${PULL_COST_FIVE} кр.)\n` +
        `• /pull25 — открыть 25 карт (${PULL_COST_TWENTYFIVE} кр.)\n` +
        `• /cards — мои карты и их доход\n` +
        `• /farm — собрать накопленный фарм\n` +
        `• /shop — магазин эксклюзивов (5★)\n` +
        `• /market — рынок игроков (карты от 4★)\n` +
        `• /trade — трейды картами и кредитами\n` +
        `• /top — таблица лидеров` +
        `${bonusCommandHint}`,
    };
  }

  if (cmd === 'balance') {
    const displayName = user.username ? `@${user.username}` : user.firstName;
    return {
      isNewStart,
      user,
      keyboard,
      text:
        `💳 Баланс игрока ${displayName}\n\n` +
        `• Кредиты: ${user.credits} кр.\n` +
        `• Звёзды: ${user.starsCurrency ?? 0} зв.\n` +
        `• Доход карт: +${incomePerSecond} кр./с\n` +
        `• Открыто карт: ${ownedUnique} из ${allCards.length}\n` +
        `• Гарант редкой карты: ${user.pityCounter}/${PITY_THRESHOLD}`,
    };
  }

  if (cmd === 'cardsdf') {
    const blockedUntil = Math.max(
      user.nextPullAllowedAt ?? 0,
      (user.lastGroupPullAt ?? 0) + CARDSDF_COOLDOWN_MS,
      (user.lastPullAt ?? 0) + CARDSDF_COOLDOWN_MS
    );
    if (now < blockedUntil) {
      const waitSec = Math.max(0.1, (blockedUntil - now) / 1000).toFixed(1);
      return {
        isNewStart,
        user,
        keyboard,
        text: `⏳ Подожди ещё ${waitSec} сек. перед следующим открытием через /cardsdf.`,
      };
    }

    if (user.credits < PULL_COST_SINGLE) {
      const hint = bonusClaimed
        ? `Напиши /farm чтобы собрать доход с карт.`
        : `Напиши /bonus (+500 кр. 1 раз) или /farm чтобы собрать доход с карт.`;
      return {
        isNewStart,
        user,
        keyboard,
        text:
          `⚠️ Недостаточно кредитов для /cardsdf (нужно ${PULL_COST_SINGLE} кр., у тебя ${user.credits} кр.).\n` +
          hint,
      };
    }

    const gachaPool = allCards.filter(
      (c) => !c.isHiddenInGacha && !isCardSoldOut(c, workingMinted)
    );
    const result = performGachaPull({
      pool: gachaPool,
      count: 1,
      currentCredits: user.credits,
      ownedCounts: user.ownedCounts,
      pityCounter: user.pityCounter,
      limitedMinted: workingMinted,
      rng,
    });

    const item = result.items[0];
    let nextSerials = { ...(user.ownedSerials ?? {}) };
    if (typeof item.serialNumber === 'number') {
      workingMinted[item.card.id] = Math.max(workingMinted[item.card.id] ?? 0, item.serialNumber);
      nextSerials = addSerial(nextSerials, item.card.id, item.serialNumber);
    }

    const checkpointed = checkpointBotUserIncome(user, allCards, now, resetEpoch);
    const creditsBefore = checkpointed.credits;
    const creditsAfter = Math.max(0, creditsBefore - result.spentCredits + result.refundedCredits);
    const nextOwned = {
      ...checkpointed.ownedCounts,
      [item.card.id]: (checkpointed.ownedCounts[item.card.id] ?? 0) + 1,
    };

    user = {
      ...checkpointed,
      credits: creditsAfter,
      totalPulls: checkpointed.totalPulls + 1,
      pityCounter: result.newPityCounter,
      ownedCounts: nextOwned,
      ownedSerials: nextSerials,
      lastGroupPullAt: now,
      lastPullAt: now,
      nextPullAllowedAt: now + CARDSDF_COOLDOWN_MS,
      lastFarmClaimAt: incomePerSecond === 0 ? now : checkpointed.lastFarmClaimAt,
    };

    const nextIncome = calculateTotalIncomePerSecond(allCards, user.ownedCounts);
    const stars = '★'.repeat(item.card.stars);
    const cardIncome = getCardIncomePerSecond(item.card);
    const serialTag =
      typeof item.serialNumber === 'number'
        ? ` [${item.card.isNft && typeof item.card.maxSupply !== 'number' ? 'NFT' : 'ЛИМИТ'} ${formatSerialBadge(item.serialNumber, item.card.maxSupply)}]`
        : '';
    const tag = item.isNew
      ? `НОВАЯ · +${cardIncome}/с`
      : `дубль (+${item.duplicateRefund} кр.)`;
    const abilityPart = item.card.ability ? `\n✨ ${item.card.ability}` : '';
    const refundNote = result.refundedCredits > 0 ? ` + ${result.refundedCredits}` : '';

    return {
      isNewStart,
      user,
      keyboard,
      photoCard: item.card,
      pullResult: result,
      updatedLimitedMinted: workingMinted,
      inlineKeyboard: [
        [
          {
            text: `🃏 Посмотреть: ${item.card.name}`,
            callback_data: `inspect:${item.card.id}`,
          },
        ],
      ],
      text:
        `🎴 /cardsdf (-${result.spentCredits} кр.):\n\n` +
        `[${stars}] ${item.card.name}${serialTag} — ${tag}\n` +
        `⚔️ ${item.card.damage} | 🛡️ ${item.card.defense} | 📦 ${item.card.collection}${abilityPart}\n\n` +
        `💳 Кредиты: ${user.credits} кр. (было ${creditsBefore} − ${result.spentCredits}${refundNote}) | ⭐ Звёзды: ${user.starsCurrency ?? 0}\n` +
        `⚡ Доход: +${nextIncome} кр./с | 🎯 Гарант: ${user.pityCounter}/${PITY_THRESHOLD}${
          result.pityResetByStars !== undefined
            ? ` (сброшен после ${result.pityResetByStars}★)`
            : ''
        }`,
    };
  }

  if (cmd === 'pull1' || cmd === 'pull5' || cmd === 'pull25') {
    const count: 1 | 5 | 25 = cmd === 'pull25' ? 25 : cmd === 'pull5' ? 5 : 1;
    const cost = getPullCost(count);
    const cooldownMs =
      count === 25 ? PULL25_COOLDOWN_MS : count === 5 ? PULL5_COOLDOWN_MS : CARDSDF_COOLDOWN_MS;
    const blockedUntil = Math.max(
      user.nextPullAllowedAt ?? 0,
      (user.lastGroupPullAt ?? 0) + CARDSDF_COOLDOWN_MS,
      (user.lastPullAt ?? 0) + CARDSDF_COOLDOWN_MS
    );

    if (now < blockedUntil) {
      const waitSec = Math.max(0.1, (blockedUntil - now) / 1000).toFixed(1);
      return {
        isNewStart,
        user,
        keyboard,
        text: `⏳ Не спамь открытиями! Подожди ещё ${waitSec} сек.`,
      };
    }

    if (user.credits < cost) {
      const hint = bonusClaimed
        ? `Напиши /farm чтобы забрать доход с карт.`
        : `Напиши /bonus для +500 кр. (1 раз) или /farm чтобы забрать доход с карт.`;
      return {
        isNewStart,
        user,
        keyboard,
        text:
          `⚠️ Недостаточно кредитов (нужно ${cost} кр., у тебя ${user.credits} кр.).\n` +
          hint,
      };
    }

    const gachaPool = allCards.filter(
      (c) => !c.isHiddenInGacha && !isCardSoldOut(c, workingMinted)
    );
    const result = performGachaPull({
      pool: gachaPool,
      count,
      currentCredits: user.credits,
      ownedCounts: user.ownedCounts,
      pityCounter: user.pityCounter,
      limitedMinted: workingMinted,
      rng,
    });

    const checkpointed = checkpointBotUserIncome(user, allCards, now, resetEpoch);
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

    user = {
      ...checkpointed,
      credits: creditsAfter,
      totalPulls: checkpointed.totalPulls + count,
      pityCounter: result.newPityCounter,
      ownedCounts: nextOwned,
      ownedSerials: nextSerials,
      lastGroupPullAt: now,
      lastPullAt: now,
      nextPullAllowedAt: now + cooldownMs,
      lastFarmClaimAt: incomePerSecond === 0 ? now : checkpointed.lastFarmClaimAt,
    };

    const nextIncome = calculateTotalIncomePerSecond(allCards, user.ownedCounts);
    let dropSummaryBlock: string;
    if (count <= 5) {
      const lines = result.items.map((item, idx) => {
        const stars = '★'.repeat(item.card.stars);
        const cardIncome = getCardIncomePerSecond(item.card);
        const serialTag =
          typeof item.serialNumber === 'number'
            ? ` [${item.card.isNft && typeof item.card.maxSupply !== 'number' ? 'NFT' : 'ЛИМИТ'} ${formatSerialBadge(item.serialNumber, item.card.maxSupply)}]`
            : '';
        const tag = item.isNew
          ? `НОВАЯ · +${cardIncome}/с`
          : `дубль (+${item.duplicateRefund} кр.)`;
        const abilityPart = item.card.ability ? `\n   ✨ ${item.card.ability}` : '';
        return (
          `${idx + 1}. [${stars}] ${item.card.name}${serialTag} — ${tag}\n` +
          `   ⚔️ ${item.card.damage} | 🛡️ ${item.card.defense} | 📦 ${item.card.collection}${abilityPart}`
        );
      });
      dropSummaryBlock = lines.join('\n\n');
    } else {
      const grouped = new Map<
        string,
        {
          card: CardDefinition;
          count: number;
          newCount: number;
          refund: number;
          serials: number[];
        }
      >();
      for (const item of result.items) {
        const entry = grouped.get(item.card.id) ?? {
          card: item.card,
          count: 0,
          newCount: 0,
          refund: 0,
          serials: [],
        };
        entry.count += 1;
        if (item.isNew) entry.newCount += 1;
        entry.refund += item.duplicateRefund;
        if (typeof item.serialNumber === 'number') entry.serials.push(item.serialNumber);
        grouped.set(item.card.id, entry);
      }
      const sortedGroups = Array.from(grouped.values()).sort(
        (a, b) => b.card.stars - a.card.stars || b.newCount - a.newCount || b.count - a.count
      );
      dropSummaryBlock = sortedGroups
        .map((g) => {
          const stars = '★'.repeat(g.card.stars);
          const serialTag =
            g.serials.length > 0
              ? ` [${g.serials.map((s) => formatSerialBadge(s, g.card.maxSupply)).join(', ')}]`
              : '';
          const status =
            g.newCount > 0
              ? `НОВАЯ (+${getCardIncomePerSecond(g.card)}/с)${g.refund > 0 ? ` + дубли (+${g.refund} кр.)` : ''}`
              : `дубли (+${g.refund} кр.)`;
          return `• [${stars}] ${g.card.name} ×${g.count}${serialTag} — ${status}`;
        })
        .join('\n');
    }

    const pityResetNote =
      result.pityResetByStars !== undefined
        ? result.newPityCounter > 0
          ? ` (сброшен после ${result.pityResetByStars}★, +${result.newPityCounter} к следующему)`
          : ` (сброшен после ${result.pityResetByStars}★)`
        : '';
    const refundNote = result.refundedCredits > 0 ? ` + ${result.refundedCredits}` : '';
    const featuredPhotoCard =
      count === 1
        ? result.items[0].card
        : result.items.find((item) => item.card.isNft)?.card;

    return {
      isNewStart,
      user,
      keyboard,
      pullResult: result,
      updatedLimitedMinted: workingMinted,
      ...(featuredPhotoCard ? { photoCard: featuredPhotoCard } : {}),
      text:
        `🎁 Открытие ×${count} (-${result.spentCredits} кр.):\n` +
        `📦 Выпало карт: ${result.items.length} из ${count}\n\n` +
        `${dropSummaryBlock}\n\n` +
        `💳 Кредиты: ${user.credits} кр. (было ${creditsBefore} − ${result.spentCredits}${refundNote}) | ⭐ Звёзды: ${user.starsCurrency ?? 0}\n` +
        `⚡ Доход: +${nextIncome} кр./с\n` +
        `🎯 Гарант редкой карты: ${user.pityCounter}/${PITY_THRESHOLD}${pityResetNote}`,
    };
  }

  if (cmd === 'cards') {
    const ownedList = allCards.filter((c) => (user.ownedCounts[c.id] ?? 0) > 0);
    if (ownedList.length === 0) {
      return {
        isNewStart,
        user,
        keyboard,
        text:
          `🃏 У тебя пока нет открытых карт.\n` +
          `Напиши /pull или нажми «Открыть 1», чтобы выбить первую карту!`,
      };
    }

    const lines = ownedList.map((card) => {
      const qty = user.ownedCounts[card.id] ?? 0;
      const serials = user.ownedSerials?.[card.id];
      const serialPart =
        Array.isArray(serials) && serials.length > 0
          ? ` [${serials.map((s) => formatSerialBadge(s, card.maxSupply)).join(', ')}]`
          : '';
      const abilityPart = card.ability ? ` · ✨ ${card.ability}` : '';
      return `• ${card.name} (${'★'.repeat(card.stars)}) ×${qty}${serialPart}${abilityPart}`;
    });

    const inlineKeyboard: InlineKeyboardButton[][] = ownedList.map((card) => {
      const qty = user.ownedCounts[card.id] ?? 0;
      return [
        {
          text: `🃏 ${card.name}${qty > 1 ? ` ×${qty}` : ''}`,
          callback_data: `inspect:${card.id}`,
        },
      ];
    });

    return {
      isNewStart,
      user,
      keyboard,
      inlineKeyboard,
      text:
        `🃏 Мои карты (${ownedList.length}/${allCards.length}):\n\n` +
        `${lines.join('\n')}\n\n` +
        `👇 Нажми на нужную карту ниже, чтобы посмотреть её фото и характеристики.\n\n` +
        `⚡ Общий доход: +${incomePerSecond} кр./с\n` +
        `💳 Кредиты: ${user.credits} кр. | ⭐ Звёзды: ${user.starsCurrency ?? 0}`,
    };
  }

  if (cmd === 'farm') {
    const rawLastFarmCmd = user.lastFarmCommandAt;
    const safeLastFarmCmd =
      typeof rawLastFarmCmd === 'number' && Number.isFinite(rawLastFarmCmd) && rawLastFarmCmd > 0
        ? Math.min(rawLastFarmCmd, now)
        : 0;
    const farmElapsedMs = now - safeLastFarmCmd;
    if (farmElapsedMs < FARM_COOLDOWN_MS) {
      const waitSec = Math.max(0.1, (FARM_COOLDOWN_MS - farmElapsedMs) / 1000).toFixed(1);
      return {
        isNewStart,
        user,
        keyboard,
        text: `⏳ Не спамь сбором фарма! Подожди ещё ${waitSec} сек.`,
      };
    }

    const { updatedUser: farmedUser, farmedCredits } = accrueBotUserIncome(
      user,
      allCards,
      now,
      resetEpoch
    );
    user = {
      ...farmedUser,
      lastFarmCommandAt: now,
    };
    return {
      isNewStart,
      user,
      keyboard,
      farmedCredits,
      text:
        (farmedCredits > 0
          ? `💰 Собрано с карт: +${farmedCredits.toLocaleString('ru-RU')} кр.!\n`
          : incomePerSecond > 0
          ? `💰 Пока нечего собирать — кредиты накапливаются.\n`
          : `💰 У тебя пока нет карт для фарма — открой первую через /pull.\n`) +
        `⚡ Текущий доход: +${incomePerSecond} кр./с\n` +
        `💳 Кредиты: ${user.credits.toLocaleString('ru-RU')} кр. | ⭐ Звёзды: ${user.starsCurrency ?? 0}`,
    };
  }

  if (cmd === 'bonus') {
    if (bonusClaimed) {
      return {
        isNewStart,
        user,
        keyboard: getBotKeyboard(true),
        text:
          `🎁 Единоразовый бонус +500 кр. уже получен ранее.\n` +
          `💳 Кредиты: ${user.credits} кр. | ⭐ Звёзды: ${user.starsCurrency ?? 0}`,
      };
    }
    user = {
      ...user,
      credits: user.credits + 500,
      bonusClaimed: true,
    };
    return {
      isNewStart,
      user,
      keyboard: getBotKeyboard(true),
      text:
        `🎁 Единоразовый бонус +500 кр. начислен!\n` +
        `💳 Кредиты: ${user.credits} кр. | ⭐ Звёзды: ${user.starsCurrency ?? 0}`,
    };
  }

  if (cmd === 'shop') {
    const offerCards = SHOP_OFFERS.map((offer) => ({
      offer,
      card: allCards.find((c) => c.id === offer.cardId),
    })).filter((item): item is { offer: ShopOfferDefinition; card: CardDefinition } => Boolean(item.card));

    if (offerCards.length === 0) {
      return {
        isNewStart,
        user,
        keyboard,
        text: '🛍 Магазин временно пуст.',
      };
    }

    const epikCard = offerCards[0].card;
    const inlineKeyboard: InlineKeyboardButton[][] = [];
    const cardSections: string[] = [];

    for (const { offer, card } of offerCards) {
      const ownedQty = user.ownedCounts[card.id] ?? 0;
      const abilityLine = card.ability ? `\n✨ Способность: ${card.ability}` : '';
      const isEpik = card.id === SHOP_EPIK_CARD_ID;
      cardSections.push(
        `🃏 ${card.name} — ${'★'.repeat(card.stars)} (${card.stars}★)\n` +
          `⚔️ Урон: ${card.damage} | 🛡️ Защита: ${card.defense} | 🎒 Есть: ${ownedQty} шт.` +
          abilityLine +
          `\n💰 Цена: ⭐ ${offer.costStars} звёзд или ${offer.costCredits.toLocaleString('ru-RU')} кр.`
      );
      inlineKeyboard.push([
        {
          text: `⭐ ${card.name} (${offer.costStars} зв.)`,
          callback_data: isEpik ? 'shop_buy:stars' : `shop_buy:${card.id}:stars`,
        },
        {
          text: `💰 ${card.name} (${offer.costCredits.toLocaleString('ru-RU')} кр.)`,
          callback_data: isEpik ? 'shop_buy:credits' : `shop_buy:${card.id}:credits`,
        },
      ]);
      inlineKeyboard.push([
        {
          text: `🃏 Карточка ${card.name}`,
          callback_data: `inspect:${card.id}`,
        },
      ]);
    }

    const usedShop = getUserShopPurchasesUsed(user, 0);
    return {
      isNewStart,
      user,
      keyboard,
      inlineKeyboard,
      photoCard: epikCard,
      text:
        `🛍 Магазин DroneflamesBruh\n\n` +
        `🛒 Лимит покупок: ${usedShop} / ${DEFAULT_SHOP_PURCHASE_LIMIT}\n` +
        `Карты магазина:\n\n` +
        `${cardSections.join('\n\n')}\n\n` +
        `Твой баланс: ${user.credits} кр. | ⭐ ${user.starsCurrency ?? 0} зв.`,
    };
  }

  if (cmd === 'market') {
    const activeListings = (marketListings ?? []).filter((l) => l.status === 'active');
    const cardMap = new Map(allCards.map((c) => [c.id, c]));
    const sellerId = `tg:${user.telegramId}`;

    if (activeListings.length === 0) {
      return {
        isNewStart,
        user,
        keyboard,
        text:
          `🏪 Рынок игроков (карты от ${MIN_MARKET_STARS}★)\n\n` +
          `Сейчас активных лотов нет.\n\n` +
          `Чтобы выставить свою карту на продажу:\n` +
          `• /sell — список твоих карт 4★+ для продажи\n` +
          `• /sell <название> <цена> — выставить лот (например: /sell Наполесвин 5000)`,
      };
    }

    const displayList = activeListings.slice(0, 12);
    const lines = displayList.map((l) => formatMarketListingLine(l, cardMap.get(l.cardId)));
    const inlineKeyboard: InlineKeyboardButton[][] = displayList.map((l) => {
      const isMine = l.sellerId === sellerId;
      return [
        isMine
          ? {
              text: `❌ Снять лот #${l.shortCode} (${l.cardName})`,
              callback_data: `market_cancel:${l.id}`,
            }
          : {
              text: `💰 Купить #${l.shortCode} — ${l.price.toLocaleString('ru-RU')} кр.`,
              callback_data: `market_buy:${l.id}`,
            },
      ];
    });

    return {
      isNewStart,
      user,
      keyboard,
      inlineKeyboard,
      text:
        `🏪 Рынок игроков (карты от ${MIN_MARKET_STARS}★)\n` +
        `Активных лотов: ${activeListings.length}\n\n` +
        `${lines.join('\n')}\n\n` +
        `Команды:\n` +
        `• /sell <название> <цена> — выставить карту 4★+\n` +
        `• /buy <номер_лота> — купить\n` +
        `• /cancel <номер_лота> — снять свой лот\n\n` +
        `💳 Твой баланс: ${user.credits} кр.`,
    };
  }

  if (cmd === 'sell') {
    const argsText = rawText.trim().replace(/^\/sell(?:@\S+)?\s*/i, '').trim();
    const eligibleOwned = allCards.filter(
      (c) => c.stars >= MIN_MARKET_STARS && (user.ownedCounts[c.id] ?? 0) > 0
    );

    if (!argsText) {
      if (eligibleOwned.length === 0) {
        return {
          isNewStart,
          user,
          keyboard,
          text:
            `🏪 На рынке можно продавать только карты от ${MIN_MARKET_STARS}★.\n` +
            `У тебя пока нет карт от 4★ в наличии.`,
        };
      }
      const listText = eligibleOwned.map((c) => {
        const qty = user.ownedCounts[c.id] ?? 0;
        const serials = user.ownedSerials?.[c.id];
        const serialPart =
          Array.isArray(serials) && serials.length > 0
            ? ` [${serials.map((s) => formatSerialBadge(s, c.maxSupply)).join(', ')}]`
            : '';
        return `• ${c.name} (${'★'.repeat(c.stars)}) ×${qty}${serialPart}`;
      });
      return {
        isNewStart,
        user,
        keyboard,
        text:
          `🏷️ Выставить карту на рынок (только 4★+):\n\n` +
          `${listText.join('\n')}\n\n` +
          `Формат команды:\n` +
          `/sell <название карты> <цена>\n` +
          `Пример: /sell Наполесвин 5000\n` +
          `Для лимитки можно указать номер: /sell золотые ноги о5 50000 #3`,
      };
    }

    // Parse optional trailing #serial and price
    let serialNumber: number | undefined;
    let working = argsText;
    const serialMatch = /\s+#(\d+)\s*$/.exec(working);
    if (serialMatch) {
      serialNumber = Number(serialMatch[1]);
      working = working.slice(0, serialMatch.index).trim();
    }
    const priceMatch = /^(.+?)\s+(\d+)$/.exec(working);
    if (!priceMatch) {
      return {
        isNewStart,
        user,
        keyboard,
        text:
          `⚠️ Укажи название карты и цену.\n` +
          `Пример: /sell Наполесвин 5000`,
      };
    }

    const queryName = priceMatch[1].trim().toLowerCase();
    const rawPrice = Number(priceMatch[2]);
    const matchedCard =
      allCards.find((c) => c.name.trim().toLowerCase() === queryName && (user.ownedCounts[c.id] ?? 0) > 0) ??
      allCards.find((c) => c.name.trim().toLowerCase() === queryName) ??
      allCards.find((c) => c.name.toLowerCase().includes(queryName) && (user.ownedCounts[c.id] ?? 0) > 0) ??
      allCards.find((c) => c.name.toLowerCase().includes(queryName));

    const check = validateMarketListingInput({
      card: matchedCard,
      price: rawPrice,
      ownedCount: matchedCard ? user.ownedCounts[matchedCard.id] ?? 0 : 0,
      ownedSerials: matchedCard ? user.ownedSerials?.[matchedCard.id] : undefined,
      serialNumber,
    });

    if (!check.valid || !matchedCard) {
      return {
        isNewStart,
        user,
        keyboard,
        text: `⚠️ ${check.error || 'Не удалось выставить карту.'}`,
      };
    }

    const checkpointed = checkpointBotUserIncome(user, allCards, now, resetEpoch);
    const nextOwned = { ...checkpointed.ownedCounts };
    const nextQty = Math.max(0, (nextOwned[matchedCard.id] ?? 0) - 1);
    if (nextQty > 0) nextOwned[matchedCard.id] = nextQty;
    else delete nextOwned[matchedCard.id];

    const nextSerials = removeOneSerial(checkpointed.ownedSerials, matchedCard.id, check.serialNumber);
    const listings = [...(marketListings ?? [])];
    const sellerName = checkpointed.username ? `@${checkpointed.username}` : checkpointed.firstName;
    const newListing: MarketListing = {
      id: `m-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      shortCode: nextShortCode(listings),
      cardId: matchedCard.id,
      cardName: matchedCard.name,
      stars: matchedCard.stars,
      ...(check.serialNumber !== undefined ? { serialNumber: check.serialNumber } : {}),
      sellerId: `tg:${checkpointed.telegramId}`,
      sellerName,
      price: check.price,
      createdAt: now,
      status: 'active',
    };
    listings.unshift(newListing);

    user = {
      ...checkpointed,
      ownedCounts: nextOwned,
      ownedSerials: nextSerials,
    };

    const serialLabel =
      typeof check.serialNumber === 'number'
        ? ` ${formatSerialBadge(check.serialNumber, matchedCard.maxSupply)}`
        : '';

    return {
      isNewStart,
      user,
      keyboard,
      updatedListings: listings,
      text:
        `✅ Лот #${newListing.shortCode} выставлен на рынок!\n` +
        `🃏 ${matchedCard.name} (${'★'.repeat(matchedCard.stars)})${serialLabel}\n` +
        `💰 Цена: ${check.price.toLocaleString('ru-RU')} кр.\n` +
        `Снять лот: /cancel ${newListing.shortCode}`,
    };
  }

  if (cmd === 'buy') {
    const codeMatch = /^\/buy(?:@\S+)?\s+#?(\d+)/i.exec(rawText.trim());
    if (!codeMatch) {
      return {
        isNewStart,
        user,
        keyboard,
        text: '⚠️ Укажи номер лота. Пример: /buy 1',
      };
    }
    const targetCode = Number(codeMatch[1]);
    const target = (marketListings ?? []).find(
      (l) => l.status === 'active' && l.shortCode === targetCode
    );
    if (!target) {
      return {
        isNewStart,
        user,
        keyboard,
        text: `❌ Активный лот #${targetCode} не найден.`,
      };
    }
    return {
      isNewStart,
      user,
      keyboard,
      inlineKeyboard: [
        [
          {
            text: `💰 Подтвердить покупку #${target.shortCode} за ${target.price.toLocaleString('ru-RU')} кр.`,
            callback_data: `market_buy:${target.id}`,
          },
        ],
      ],
      text: `Покупка лота:\n${formatMarketListingLine(target, allCards.find((c) => c.id === target.cardId))}`,
    };
  }

  if (cmd === 'cancel') {
    const codeMatch = /^\/cancel(?:@\S+)?\s+#?(\d+)/i.exec(rawText.trim());
    if (!codeMatch) {
      return {
        isNewStart,
        user,
        keyboard,
        text: '⚠️ Укажи номер своего лота. Пример: /cancel 1',
      };
    }
    const targetCode = Number(codeMatch[1]);
    const target = (marketListings ?? []).find(
      (l) => l.status === 'active' && l.shortCode === targetCode
    );
    if (!target) {
      return {
        isNewStart,
        user,
        keyboard,
        text: `❌ Активный лот #${targetCode} не найден.`,
      };
    }
    if (target.sellerId !== `tg:${user.telegramId}`) {
      return {
        isNewStart,
        user,
        keyboard,
        text: `⛔ Можно снимать только свои лоты.`,
      };
    }
    const nextListings = (marketListings ?? []).map((l) =>
      l.id === target.id ? { ...l, status: 'cancelled' as const } : l
    );
    const checkpointed = checkpointBotUserIncome(user, allCards, now, resetEpoch);
    const nextOwned = {
      ...checkpointed.ownedCounts,
      [target.cardId]: (checkpointed.ownedCounts[target.cardId] ?? 0) + 1,
    };
    const nextSerials = addSerial(checkpointed.ownedSerials, target.cardId, target.serialNumber);
    user = {
      ...checkpointed,
      ownedCounts: nextOwned,
      ownedSerials: nextSerials,
    };
    return {
      isNewStart,
      user,
      keyboard,
      updatedListings: nextListings,
      text: `✅ Лот #${target.shortCode} (${target.cardName}) снят с продажи и возвращён в твою коллекцию.`,
    };
  }

  if (cmd === 'promo') {
    const rawCode = rawText
      .trim()
      .replace(/^\/promo(?:@\S+)?\s*/i, '')
      .replace(/^промокод\s*/i, '')
      .trim();

    if (!rawCode) {
      return {
        isNewStart,
        user,
        keyboard,
        text: '🎟️ Укажи промокод после команды.\nПример: /promo BONUS500',
      };
    }

    if (checkSecretUnlock && checkSecretUnlock(rawCode)) {
      user = {
        ...user,
        isAdminUnlocked: true,
      };
      return {
        isNewStart,
        user,
        keyboard,
        text: '✅ Специальный доступ активирован.',
      };
    }

    const codeNorm = normalizePromoCode(rawCode);
    const list = [...(promoCodes ?? [])];
    const idx = list.findIndex((p) => normalizePromoCode(p.code) === codeNorm);
    const promo = idx >= 0 ? list[idx] : undefined;
    const redeemerId = `tg:${user.telegramId}`;
    const check = checkPromoEligibility(promo, redeemerId, now);

    if (!check.ok || !promo) {
      return {
        isNewStart,
        user,
        keyboard,
        text: `❌ ${check.error || 'Не удалось активировать промокод.'}`,
      };
    }

    const updatedPromo: PromoCodeRecord = {
      ...promo,
      usedBy: [...promo.usedBy, redeemerId],
    };
    list[idx] = updatedPromo;

    if (promo.rewardType === 'credits') {
      const amount = Math.max(0, Math.floor(promo.creditsAmount ?? 0));
      user = {
        ...user,
        credits: user.credits + amount,
      };
      return {
        isNewStart,
        user,
        keyboard,
        updatedPromoCodes: list,
        text:
          `🎉 Промокод ${promo.code} активирован!\n` +
          `💰 Начислено: +${amount.toLocaleString('ru-RU')} кр.\n` +
          `💳 Твой баланс: ${user.credits.toLocaleString('ru-RU')} кр.`,
      };
    }

    if (promo.rewardType === 'stars') {
      const amount = Math.max(0, Math.floor(promo.starsAmount ?? 0));
      user = {
        ...user,
        starsCurrency: (user.starsCurrency ?? 0) + amount,
      };
      return {
        isNewStart,
        user,
        keyboard,
        updatedPromoCodes: list,
        text:
          `🎉 Промокод ${promo.code} активирован!\n` +
          `⭐ Начислено: +${amount} зв.\n` +
          `⭐ Всего звёзд: ${user.starsCurrency}`,
      };
    }

    const card = allCards.find((c) => c.id === promo.cardId);
    if (!card) {
      return {
        isNewStart,
        user,
        keyboard,
        text: '❌ Карта из этого промокода не найдена.',
      };
    }

    let serialNumber: number | undefined;
    if (typeof card.maxSupply === 'number' || card.isNft) {
      const curr = Math.max(0, Math.floor(workingMinted[card.id] ?? 0));
      if (typeof card.maxSupply === 'number' && curr >= card.maxSupply) {
        return {
          isNewStart,
          user,
          keyboard,
          text: `❌ Все ${card.maxSupply} экз. лимитированной карты «${card.name}» уже выбиты.`,
        };
      }
      serialNumber = curr + 1;
      workingMinted[card.id] = serialNumber;
    }

    const checkpointed = checkpointBotUserIncome(user, allCards, now, resetEpoch);
    const nextOwned = {
      ...checkpointed.ownedCounts,
      [card.id]: (checkpointed.ownedCounts[card.id] ?? 0) + 1,
    };
    const nextSerials = addSerial(checkpointed.ownedSerials, card.id, serialNumber);
    user = {
      ...checkpointed,
      ownedCounts: nextOwned,
      ownedSerials: nextSerials,
      lastFarmClaimAt: incomePerSecond === 0 ? now : checkpointed.lastFarmClaimAt,
    };
    const serialTag =
      typeof serialNumber === 'number'
        ? ` [${card.isNft && typeof card.maxSupply !== 'number' ? 'NFT' : 'ЛИМИТ'} ${formatSerialBadge(serialNumber, card.maxSupply)}]`
        : '';

    return {
      isNewStart,
      user,
      keyboard,
      photoCard: card,
      updatedLimitedMinted: workingMinted,
      updatedPromoCodes: list,
      text:
        `🎉 Промокод ${promo.code} активирован!\n` +
        `🃏 Получена карта: ${card.name} (${'★'.repeat(card.stars)})${serialTag}`,
    };
  }

  if (cmd === 'holders') {
    const query = rawText
      .trim()
      .replace(/^\/(?:holders|find|findcard|кто)(?:@\S+)?\s*/i, '')
      .replace(/^(?:кто владеет|найти карту|поиск карты)\s*/i, '')
      .trim();

    if (!query) {
      return {
        isNewStart,
        user,
        keyboard,
        text:
          '🔍 Укажите название карты, коллекцию или «nft».\n' +
          'Примеры:\n• /holders Epic NFT\n• /holders Бог Absolut',
      };
    }

    const poolUsers = allUsers && allUsers.length > 0 ? allUsers : [user];
    const groups = searchCardHolders({
      users: poolUsers,
      allCards,
      query,
      limitCards: 4,
      limitHoldersPerCard: 15,
    });
    const inlineKeyboard: InlineKeyboardButton[][] =
      groups.length > 0
        ? [groups.slice(0, 3).map((g) => ({ text: `🃏 ${g.card.name}`, callback_data: `inspect:${g.card.id}` }))]
        : [];
    return {
      isNewStart,
      user,
      keyboard,
      ...(inlineKeyboard.length > 0 ? { inlineKeyboard } : {}),
      text: formatBotCardHoldersText({ groups, query }),
    };
  }

  if (cmd === 'trade') {
    const playerId = `tg:${user.telegramId}`;
    const buckets = filterTradesForPlayer(tradeOffers ?? [], playerId);
    const lines: string[] = [
      `🤝 Трейды с игроками`,
      `Входящих: ${buckets.incoming.length} | Исходящих: ${buckets.outgoing.length}`,
    ];
    if (buckets.incoming.length > 0) {
      lines.push('\n📥 Входящие:');
      for (const tr of buckets.incoming.slice(0, 5)) {
        lines.push(
          `• #${tr.shortCode} от ${tr.fromDisplayName}: отдаёт [${formatTradeSideSummary(tr.offer, allCards)}] за [${formatTradeSideSummary(tr.request, allCards)}]`
        );
      }
    }
    if (buckets.outgoing.length > 0) {
      lines.push('\n📤 Исходящие:');
      for (const tr of buckets.outgoing.slice(0, 5)) {
        lines.push(
          `• #${tr.shortCode} для ${tr.toDisplayName}: предлагаешь [${formatTradeSideSummary(tr.offer, allCards)}] за [${formatTradeSideSummary(tr.request, allCards)}]`
        );
      }
    }
    if (buckets.incoming.length === 0 && buckets.outgoing.length === 0) {
      lines.push('\nАктивных предложений пока нет. Создайте трейд во вкладке «Трейды» приложения.');
    }
    return {
      isNewStart,
      user,
      keyboard,
      text: lines.join('\n'),
    };
  }

  return {
    isNewStart,
    user,
    keyboard,
    text:
      `🤖 Текстовый бот DroneflamesBruh\n\n` +
      `Команды:\n` +
      `• /start — профиль и регистрация\n` +
      `• /cardsdf — открыть 1 карту (раз в 1.5 сек., для чатов и ЛС)\n` +
      `• /balance — баланс, звёзды, доход и гарант\n` +
      `• /pull — открыть 1 карту (${PULL_COST_SINGLE} кр.)\n` +
      `• /pull5 — открыть 5 карт (${PULL_COST_FIVE} кр.)\n` +
      `• /pull25 — открыть 25 карт (${PULL_COST_TWENTYFIVE} кр.)\n` +
      `• /cards — список ваших карт\n` +
      `• /holders <карта> — поиск карты у игроков\n` +
      `• /farm — собрать накопленный фарм\n` +
      `• /shop — магазин эксклюзивных карт (5★)\n` +
      `• /market — рынок игроков (карты от 4★)\n` +
      `• /sell <название> <цена> — продать карту 4★+\n` +
      `• /trade — трейды картами и кредитами\n` +
      `• /promo <код> — активировать промокод\n` +
      `• /top — таблица лидеров (деньги, доход, карты)\n` +
      `⭐ Звёзды — особая валюта, выдаваемая через админ-панель.` +
      `${bonusCommandHint}`,
  };
}

export function processBotShopPurchase(params: {
  existingUser?: BotUserRecord;
  identity: TelegramIdentity;
  currency: 'stars' | 'credits';
  cardId?: string;
  allCards: CardDefinition[];
  now?: number;
  resetEpoch?: number;
  shopOffers?: ShopOfferDefinition[];
  shopPurchaseLimit?: number;
  shopResetEpoch?: number;
  limitedMinted?: Record<string, number>;
}): {
  ok: boolean;
  text: string;
  user: BotUserRecord;
  card?: CardDefinition;
  serialNumber?: number;
  shopPurchasesUsed: number;
  shopPurchaseLimit: number;
} {
  const {
    existingUser,
    identity,
    currency,
    cardId,
    allCards,
    now = Date.now(),
    resetEpoch,
    shopOffers,
    shopPurchaseLimit,
    shopResetEpoch = 0,
    limitedMinted = {},
  } = params;
  const rawBaseUser: BotUserRecord = existingUser
    ? {
        ...existingUser,
        username: (identity.username ?? existingUser.username).trim().slice(0, 64),
        firstName: (identity.firstName ?? existingUser.firstName).trim().slice(0, 64) || 'Игрок',
        lastName: (identity.lastName ?? existingUser.lastName).trim().slice(0, 64),
      }
    : createNewBotUser(identity, now, resetEpoch ?? 0);
  const baseUser = sanitizeUserResetEpoch(rawBaseUser, now, resetEpoch);

  const effectiveLimit = normalizeShopPurchaseLimit(shopPurchaseLimit);
  const safeShopEpoch =
    typeof shopResetEpoch === 'number' && Number.isFinite(shopResetEpoch) && shopResetEpoch >= 0
      ? shopResetEpoch
      : 0;
  const usedBefore = getUserShopPurchasesUsed(baseUser, safeShopEpoch);

  const activeOffers =
    shopOffers && shopOffers.length > 0 ? shopOffers : SHOP_OFFERS;
  const requestedCardId = typeof cardId === 'string' && cardId.trim() ? cardId.trim() : undefined;
  const offer = requestedCardId
    ? activeOffers.find((o) => o.cardId === requestedCardId)
    : activeOffers[0];

  if (!offer) {
    return {
      ok: false,
      user: { ...baseUser, lastActiveAt: now },
      shopPurchasesUsed: usedBefore,
      shopPurchaseLimit: effectiveLimit,
      text: '❌ Эта карта сейчас не продаётся в магазине.',
    };
  }

  const targetCard =
    allCards.find((c) => c.id === offer.cardId) ??
    (offer.cardId === SHOP_EPIK_CARD_ID
      ? allCards.find((c) => c.name.trim().toLowerCase() === 'епик')
      : offer.cardId === SHOP_TELECRYSTAL_CARD_ID
      ? allCards.find((c) => c.name.trim().toLowerCase() === 'telecrystal')
      : undefined);

  if (!targetCard) {
    return {
      ok: false,
      user: { ...baseUser, lastActiveAt: now },
      shopPurchasesUsed: usedBefore,
      shopPurchaseLimit: effectiveLimit,
      text: '❌ Товар временно недоступен.',
    };
  }

  if (usedBefore >= effectiveLimit) {
    return {
      ok: false,
      user: { ...baseUser, lastActiveAt: now },
      card: targetCard,
      shopPurchasesUsed: usedBefore,
      shopPurchaseLimit: effectiveLimit,
      text:
        `⛔ Достигнут лимит покупок в магазине (${usedBefore}/${effectiveLimit}).\n` +
        `Дождись обновления лимита в админ-панели.`,
    };
  }

  if (isCardSoldOut(targetCard, limitedMinted)) {
    return {
      ok: false,
      user: { ...baseUser, lastActiveAt: now },
      card: targetCard,
      shopPurchasesUsed: usedBefore,
      shopPurchaseLimit: effectiveLimit,
      text: `⛔ Тираж карты «${targetCard.name}» полностью исчерпан.`,
    };
  }

  const currentStars = baseUser.starsCurrency ?? 0;
  const currentCredits = baseUser.credits;

  if (currency === 'stars' && currentStars < offer.costStars) {
    return {
      ok: false,
      user: { ...baseUser, lastActiveAt: now },
      card: targetCard,
      shopPurchasesUsed: usedBefore,
      shopPurchaseLimit: effectiveLimit,
      text:
        `⚠️ Недостаточно звёзд для покупки «${targetCard.name}».\n` +
        `Нужно: ${offer.costStars} зв., у тебя: ${currentStars} зв.`,
    };
  }

  if (currency === 'credits' && currentCredits < offer.costCredits) {
    return {
      ok: false,
      user: { ...baseUser, lastActiveAt: now },
      card: targetCard,
      shopPurchasesUsed: usedBefore,
      shopPurchaseLimit: effectiveLimit,
      text:
        `⚠️ Недостаточно кредитов для покупки «${targetCard.name}».\n` +
        `Нужно: ${offer.costCredits.toLocaleString('ru-RU')} кр., у тебя: ${currentCredits} кр.`,
    };
  }

  const prevIncome = calculateTotalIncomePerSecond(allCards, baseUser.ownedCounts);
  const checkpointed = checkpointBotUserIncome(baseUser, allCards, now, resetEpoch);
  const nextOwned = {
    ...checkpointed.ownedCounts,
    [targetCard.id]: (checkpointed.ownedCounts[targetCard.id] ?? 0) + 1,
  };

  let serialNumber: number | undefined;
  let nextOwnedSerials = checkpointed.ownedSerials ?? {};
  if (targetCard.isNft || typeof targetCard.maxSupply === 'number') {
    serialNumber = Math.max(0, Math.floor(limitedMinted[targetCard.id] ?? 0)) + 1;
    nextOwnedSerials = addSerial(nextOwnedSerials, targetCard.id, serialNumber);
  }

  const usedAfter = usedBefore + 1;
  const updatedUser: BotUserRecord = {
    ...checkpointed,
    lastActiveAt: now,
    lastCommand: `shop_buy:${targetCard.id}:${currency}`,
    starsCurrency:
      currency === 'stars' ? Math.max(0, currentStars - offer.costStars) : currentStars,
    credits:
      currency === 'credits' ? Math.max(0, currentCredits - offer.costCredits) : currentCredits,
    ownedCounts: nextOwned,
    ownedSerials: nextOwnedSerials,
    lastFarmClaimAt: prevIncome === 0 ? now : checkpointed.lastFarmClaimAt,
    shopPurchasesCount: usedAfter,
    shopResetEpoch: safeShopEpoch,
  };

  const nextIncome = calculateTotalIncomePerSecond(allCards, updatedUser.ownedCounts);
  const paidText =
    currency === 'stars'
      ? `⭐ ${offer.costStars} звёзд`
      : `💰 ${offer.costCredits.toLocaleString('ru-RU')} кр.`;
  const qty = updatedUser.ownedCounts[targetCard.id] ?? 1;
  const serialBadge =
    typeof serialNumber === 'number'
      ? ` ${formatSerialBadge(serialNumber, targetCard.maxSupply)}`
      : '';

  return {
    ok: true,
    user: updatedUser,
    card: targetCard,
    serialNumber,
    shopPurchasesUsed: usedAfter,
    shopPurchaseLimit: effectiveLimit,
    text:
      `✅ Покупка успешна! Получена карта «${targetCard.name}»${serialBadge} (${'★'.repeat(targetCard.stars)})\n` +
      `Оплачено: ${paidText}\n` +
      `🛒 Покупок в магазине: ${usedAfter}/${effectiveLimit}\n` +
      `🎒 У тебя в наличии: ${qty} шт.\n` +
      `⚡ Доход: +${nextIncome} кр./с\n` +
      `💳 Кредиты: ${updatedUser.credits} кр. | ⭐ Звёзды: ${updatedUser.starsCurrency ?? 0}`,
  };
}

export function buildBotCardInspection(
  user: BotUserRecord | undefined,
  cardId: string,
  allCards: CardDefinition[],
  limitedMinted?: Record<string, number>
): { found: boolean; card?: CardDefinition; caption: string } {
  const card = allCards.find((c) => c.id === cardId);
  if (!card) {
    return {
      found: false,
      caption: '❌ Карта не найдена или была удалена.',
    };
  }

  const ownedQty = user?.ownedCounts[card.id] ?? 0;
  const income = getCardIncomePerSecond(card);
  const abilityLine = card.ability ? `✨ Способность: ${card.ability}\n` : '';
  const serials = user?.ownedSerials?.[card.id];
  const serialsText =
    Array.isArray(serials) && serials.length > 0
      ? serials.map((s) => formatSerialBadge(s, card.maxSupply)).join(', ')
      : '';
  const limitedLine =
    typeof card.maxSupply === 'number'
      ? `💎 Лимит: ${limitedMinted?.[card.id] ?? 0}/${card.maxSupply} выбито` +
        (serialsText ? ` (твои номера: ${serialsText})` : '') +
        '\n'
      : serialsText
      ? `🔢 Твои номера: ${serialsText}\n`
      : '';
  const nftLine = card.isNft ? `✨ Статус: NFT-карта\n` : '';
  const starsSuffix = card.stars > 5 ? `(${card.stars}★)` : `(${card.stars}/5)`;
  const caption =
    `🃏 ${card.name}\n` +
    `${'★'.repeat(card.stars)} ${starsSuffix}\n\n` +
    `${nftLine}` +
    `⚔️ Урон: ${card.damage}\n` +
    `🛡️ Защита: ${card.defense}\n` +
    `🏷️ Класс: ${card.cardClass}\n` +
    `📦 Коллекция: ${card.collection}\n` +
    `${abilityLine}` +
    `${limitedLine}` +
    `⚡ Доход: +${income} кр./с\n` +
    `🎒 У тебя в наличии: ${ownedQty} шт.`;

  return {
    found: true,
    card,
    caption: caption.slice(0, 1000),
  };
}

export function processBotMarketPurchase(params: {
  buyer: BotUserRecord;
  seller?: BotUserRecord;
  listing: MarketListing;
  allCards: CardDefinition[];
  now?: number;
}): {
  ok: boolean;
  text: string;
  buyer: BotUserRecord;
  seller?: BotUserRecord;
  listing: MarketListing;
  creditWebSellerId?: string;
  card?: CardDefinition;
} {
  const { buyer, seller, listing, allCards, now = Date.now() } = params;
  const card = allCards.find((c) => c.id === listing.cardId);

  if (listing.status !== 'active') {
    return {
      ok: false,
      text: `❌ Лот #${listing.shortCode} уже недоступен (куплен или снят).`,
      buyer,
      seller,
      listing,
      card,
    };
  }

  const buyerId = `tg:${buyer.telegramId}`;
  if (listing.sellerId === buyerId) {
    return {
      ok: false,
      text: `⛔ Нельзя купить собственный лот #${listing.shortCode}.`,
      buyer,
      seller,
      listing,
      card,
    };
  }

  if (buyer.credits < listing.price) {
    return {
      ok: false,
      text:
        `⚠️ Недостаточно кредитов для покупки лота #${listing.shortCode}.\n` +
        `Нужно: ${listing.price.toLocaleString('ru-RU')} кр., у тебя: ${buyer.credits.toLocaleString('ru-RU')} кр.`,
      buyer,
      seller,
      listing,
      card,
    };
  }

  const prevIncome = calculateTotalIncomePerSecond(allCards, buyer.ownedCounts);
  const checkpointedBuyer = checkpointBotUserIncome(buyer, allCards, now);
  const nextBuyerOwned = {
    ...checkpointedBuyer.ownedCounts,
    [listing.cardId]: (checkpointedBuyer.ownedCounts[listing.cardId] ?? 0) + 1,
  };
  const nextBuyerSerials = addSerial(checkpointedBuyer.ownedSerials, listing.cardId, listing.serialNumber);

  const updatedBuyer: BotUserRecord = {
    ...checkpointedBuyer,
    credits: Math.max(0, checkpointedBuyer.credits - listing.price),
    ownedCounts: nextBuyerOwned,
    ownedSerials: nextBuyerSerials,
    lastActiveAt: now,
    lastFarmClaimAt: prevIncome === 0 ? now : checkpointedBuyer.lastFarmClaimAt,
  };

  const buyerName = buyer.username ? `@${buyer.username}` : buyer.firstName;
  const updatedListing: MarketListing = {
    ...listing,
    status: 'sold',
    buyerId,
    buyerName,
    soldAt: now,
  };

  let updatedSeller = seller;
  let creditWebSellerId: string | undefined;
  if (listing.sellerId.startsWith('tg:')) {
    if (seller) {
      updatedSeller = {
        ...seller,
        credits: seller.credits + listing.price,
      };
    }
  } else {
    creditWebSellerId = listing.sellerId;
  }

  const serialLabel =
    typeof listing.serialNumber === 'number'
      ? ` ${formatSerialBadge(listing.serialNumber, card?.maxSupply)}`
      : '';

  return {
    ok: true,
    buyer: updatedBuyer,
    seller: updatedSeller,
    listing: updatedListing,
    creditWebSellerId,
    card,
    text:
      `✅ Покупка на рынке успешна!\n` +
      `🃏 ${listing.cardName} (${'★'.repeat(listing.stars)})${serialLabel}\n` +
      `💰 Оплачено: ${listing.price.toLocaleString('ru-RU')} кр.\n` +
      `💳 Остаток: ${updatedBuyer.credits.toLocaleString('ru-RU')} кр.`,
  };
}

export function processBotMarketCancel(params: {
  requester: BotUserRecord;
  listing: MarketListing;
}): {
  ok: boolean;
  text: string;
  requester: BotUserRecord;
  listing: MarketListing;
} {
  const { requester, listing } = params;
  if (listing.status !== 'active') {
    return {
      ok: false,
      text: `❌ Лот #${listing.shortCode} уже не активен.`,
      requester,
      listing,
    };
  }
  if (listing.sellerId !== `tg:${requester.telegramId}`) {
    return {
      ok: false,
      text: `⛔ Можно снимать только свои лоты.`,
      requester,
      listing,
    };
  }
  const updatedListing: MarketListing = { ...listing, status: 'cancelled' };
  const updatedRequester: BotUserRecord = {
    ...requester,
    ownedCounts: {
      ...requester.ownedCounts,
      [listing.cardId]: (requester.ownedCounts[listing.cardId] ?? 0) + 1,
    },
    ownedSerials: addSerial(requester.ownedSerials, listing.cardId, listing.serialNumber),
  };
  return {
    ok: true,
    text: `✅ Лот #${listing.shortCode} (${listing.cardName}) снят с продажи и возвращён тебе.`,
    requester: updatedRequester,
    listing: updatedListing,
  };
}
