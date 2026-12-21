import type {
  CardDefinition,
  StarRarity,
  TradeCardItem,
  TradeOffer,
  TradeSide,
} from '../types/gacha.ts';
import { calculateTotalIncomePerSecond } from './gachaEngine.ts';
import { matchesCardSearchQuery } from './leaderboardEngine.ts';
import { addSerial, formatSerialBadge, removeOneSerial } from './marketEngine.ts';
import type { BotUserRecord } from './telegramBotEngine.ts';

export const MAX_TRADE_CREDITS = 10_000_000;
export const MAX_PENDING_TRADES_OUTGOING = 15;
export const MAX_TRADE_NOTE_LENGTH = 120;

export interface TradeInventorySnapshot {
  playerId: string;
  displayName: string;
  isTelegram: boolean;
  credits: number;
  ownedCounts: Record<string, number>;
  ownedSerials: Record<string, number[]>;
}

export interface TradeDirectoryCardEntry {
  cardId: string;
  cardName: string;
  stars: StarRarity;
  imageUrl: string;
  isNft?: boolean;
  maxSupply?: number;
  count: number;
  serialNumbers: number[];
}

export interface TradePlayerDirectoryEntry {
  playerId: string;
  displayName: string;
  isTelegram: boolean;
  credits: number;
  incomePerSecond: number;
  totalCards: number;
  cards: TradeDirectoryCardEntry[];
}

export interface WebWalletLike {
  playerId: string;
  credits: number;
  ownedCounts: Record<string, number>;
  ownedSerials?: Record<string, number[]>;
  updatedAt?: number;
}

export interface ProfileDisplayLike {
  playerId: string;
  displayName?: string;
}

export function nextTradeShortCode(trades: TradeOffer[]): number {
  const max = trades.reduce(
    (acc, t) => (typeof t.shortCode === 'number' && t.shortCode > acc ? t.shortCode : acc),
    100
  );
  return max + 1;
}

export function hasTradeSideAsset(side: TradeSide): boolean {
  return side.credits > 0 || Boolean(side.card);
}

export function formatTradeSideSummary(side: TradeSide, allCards?: CardDefinition[]): string {
  const parts: string[] = [];
  if (side.card) {
    const def = allCards?.find((c) => c.id === side.card!.cardId);
    const serialTag =
      typeof side.card.serialNumber === 'number'
        ? ` ${formatSerialBadge(side.card.serialNumber, def?.maxSupply)}`
        : '';
    parts.push(`🃏 ${side.card.cardName}${serialTag} (${side.card.stars}★)`);
  }
  if (side.credits > 0) {
    parts.push(`💰 ${side.credits.toLocaleString('ru-RU')} кр.`);
  }
  return parts.length > 0 ? parts.join(' + ') : '—';
}

