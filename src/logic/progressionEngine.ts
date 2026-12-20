import type { CardDefinition, StarRarity } from '../types/gacha.ts';
import { calculateTotalIncomePerSecond, PULL_COST_SINGLE } from './gachaEngine.ts';
import { checkpointBotUserIncome, type BotUserRecord } from './telegramBotEngine.ts';

const DAY_MS = 86_400_000;
export const EXCHANGE_RECIPES = [
  { from: 1, to: 2, cost: 60 },
  { from: 2, to: 3, cost: 35 },
  { from: 3, to: 4, cost: 25 },
] as const;

export type QuestId = 'visit' | 'pull' | 'farm';
type QuestAmounts = Record<QuestId, number>;

export interface DailyProgression {
  day: number;
  streak: number;
  targets: QuestAmounts;
  baseRewards: QuestAmounts;
  pulled: number;
  farmed: number;
  claimed: QuestId[];
  exchanged: StarRarity[];
}

export function questDay(now: number): number {
  return Math.floor(now / DAY_MS);
}

export function streakMultiplier(days: number): number {
  if (days >= 14) return 1.5;
  if (days >= 5) return 1.2;
  return 1;
}

export function visitProgression(
  user: BotUserRecord,
  catalog: CardDefinition[],
  now: number,
): DailyProgression {
  const day = questDay(now);
  const previous = user.dailyProgression;
  if (previous?.day === day) return previous;
  const streak = previous?.day === day - 1 ? previous.streak + 1 : 1;
  const income = calculateTotalIncomePerSecond(catalog, user.ownedCounts);
  const affordable = Math.floor(user.credits / PULL_COST_SINGLE);
  const pullTarget = Math.max(1, Math.min(40, Math.floor(affordable * (day % 2 === 0 ? 0.6 : 0.8))));
  const farmTarget = Math.min(40_000, Math.max(240, Math.ceil(income * (day % 2 === 0 ? 4500 : 5400) / 10) * 10));
  const progress: DailyProgression = {
    day,
    streak,
    targets: { visit: 1, pull: pullTarget, farm: farmTarget },
    baseRewards: {
      visit: 15,
      pull: Math.min(180, 22 + pullTarget * 4),
      farm: Math.min(240, 40 + Math.floor(farmTarget / 160)),
    },
    pulled: 0,
    farmed: 0,
    claimed: [],
    exchanged: [],
  };
  user.dailyProgression = progress;
  return progress;
}

export function questBoard(progress: DailyProgression) {
  const multiplier = streakMultiplier(progress.streak);
  const values: QuestAmounts = { visit: 1, pull: progress.pulled, farm: progress.farmed };
  return {
    day: progress.day,
    endsAt: (progress.day + 1) * DAY_MS,
    streak: progress.streak,
    multiplier,
    quests: (['visit', 'pull', 'farm'] as const).map((id) => ({
      id,
      target: progress.targets[id],
      progress: Math.min(values[id], progress.targets[id]),
      reward: Math.floor(progress.baseRewards[id] * multiplier),
      claimed: progress.claimed.includes(id),
    })),
  };
}

export function exchangeBoard(
  user: BotUserRecord,
  catalog: CardDefinition[],
  listedCardIds: ReadonlySet<string>,
  daily: DailyProgression,
) {
  return EXCHANGE_RECIPES.map((recipe) => {
    const sources = catalog.filter((card) =>
      card.stars === recipe.from && card.maxSupply === undefined && !card.isNft && !card.isHiddenInGacha
    );
    const available = sources.reduce((sum, card) => sum + Math.max(0, (user.ownedCounts[card.id] ?? 0) - 1), 0);
    const rewards = catalog.filter((card) =>
      card.stars === recipe.to && card.maxSupply === undefined && !card.isNft && !card.isHiddenInGacha &&
      !user.ownedCounts[card.id] && !listedCardIds.has(card.id)
    ).map(({ id, name }) => ({ id, name }));
    return { ...recipe, available, rewards, used: daily.exchanged.includes(recipe.to), sources };
  });
}

export function exchangeDuplicates(
  user: BotUserRecord,
  catalog: CardDefinition[],
  listedCardIds: ReadonlySet<string>,
  targetId: string,
  now: number,
  resetEpoch: number,
) {
  const daily = visitProgression(user, catalog, now);
  const recipe = exchangeBoard(user, catalog, listedCardIds, daily)
    .find((option) => option.rewards.some((reward) => reward.id === targetId));
  if (!recipe || recipe.used || recipe.available < recipe.cost) return null;

  const updated = checkpointBotUserIncome(user, catalog, now, resetEpoch);
  updated.ownedCounts = { ...updated.ownedCounts };
  let remaining: number = recipe.cost;
  for (const card of recipe.sources) {
    const copies = updated.ownedCounts[card.id] ?? 0;
    const used = Math.min(remaining, Math.max(0, copies - 1));
    if (used > 0) updated.ownedCounts[card.id] = copies - used;
    remaining -= used;
  }
  updated.ownedCounts[targetId] = 1;
  updated.dailyProgression = { ...daily, exchanged: [...daily.exchanged, recipe.to] };
  updated.lastActiveAt = now;
  return updated;
}
