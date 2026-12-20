import type { CardDefinition, MarketListing } from '../types/gacha.ts';

export const MIN_MARKET_STARS = 4;
export const MIN_MARKET_PRICE = 1;
export const MAX_MARKET_PRICE = 10_000_000;

export function isEligibleForMarket(card: Pick<CardDefinition, 'stars'>): boolean {
  return card.stars >= MIN_MARKET_STARS;
}

export function formatSerialBadge(serialNumber: number | undefined, maxSupply?: number): string {
  if (typeof serialNumber !== 'number' || !Number.isFinite(serialNumber)) return '';
  if (typeof maxSupply === 'number' && maxSupply > 0) {
    return `#${serialNumber}/${maxSupply}`;
  }
  return `#${serialNumber}`;
}

export function validateMarketPrice(rawPrice: number): { valid: boolean; error?: string; price: number } {
  if (!Number.isFinite(rawPrice) || !Number.isInteger(rawPrice)) {
    return { valid: false, error: 'Цена должна быть целым числом кредитов.', price: 0 };
  }
  if (rawPrice < MIN_MARKET_PRICE) {
    return { valid: false, error: `Минимальная цена — ${MIN_MARKET_PRICE} кр.`, price: 0 };
  }
  if (rawPrice > MAX_MARKET_PRICE) {
    return {
      valid: false,
      error: `Максимальная цена — ${MAX_MARKET_PRICE.toLocaleString('ru-RU')} кр.`,
      price: 0,
    };
  }
  return { valid: true, price: rawPrice };
}

export function validateMarketListingInput(params: {
  card: CardDefinition | undefined;
  price: number;
  ownedCount: number;
  ownedSerials?: number[];
  serialNumber?: number;
}): { valid: boolean; error?: string; price: number; serialNumber?: number } {
  const { card, price, ownedCount, ownedSerials, serialNumber } = params;

  if (!card) {
    return { valid: false, error: 'Карта не найдена.', price: 0 };
  }
  if (!isEligibleForMarket(card)) {
    return {
      valid: false,
      error: `На рынке можно продавать только карты от ${MIN_MARKET_STARS} звёзд (4★ и 5★).`,
      price: 0,
    };
  }
  if (ownedCount <= 0) {
    return { valid: false, error: 'У вас нет этой карты в наличии.', price: 0 };
  }

  const priceCheck = validateMarketPrice(price);
  if (!priceCheck.valid) {
    return { valid: false, error: priceCheck.error, price: 0 };
  }

  const serials = Array.isArray(ownedSerials) ? ownedSerials : [];
  if (typeof card.maxSupply === 'number' || (card.isNft && serials.length > 0)) {
    if (serialNumber !== undefined) {
      if (!serials.includes(serialNumber)) {
        return {
          valid: false,
          error: `У вас нет экземпляра ${formatSerialBadge(serialNumber, card.maxSupply)}.`,
          price: 0,
        };
      }
      return { valid: true, price: priceCheck.price, serialNumber };
    }
    if (serials.length > 0) {
      return { valid: true, price: priceCheck.price, serialNumber: serials[0] };
    }
    return { valid: false, error: 'Не найден серийный номер вашей лимитированной карты.', price: 0 };
  }

  return { valid: true, price: priceCheck.price };
}

export function formatMarketListingLine(
  listing: MarketListing,
  card?: CardDefinition
): string {
  const stars = '★'.repeat(listing.stars);
  const serial =
    typeof listing.serialNumber === 'number'
      ? ` ${formatSerialBadge(listing.serialNumber, card?.maxSupply)}`
      : '';
  const priceText = listing.price.toLocaleString('ru-RU');
  return `#${listing.shortCode} · ${listing.cardName} (${stars})${serial} — ${priceText} кр. · ${listing.sellerName}`;
}

export function nextShortCode(listings: MarketListing[]): number {
  let maxCode = 0;
  for (const item of listings) {
    if (typeof item.shortCode === 'number' && item.shortCode > maxCode) {
      maxCode = item.shortCode;
    }
  }
  return maxCode + 1;
}

export function removeOneSerial(
  serialsMap: Record<string, number[]> | undefined,
  cardId: string,
  serialNumber: number | undefined
): Record<string, number[]> {
  const next: Record<string, number[]> = { ...(serialsMap ?? {}) };
  if (typeof serialNumber !== 'number') return next;
  const list = Array.isArray(next[cardId]) ? [...next[cardId]] : [];
  const idx = list.indexOf(serialNumber);
  if (idx !== -1) {
    list.splice(idx, 1);
  }
  if (list.length > 0) {
    next[cardId] = list.sort((a, b) => a - b);
  } else {
    delete next[cardId];
  }
  return next;
}

export function addSerial(
  serialsMap: Record<string, number[]> | undefined,
  cardId: string,
  serialNumber: number | undefined
): Record<string, number[]> {
  const next: Record<string, number[]> = { ...(serialsMap ?? {}) };
  if (typeof serialNumber !== 'number') return next;
  const list = Array.isArray(next[cardId]) ? [...next[cardId]] : [];
  if (!list.includes(serialNumber)) {
    list.push(serialNumber);
    list.sort((a, b) => a - b);
  }
  next[cardId] = list;
  return next;
}
