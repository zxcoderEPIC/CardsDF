import type { CardDefinition } from '../types/gacha.ts';

type TwentyOneDifficulty = 'easy' | 'normal' | 'hard';
export type TwentyOnePhase = 'playing' | 'finished';
export type TwentyOneOutcome = 'win' | 'loss' | 'draw' | 'blackjack';

export interface TwentyOneProfile {
  playerId: string;
  displayName: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  bestStreak: number;
  updatedAt: number;
}

export interface TwentyOneHandScore {
  total: number;
  softAcesRemaining: number;
  isBust: boolean;
  isBlackjack: boolean;
}

export interface TwentyOneCardValueInfo {
  baseValue: number;
  isAce: boolean;
  label: string;
}

export interface TwentyOneMatchRecord {
  matchId: string;
  playerId: string;
  difficulty?: TwentyOneDifficulty;
  deckCardIds: string[];
  playerHand: string[];
  botHand: string[];
  phase: TwentyOnePhase;
  outcome: TwentyOneOutcome | null;
  ratingDelta: number;
  ratingAfter: number | null;
  startedAt: number;
  finishedAt: number | null;
  botDrawsCount: number;
}

export const INITIAL_RATING = 1000;
export const TWENTY_ONE_WIN_RP = 25;
export const TWENTY_ONE_LOSS_RP = -15;
export const TWENTY_ONE_WIN_CREDITS = 80;
export const BLACKJACK_BONUS_RP = 5;
export const STREAK_BONUS_THRESHOLD = 3;
export const STREAK_BONUS_RP = 5;
export const BLACKJACK_BONUS_CREDITS = 25;
export const STREAK_BONUS_CREDITS = 20;

interface TwentyOneDifficultyConfig {
  id: TwentyOneDifficulty;
  label: string;
  standOn: number;
  winDelta: number;
  lossDelta: number;
  winCredits: number;
  description: string;
}

const TWENTY_ONE_DIFFICULTIES: Record<TwentyOneDifficulty, TwentyOneDifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Новичок',
    standOn: 16,
    winDelta: 20,
    lossDelta: -12,
    winCredits: 60,
    description: 'Стоп от 16 (добирает мягкие)',
  },
  normal: {
    id: 'normal',
    label: 'Обычный',
    standOn: 17,
    winDelta: 25,
    lossDelta: -15,
    winCredits: 80,
    description: 'Добирает мягкие 17 и борется за победу',
  },
  hard: {
    id: 'hard',
    label: 'Акула',
    standOn: 18,
    winDelta: 30,
    lossDelta: -18,
    winCredits: 100,
    description: 'Оптимальный добор без пустых проигрышей',
  },
};

export function getRatingRankInfo(rating: number): { name: string; colorClass: string } {
  const safe = Number.isFinite(rating) ? Math.max(0, Math.floor(rating)) : INITIAL_RATING;
  if (safe >= 1700) return { name: 'Легенда', colorClass: 'text-[#ffd84d]' };
  if (safe >= 1450) return { name: 'Платина', colorClass: 'text-[#7dd3fc]' };
  if (safe >= 1250) return { name: 'Золото', colorClass: 'text-[#f2cb46]' };
  if (safe >= 1100) return { name: 'Серебро', colorClass: 'text-[#e2e8f0]' };
  return { name: 'Бронза', colorClass: 'text-[#f6ad55]' };
}

/**
 * Deterministic mapping from DroneflamesBruh card stats to 21 point values:
 * - 5★+ cards act as Aces: 11 points (automatically soften to 1 to avoid bust).
 * - 4★ cards range from 6 to 10 based on damage + defense.
 * - 1★–3★ cards range from 2 to 8 based on damage + defense.
 */
export function getCardTwentyOneInfo(card: CardDefinition): TwentyOneCardValueInfo {
  if (card.stars >= 5) {
    return { baseValue: 11, isAce: true, label: '11/1' };
  }
  const power = Math.max(0, card.damage) + Math.max(0, card.defense);
  if (card.stars === 4) {
    const val = Math.max(6, Math.min(10, power + 2));
    return { baseValue: val, isAce: false, label: String(val) };
  }
  const val = Math.max(2, Math.min(8, power + 1));
  return { baseValue: val, isAce: false, label: String(val) };
}

