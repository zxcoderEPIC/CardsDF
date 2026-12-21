import path from 'node:path';
import type { CardDefinition, StarRarity } from '../src/types/gacha.ts';
import { checkpointBotUserIncome } from '../src/logic/telegramBotEngine.ts';
import type { PersistedBotStore } from './botStore.ts';
import { recordEconomyDetail } from './economyJournal.ts';

export const SUGGESTION_FEE = 150;
export const SUGGESTION_BONUS = 75;
export const SUGGESTION_ART_DIR = path.join(path.dirname(path.resolve(process.env.BOT_STORE_PATH || 'data/bot-store.json')), 'card-art');
export const CARD_ART_URL = /^\/api\/card-art\/([a-f0-9]{12})\.jpg$/;
export const CARD_CLASSES = {
  attack: { cardClass: 'Атакующий', damage: 3, defense: 1 },
  defense: { cardClass: 'Защитник', damage: 1, defense: 3 },
  support: { cardClass: 'Поддержка', damage: 1, defense: 2 },
  standard: { cardClass: 'Универсал', damage: 2, defense: 2 },
} as const;
export const CARD_FINISHES = { gold: 'Золото', olive: 'Олива', steel: 'Сталь' } as const;
export const MAX_CARD_STARS = 7;

export type CardEditField =
  | 'name'
  | 'stars'
  | 'cardClass'
  | 'collection'
  | 'frameFinish'
  | 'damage'
  | 'defense'
  | 'ability'
  | 'isNft'
  | 'maxSupply'
  | 'isHiddenInGacha';

export interface CardSuggestion {
  id: string;
  proposerId: string;
  createdAt: number;
  fee: number;
  origin?: 'admin';
  status: 'pending' | 'approved' | 'rejected';
  reviewerId?: string;
  reviewedAt?: number;
  revision?: number;
  card: CardDefinition;
}

export function suggestionEligibility(store: PersistedBotStore, proposerId: string, _now: number): string | undefined {
  if (!store.users[proposerId] || store.users[proposerId].credits < SUGGESTION_FEE) {
    return `Для подачи нужно ${SUGGESTION_FEE} кредитов. Проверь баланс в /balance.`;
  }
}

export function submitSuggestion(store: PersistedBotStore, entry: CardSuggestion, now: number) {
  const error = entry.origin === 'admin' ? undefined : suggestionEligibility(store, entry.proposerId, now);
  if (error) return error;
  store.cardSuggestions ??= {};
  if (store.cardSuggestions[entry.id]) return 'Это предложение уже сохранено.';
  store.cardSuggestions[entry.id] = entry;
  if (entry.fee > 0) store.users[entry.proposerId].credits -= entry.fee;
  recordEconomyDetail(store, { type: 'card_suggestion_fee', suggestionId: entry.id, playerId: `tg:${entry.proposerId}`, credits: -entry.fee });
}

export function decideSuggestion(
  store: PersistedBotStore,
  id: string,
  reviewerId: string,
  approve: boolean,
  catalogue: CardDefinition[],
  now: number,
) {
  const entry = store.cardSuggestions?.[id];
  if (!entry || entry.status !== 'pending') return { error: 'Это предложение уже закрыто или не найдено.' };
  const proposer = store.users[entry.proposerId];
  if (!proposer && entry.origin !== 'admin') return { error: 'Аккаунт автора не найден.' };
  if (approve && catalogue.some((card) => card.name.trim().toLowerCase() === entry.card.name.trim().toLowerCase())) {
    return { error: 'Карта с таким названием уже есть. Сначала измени название.' };
  }

  entry.status = approve ? 'approved' : 'rejected';
  entry.reviewerId = reviewerId;
  entry.reviewedAt = now;
  if (approve) {
    store.customCards.push({ ...entry.card, createdAt: now });
    if (proposer && entry.origin !== 'admin') {
      const updated = checkpointBotUserIncome(proposer, catalogue, now, store.resetEpoch);
      updated.credits += entry.fee + SUGGESTION_BONUS;
      store.users[entry.proposerId] = updated;
    }
  }
  recordEconomyDetail(store, {
    type: approve ? 'card_suggestion_approved' : 'card_suggestion_rejected',
    suggestionId: id,
    playerId: `tg:${entry.proposerId}`,
    reviewerId: `tg:${reviewerId}`,
    cardId: entry.card.id,
    fee: entry.fee,
    refund: approve ? entry.fee : 0,
    bonus: approve && entry.origin !== 'admin' ? SUGGESTION_BONUS : 0,
    ...(reviewerId === entry.proposerId ? { selfReview: true } : {}),
  });
  return { entry };
}

export function listCatalogClasses(catalogue: CardDefinition[], limit = 12): string[] {
  const counts = new Map<string, number>();
  for (const preset of Object.values(CARD_CLASSES)) {
    counts.set(preset.cardClass, 1000);
  }
  for (const card of catalogue) {
    const label = card.cardClass?.trim();
    if (!label || label.length > 32) continue;
    const key = Array.from(counts.keys()).find((existing) => existing.toLowerCase() === label.toLowerCase()) ?? label;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0], 'ru')))
    .slice(0, limit)
    .map(([name]) => name);
}