export function validateAndResolveTradeSide(params: {
  rawCredits: unknown;
  rawCardId?: string;
  rawSerialNumber?: number;
  allCards: CardDefinition[];
  inventory: TradeInventorySnapshot;
  ownerLabel: 'yours' | 'target';
}): { ok: true; side: TradeSide } | { ok: false; error: string } {
  const { rawCredits, rawCardId, rawSerialNumber, allCards, inventory, ownerLabel } = params;
  const parsedCredits =
    rawCredits === undefined || rawCredits === null || rawCredits === ''
      ? 0
      : Math.floor(Number(rawCredits));

  if (!Number.isFinite(parsedCredits) || parsedCredits < 0) {
    return { ok: false, error: 'Сумма кредитов в трейде не может быть отрицательной.' };
  }
  if (parsedCredits > MAX_TRADE_CREDITS) {
    return {
      ok: false,
      error: `Максимум кредитов в одном трейде — ${MAX_TRADE_CREDITS.toLocaleString('ru-RU')} кр.`,
    };
  }
  if (parsedCredits > inventory.credits) {
    return {
      ok: false,
      error:
        ownerLabel === 'yours'
          ? `Недостаточно кредитов для предложения (у вас ${inventory.credits.toLocaleString('ru-RU')} кр.).`
          : `У игрока ${inventory.displayName} сейчас только ${inventory.credits.toLocaleString('ru-RU')} кр.`,
    };
  }

  const cardId = typeof rawCardId === 'string' ? rawCardId.trim() : '';
  if (!cardId) {
    return { ok: true, side: { credits: parsedCredits } };
  }

  const card = allCards.find((c) => c.id === cardId);
  if (!card) {
    return { ok: false, error: 'Выбранная карточка не найдена.' };
  }

  const qty = inventory.ownedCounts[card.id] ?? 0;
  if (qty <= 0) {
    return {
      ok: false,
      error:
        ownerLabel === 'yours'
          ? `У вас нет карточки «${card.name}».`
          : `У игрока ${inventory.displayName} нет карточки «${card.name}».`,
    };
  }

  const serialList = inventory.ownedSerials[card.id] ?? [];
  const isSerialTracked = typeof card.maxSupply === 'number' || serialList.length > 0;
  let resolvedSerial: number | undefined;

  if (isSerialTracked) {
    if (serialList.length === 0) {
      return {
        ok: false,
        error:
          ownerLabel === 'yours'
            ? `У вас нет доступного серийного номера карты «${card.name}».`
            : `У игрока ${inventory.displayName} нет доступного номера карты «${card.name}».`,
      };
    }
    if (rawSerialNumber !== undefined && Number.isInteger(rawSerialNumber)) {
      if (!serialList.includes(rawSerialNumber)) {
        return {
          ok: false,
          error: `Номер #${rawSerialNumber} карты «${card.name}» недоступен у ${ownerLabel === 'yours' ? 'вас' : inventory.displayName}.`,
        };
      }
      resolvedSerial = rawSerialNumber;
    } else {
      resolvedSerial = serialList[0];
    }
  }

  const tradeCard: TradeCardItem = {
    cardId: card.id,
    cardName: card.name,
    stars: card.stars,
    ...(resolvedSerial !== undefined ? { serialNumber: resolvedSerial } : {}),
  };

  return {
    ok: true,
    side: {
      credits: parsedCredits,
      card: tradeCard,
    },
  };
}

export function verifyTradeSideAgainstInventory(params: {
  side: TradeSide;
  inventory: TradeInventorySnapshot;
  allCards: CardDefinition[];
  roleLabel: string;
}): { ok: true } | { ok: false; error: string } {
  const { side, inventory, allCards, roleLabel } = params;
  if (side.credits > 0 && inventory.credits < side.credits) {
    return {
      ok: false,
      error: `${roleLabel}: недостаточно кредитов (нужно ${side.credits.toLocaleString('ru-RU')} кр., есть ${inventory.credits.toLocaleString('ru-RU')} кр.).`,
    };
  }
  if (side.card) {
    const qty = inventory.ownedCounts[side.card.cardId] ?? 0;
    if (qty <= 0) {
      return {
        ok: false,
        error: `${roleLabel}: карточка «${side.card.cardName}» больше не в наличии.`,
      };
    }
    const cardDef = allCards.find((c) => c.id === side.card!.cardId);
    const serialList = inventory.ownedSerials[side.card.cardId] ?? [];
    if (typeof side.card.serialNumber === 'number') {
      if (!serialList.includes(side.card.serialNumber)) {
        return {
          ok: false,
          error: `${roleLabel}: экземпляр «${side.card.cardName}» #${side.card.serialNumber} больше недоступен.`,
        };
      }
    } else if (typeof cardDef?.maxSupply === 'number' && serialList.length === 0) {
      return {
        ok: false,
        error: `${roleLabel}: отсутствует номер лимитированной карты «${side.card.cardName}».`,
      };
    }
  }
  return { ok: true };
}

