import assert from 'node:assert/strict';
import test from 'node:test';
import { STARTER_CARDS } from '../catalog/starterCards.ts';
import { exchangeDuplicates, questBoard, streakMultiplier, visitProgression } from './progressionEngine.ts';
import { createNewBotUser } from './telegramBotEngine.ts';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 20, 12);
const makeUser = () => createNewBotUser({ telegramId: '123' }, NOW);

test('quest goals reflect balance at check-in and stay fixed for that day', () => {
  const casual = { ...makeUser(), credits: 1000 };
  const wealthy = { ...makeUser(), credits: 5000 };
  const small = visitProgression(casual, STARTER_CARDS, NOW);
  const large = visitProgression(wealthy, STARTER_CARDS, NOW);
  assert.ok(small.targets.pull <= 10);
  assert.ok(large.targets.pull <= 50);
  assert.ok(large.targets.pull > small.targets.pull);
  assert.ok(large.baseRewards.pull > small.baseRewards.pull);

  casual.credits = 200;
  assert.equal(visitProgression(casual, STARTER_CARDS, NOW + 1000), small);
  assert.equal(questBoard(small).quests.find((quest) => quest.id === 'visit')?.progress, 1);
});

test('UTC check-in counts once per day and a missed day resets the streak', () => {
  const user = makeUser();
  for (let day = 0; day < 14; day++) {
    const now = NOW + day * DAY;
    assert.equal(visitProgression(user, STARTER_CARDS, now).streak, day + 1);
    assert.equal(visitProgression(user, STARTER_CARDS, now + 1000).streak, day + 1);
  }
  assert.equal(streakMultiplier(4), 1);
  assert.equal(streakMultiplier(5), 1.2);
  assert.equal(questBoard(user.dailyProgression!).multiplier, 1.5);
  assert.equal(visitProgression(user, STARTER_CARDS, NOW + 15 * DAY).streak, 1);
});

test('exchange preserves first copies and rejects owned, listed, and repeated rewards', () => {
  const user = makeUser();
  const [one, another] = STARTER_CARDS.filter((card) => card.stars === 1);
  const [target, alternative] = STARTER_CARDS.filter((card) => card.stars === 2);
  user.ownedCounts = { [one.id]: 30, [another.id]: 32 };
  assert.equal(exchangeDuplicates(user, STARTER_CARDS, new Set([target.id]), target.id, NOW, 0), null);
  assert.equal(exchangeDuplicates({ ...user, ownedCounts: { ...user.ownedCounts, [target.id]: 1 } }, STARTER_CARDS, new Set(), target.id, NOW, 0), null);
  const changed = exchangeDuplicates(user, STARTER_CARDS, new Set(), target.id, NOW, 0);
  assert.ok(changed);
  assert.deepEqual(changed.ownedCounts, { [one.id]: 1, [another.id]: 1, [target.id]: 1 });
  assert.equal(changed.credits, user.credits);
  assert.equal(user.ownedCounts[one.id], 30);
  changed.ownedCounts[one.id] += 60;
  assert.equal(exchangeDuplicates(changed, STARTER_CARDS, new Set(), alternative.id, NOW, 0), null);
  assert.ok(exchangeDuplicates(changed, STARTER_CARDS, new Set(), alternative.id, NOW + DAY, 0));
});

test('an uncapped NFT cannot be minted or consumed by a duplicate exchange', () => {
  const nft = STARTER_CARDS.find((card) => card.isNft && card.stars === 4)!;
  const donor = STARTER_CARDS.find((card) => card.stars === 3)!;
  const user = makeUser();
  user.ownedCounts = { [donor.id]: 26 };
  const withoutEscrow = new Set<string>();
  assert.equal(exchangeDuplicates(user, STARTER_CARDS, withoutEscrow, nft.id, NOW, 0), null);
  const target = STARTER_CARDS.find((card) => card.stars === 4 && !card.isNft)!;
  assert.ok(exchangeDuplicates(user, STARTER_CARDS, withoutEscrow, target.id, NOW, 0));
});
