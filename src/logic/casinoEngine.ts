export const MINES_GRID_SIZE = 25;
export const CASINO_MIN_BET = 10;
export const CASINO_MAX_BET = 1_000_000;
export const MINES_COUNT_PRESETS = [2, 3, 5, 7, 10, 15, 20] as const;

export const ROAD_TOTAL_LANES = 8;
export type RoadDifficulty = 'easy' | 'medium' | 'hard';

export const ROAD_DIFFICULTY_CONFIG: Record<
  RoadDifficulty,
  { label: string; crashProb: number; survivalProb: number; description: string }
> = {
  easy: {
    label: 'Лёгкий',
    crashProb: 0.2,
    survivalProb: 0.8,
    description: '20% шанс машины на полосе',
  },
  medium: {
    label: 'Средний',
    crashProb: 0.3,
    survivalProb: 0.7,
    description: '30% шанс машины на полосе',
  },
  hard: {
    label: 'Хардкор',
    crashProb: 0.45,
    survivalProb: 0.55,
    description: '45% шанс машины на полосе',
  },
};

export type CasinoRoundStatus = 'playing' | 'won' | 'cashed_out' | 'busted';

export interface MinesGameRecord {
  roundId: string;
  playerId: string;
  bet: number;
  mineCount: number;
  mineIndices: number[];
  revealedSafe: number[];
  hitMineIndex: number | null;
  status: CasinoRoundStatus;
  multiplier: number;
  payout: number;
  startedAt: number;
  finishedAt: number | null;
}

export interface PublicMinesState {
  roundId: string;
  bet: number;
  mineCount: number;
  revealedSafe: number[];
  mineIndices: number[] | null;
  hitMineIndex: number | null;
  status: CasinoRoundStatus;
  multiplier: number;
  nextMultiplier: number | null;
  payout: number;
  startedAt: number;
  finishedAt: number | null;
}

export interface RoadGameRecord {
  roundId: string;
  playerId: string;
  bet: number;
  difficulty: RoadDifficulty;
  totalLanes: number;
  trapLanes: boolean[];
  currentLane: number; // 0 = start sidewalk, 1..totalLanes = highway lanes
  status: CasinoRoundStatus;
  multiplier: number;
  payout: number;
  startedAt: number;
  finishedAt: number | null;
}

export interface PublicRoadState {
  roundId: string;
  bet: number;
  difficulty: RoadDifficulty;
  totalLanes: number;
  currentLane: number;
  trapLanes: boolean[] | null;
  crashedLane: number | null;
  status: CasinoRoundStatus;
  multiplier: number;
  nextMultiplier: number | null;
  laneMultipliers: number[];
  payout: number;
  startedAt: number;
  finishedAt: number | null;
}

export function normalizeCasinoBet(raw: unknown): number | null {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < CASINO_MIN_BET || n > CASINO_MAX_BET) return null;
  return n;
}

export function normalizeMineCount(raw: unknown): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n)) return 5;
  return Math.max(1, Math.min(MINES_GRID_SIZE - 1, n));
}

export function normalizeRoadDifficulty(raw: unknown): RoadDifficulty {
  if (raw === 'easy' || raw === 'medium' || raw === 'hard') return raw;
  return 'medium';
}

export function calculateMinesMultiplier(mineCount: number, revealedSafeCount: number): number {
  const mines = normalizeMineCount(mineCount);
  const safeTotal = MINES_GRID_SIZE - mines;
  const k = Math.max(0, Math.min(safeTotal, Math.floor(revealedSafeCount)));
  if (k === 0) return 1;

  let probability = 1;
  for (let i = 0; i < k; i += 1) {
    probability *= (safeTotal - i) / (MINES_GRID_SIZE - i);
  }
  if (probability <= 0) return 1;
  const raw = (0.97 / probability);
  return Math.max(1.01, Math.floor(raw * 100) / 100);
}

export function generateMineIndices(
  mineCount: number,
  rng: () => number = Math.random
): number[] {
  const count = normalizeMineCount(mineCount);
  const pool = Array.from({ length: MINES_GRID_SIZE }, (_, idx) => idx);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const roll = Math.min(0.999999999, Math.max(0, rng()));
    const j = Math.floor(roll * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, count).sort((a, b) => a - b);
}