export function listCatalogCollections(catalogue: CardDefinition[], limit = 12): string[] {
  const counts = new Map<string, number>([['Сообщество', 1000]]);
  for (const card of catalogue) {
    const label = card.collection?.trim();
    if (!label || label.length > 48) continue;
    const key = Array.from(counts.keys()).find((existing) => existing.toLowerCase() === label.toLowerCase()) ?? label;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0], 'ru')))
    .slice(0, limit)
    .map(([name]) => name);
}

export function updateSuggestionCardField(
  card: CardDefinition,
  field: CardEditField,
  rawValue: string,
): { card?: CardDefinition; error?: string } {
  const trimmed = rawValue.trim();

  if (field === 'name') {
    if (!trimmed || trimmed.length > 48 || /[\r\n]/.test(trimmed)) {
      return { error: 'Название должно быть от 1 до 48 символов в одну строку.' };
    }
    return { card: { ...card, name: trimmed } };
  }

  if (field === 'cardClass') {
    if (!trimmed || trimmed.length > 32 || /[\r\n]/.test(trimmed)) {
      return { error: 'Класс должен быть от 1 до 32 символов в одну строку.' };
    }
    return { card: { ...card, cardClass: trimmed } };
  }

  if (field === 'collection') {
    if (!trimmed || trimmed.length > 48 || /[\r\n]/.test(trimmed)) {
      return { error: 'Коллекция должна быть от 1 до 48 символов в одну строку.' };
    }
    return { card: { ...card, collection: trimmed } };
  }

  if (field === 'ability') {
    if (!trimmed || /^(-|нет|пусто|без способности)$/i.test(trimmed)) {
      return { card: { ...card, ability: '' } };
    }
    if (trimmed.length > 450) {
      return { error: 'Способность должна быть не длиннее 450 символов.' };
    }
    return { card: { ...card, ability: trimmed } };
  }

  if (field === 'stars') {
    const cleaned = trimmed.replace(/[★⭐\s]/g, '');
    const value = Number(cleaned);
    if (!cleaned || !Number.isInteger(value) || value < 1 || value > MAX_CARD_STARS) {
      return { error: `Укажи редкость целым числом от 1 до ${MAX_CARD_STARS}.` };
    }
    return { card: { ...card, stars: value as StarRarity } };
  }

  if (field === 'damage' || field === 'defense') {
    const value = Number(trimmed);
    if (!trimmed || !Number.isInteger(value) || value < 0 || value > 99) {
      return { error: `Укажи ${field === 'damage' ? 'урон' : 'защиту'} целым числом от 0 до 99.` };
    }
    return { card: { ...card, [field]: value } };
  }

  if (field === 'frameFinish') {
    const lower = trimmed.toLowerCase();
    const map: Record<string, keyof typeof CARD_FINISHES> = {
      gold: 'gold', золото: 'gold', золотая: 'gold',
      olive: 'olive', олива: 'olive', оливковая: 'olive',
      steel: 'steel', сталь: 'steel', стальная: 'steel',
    };
    const next = map[lower];
    if (!next) {
      return { error: 'Выбери рамку: gold (Золото), olive (Олива) или steel (Сталь).' };
    }
    return { card: { ...card, frameFinish: next } };
  }

  if (field === 'isNft' || field === 'isHiddenInGacha') {
    const lower = trimmed.toLowerCase();
    if (['true', '1', 'yes', 'да', 'вкл', 'on'].includes(lower)) {
      return { card: { ...card, [field]: true } };
    }
    if (['false', '0', 'no', 'нет', 'выкл', 'off'].includes(lower)) {
      return { card: { ...card, [field]: false } };
    }
    return { error: 'Укажи «да» или «нет».' };
  }

  if (field === 'maxSupply') {
    if (!trimmed || /^(-|0|нет|без лимита|unlimited|∞)$/i.test(trimmed)) {
      const next = { ...card };
      delete next.maxSupply;
      return { card: next };
    }
    const cleaned = trimmed.replace(/^[\/#]+/, '');
    const value = Number(cleaned);
    if (!cleaned || !Number.isInteger(value) || value < 1 || value > 9999) {
      return { error: 'Укажи тираж от 1 до 9999 (или 0 / «без лимита» чтобы снять ограничение).' };
    }
    return { card: { ...card, maxSupply: value } };
  }

  return { error: 'Неизвестный параметр карты.' };
}

export function editSuggestionCard(card: CardDefinition, input: string): { card?: CardDefinition; error?: string } {
  const [name, stars, damage, defense, collection, ...abilityParts] = input.split('|').map((field) => field.trim());
  const ability = abilityParts.join(' | ');
  const numbers = [stars, damage, defense].map(Number);
  if (
    !name || name.length > 48 || !collection || collection.length > 48 || !stars || !damage || !defense ||
    ability.length > 450 || !numbers.every(Number.isInteger) || numbers[0] < 1 || numbers[0] > MAX_CARD_STARS ||
    numbers.slice(1).some((value) => value < 0 || value > 99)
  ) {
    return {
      error: `Формат: название | 1–${MAX_CARD_STARS}★ числом | урон 0–99 | защита 0–99 | коллекция | способность. Название и коллекция — до 48 знаков.`,
    };
  }
  return {
    card: {
      ...card,
      name,
      stars: numbers[0] as CardDefinition['stars'],
      damage: numbers[1],
      defense: numbers[2],
      collection,
      ability,
    },
  };
}