export function executeTradeInventorySwap(params: {
  trade: TradeOffer;
  fromInventory: TradeInventorySnapshot;
  toInventory: TradeInventorySnapshot;
  allCards: CardDefinition[];
}):
  | {
      ok: true;
      nextFrom: TradeInventorySnapshot;
      nextTo: TradeInventorySnapshot;
    }
  | { ok: false; error: string } {
  const { trade, fromInventory, toInventory, allCards } = params;

  if (trade.status !== 'pending') {
    return { ok: false, error: 'Этот трейд уже завершён или отменён.' };
  }
  if (trade.fromPlayerId === trade.toPlayerId) {
    return { ok: false, error: 'Нельзя обмениваться с самим собой.' };
  }

  const fromCheck = verifyTradeSideAgainstInventory({
    side: trade.offer,
    inventory: fromInventory,
    allCards,
    roleLabel: trade.fromDisplayName,
  });
  if (!fromCheck.ok) return fromCheck;

  const toCheck = verifyTradeSideAgainstInventory({
    side: trade.request,
    inventory: toInventory,
    allCards,
    roleLabel: trade.toDisplayName,
  });
  if (!toCheck.ok) return toCheck;

  const nextFromOwned = { ...fromInventory.ownedCounts };
  let nextFromSerials = { ...fromInventory.ownedSerials };
  const nextToOwned = { ...toInventory.ownedCounts };
  let nextToSerials = { ...toInventory.ownedSerials };

  let nextFromCredits = fromInventory.credits - trade.offer.credits + trade.request.credits;
  let nextToCredits = toInventory.credits - trade.request.credits + trade.offer.credits;
  nextFromCredits = Math.max(0, Math.floor(nextFromCredits));
  nextToCredits = Math.max(0, Math.floor(nextToCredits));

  if (trade.offer.card) {
    const cid = trade.offer.card.cardId;
    const rem = Math.max(0, (nextFromOwned[cid] ?? 0) - 1);
    if (rem > 0) nextFromOwned[cid] = rem;
    else delete nextFromOwned[cid];
    nextFromSerials = removeOneSerial(nextFromSerials, cid, trade.offer.card.serialNumber);

    nextToOwned[cid] = (nextToOwned[cid] ?? 0) + 1;
    nextToSerials = addSerial(nextToSerials, cid, trade.offer.card.serialNumber);
  }

  if (trade.request.card) {
    const cid = trade.request.card.cardId;
    const rem = Math.max(0, (nextToOwned[cid] ?? 0) - 1);
    if (rem > 0) nextToOwned[cid] = rem;
    else delete nextToOwned[cid];
    nextToSerials = removeOneSerial(nextToSerials, cid, trade.request.card.serialNumber);

    nextFromOwned[cid] = (nextFromOwned[cid] ?? 0) + 1;
    nextFromSerials = addSerial(nextFromSerials, cid, trade.request.card.serialNumber);
  }

  return {
    ok: true,
    nextFrom: {
      ...fromInventory,
      credits: nextFromCredits,
      ownedCounts: nextFromOwned,
      ownedSerials: nextFromSerials,
    },
    nextTo: {
      ...toInventory,
      credits: nextToCredits,
      ownedCounts: nextToOwned,
      ownedSerials: nextToSerials,
    },
  };
}

export function formatTelegramDisplayName(user: Pick<BotUserRecord, 'telegramId' | 'username' | 'firstName'>): string {
  if (user.username?.trim()) return `@${user.username.trim().replace(/^@/, '')}`;
  if (user.firstName?.trim()) return user.firstName.trim();
  return `Игрок ${user.telegramId}`;
}

