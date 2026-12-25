import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MINES_GRID_SIZE,
  ROAD_TOTAL_LANES,
  calculateMinesMultiplier,
  calculateRoadMultiplier,
  cashoutMinesRound,
  cashoutRoadRound,
  createMinesRound,
  createRoadRound,
  generateMineIndices,
  normalizeCasinoBet,
  serializeMinesState,
  serializeRoadState,
  stepMinesRound,
  stepRoadRound,
} from './casinoEngine.ts';

test('normalizeCasinoBet enforces min and max credit wagers', () => {
  assert.equal(normalizeCasinoBet(5), null);
  assert.equal(normalizeCasinoBet(10), 10);
  assert.equal(normalizeCasinoBet(250.9), 250);
  assert.equal(normalizeCasinoBet(2_000_000), null);
});

test('Mines creates unique mines, hides them while playing, and pays out on cashout or full clear', () => {
  const mines = generateMineIndices(5, () => 0.3);
  assert.equal(mines.length, 5);
  assert.equal(new Set(mines).size, 5);
  assert.ok(mines.every((idx) => idx >= 0 && idx < MINES_GRID_SIZE));

  let round = createMinesRound({
    roundId: 'm1',
    playerId: 'web:tester',
    bet: 100,
    mineCount: 5,
    rng: () => 0.01,
  });

  // Public state hides mine indices while playing
  assert.equal(serializeMinesState(round).mineIndices, null);

  // Pick a safe cell guaranteed not to be in round.mineIndices
  const safeCells = Array.from({ length: MINES_GRID_SIZE }, (_, i) => i).filter(
    (i) => !round.mineIndices.includes(i)
  );
  assert.equal(safeCells.length, 20);

  const stepRes = stepMinesRound(round, safeCells[0]);
  assert.equal(stepRes.ok, true);
  if (!stepRes.ok) return;
  assert.equal(stepRes.hitMine, false);
  round = stepRes.round;
  assert.equal(round.status, 'playing');
  assert.equal(round.multiplier, calculateMinesMultiplier(5, 1));
  assert.ok(round.multiplier > 1.15);

  const cashRes = cashoutMinesRound(round);
  assert.equal(cashRes.ok, true);
  if (!cashRes.ok) return;
  assert.equal(cashRes.round.status, 'cashed_out');
  assert.equal(cashRes.round.payout, Math.floor(100 * round.multiplier));
  assert.deepEqual(serializeMinesState(cashRes.round).mineIndices, round.mineIndices);
});

test('Mines busts when hitting a mine and prevents further moves', () => {
  const round = createMinesRound({
    roundId: 'm2',
    playerId: 'web:tester',
    bet: 200,
    mineCount: 3,
    rng: () => 0.25,
  });

  const mineIdx = round.mineIndices[0];
  const res = stepMinesRound(round, mineIdx);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.hitMine, true);
  assert.equal(res.round.status, 'busted');
  assert.equal(res.round.payout, 0);
  assert.equal(res.round.hitMineIndex, mineIdx);

  const afterBust = stepMinesRound(res.round, (mineIdx + 1) % MINES_GRID_SIZE);
  assert.equal(afterBust.ok, false);
});

test('Road Crossing advances step-by-step, scales multipliers, and cashes out safely', () => {
  // Deterministic rng >= 0.45 -> all lanes safe on medium (crashProb = 0.3)
  let round = createRoadRound({
    roundId: 'r1',
    playerId: 'web:tester',
    bet: 150,
    difficulty: 'medium',
    rng: () => 0.8,
  });

  assert.equal(serializeRoadState(round).trapLanes, null);

  for (let lane = 1; lane <= 3; lane += 1) {
    const res = stepRoadRound(round);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.crashed, false);
    assert.equal(res.steppedLane, lane);
    round = res.round;
    assert.equal(round.multiplier, calculateRoadMultiplier('medium', lane));
  }

  const cashRes = cashoutRoadRound(round);
  assert.equal(cashRes.ok, true);
  if (!cashRes.ok) return;
  assert.equal(cashRes.round.status, 'cashed_out');
  assert.equal(cashRes.round.payout, Math.floor(150 * round.multiplier));
  assert.equal(serializeRoadState(cashRes.round).trapLanes?.length, ROAD_TOTAL_LANES);
});

test('Road Crossing busts on trap lane and auto-wins upon crossing all 8 lanes', () => {
  // Always crash on lane 1 (rng = 0 < crashProb)
  const bustStart = createRoadRound({
    roundId: 'r2',
    playerId: 'web:tester',
    bet: 100,
    difficulty: 'hard',
    rng: () => 0,
  });
  const bustStep = stepRoadRound(bustStart);
  assert.equal(bustStep.ok, true);
  if (!bustStep.ok) return;
  assert.equal(bustStep.crashed, true);
  assert.equal(bustStep.round.status, 'busted');
  assert.equal(bustStep.round.payout, 0);

  // Clear all 8 lanes
  let winRound = createRoadRound({
    roundId: 'r3',
    playerId: 'web:tester',
    bet: 100,
    difficulty: 'easy',
    rng: () => 0.99,
  });
  for (let i = 0; i < ROAD_TOTAL_LANES; i += 1) {
    const step = stepRoadRound(winRound);
    assert.equal(step.ok, true);
    if (!step.ok) return;
    winRound = step.round;
  }
  assert.equal(winRound.status, 'won');
  assert.equal(winRound.currentLane, ROAD_TOTAL_LANES);
  assert.equal(winRound.payout, Math.floor(100 * calculateRoadMultiplier('easy', ROAD_TOTAL_LANES)));
});
