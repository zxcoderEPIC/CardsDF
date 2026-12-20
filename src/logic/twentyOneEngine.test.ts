import assert from 'node:assert/strict';
import test from 'node:test';
import { STARTER_CARDS } from '../catalog/starterCards.ts';
import type { CardDefinition } from '../types/gacha.ts';
import {
  INITIAL_RATING,
  applyMatchResultToProfile,
  buildShuffledDeckIds,
  calculateRatingDelta,
  getCardTwentyOneInfo,
  getRatingRankInfo,
  resolveTwentyOneOutcome,
  runBotTurn,
  scoreTwentyOneHand,
} from './twentyOneEngine.ts';

const aceCard = STARTER_CARDS.find((c) => c.stars === 5)!;
const tenCard = STARTER_CARDS.find((c) => c.stars === 4 && c.damage + c.defense >= 8)!;
const lowCard: CardDefinition = {
  id: 'test-low',
  name: 'Low',
  stars: 1,
  damage: 1,
  defense: 0,
  cardClass: 'обычные',
  collection: 'тест',
  imageUrl: '',
  frameMode: 'raw-card',
  createdAt: 1,
};

test('all 55 starter cards map to valid 21 point values between 2 and 11', () => {
  assert.equal(STARTER_CARDS.length, 55);
  for (const card of STARTER_CARDS) {
    const info = getCardTwentyOneInfo(card);
    assert.ok(info.baseValue >= 2 && info.baseValue <= 11, `${card.name} value out of range: ${info.baseValue}`);
    if (card.stars >= 5) {
      assert.equal(info.isAce, true);
      assert.equal(info.baseValue, 11);
      assert.equal(info.label, '11/1');
    } else {
      assert.equal(info.isAce, false);
    }
  }
});

test('scoreTwentyOneHand softens 5-star Aces from 11 to 1 to prevent busting', () => {
  const bj = scoreTwentyOneHand([aceCard, tenCard]);
  assert.equal(bj.total, 21);
  assert.equal(bj.isBlackjack, true);
  assert.equal(bj.isBust, false);

  const softened = scoreTwentyOneHand([aceCard, tenCard, lowCard]);
  assert.equal(softened.total, 13);
  assert.equal(softened.isBust, false);
  assert.equal(softened.softAcesRemaining, 0);

  const twoAces = scoreTwentyOneHand([aceCard, aceCard]);
  assert.equal(twoAces.total, 12);
  assert.equal(twoAces.softAcesRemaining, 1);
  assert.equal(twoAces.isBust, false);
});

test('resolveTwentyOneOutcome handles bust, natural 21, win, loss, and draw', () => {
  assert.equal(resolveTwentyOneOutcome([tenCard, tenCard, lowCard], [lowCard, lowCard]), 'loss');
  assert.equal(resolveTwentyOneOutcome([aceCard, tenCard], [tenCard, tenCard]), 'blackjack');
  assert.equal(resolveTwentyOneOutcome([aceCard, tenCard], [aceCard, tenCard]), 'draw');
  assert.equal(resolveTwentyOneOutcome([tenCard, tenCard], [tenCard, lowCard]), 'win');
  assert.equal(resolveTwentyOneOutcome([tenCard, lowCard], [tenCard, tenCard, lowCard]), 'win');
});

test('runBotTurn plays blindly with randomized chances regardless of player hand or deck', () => {
  const map = new Map(STARTER_CARDS.map((c) => [c.id, c]));
  map.set(lowCard.id, lowCard);

  // Low hand (12) always hits; with rng=0.5 it stands once reaching 17+
  const deck = [tenCard.id, tenCard.id, lowCard.id, lowCard.id];
  const botHand = [lowCard.id, tenCard.id]; // 12
  const res = runBotTurn({
    botHandIds: botHand,
    deckCardIds: deck,
    cardMap: map,
    allCards: STARTER_CARDS,
    rng: () => 0.5,
  });
  assert.ok(res.drawsCount >= 1);
  const finalScore = scoreTwentyOneHand(botHand.map((id) => map.get(id)!));
  assert.ok(finalScore.total >= 17 || finalScore.isBust);

  // Borderline 15 hand: hits on moderate roll (0.5 < 0.85) -> reaches 17 and stands (0.5 >= 0.2)
  const sixCard = STARTER_CARDS.find((c) => c.stars === 3 && c.damage + c.defense === 5)!; // 6
  const nineCard = STARTER_CARDS.find((c) => c.stars === 4 && c.damage + c.defense === 7)!; // 9
  const hand15Hit = [sixCard.id, nineCard.id]; // 15
  const hitRes = runBotTurn({
    botHandIds: hand15Hit,
    deckCardIds: [lowCard.id],
    cardMap: map,
    allCards: STARTER_CARDS,
    rng: () => 0.5,
  });
  assert.equal(hitRes.drawsCount, 1);

  const hand15Stand = [sixCard.id, nineCard.id]; // 15
  const standRes = runBotTurn({
    botHandIds: hand15Stand,
    deckCardIds: [lowCard.id],
    cardMap: map,
    allCards: STARTER_CARDS,
    rng: () => 0.95,
  });
  assert.equal(standRes.drawsCount, 0);

  // Soft 17 (Ace + 6) hits on moderate random roll (0.5 < 0.65)
  const softHand = [aceCard.id, sixCard.id]; // 11 + 6 = soft 17
  const softRes = runBotTurn({
    botHandIds: softHand,
    deckCardIds: [lowCard.id],
    cardMap: map,
    allCards: STARTER_CARDS,
    rng: () => 0.5,
  });
  assert.equal(softRes.drawsCount, 1);
});

test('calculateRatingDelta and applyMatchResultToProfile reward streaks and 21 bonuses', () => {
  const winNormal = calculateRatingDelta({
    outcome: 'win',
    playerTotal: 19,
    currentStreak: 0,
  });
  assert.equal(winNormal, 25);

  const winStreak21 = calculateRatingDelta({
    outcome: 'blackjack',
    playerTotal: 21,
    currentStreak: 2,
  });
  assert.equal(winStreak21, 35);

  const drawDelta = calculateRatingDelta({
    outcome: 'draw',
    playerTotal: 20,
    currentStreak: 5,
  });
  assert.equal(drawDelta, 0);

  const baseProfile = {
    playerId: 'tg:1',
    displayName: 'Test',
    rating: INITIAL_RATING,
    wins: 0,
    losses: 0,
    draws: 0,
    streak: 0,
    bestStreak: 0,
    updatedAt: 0,
  };
  const afterWin = applyMatchResultToProfile(baseProfile, 'win', 25, 100);
  assert.equal(afterWin.rating, 1025);
  assert.equal(afterWin.wins, 1);
  assert.equal(afterWin.streak, 1);

  const afterLoss = applyMatchResultToProfile(afterWin, 'loss', -15, 200);
  assert.equal(afterLoss.rating, 1010);
  assert.equal(afterLoss.losses, 1);
  assert.equal(afterLoss.streak, 0);
  assert.equal(afterLoss.bestStreak, 1);

  assert.equal(getRatingRankInfo(1000).name, 'Бронза');
  assert.equal(getRatingRankInfo(1750).name, 'Легенда');

  const shuffled = buildShuffledDeckIds(STARTER_CARDS);
  assert.equal(shuffled.length, STARTER_CARDS.length);
});
