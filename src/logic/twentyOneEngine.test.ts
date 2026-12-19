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

test('all 39 starter cards map to valid 21 point values between 2 and 11', () => {
  assert.equal(STARTER_CARDS.length, 39);
  for (const card of STARTER_CARDS) {
    const info = getCardTwentyOneInfo(card);
    assert.ok(info.baseValue >= 2 && info.baseValue <= 11, `${card.name} value out of range: ${info.baseValue}`);
    if (card.stars === 5) {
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

test('runBotTurn respects difficulty stand threshold and smart catch-up rules', () => {
  const map = new Map(STARTER_CARDS.map((c) => [c.id, c]));
  map.set(lowCard.id, lowCard);
  const deck = [tenCard.id, tenCard.id, lowCard.id, lowCard.id];
  const botHand = [lowCard.id, tenCard.id]; // 12
  const res = runBotTurn({
    botHandIds: botHand,
    deckCardIds: deck,
    cardMap: map,
    allCards: STARTER_CARDS,
    difficulty: 'normal',
  });
  assert.ok(res.drawsCount >= 1);
  const finalScore = scoreTwentyOneHand(botHand.map((id) => map.get(id)!));
  assert.ok(finalScore.total >= 17 || finalScore.isBust);

  // Hard bot hits when standing at 18 behind a player at 19 (otherwise guaranteed loss)
  const hardHand = [lowCard.id, lowCard.id, lowCard.id, lowCard.id, tenCard.id]; // 18
  const hardDeck = [lowCard.id];
  const hardRes = runBotTurn({
    botHandIds: hardHand,
    deckCardIds: hardDeck,
    cardMap: map,
    allCards: STARTER_CARDS,
    difficulty: 'hard',
    playerTotal: 19,
  });
  assert.equal(hardRes.drawsCount, 1);

  // Soft 17 (Ace + 6) hits on normal
  const sixCard = STARTER_CARDS.find((c) => c.stars === 3 && c.damage + c.defense === 5)!;
  const softHand = [aceCard.id, sixCard.id]; // 11 + 6 = soft 17
  const softDeck = [lowCard.id];
  const softRes = runBotTurn({
    botHandIds: softHand,
    deckCardIds: softDeck,
    cardMap: map,
    allCards: STARTER_CARDS,
    difficulty: 'normal',
  });
  assert.equal(softRes.drawsCount, 1);
});

test('calculateRatingDelta and applyMatchResultToProfile reward streaks and 21 bonuses', () => {
  const winNormal = calculateRatingDelta({
    outcome: 'win',
    difficulty: 'normal',
    playerTotal: 19,
    currentStreak: 0,
  });
  assert.equal(winNormal, 25);

  const winStreak21 = calculateRatingDelta({
    outcome: 'blackjack',
    difficulty: 'hard',
    playerTotal: 21,
    currentStreak: 2,
  });
  assert.equal(winStreak21, 40);

  const drawDelta = calculateRatingDelta({
    outcome: 'draw',
    difficulty: 'hard',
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