export function createMinesRound(params: {
  roundId: string;
  playerId: string;
  bet: number;
  mineCount: number;
  now?: number;
  rng?: () => number;
}): MinesGameRecord {
  const mineCount = normalizeMineCount(params.mineCount);
  return {
    roundId: params.roundId,
    playerId: params.playerId,
    bet: params.bet,
    mineCount,
    mineIndices: generateMineIndices(mineCount, params.rng),
    revealedSafe: [],
    hitMineIndex: null,
    status: 'playing',
    multiplier: 1,
    payout: 0,
    startedAt: params.now ?? Date.now(),
    finishedAt: null,
  };
}

export function stepMinesRound(
  round: MinesGameRecord,
  cellIndex: number,
  now: number = Date.now()
): { ok: true; round: MinesGameRecord; hitMine: boolean } | { ok: false; error: string } {
  if (round.status !== 'playing') {
    return { ok: false, error: 'Раунд уже завершён. Запустите новую игру.' };
  }
  const idx = Math.floor(cellIndex);
  if (!Number.isInteger(idx) || idx < 0 || idx >= MINES_GRID_SIZE) {
    return { ok: false, error: 'Некорректная клетка поля.' };
  }
  if (round.revealedSafe.includes(idx)) {
    return { ok: false, error: 'Эта клетка уже открыта.' };
  }

  if (round.mineIndices.includes(idx)) {
    return {
      ok: true,
      hitMine: true,
      round: {
        ...round,
        hitMineIndex: idx,
        status: 'busted',
        multiplier: 0,
        payout: 0,
        finishedAt: now,
      },
    };
  }

  const nextSafe = [...round.revealedSafe, idx];
  const multiplier = calculateMinesMultiplier(round.mineCount, nextSafe.length);
  const safeTotal = MINES_GRID_SIZE - round.mineCount;
  const clearedAll = nextSafe.length >= safeTotal;
  const payout = clearedAll ? Math.max(1, Math.floor(round.bet * multiplier)) : 0;

  return {
    ok: true,
    hitMine: false,
    round: {
      ...round,
      revealedSafe: nextSafe,
      status: clearedAll ? 'won' : 'playing',
      multiplier,
      payout,
      finishedAt: clearedAll ? now : null,
    },
  };
}

export function cashoutMinesRound(
  round: MinesGameRecord,
  now: number = Date.now()
): { ok: true; round: MinesGameRecord } | { ok: false; error: string } {
  if (round.status !== 'playing') {
    return { ok: false, error: 'Игра уже завершена.' };
  }
  if (round.revealedSafe.length === 0) {
    return { ok: false, error: 'Откройте хотя бы одну безопасную клетку перед выводом.' };
  }
  const multiplier = calculateMinesMultiplier(round.mineCount, round.revealedSafe.length);
  const payout = Math.max(1, Math.floor(round.bet * multiplier));
  return {
    ok: true,
    round: {
      ...round,
      status: 'cashed_out',
      multiplier,
      payout,
      finishedAt: now,
    },
  };
}

export function serializeMinesState(round: MinesGameRecord): PublicMinesState {
  const isPlaying = round.status === 'playing';
  const safeTotal = MINES_GRID_SIZE - round.mineCount;
  const nextMultiplier =
    isPlaying && round.revealedSafe.length < safeTotal
      ? calculateMinesMultiplier(round.mineCount, round.revealedSafe.length + 1)
      : null;

  return {
    roundId: round.roundId,
    bet: round.bet,
    mineCount: round.mineCount,
    revealedSafe: [...round.revealedSafe],
    mineIndices: isPlaying ? null : [...round.mineIndices],
    hitMineIndex: round.hitMineIndex,
    status: round.status,
    multiplier: round.multiplier,
    nextMultiplier,
    payout: isPlaying
      ? round.revealedSafe.length > 0
        ? Math.max(1, Math.floor(round.bet * round.multiplier))
        : 0
      : round.payout,
    startedAt: round.startedAt,
    finishedAt: round.finishedAt,
  };
}

export function calculateRoadMultiplier(
  difficulty: RoadDifficulty,
  laneIndex: number
): number {
  const lane = Math.max(0, Math.min(ROAD_TOTAL_LANES, Math.floor(laneIndex)));
  if (lane === 0) return 1;
  const cfg = ROAD_DIFFICULTY_CONFIG[difficulty] ?? ROAD_DIFFICULTY_CONFIG.medium;
  const raw = 0.97 / Math.pow(cfg.survivalProb, lane);
  return Math.max(1.01, Math.floor(raw * 100) / 100);
}

