import type { CardDefinition } from '../types/gacha.ts';
import { pickWeightedCard } from './gachaEngine.ts';

export const PACK_BATTLE_COST_PER_CARD = 100;

export type PackBattleOpenCount = 1 | 2 | 3 | 5 | 10 | 25;
export type PackBattleMaxPlayers = 2 | 3 | 4;
export type PackBattleRoomStatus = 'waiting' | 'finished';
export type PackBattleWinReason = 'best_cards' | 'wheel';

export interface PackBattlePlayer {
  playerId: string;
  displayName: string;
  tgId: string | null;
  entryPaid: number;
  joinedAt: number;
}

export interface PackBattleDrop {
  roundIndex: number;
  cardId: string;
  cardName: string;
  stars: number;
  damage: number;
  defense: number;
  imageUrl: string;
  serialNumber?: number;
}

export interface PackBattlePlayerResult {
  playerId: string;
  displayName: string;
  drops: PackBattleDrop[];
  totalStars: number;
  totalPower: number;
}

export interface PackBattleWheelResult {
  candidateIds: string[];
  winnerId: string;
  winnerIndex: number;
  stopAngleDeg: number;
}

export interface PackBattleRoom {
  roomId: string;
  hostId: string;
  openCount: PackBattleOpenCount;
  maxPlayers: PackBattleMaxPlayers;
  entryCost: number;
  status: PackBattleRoomStatus;
  players: PackBattlePlayer[];
  results: PackBattlePlayerResult[];
  winnerId: string | null;
  winnerName: string | null;
  winReason: PackBattleWinReason | null;
  wheel: PackBattleWheelResult | null;
  totalPotCardsCount: number;
  createdAt: number;
  finishedAt: number | null;
}

export const PACK_BATTLE_OPEN_OPTIONS: PackBattleOpenCount[] = [1, 2, 3, 5, 10, 25];
export const PACK_BATTLE_PLAYER_OPTIONS: PackBattleMaxPlayers[] = [2, 3, 4];

export function normalizePackBattleOpenCount(raw: unknown): PackBattleOpenCount {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 5 || n === 10 || n === 25) return n;
  return 3;
}

export function normalizePackBattleMaxPlayers(raw: unknown): PackBattleMaxPlayers {
  const n = Number(raw);
  if (n === 2 || n === 3 || n === 4) return n;
  return 2;
}

export function getPackBattleEntryCost(openCount: PackBattleOpenCount): number {
  return openCount * PACK_BATTLE_COST_PER_CARD;
}

/**
 * Resolves a Pack Battle room:
 * 1. Every player opens `openCount` cards from the real weighted gacha pool.
 * 2. Each player's score is the sum of stars (1★–5★) across their drops.
 * 3. Highest total stars wins and claims ALL dropped cards from all players.
 * 4. If 2+ players tie for highest stars (including when everyone is equal),
 *    a deterministic server-rolled Fortune Wheel selects one winner among the tied leaders.
 */
export function resolvePackBattleMatch(params: {
  players: PackBattlePlayer[];
  openCount: PackBattleOpenCount;
  allCards: CardDefinition[];
  limitedMinted: Record<string, number>;
  rng?: () => number;
}): {
  results: PackBattlePlayerResult[];
  winnerId: string;
  winnerName: string;
  winReason: PackBattleWinReason;
  wheel: PackBattleWheelResult | null;
  allDrops: PackBattleDrop[];
  updatedLimitedMinted: Record<string, number>;
} {
  const { players, openCount, allCards, limitedMinted, rng = Math.random } = params;
  if (players.length < 2) {
    throw new Error('Для старта битвы нужно минимум 2 игрока.');
  }

  const workingMinted: Record<string, number> = { ...limitedMinted };
  const results: PackBattlePlayerResult[] = [];
  const allDrops: PackBattleDrop[] = [];

  for (const player of players) {
    const drops: PackBattleDrop[] = [];
    let totalStars = 0;
    let totalPower = 0;

    for (let r = 0; r < openCount; r += 1) {
      const card = pickWeightedCard(allCards, false, rng, workingMinted);
      let serialNumber: number | undefined;
      if (typeof card.maxSupply === 'number' || card.isNft) {
        const nextSerial = Math.max(0, Math.floor(workingMinted[card.id] ?? 0)) + 1;
        workingMinted[card.id] = nextSerial;
        serialNumber = nextSerial;
      }

      const drop: PackBattleDrop = {
        roundIndex: r + 1,
        cardId: card.id,
        cardName: card.name,
        stars: card.stars,
        damage: card.damage,
        defense: card.defense,
        imageUrl: card.imageUrl,
        ...(serialNumber !== undefined ? { serialNumber } : {}),
      };
      drops.push(drop);
      allDrops.push(drop);
      totalStars += card.stars;
      totalPower += Math.max(0, card.damage) + Math.max(0, card.defense);
    }

    results.push({
      playerId: player.playerId,
      displayName: player.displayName,
      drops,
      totalStars,
      totalPower,
    });
  }

  const maxStars = Math.max(...results.map((r) => r.totalStars));
  const leaders = results.filter((r) => r.totalStars === maxStars);

  if (leaders.length === 1) {
    const winner = leaders[0];
    return {
      results,
      winnerId: winner.playerId,
      winnerName: winner.displayName,
      winReason: 'best_cards',
      wheel: null,
      allDrops,
      updatedLimitedMinted: workingMinted,
    };
  }

  // Tie! Spin the wheel among all tied leaders (all players when everyone is equal)
  const winnerIndex = Math.min(
    leaders.length - 1,
    Math.max(0, Math.floor(rng() * leaders.length))
  );
  const winner = leaders[winnerIndex];

  // Wheel slice geometry: slice `i` spans `[i * sliceDeg, (i + 1) * sliceDeg]` clockwise from 12 o'clock.
  // Rotating the wheel clockwise by `R` places angle `(360 - (R % 360)) % 360` under the top pointer.
  const sliceDeg = 360 / leaders.length;
  const jitterFraction = 0.25 + rng() * 0.5; // keep safely inside wedge away from borders
  const targetWedgeAngle = winnerIndex * sliceDeg + sliceDeg * jitterFraction;
  const fullSpins = 5 + Math.floor(rng() * 3); // 5..7 full clockwise spins
  const stopAngleDeg = Math.round((fullSpins * 360 + (360 - targetWedgeAngle)) * 100) / 100;

  return {
    results,
    winnerId: winner.playerId,
    winnerName: winner.displayName,
    winReason: 'wheel',
    wheel: {
      candidateIds: leaders.map((l) => l.playerId),
      winnerId: winner.playerId,
      winnerIndex,
      stopAngleDeg,
    },
    allDrops,
    updatedLimitedMinted: workingMinted,
  };
}