export function scoreTwentyOneHand(cards: CardDefinition[]): TwentyOneHandScore {
  let total = 0;
  let aces = 0;

  for (const card of cards) {
    const info = getCardTwentyOneInfo(card);
    total += info.baseValue;
    if (info.isAce) aces += 1;
  }

  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }

  return {
    total,
    softAcesRemaining: aces,
    isBust: total > 21,
    isBlackjack: cards.length === 2 && total === 21,
  };
}

export function buildShuffledDeckIds(allCards: CardDefinition[], rng: () => number = Math.random): string[] {
  const ids = allCards.map((c) => c.id);
  // Ensure deck has enough cards even if someone stripped catalog
  const deck = ids.length >= 10 ? [...ids] : [...ids, ...ids];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function drawNextCardId(deckCardIds: string[], allCards: CardDefinition[], rng: () => number = Math.random): string {
  if (deckCardIds.length === 0) {
    deckCardIds.push(...buildShuffledDeckIds(allCards, rng));
  }
  return deckCardIds.pop() ?? allCards[0].id;
}

export function calculateRatingDelta(params: {
  outcome: TwentyOneOutcome;
  difficulty?: TwentyOneDifficulty;
  playerTotal: number;
  currentStreak: number;
}): number {
  if (params.outcome === 'draw') return 0;
  if (params.outcome === 'loss') return (params.difficulty && TWENTY_ONE_DIFFICULTIES[params.difficulty]?.lossDelta) || TWENTY_ONE_LOSS_RP;

  let delta = (params.difficulty && TWENTY_ONE_DIFFICULTIES[params.difficulty]?.winDelta) || TWENTY_ONE_WIN_RP;
  if (params.outcome === 'blackjack' || params.playerTotal === 21) {
    delta += BLACKJACK_BONUS_RP;
  }
  const nextStreak = params.currentStreak + 1;
  if (nextStreak >= STREAK_BONUS_THRESHOLD) {
    delta += STREAK_BONUS_RP;
  }
  return delta;
}

export function calculateCreditReward(params: {
  outcome: TwentyOneOutcome;
  difficulty?: TwentyOneDifficulty;
  playerTotal: number;
  currentStreak: number;
}): number {
  if (params.outcome !== 'win' && params.outcome !== 'blackjack') return 0;
  let reward = (params.difficulty && TWENTY_ONE_DIFFICULTIES[params.difficulty]?.winCredits) || TWENTY_ONE_WIN_CREDITS;
  if (params.outcome === 'blackjack' || params.playerTotal === 21) {
    reward += BLACKJACK_BONUS_CREDITS;
  }
  const nextStreak = params.currentStreak + 1;
  if (nextStreak >= STREAK_BONUS_THRESHOLD) {
    reward += STREAK_BONUS_CREDITS;
  }
  return reward;
}

export function resolveTwentyOneOutcome(
  playerCards: CardDefinition[],
  botCards: CardDefinition[]
): TwentyOneOutcome {
  const p = scoreTwentyOneHand(playerCards);
  const b = scoreTwentyOneHand(botCards);

  if (p.isBust) return 'loss';
  if (b.isBust) return p.isBlackjack ? 'blackjack' : 'win';

  if (p.isBlackjack && !b.isBlackjack) return 'blackjack';
  if (!p.isBlackjack && b.isBlackjack) return 'loss';

  if (p.total > b.total) return 'win';
  if (p.total < b.total) return 'loss';
  return 'draw';
}

function shouldLegacyBotHit(params: {
  total: number;
  softAcesRemaining: number;
  difficulty: TwentyOneDifficulty;
  playerTotal?: number;
  deckCardIds: string[];
  cardMap: Map<string, CardDefinition>;
}): boolean {
  const { total, softAcesRemaining, difficulty, playerTotal, deckCardIds, cardMap } = params;
  if (total >= 21) return false;

  const hasSoftAce = softAcesRemaining > 0;
  const playerKnown = typeof playerTotal === 'number' && playerTotal <= 21;
  const isBehindPlayer = playerKnown && total < playerTotal;
  const cfg = TWENTY_ONE_DIFFICULTIES[difficulty];

  // Always take free improvements on low soft totals where busting isn't possible on next draw.
  if (hasSoftAce && total <= (difficulty === 'easy' ? 16 : difficulty === 'normal' ? 17 : 18)) {
    return true;
  }

  // If the bot is already ahead of or tied with the standing player, stop at threshold.
  if (playerKnown && total >= playerTotal) {
    if (total > playerTotal) return false;
    // On hard, accept a draw at 19+; on 17-18 soft, risk only if safe.
    if (total === playerTotal && total >= 18) return false;
  }

  // Base threshold draw rule.
  if (total < cfg.standOn) {
    return true;
  }

  // Smart catch-up logic (no peeking at deck order — only fair hand state & odds).
  if (isBehindPlayer) {
    if (difficulty === 'hard') {
      // Standing behind a player guarantees a loss; hit unless at 20 with no ace.
      return total <= 19 || hasSoftAce;
    }
    if (difficulty === 'normal' && total <= 18) {
      // Compute unbiased safe-draw ratio from remaining deck pool composition.
      let safeCount = 0;
      for (const id of deckCardIds) {
        const card = cardMap.get(id);
        if (!card) continue;
        const info = getCardTwentyOneInfo(card);
        const minValue = info.isAce ? 1 : info.baseValue;
        if (total + minValue <= 21) {
          safeCount += 1;
        }
      }
      const ratio = deckCardIds.length > 0 ? safeCount / deckCardIds.length : 0;
      return hasSoftAce || ratio >= 0.35;
    }
  }

  return false;
}

/**
 * Blind randomized bot decision: never inspects player's hand or remaining deck order/cards.
 * Plays strictly by chance so both player and bot have fair random odds.
 */
function shouldBotHit(params: {
  total: number;
  softAcesRemaining: number;
  rng: () => number;
}): boolean {
  const { total, softAcesRemaining, rng } = params;
  if (total >= 19) return false;
  if (total <= 14) return true;

  const hasSoftAce = softAcesRemaining > 0;
  if (total === 15) return rng() < 0.85;
  if (total === 16) return rng() < 0.65;
  if (total === 17) return hasSoftAce ? rng() < 0.65 : rng() < 0.2;
  if (total === 18) return hasSoftAce ? rng() < 0.35 : rng() < 0.08;
  return false;
}

export function runBotTurn(params: {
  botHandIds: string[];
  deckCardIds: string[];
  cardMap: Map<string, CardDefinition>;
  allCards: CardDefinition[];
  difficulty?: TwentyOneDifficulty;
  playerTotal?: number;
  rng?: () => number;
}): { drawsCount: number } {
  const rng = params.rng ?? Math.random;
  let drawsCount = 0;

  while (drawsCount < 8) {
    const botCards = params.botHandIds
      .map((id) => params.cardMap.get(id))
      .filter((c): c is CardDefinition => Boolean(c));
    const score = scoreTwentyOneHand(botCards);
    if (score.isBust) break;
    const hand = { total: score.total, softAcesRemaining: score.softAcesRemaining };
    const difficulty = params.difficulty;
    const hit = difficulty && TWENTY_ONE_DIFFICULTIES[difficulty]
      ? shouldLegacyBotHit({
          ...hand, difficulty, playerTotal: params.playerTotal,
          deckCardIds: params.deckCardIds, cardMap: params.cardMap,
        })
      : shouldBotHit({ ...hand, rng });
    if (!hit) break;
    const nextId = drawNextCardId(params.deckCardIds, params.allCards, rng);
    params.botHandIds.push(nextId);
    drawsCount += 1;
  }

  return { drawsCount };
}

export function applyMatchResultToProfile(
  profile: TwentyOneProfile,
  outcome: TwentyOneOutcome,
  ratingDelta: number,
  now: number
): TwentyOneProfile {
  const nextRating = Math.max(0, profile.rating + ratingDelta);
  if (outcome === 'win' || outcome === 'blackjack') {
    const nextStreak = profile.streak + 1;
    return {
      ...profile,
      rating: nextRating,
      wins: profile.wins + 1,
      streak: nextStreak,
      bestStreak: Math.max(profile.bestStreak, nextStreak),
      updatedAt: now,
    };
  }
  if (outcome === 'loss') {
    return {
      ...profile,
      rating: nextRating,
      losses: profile.losses + 1,
      streak: 0,
      updatedAt: now,
    };
  }
  return {
    ...profile,
    rating: nextRating,
    draws: profile.draws + 1,
    updatedAt: now,
  };
}