export function buildTradePlayerDirectory(params: {
  users: Record<string, BotUserRecord>;
  webWallets?: Record<string, WebWalletLike>;
  profiles?: Record<string, ProfileDisplayLike>;
  allCards: CardDefinition[];
  excludePlayerId?: string;
  query?: string;
  limit?: number;
}): TradePlayerDirectoryEntry[] {
  const {
    users,
    webWallets = {},
    profiles = {},
    allCards,
    excludePlayerId,
    query = '',
    limit = 40,
  } = params;

  const entries: TradePlayerDirectoryEntry[] = [];

  const toCardEntries = (
    ownedCounts: Record<string, number>,
    ownedSerials: Record<string, number[]> | undefined
  ): { cards: TradeDirectoryCardEntry[]; totalCards: number } => {
    const cards: TradeDirectoryCardEntry[] = [];
    let totalCards = 0;
    for (const card of allCards) {
      const qty = Math.max(0, Math.floor(ownedCounts[card.id] ?? 0));
      if (qty <= 0) continue;
      totalCards += qty;
      const rawSerials = ownedSerials?.[card.id];
      const serialNumbers = Array.isArray(rawSerials)
        ? [...rawSerials].filter((n) => Number.isInteger(n) && n > 0).sort((a, b) => a - b)
        : [];
      cards.push({
        cardId: card.id,
        cardName: card.name,
        stars: card.stars,
        imageUrl: card.imageUrl,
        ...(card.isNft ? { isNft: true } : {}),
        ...(typeof card.maxSupply === 'number' ? { maxSupply: card.maxSupply } : {}),
        count: qty,
        serialNumbers,
      });
    }
    cards.sort((a, b) => b.stars - a.stars || a.cardName.localeCompare(b.cardName, 'ru'));
    return { cards, totalCards };
  };

  for (const user of Object.values(users)) {
    const pid = `tg:${user.telegramId}`;
    if (excludePlayerId && pid === excludePlayerId) continue;
    const { cards, totalCards } = toCardEntries(user.ownedCounts ?? {}, user.ownedSerials);
    const credits = Math.max(0, Math.floor(user.credits ?? 0));
    if (credits <= 0 && totalCards <= 0) continue;
    entries.push({
      playerId: pid,
      displayName: formatTelegramDisplayName(user),
      isTelegram: true,
      credits,
      incomePerSecond: calculateTotalIncomePerSecond(allCards, user.ownedCounts ?? {}),
      totalCards,
      cards,
    });
  }

  for (const wallet of Object.values(webWallets)) {
    if (!wallet || !wallet.playerId) continue;
    if (excludePlayerId && wallet.playerId === excludePlayerId) continue;
    const { cards, totalCards } = toCardEntries(wallet.ownedCounts ?? {}, wallet.ownedSerials);
    const credits = Math.max(0, Math.floor(wallet.credits ?? 0));
    if (credits <= 0 && totalCards <= 0) continue;
    const displayName =
      profiles[wallet.playerId]?.displayName?.trim() || `Игрок (${wallet.playerId.slice(4, 10)})`;
    entries.push({
      playerId: wallet.playerId,
      displayName,
      isTelegram: false,
      credits,
      incomePerSecond: calculateTotalIncomePerSecond(allCards, wallet.ownedCounts ?? {}),
      totalCards,
      cards,
    });
  }

  const trimmedQuery = query.trim().toLowerCase();
  const filtered = trimmedQuery
    ? entries.filter((entry) => {
        if (entry.displayName.toLowerCase().includes(trimmedQuery)) return true;
        if (entry.playerId.toLowerCase().includes(trimmedQuery)) return true;
        return entry.cards.some((c) => {
          const def = allCards.find((d) => d.id === c.cardId);
          return def
            ? matchesCardSearchQuery(def, trimmedQuery)
            : c.cardName.toLowerCase().includes(trimmedQuery);
        });
      })
    : entries;

  filtered.sort((a, b) => {
    if (a.isTelegram !== b.isTelegram) return a.isTelegram ? -1 : 1;
    if (b.totalCards !== a.totalCards) return b.totalCards - a.totalCards;
    return b.credits - a.credits;
  });

  return filtered.slice(0, Math.max(1, limit));
}

export function filterTradesForPlayer(
  trades: TradeOffer[] | undefined,
  playerId: string
): {
  incoming: TradeOffer[];
  outgoing: TradeOffer[];
  history: TradeOffer[];
} {
  if (!playerId || !Array.isArray(trades)) {
    return { incoming: [], outgoing: [], history: [] };
  }
  const incoming: TradeOffer[] = [];
  const outgoing: TradeOffer[] = [];
  const history: TradeOffer[] = [];

  const sorted = [...trades].sort((a, b) => b.createdAt - a.createdAt);
  for (const t of sorted) {
    if (t.fromPlayerId !== playerId && t.toPlayerId !== playerId) continue;
    if (t.status === 'pending') {
      if (t.toPlayerId === playerId) incoming.push(t);
      else outgoing.push(t);
    } else if (history.length < 20) {
      history.push(t);
    }
  }
  return { incoming, outgoing, history };
}
