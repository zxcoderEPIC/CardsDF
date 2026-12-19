import assert from 'node:assert/strict';
import test from 'node:test';
import { STARTER_CARDS } from '../catalog/starterCards.ts';
import type { PromoCodeRecord } from '../types/gacha.ts';
import {
  checkPromoEligibility,
  formatPromoReward,
  normalizePromoCode,
  validateNewPromoInput,
} from './promoEngine.ts';
import { processBotTextMessage } from './telegramBotEngine.ts';

test('normalizePromoCode trims, strips spaces, and uppercases', () => {
  assert.equal(normalizePromoCode('  bonus 500 '), 'BONUS500');
  assert.equal(normalizePromoCode('df-abc_1'), 'DF-ABC_1');
});

test('validateNewPromoInput validates credits, stars, cards, expiry, and maxUses', () => {
  const now = 1_700_000_000_000;
  const okCredits = validateNewPromoInput({
    code: 'gift1000',
    rewardType: 'credits',
    creditsAmount: 1000,
    allCards: STARTER_CARDS,
    maxUses: 5,
    expiresAt: now + 60_000,
    now,
  });
  assert.equal(okCredits.valid, true);
  assert.equal(okCredits.normalizedCode, 'GIFT1000');
  assert.equal(okCredits.creditsAmount, 1000);
  assert.equal(okCredits.maxUses, 5);

  const badCode = validateNewPromoInput({
    code: 'абв!',
    rewardType: 'credits',
    creditsAmount: 100,
    allCards: STARTER_CARDS,
    now,
  });
  assert.equal(badCode.valid, false);

  const pastExpiry = validateNewPromoInput({
    code: 'OLD1',
    rewardType: 'stars',
    starsAmount: 5,
    allCards: STARTER_CARDS,
    expiresAt: now - 1000,
    now,
  });
  assert.equal(pastExpiry.valid, false);

  const cardPromo = validateNewPromoInput({
    code: 'CARD5',
    rewardType: 'card',
    cardId: 'starter-zolotye-nogi-o5',
    allCards: STARTER_CARDS,
    now,
  });
  assert.equal(cardPromo.valid, true);
  assert.equal(cardPromo.card?.id, 'starter-zolotye-nogi-o5');
});

test('checkPromoEligibility blocks expired, exhausted, and duplicate uses', () => {
  const now = 1_700_000_000_000;
  const basePromo: PromoCodeRecord = {
    id: 'pr-1',
    code: 'TEST100',
    rewardType: 'credits',
    creditsAmount: 100,
    maxUses: 2,
    usedBy: ['tg:1'],
    expiresAt: now + 10_000,
    createdAt: now - 10_000,
    createdBy: 'admin',
  };

  assert.equal(checkPromoEligibility(undefined, 'tg:2', now).ok, false);
  assert.equal(checkPromoEligibility(basePromo, 'tg:1', now).ok, false);
  assert.equal(checkPromoEligibility(basePromo, 'tg:2', now).ok, true);
  assert.equal(checkPromoEligibility(basePromo, 'tg:2', now + 20_000).ok, false);
  assert.equal(
    checkPromoEligibility({ ...basePromo, usedBy: ['tg:1', 'tg:3'] }, 'tg:2', now).ok,
    false
  );
  assert.equal(formatPromoReward(basePromo).includes('100'), true);
});

test('bot /promo redeems credits, limited cards with serial, and secret unlock callback', () => {
  const now = 1_700_000_000_000;
  const promos: PromoCodeRecord[] = [
    {
      id: 'pr-cred',
      code: 'BONUS777',
      rewardType: 'credits',
      creditsAmount: 777,
      usedBy: [],
      expiresAt: now + 60_000,
      createdAt: now,
      createdBy: 'admin',
    },
    {
      id: 'pr-lim',
      code: 'LEGSFREE',
      rewardType: 'card',
      cardId: 'starter-zolotye-nogi-o5',
      cardName: 'золотые ноги о5',
      usedBy: [],
      expiresAt: null,
      createdAt: now,
      createdBy: 'admin',
    },
  ];

  const creditsReply = processBotTextMessage({
    identity: { telegramId: '101', firstName: 'Alex' },
    rawText: '/promo bonus777',
    allCards: STARTER_CARDS,
    promoCodes: promos,
    now,
  });
  assert.equal(creditsReply.user.credits, 600 + 777);
  assert.equal(creditsReply.updatedPromoCodes?.[0].usedBy.includes('tg:101'), true);

  const limitedReply = processBotTextMessage({
    existingUser: creditsReply.user,
    identity: { telegramId: '101', firstName: 'Alex' },
    rawText: '/promo LEGSFREE',
    allCards: STARTER_CARDS,
    limitedMinted: { 'starter-zolotye-nogi-o5': 2 },
    promoCodes: creditsReply.updatedPromoCodes,
    now,
  });
  assert.equal(limitedReply.user.ownedCounts['starter-zolotye-nogi-o5'], 1);
  assert.deepEqual(limitedReply.user.ownedSerials?.['starter-zolotye-nogi-o5'], [3]);
  assert.equal(limitedReply.updatedLimitedMinted?.['starter-zolotye-nogi-o5'], 3);
  assert.ok(limitedReply.photoCard);

  const dummySecret = 'dummy-test-unlock';
  const unlockReply = processBotTextMessage({
    existingUser: limitedReply.user,
    identity: { telegramId: '101', firstName: 'Alex' },
    rawText: `/promo ${dummySecret}`,
    allCards: STARTER_CARDS,
    promoCodes: limitedReply.updatedPromoCodes,
    checkSecretUnlock: (raw) => raw.trim().toLowerCase() === dummySecret,
    now,
  });
  assert.equal(unlockReply.user.isAdminUnlocked, true);
  assert.equal(unlockReply.text.includes(dummySecret), false);
});
