import assert from 'node:assert/strict';
import test from 'node:test';
import { STARTER_CARDS } from '../catalog/starterCards.ts';
import type { CardDefinition } from '../types/gacha.ts';
import {
  getPackBattleEntryCost,
  normalizePackBattleMaxPlayers,
  normalizePackBattleOpenCount,
  resolvePackBattleMatch,
  type PackBattlePlayer,
} from './packBattleEngine.ts';

const PLAYERS_2: PackBattlePlayer[] = [
  { playerId: 'tg:1', displayName: '@alice', tgId: '1', entryPaid: 300, joinedAt: 1000 },
  { playerId: 'tg:2', displayName: '@bob', tgId: '2', entryPaid: 300, joinedAt: 1001 },
];

const PLAYERS_3: PackBattlePlayer[] = [
  ...PLAYERS_2,
  { playerId: 'web:3', displayName: 'Charlie', tgId: null, entryPaid: 300, joinedAt: 1002 },
];

test('packBattleEngine normalizes options and entry costs cleanly', () => {
  assert.equal(normalizePackBattleOpenCount(5), 5);
  assert.equal(normalizePackBattleOpenCount(25), 25);
  assert.equal(normalizePackBattleOpenCount(999), 3);
  assert.equal(normalizePackBattleMaxPlayers(4), 4);
  assert.equal(normalizePackBattleMaxPlayers(1), 2);
  assert.equal(getPackBattleEntryCost(3), 300);
  assert.equal(getPackBattleEntryCost(25), 2500);
});

test('resolvePackBattleMatch awards all drops to player with higher total stars', () => {
  const oneStar = STARTER_CARDS.find((c) => c.stars === 1)!;
  const fourStar = STARTER_CARDS.find((c) => c.stars === 4)!;
  const pool: CardDefinition[] = [oneStar, fourStar];

  // Pick oneStar for player 1 (roll=0) and fourStar for player 2 (roll=0.999)
  const rolls = [0.0, 0.999];
  let idx = 0;
  const res = resolvePackBattleMatch({
    players: PLAYERS_2,
    openCount: 1,
    allCards: pool,
    limitedMinted: {},
    rng: () => rolls[idx++] ?? 0.5,
  });

  assert.equal(res.winReason, 'best_cards');
  assert.equal(res.wheel, null);
  assert.equal(res.winnerId, 'tg:2');
  assert.equal(res.allDrops.length, 2);
  assert.equal(res.results[0].totalStars, 1);
  assert.equal(res.results[1].totalStars, 4);
});

test('resolvePackBattleMatch spins Fortune Wheel when all players pull equal stars', () => {
  const oneStarA = STARTER_CARDS.find((c) => c.stars === 1)!;
  const pool: CardDefinition[] = [oneStarA];

  // 3 players all pull 1★ -> tied -> wheel picks index 1 (@bob)
  const rolls = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.4, 0.5, 0.2];
  let idx = 0;
  const res = resolvePackBattleMatch({
    players: PLAYERS_3,
    openCount: 2,
    allCards: pool,
    limitedMinted: {},
    rng: () => rolls[idx++] ?? 0.4,
  });

  assert.equal(res.winReason, 'wheel');
  assert.ok(res.wheel);
  assert.deepEqual(res.wheel.candidateIds, ['tg:1', 'tg:2', 'web:3']);
  assert.equal(res.wheel.winnerIndex, 1);
  assert.equal(res.wheel.winnerId, 'tg:2');
  assert.equal(res.winnerId, 'tg:2');
  assert.equal(res.allDrops.length, 6);
  assert.ok(res.wheel.stopAngleDeg >= 5 * 360);

  // Hidden shop-only cards (e.g. TeleCrystal / Епик) must NEVER drop in Case Battle
  const fullPoolBattle = resolvePackBattleMatch({
    players: PLAYERS_2,
    openCount: 10,
    allCards: STARTER_CARDS,
    limitedMinted: {},
    rng: () => 0.999999,
  });
  assert.ok(
    fullPoolBattle.allDrops.every(
      (d) =>
        d.cardId !== 'starter-telecrystal' &&
        d.cardId !== 'starter-epik-ss' &&
        d.cardId !== 'starter-eta-ti-no-pizdec' &&
        d.cardId !== 'starter-kamen-nft'
    )
  );

  const nftCard = STARTER_CARDS.find((c) => c.id === 'starter-bogatyy-bak-nft')!;
  const nftBattle = resolvePackBattleMatch({
    players: PLAYERS_2,
    openCount: 1,
    allCards: [nftCard],
    limitedMinted: { [nftCard.id]: 4 },
    rng: () => 0.3,
  });
  assert.equal(nftBattle.allDrops[0].serialNumber, 5);
  assert.equal(nftBattle.allDrops[1].serialNumber, 6);
  assert.equal(nftBattle.updatedLimitedMinted[nftCard.id], 6);
});