export function generateRoadTraps(
  difficulty: RoadDifficulty,
  rng: () => number = Math.random
): boolean[] {
  const cfg = ROAD_DIFFICULTY_CONFIG[difficulty] ?? ROAD_DIFFICULTY_CONFIG.medium;
  return Array.from({ length: ROAD_TOTAL_LANES }, () => rng() < cfg.crashProb);
}

export function createRoadRound(params: {
  roundId: string;
  playerId: string;
  bet: number;
  difficulty: RoadDifficulty;
  now?: number;
  rng?: () => number;
}): RoadGameRecord {
  const difficulty = normalizeRoadDifficulty(params.difficulty);
  return {
    roundId: params.roundId,
    playerId: params.playerId,
    bet: params.bet,
    difficulty,
    totalLanes: ROAD_TOTAL_LANES,
    trapLanes: generateRoadTraps(difficulty, params.rng),
    currentLane: 0,
    status: 'playing',
    multiplier: 1,
    payout: 0,
    startedAt: params.now ?? Date.now(),
    finishedAt: null,
  };
}

export function stepRoadRound(
  round: RoadGameRecord,
  now: number = Date.now()
): { ok: true; round: RoadGameRecord; crashed: boolean; steppedLane: number } | { ok: false; error: string } {
  if (round.status !== 'playing') {
    return { ok: false, error: 'Забег уже завершён. Начните новый переход.' };
  }
  const nextLane = round.currentLane + 1;
  if (nextLane > round.totalLanes) {
    return { ok: false, error: 'Дорога уже полностью пройдена.' };
  }

  const isTrap = Boolean(round.trapLanes[nextLane - 1]);
  if (isTrap) {
    return {
      ok: true,
      crashed: true,
      steppedLane: nextLane,
      round: {
        ...round,
        currentLane: nextLane,
        status: 'busted',
        multiplier: 0,
        payout: 0,
        finishedAt: now,
      },
    };
  }

  const multiplier = calculateRoadMultiplier(round.difficulty, nextLane);
  const reachedFinish = nextLane >= round.totalLanes;
  const payout = reachedFinish ? Math.max(1, Math.floor(round.bet * multiplier)) : 0;

  return {
    ok: true,
    crashed: false,
    steppedLane: nextLane,
    round: {
      ...round,
      currentLane: nextLane,
      status: reachedFinish ? 'won' : 'playing',
      multiplier,
      payout,
      finishedAt: reachedFinish ? now : null,
    },
  };
}

export function cashoutRoadRound(
  round: RoadGameRecord,
  now: number = Date.now()
): { ok: true; round: RoadGameRecord } | { ok: false; error: string } {
  if (round.status !== 'playing') {
    return { ok: false, error: 'Забег уже завершён.' };
  }
  if (round.currentLane <= 0) {
    return { ok: false, error: 'Сделайте хотя бы один шаг на дорогу перед выводом.' };
  }
  const multiplier = calculateRoadMultiplier(round.difficulty, round.currentLane);
  const payout = Math.max(1, Math.floor(round.bet * multiplier));
  return {
    ok: true,
    round: {
      ...round,
      status: 'cashed_out',
      multiplier,
      payout,
      finishedAt: now,
    },
  };
}

export function serializeRoadState(round: RoadGameRecord): PublicRoadState {
  const isPlaying = round.status === 'playing';
  const nextMultiplier =
    isPlaying && round.currentLane < round.totalLanes
      ? calculateRoadMultiplier(round.difficulty, round.currentLane + 1)
      : null;

  const laneMultipliers = Array.from({ length: round.totalLanes }, (_, idx) =>
    calculateRoadMultiplier(round.difficulty, idx + 1)
  );

  return {
    roundId: round.roundId,
    bet: round.bet,
    difficulty: round.difficulty,
    totalLanes: round.totalLanes,
    currentLane: round.currentLane,
    trapLanes: isPlaying ? null : [...round.trapLanes],
    crashedLane: round.status === 'busted' ? round.currentLane : null,
    status: round.status,
    multiplier: round.multiplier,
    nextMultiplier,
    laneMultipliers,
    payout: isPlaying
      ? round.currentLane > 0
        ? Math.max(1, Math.floor(round.bet * round.multiplier))
        : 0
      : round.payout,
    startedAt: round.startedAt,
    finishedAt: round.finishedAt,
  };
}
