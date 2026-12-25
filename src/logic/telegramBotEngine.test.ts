import assert from 'node:assert/strict';
import test from 'node:test';
import { STARTER_CARDS } from '../catalog/starterCards.ts';
import {
  SHOP_ETA_TI_CARD_ID,
  SHOP_TELECRYSTAL_CARD_ID,
  buildBotCardInspection,
  getGroupWelcomeText,
  processBotShopPurchase,
  processBotTextMessage,
} from './telegramBotEngine.ts';

test('processBotTextMessage registers new user on /start with 600 credits', () => {
  const reply = processBotTextMessage({
    identity: { telegramId: '1001', username: 'testpilot', firstName: 'Тест' },
    rawText: '/start',
    allCards: STARTER_CARDS,
    now: 1_700_000_000_000,
  });

  assert.equal(reply.isNewStart, true);
  assert.equal(reply.user.telegramId, '1001');
  assert.equal(reply.user.username, 'testpilot');
  assert.equal(reply.user.credits, 600);
  assert.match(reply.text, /зарегистрирован/i);
});

test('processBotTextMessage does not claim or print farm on non-farm commands, only on /farm', () => {
  const startReply = processBotTextMessage({
    identity: { telegramId: '2002', username: 'farmer', firstName: 'Фармер' },
    rawText: 'старт',
    allCards: STARTER_CARDS,
    now: 1_700_000_000_000,
  });

  const pullReply = processBotTextMessage({
    existingUser: startReply.user,
    identity: { telegramId: '2002' },
    rawText: '/pull',
    allCards: STARTER_CARDS,
    now: 1_700_000_005_000,
    rng: () => 0.1,
  });

  assert.equal(pullReply.isNewStart, false);
  assert.equal(pullReply.user.totalPulls, 1);
  assert.equal(pullReply.user.credits, 450);
  assert.equal(pullReply.user.lastFarmClaimAt, 1_700_000_005_000);

  // 100 seconds later, checking /cards must NOT auto-claim or mention accumulated farm
  const cardsReply = processBotTextMessage({
    existingUser: pullReply.user,
    identity: { telegramId: '2002' },
    rawText: '🃏 Мои карты',
    allCards: STARTER_CARDS,
    now: 1_700_000_105_000,
  });

  assert.equal(cardsReply.user.credits, 450);
  assert.equal(cardsReply.user.lastFarmClaimAt, 1_700_000_005_000);
  assert.doesNotMatch(cardsReply.text, /Пассивный фарм принёс/i);
  assert.ok(cardsReply.inlineKeyboard && cardsReply.inlineKeyboard.length === 1);
  const firstBtn = cardsReply.inlineKeyboard[0][0];
  assert.ok(firstBtn.callback_data.startsWith('inspect:'));

  const inspectedId = firstBtn.callback_data.slice('inspect:'.length);
  const inspection = buildBotCardInspection(cardsReply.user, inspectedId, STARTER_CARDS);
  assert.equal(inspection.found, true);
  assert.match(inspection.caption, /Урон:/);
  assert.match(inspection.caption, /Защита:/);

  // Now /farm collects the accumulated passive credits cleanly (0.0855/s * 120s = 10.26 -> 10)
  const farmReply = processBotTextMessage({
    existingUser: cardsReply.user,
    identity: { telegramId: '2002' },
    rawText: '/farm',
    allCards: STARTER_CARDS,
    now: 1_700_000_125_000,
  });

  assert.equal(farmReply.user.credits, 460);
  assert.match(farmReply.text, /Собрано с карт: \+10 кр\./i);
});

test('processBotTextMessage supports /cards and one-time /bonus that removes keyboard button', () => {
  const startReply = processBotTextMessage({
    identity: { telegramId: '3003', firstName: 'Бонус' },
    rawText: '/start',
    allCards: STARTER_CARDS,
    now: 1_700_000_000_000,
  });
  assert.ok(startReply.keyboard.flat().includes('🎁 Бонус +500'));

  const bonusReply = processBotTextMessage({
    existingUser: startReply.user,
    identity: { telegramId: '3003' },
    rawText: '/bonus',
    allCards: STARTER_CARDS,
    now: 1_700_000_001_000,
  });
  assert.equal(bonusReply.user.credits, 1100);
  assert.equal(bonusReply.user.bonusClaimed, true);
  assert.ok(!bonusReply.keyboard.flat().includes('🎁 Бонус +500'));

  const secondBonusReply = processBotTextMessage({
    existingUser: bonusReply.user,
    identity: { telegramId: '3003' },
    rawText: '/bonus',
    allCards: STARTER_CARDS,
    now: 1_700_000_001_500,
  });
  assert.equal(secondBonusReply.user.credits, 1100);
  assert.match(secondBonusReply.text, /уже получен/i);

  const cardsReply = processBotTextMessage({
    existingUser: secondBonusReply.user,
    identity: { telegramId: '3003' },
    rawText: '/cards',
    allCards: STARTER_CARDS,
    now: 1_700_000_002_000,
  });
  assert.match(cardsReply.text, /пока нет открытых карт/i);
  assert.ok(!cardsReply.keyboard.flat().includes('🎁 Бонус +500'));
});

test('processBotTextMessage initializes starsCurrency to 0 and displays in status', () => {
  const reply = processBotTextMessage({
    identity: { telegramId: '4004', firstName: 'Звёздный' },
    rawText: '/start',
    allCards: STARTER_CARDS,
  });

  assert.equal(reply.user.starsCurrency, 0);
  assert.match(reply.text, /⭐ Звёзды: 0/);
});

test('processBotTextMessage never drops hidden shop-only Епик card even on pity', () => {
  const startReply = processBotTextMessage({
    identity: { telegramId: '5005', firstName: 'Пуллер' },
    rawText: '/start',
    allCards: STARTER_CARDS,
  });

  const pityUser = {
    ...startReply.user,
    credits: 5000,
    pityCounter: 59,
  };

  for (const roll of [0, 0.5, 0.999999]) {
    const pullReply = processBotTextMessage({
      existingUser: pityUser,
      identity: { telegramId: '5005' },
      rawText: '/pull5',
      allCards: STARTER_CARDS,
      rng: () => roll,
    });
    assert.equal(pullReply.user.ownedCounts['starter-epik-ss'] ?? 0, 0);
    assert.equal(pullReply.user.ownedCounts[SHOP_TELECRYSTAL_CARD_ID] ?? 0, 0);
    assert.equal(pullReply.user.ownedCounts[SHOP_ETA_TI_CARD_ID] ?? 0, 0);
  }
});

test('Telegram bot /shop shows only Епик and supports buying for 10 stars or 85,000 credits', () => {
  const startReply = processBotTextMessage({
    identity: { telegramId: '6006', firstName: 'Покупатель' },
    rawText: '/start',
    allCards: STARTER_CARDS,
  });
  assert.ok(startReply.keyboard.flat().includes('🛍 Магазин'));

  const shopReply = processBotTextMessage({
    existingUser: startReply.user,
    identity: { telegramId: '6006' },
    rawText: '🛍 Магазин',
    allCards: STARTER_CARDS,
  });
  assert.equal(shopReply.photoCard?.id, 'starter-epik-ss');
  assert.match(shopReply.text, /Епик/);
  assert.match(shopReply.text, /10 звёзд/);
  assert.match(shopReply.text, /69\s000 кр\./);
  assert.ok(shopReply.inlineKeyboard?.flat().some((b) => b.callback_data === 'shop_buy:stars'));
  assert.ok(shopReply.inlineKeyboard?.flat().some((b) => b.callback_data === 'shop_buy:credits'));

  // Insufficient funds
  const failStars = processBotShopPurchase({
    existingUser: shopReply.user,
    identity: { telegramId: '6006' },
    currency: 'stars',
    allCards: STARTER_CARDS,
  });
  assert.equal(failStars.ok, false);
  assert.equal(failStars.user.ownedCounts['starter-epik-ss'] ?? 0, 0);

  const failCredits = processBotShopPurchase({
    existingUser: { ...shopReply.user, credits: 68999 },
    identity: { telegramId: '6006' },
    currency: 'credits',
    allCards: STARTER_CARDS,
  });
  assert.equal(failCredits.ok, false);
  assert.equal(failCredits.user.ownedCounts['starter-epik-ss'] ?? 0, 0);

  // Success with 10 stars
  const richStars = { ...shopReply.user, starsCurrency: 12 };
  const buyStars = processBotShopPurchase({
    existingUser: richStars,
    identity: { telegramId: '6006' },
    currency: 'stars',
    allCards: STARTER_CARDS,
  });
  assert.equal(buyStars.ok, true);
  assert.equal(buyStars.user.starsCurrency, 2);
  assert.equal(buyStars.user.ownedCounts['starter-epik-ss'], 1);

  // Success with 69,000 credits
  const richCredits = { ...buyStars.user, credits: 70000 };
  const buyCredits = processBotShopPurchase({
    existingUser: richCredits,
    identity: { telegramId: '6006' },
    currency: 'credits',
    allCards: STARTER_CARDS,
  });
  assert.equal(buyCredits.ok, true);
  assert.equal(buyCredits.user.credits, 1000);
  assert.equal(buyCredits.user.ownedCounts['starter-epik-ss'], 2);

  // Shop also offers TeleCrystal (49 stars or 140,000 credits)
  assert.match(shopReply.text, /TeleCrystal/);
  assert.match(shopReply.text, /49 звёзд/);
  assert.match(shopReply.text, /140\s000 кр\./);
  assert.ok(
    shopReply.inlineKeyboard?.flat().some((b) => b.callback_data === 'shop_buy:starter-telecrystal:stars')
  );
  assert.ok(
    shopReply.inlineKeyboard?.flat().some((b) => b.callback_data === 'shop_buy:starter-telecrystal:credits')
  );

  const failTele = processBotShopPurchase({
    existingUser: { ...shopReply.user, credits: 139999, starsCurrency: 48 },
    identity: { telegramId: '6006' },
    currency: 'credits',
    cardId: SHOP_TELECRYSTAL_CARD_ID,
    allCards: STARTER_CARDS,
  });
  assert.equal(failTele.ok, false);

  const buyTeleStars = processBotShopPurchase({
    existingUser: { ...shopReply.user, starsCurrency: 54 },
    identity: { telegramId: '6006' },
    currency: 'stars',
    cardId: SHOP_TELECRYSTAL_CARD_ID,
    allCards: STARTER_CARDS,
  });
  assert.equal(buyTeleStars.ok, true);
  assert.equal(buyTeleStars.user.starsCurrency, 5);
  assert.equal(buyTeleStars.user.ownedCounts[SHOP_TELECRYSTAL_CARD_ID], 1);

  const buyTeleCredits = processBotShopPurchase({
    existingUser: { ...buyTeleStars.user, credits: 145000 },
    identity: { telegramId: '6006' },
    currency: 'credits',
    cardId: SHOP_TELECRYSTAL_CARD_ID,
    allCards: STARTER_CARDS,
  });
  assert.equal(buyTeleCredits.ok, true);
  assert.equal(buyTeleCredits.user.credits, 5000);
  assert.equal(buyTeleCredits.user.ownedCounts[SHOP_TELECRYSTAL_CARD_ID], 2);

  // Shop also offers Ета ти но пиздец (70 stars or 210,000 credits)
  assert.match(shopReply.text, /Ета ти но пиздец/);
  assert.match(shopReply.text, /70 звёзд/);
  assert.match(shopReply.text, /210\s000 кр\./);
  assert.ok(
    shopReply.inlineKeyboard?.flat().some(
      (b) => b.callback_data === 'shop_buy:starter-eta-ti-no-pizdec:stars'
    )
  );
  assert.ok(
    shopReply.inlineKeyboard?.flat().some(
      (b) => b.callback_data === 'shop_buy:starter-eta-ti-no-pizdec:credits'
    )
  );

  const failEtaTi = processBotShopPurchase({
    existingUser: { ...shopReply.user, credits: 209999, starsCurrency: 69 },
    identity: { telegramId: '6006' },
    currency: 'credits',
    cardId: SHOP_ETA_TI_CARD_ID,
    allCards: STARTER_CARDS,
  });
  assert.equal(failEtaTi.ok, false);

  const buyEtaTiStars = processBotShopPurchase({
    existingUser: { ...shopReply.user, starsCurrency: 75 },
    identity: { telegramId: '6006' },
    currency: 'stars',
    cardId: SHOP_ETA_TI_CARD_ID,
    allCards: STARTER_CARDS,
  });
  assert.equal(buyEtaTiStars.ok, true);
  assert.equal(buyEtaTiStars.user.starsCurrency, 5);
  assert.equal(buyEtaTiStars.user.ownedCounts[SHOP_ETA_TI_CARD_ID], 1);

  const buyEtaTiCredits = processBotShopPurchase({
    existingUser: { ...buyEtaTiStars.user, credits: 215000 },
    identity: { telegramId: '6006' },
    currency: 'credits',
    cardId: SHOP_ETA_TI_CARD_ID,
    allCards: STARTER_CARDS,
  });
  assert.equal(buyEtaTiCredits.ok, true);
  assert.equal(buyEtaTiCredits.user.credits, 5000);
  assert.equal(buyEtaTiCredits.user.ownedCounts[SHOP_ETA_TI_CARD_ID], 2);
});

test('processDailyClaim enforces 24h cooldown and builds streak up to 500 credits', async () => {
  const { createNewBotUser, processDailyClaim, DAILY_COOLDOWN_MS } = await import(
    './telegramBotEngine.ts'
  );
  const t0 = 1_700_000_000_000;
  const u = createNewBotUser({ telegramId: '888', firstName: 'Дейли' }, t0);
  const c1 = processDailyClaim(u, t0);
  assert.equal(c1.ok, true);
  assert.equal(c1.reward, 300);
  assert.equal(c1.streak, 1);

  const tooSoon = processDailyClaim(c1.user, t0 + 3_600_000);
  assert.equal(tooSoon.ok, false);

  const c2 = processDailyClaim(c1.user, t0 + DAILY_COOLDOWN_MS + 1000);
  assert.equal(c2.ok, true);
  assert.equal(c2.reward, 350);
  assert.equal(c2.streak, 2);
});

test('Telegram bot supports /cardsdf with 3s cooldown, /balance, @bot suffixes, and group welcome', () => {
  const welcome = getGroupWelcomeText();
  assert.match(welcome, /\/cardsdf/);
  assert.match(welcome, /\/balance/);

  const t0 = 1_700_000_000_000;
  const firstPull = processBotTextMessage({
    identity: { telegramId: '7007', username: 'chatplayer', firstName: 'Чат' },
    rawText: '/cardsdf@CardsDF_bot',
    allCards: STARTER_CARDS,
    now: t0,
    rng: () => 0.1,
  });
  assert.equal(firstPull.user.totalPulls, 1);
  assert.equal(firstPull.user.credits, 450);
  assert.equal(firstPull.user.lastGroupPullAt, t0);
  assert.ok(firstPull.photoCard);
  assert.match(firstPull.text, /\/cardsdf/);

  // Cooldown blocks pull within 1.5 seconds without charging
  const tooFast = processBotTextMessage({
    existingUser: firstPull.user,
    identity: { telegramId: '7007' },
    rawText: '/cardsdf',
    allCards: STARTER_CARDS,
    now: t0 + 1000,
    rng: () => 0.1,
  });
  assert.equal(tooFast.user.totalPulls, 1);
  assert.equal(tooFast.user.credits, 450);
  assert.match(tooFast.text, /Подожди/);

  // Allowed after 1.5 seconds
  const secondPull = processBotTextMessage({
    existingUser: tooFast.user,
    identity: { telegramId: '7007' },
    rawText: '/cardsdf',
    allCards: STARTER_CARDS,
    now: t0 + 1500,
    rng: () => 0.1,
  });
  assert.equal(secondPull.user.totalPulls, 2);

  // /balance reports current shared profile values
  const bal = processBotTextMessage({
    existingUser: secondPull.user,
    identity: { telegramId: '7007' },
    rawText: '/balance@CardsDF_bot',
    allCards: STARTER_CARDS,
    now: t0 + 2000,
  });
  assert.match(bal.text, /Баланс игрока @chatplayer/);
  assert.match(bal.text, /Кредиты:/);
  assert.match(bal.text, /Звёзды:/);
  assert.match(bal.text, /Доход карт:/);
});

test('Telegram bot attaches photo on single /pull and prevents spamming /pull, /pull5, and /farm', () => {
  const t0 = 1_700_000_010_000;
  const start = processBotTextMessage({
    identity: { telegramId: '8008', firstName: 'Спамер' },
    rawText: '/start',
    allCards: STARTER_CARDS,
    now: t0,
  });
  const funded = { ...start.user, credits: 2000 };

  // Single /pull attaches photoCard
  const single = processBotTextMessage({
    existingUser: funded,
    identity: { telegramId: '8008' },
    rawText: '/pull',
    allCards: STARTER_CARDS,
    now: t0 + 1000,
    rng: () => 0.1,
  });
  assert.ok(single.photoCard);
  assert.equal(single.user.totalPulls, 1);

  // Trying /pull5 1s after /pull is blocked (1.5s cooldown)
  const spamMulti = processBotTextMessage({
    existingUser: single.user,
    identity: { telegramId: '8008' },
    rawText: '/pull5',
    allCards: STARTER_CARDS,
    now: t0 + 2000,
    rng: () => 0.1,
  });
  assert.equal(spamMulti.user.totalPulls, 1);
  assert.match(spamMulti.text, /Не спамь/);

  // Allowed after 1.5s from single pull; /pull5 does NOT attach single photoCard
  const multi = processBotTextMessage({
    existingUser: spamMulti.user,
    identity: { telegramId: '8008' },
    rawText: '/pull5',
    allCards: STARTER_CARDS,
    now: t0 + 2600,
    rng: () => 0.1,
  });
  assert.equal(multi.user.totalPulls, 6);
  assert.equal(multi.photoCard, undefined);

  // Trying /cardsdf 1.5s after /pull5 is still blocked (2s cooldown)
  const blockedAfterMulti = processBotTextMessage({
    existingUser: multi.user,
    identity: { telegramId: '8008' },
    rawText: '/cardsdf',
    allCards: STARTER_CARDS,
    now: t0 + 4100,
    rng: () => 0.1,
  });
  assert.equal(blockedAfterMulti.user.totalPulls, 6);
  assert.match(blockedAfterMulti.text, /Подожди/);

  // Allowed after 2s from /pull5
  const okAfterMulti = processBotTextMessage({
    existingUser: blockedAfterMulti.user,
    identity: { telegramId: '8008' },
    rawText: '/pull',
    allCards: STARTER_CARDS,
    now: t0 + 4700,
    rng: () => 0.1,
  });
  assert.equal(okAfterMulti.user.totalPulls, 7);
  assert.ok(okAfterMulti.photoCard);

  // Farm anti-spam cooldown (1.5s)
  const farm1 = processBotTextMessage({
    existingUser: okAfterMulti.user,
    identity: { telegramId: '8008' },
    rawText: '/farm',
    allCards: STARTER_CARDS,
    now: t0 + 6000,
  });
  assert.doesNotMatch(farm1.text, /Не спамь/);

  const farmSpam = processBotTextMessage({
    existingUser: farm1.user,
    identity: { telegramId: '8008' },
    rawText: '/farm',
    allCards: STARTER_CARDS,
    now: t0 + 7000,
  });
  assert.match(farmSpam.text, /Не спамь сбором фарма/);
});

test('Telegram bot /market and /sell enforce 4★+ rule and transfer limited card serial numbers', async () => {
  const { processBotMarketPurchase, processBotMarketCancel } = await import(
    './telegramBotEngine.ts'
  );
  const t0 = 1_700_000_100_000;

  const sellerStart = processBotTextMessage({
    identity: { telegramId: '9001', username: 'seller', firstName: 'Продавец' },
    rawText: '/start',
    allCards: STARTER_CARDS,
    now: t0,
  });
  const sellerWithCards = {
    ...sellerStart.user,
    credits: 1000,
    ownedCounts: {
      'starter-nogi-o5': 1, // 1-star (NOT allowed on market)
      'starter-zolotye-nogi-o5': 1, // 5-star limited
    },
    ownedSerials: {
      'starter-zolotye-nogi-o5': [3],
    },
  };

  // Trying to sell 1-star card is rejected
  const sellLow = processBotTextMessage({
    existingUser: sellerWithCards,
    identity: { telegramId: '9001' },
    rawText: '/sell ноги о5 500',
    allCards: STARTER_CARDS,
    marketListings: [],
    now: t0 + 1000,
  });
  assert.equal(sellLow.updatedListings, undefined);
  assert.match(sellLow.text, /от 4 звёзд/);

  // Selling limited 5-star card #3/10 succeeds and escrows card + serial
  const sellLimited = processBotTextMessage({
    existingUser: sellerWithCards,
    identity: { telegramId: '9001' },
    rawText: '/sell золотые ноги о5 25000 #3',
    allCards: STARTER_CARDS,
    marketListings: [],
    now: t0 + 2000,
  });
  assert.ok(sellLimited.updatedListings && sellLimited.updatedListings.length === 1);
  assert.equal(sellLimited.user.ownedCounts['starter-zolotye-nogi-o5'] ?? 0, 0);
  assert.equal(sellLimited.user.ownedSerials?.['starter-zolotye-nogi-o5'], undefined);
  const listing = sellLimited.updatedListings[0];
  assert.equal(listing.serialNumber, 3);
  assert.equal(listing.price, 25000);

  // /market displays active listing with #3/10
  const marketView = processBotTextMessage({
    existingUser: sellLimited.user,
    identity: { telegramId: '9001' },
    rawText: '/market',
    allCards: STARTER_CARDS,
    marketListings: sellLimited.updatedListings,
    now: t0 + 2500,
  });
  assert.match(marketView.text, /золотые ноги о5/);
  assert.match(marketView.text, /#3\/10/);
  assert.match(marketView.text, /25\s000/);

  // Buyer purchases listing — transfers card + exact serial #3 and pays seller
  const buyerStart = processBotTextMessage({
    identity: { telegramId: '9002', username: 'buyer', firstName: 'Покупатель' },
    rawText: '/start',
    allCards: STARTER_CARDS,
    now: t0 + 3000,
  });
  const richBuyer = { ...buyerStart.user, credits: 30000 };
  const buyTx = processBotMarketPurchase({
    buyer: richBuyer,
    seller: sellLimited.user,
    listing,
    allCards: STARTER_CARDS,
    now: t0 + 4000,
  });
  assert.equal(buyTx.ok, true);
  assert.equal(buyTx.buyer.credits, 5000);
  assert.equal(buyTx.buyer.ownedCounts['starter-zolotye-nogi-o5'], 1);
  assert.deepEqual(buyTx.buyer.ownedSerials?.['starter-zolotye-nogi-o5'], [3]);
  assert.equal(buyTx.seller?.credits, 26000);
  assert.equal(buyTx.listing.status, 'sold');

  // Cannot cancel already-sold listing
  const badCancel = processBotMarketCancel({
    requester: buyTx.seller!,
    listing: buyTx.listing,
  });
  assert.equal(badCancel.ok, false);
});

test('accrueBotUserIncome ignores invalid/zero/future timestamps and stays strictly deterministic', async () => {
  const { accrueBotUserIncome, MAX_OFFLINE_FARM_SECONDS } = await import(
    './telegramBotEngine.ts'
  );
  const t0 = 1_700_000_500_000;
  const start = processBotTextMessage({
    identity: { telegramId: '9501', firstName: 'Ферма' },
    rawText: '/start',
    allCards: STARTER_CARDS,
    now: t0,
  });
  const cardOwner = {
    ...start.user,
    credits: 100,
    ownedCounts: { 'starter-nogi-o5': 1 }, // 0.09/s
  };

  // Zero / NaN / future lastFarmClaimAt must NEVER grant a windfall
  for (const badTs of [0, Number.NaN, -100, t0 + 999_999]) {
    const res = accrueBotUserIncome({ ...cardOwner, lastFarmClaimAt: badTs }, STARTER_CARDS, t0);
    assert.equal(res.farmedCredits, 0);
    assert.equal(res.updatedUser.credits, 100);
    assert.equal(res.updatedUser.lastFarmClaimAt, t0);
  }

  // Long elapsed time (5h) is capped strictly at MAX_OFFLINE_FARM_SECONDS (1h = 3600s -> 307)
  const capped = accrueBotUserIncome(
    { ...cardOwner, lastFarmClaimAt: t0 - 5 * 60 * 60 * 1000 },
    STARTER_CARDS,
    t0
  );
  assert.equal(capped.farmedCredits, Math.floor(0.0855 * MAX_OFFLINE_FARM_SECONDS + 1e-9));
  assert.equal(capped.updatedUser.credits, 100 + capped.farmedCredits);
  assert.equal(capped.updatedUser.lastFarmClaimAt, t0);

  // Immediately claiming again yields 0
  const repeat = accrueBotUserIncome(capped.updatedUser, STARTER_CARDS, t0 + 1000);
  assert.equal(repeat.farmedCredits, 0);
  assert.equal(repeat.updatedUser.credits, capped.updatedUser.credits);
});

test('pull5 blocks rapid duplicate trigger even when nextPullAllowedAt is missing and /promo anchors farm', () => {
  const t0 = 1_700_000_600_000;
  const start = processBotTextMessage({
    identity: { telegramId: '9502', firstName: 'Дабл' },
    rawText: '/start',
    allCards: STARTER_CARDS,
    now: t0,
  });
  const legacyPulled = {
    ...start.user,
    credits: 2000,
    lastPullAt: t0,
    lastGroupPullAt: undefined,
    nextPullAllowedAt: undefined,
  };

  const blocked = processBotTextMessage({
    existingUser: legacyPulled,
    identity: { telegramId: '9502' },
    rawText: '/pull5',
    allCards: STARTER_CARDS,
    now: t0 + 500,
    rng: () => 0.1,
  });
  assert.equal(blocked.user.credits, 2000);
  assert.equal(blocked.user.totalPulls, 0);
  assert.match(blocked.text, /Не спамь/);

  // Promo card grant when user has 0 income anchors lastFarmClaimAt to now
  const promoReply = processBotTextMessage({
    existingUser: { ...start.user, lastFarmClaimAt: t0 - 3_600_000 },
    identity: { telegramId: '9502' },
    rawText: '/promo FREECARD',
    allCards: STARTER_CARDS,
    promoCodes: [
      {
        id: 'p1',
        code: 'FREECARD',
        rewardType: 'card',
        cardId: 'starter-simpson',
        cardName: 'Симпсон',
        maxUses: 10,
        usedBy: [],
        expiresAt: t0 + 86_400_000,
        createdAt: t0,
        createdBy: 'admin',
      },
    ],
    now: t0 + 10_000,
  });
  assert.equal(promoReply.user.ownedCounts['starter-simpson'], 1);
  assert.equal(promoReply.user.lastFarmClaimAt, t0 + 10_000);
});

test('checkpointBotUserIncome prevents retroactive farm inflation and resetEpoch clears stale income', async () => {
  const { accrueBotUserIncome, checkpointBotUserIncome, createNewBotUser } = await import(
    './telegramBotEngine.ts'
  );
  const oneStarCard = STARTER_CARDS.find((c) => c.stars === 1)!;
  const fiveStarCard = STARTER_CARDS.find((c) => c.stars === 5)!;
  const t0 = 1_700_000_000_000;

  const user = {
    ...createNewBotUser({ telegramId: '777', firstName: 'Тест' }, t0, 100),
    ownedCounts: { [oneStarCard.id]: 1 },
    lastFarmClaimAt: t0,
  };
  // After 100s at 0.0855/s -> 8 credits earned
  const cp = checkpointBotUserIncome(user, STARTER_CARDS, t0 + 100_000, 100);
  assert.equal(cp.pendingFarmCredits, 8);
  assert.equal(cp.lastFarmClaimAt, t0 + 100_000);

  // Immediately gets a 5★ card (+0.855/s). Claiming right away MUST yield only 8, NOT 93!
  const withLegend = { ...cp, ownedCounts: { ...cp.ownedCounts, [fiveStarCard.id]: 1 } };
  const claimNow = accrueBotUserIncome(withLegend, STARTER_CARDS, t0 + 100_000, 100);
  assert.equal(claimNow.farmedCredits, 8);
  assert.equal(claimNow.updatedUser.pendingFarmCredits, 0);

  // If resetEpoch advances, stale pre-reset farm credits & timestamp MUST be discarded
  const afterReset = accrueBotUserIncome(
    { ...cp, pendingFarmCredits: 500, resetEpoch: 100 },
    STARTER_CARDS,
    t0 + 200_000,
    200
  );
  assert.equal(afterReset.farmedCredits, 0);
  assert.equal(afterReset.updatedUser.resetEpoch, 200);
});

test('Telegram bot /holders and /find search players holding a card including NFT serial numbers', () => {
  const start = processBotTextMessage({
    identity: { telegramId: '9801', username: 'finder', firstName: 'Искатель' },
    rawText: '/start',
    allCards: STARTER_CARDS,
  });
  const holderUser = {
    ...start.user,
    ownedCounts: { 'starter-epic-nft': 1 },
    ownedSerials: { 'starter-epic-nft': [1] },
  };

  const reply = processBotTextMessage({
    existingUser: holderUser,
    identity: { telegramId: '9801', username: 'finder', firstName: 'Искатель' },
    rawText: '/holders Epic NFT',
    allCards: STARTER_CARDS,
    allUsers: [holderUser],
  });
  assert.match(reply.text, /Epic NFT/);
  assert.match(reply.text, /@finder/);
  assert.match(reply.text, /#1\/2/);

  const nftReply = processBotTextMessage({
    existingUser: holderUser,
    identity: { telegramId: '9801', username: 'finder', firstName: 'Искатель' },
    rawText: '/find nft',
    allCards: STARTER_CARDS,
    allUsers: [holderUser],
  });
  assert.match(nftReply.text, /Epic NFT/);
  assert.match(nftReply.text, /@finder/);
});

test('NFT pull5 attaches NFT photoCard, NFT promo assigns sequential serials, and buildShopRich switches selected card', async () => {
  const { buildShopRich } = await import('../../server/telegramRich.ts');
  const bakNft = STARTER_CARDS.find((c) => c.id === 'starter-bogatyy-bak-nft')!;
  const starter1 = processBotTextMessage({
    identity: { telegramId: '9911', username: 'nftfan', firstName: 'Энэфти' },
    rawText: '/start',
    allCards: STARTER_CARDS,
  });

  // pull5 against NFT-containing single card pool attaches photoCard even for 5x pull
  const nftPull5 = processBotTextMessage({
    existingUser: { ...starter1.user, credits: 5000 },
    identity: { telegramId: '9911' },
    rawText: '/pull5',
    allCards: [bakNft],
    now: 1_700_000_500_000,
    rng: () => 0.2,
  });
  assert.equal(nftPull5.photoCard?.id, bakNft.id);
  assert.deepEqual(nftPull5.user.ownedSerials?.[bakNft.id], [1, 2, 3, 4, 5]);
  assert.match(nftPull5.text, /#1/);

  // /cards and card inspection display unlimited NFT serials too
  const cardsReply = processBotTextMessage({
    existingUser: nftPull5.user,
    identity: { telegramId: '9911' },
    rawText: '/cards',
    allCards: STARTER_CARDS,
  });
  assert.match(cardsReply.text, /Богатый бак NFT.*#1/);

  const inspectNft = buildBotCardInspection(nftPull5.user, bakNft.id, STARTER_CARDS);
  assert.match(inspectNft.caption, /Твои номера: #1, #2, #3, #4, #5/);

  // NFT promo grants sequential serials (#1 then #2)
  const promoList = [
    {
      id: 'p-nft',
      code: 'BAKNFT',
      rewardType: 'card' as const,
      cardId: bakNft.id,
      cardName: bakNft.name,
      maxUses: 10,
      usedBy: [],
      expiresAt: null,
      createdAt: 1000,
      createdBy: 'admin',
    },
  ];
  const p1 = processBotTextMessage({
    existingUser: starter1.user,
    identity: { telegramId: '9911' },
    rawText: '/promo BAKNFT',
    allCards: STARTER_CARDS,
    promoCodes: promoList,
    limitedMinted: {},
  });
  assert.deepEqual(p1.user.ownedSerials?.[bakNft.id], [1]);
  assert.match(p1.text, /#1/);

  const starter2 = processBotTextMessage({
    identity: { telegramId: '9912', username: 'nftfan2', firstName: 'Второй' },
    rawText: '/start',
    allCards: STARTER_CARDS,
  });
  const p2 = processBotTextMessage({
    existingUser: starter2.user,
    identity: { telegramId: '9912' },
    rawText: '/promo BAKNFT',
    allCards: STARTER_CARDS,
    promoCodes: promoList,
    limitedMinted: { [bakNft.id]: 1 },
  });
  assert.deepEqual(p2.user.ownedSerials?.[bakNft.id], [2]);
  assert.match(p2.text, /#2/);

  // Shop rich switcher switches selected card & buy buttons cleanly
  const epikCard = STARTER_CARDS.find((c) => c.id === 'starter-epik-ss')!;
  const teleCard = STARTER_CARDS.find((c) => c.id === SHOP_TELECRYSTAL_CARD_ID)!;
  const shopTele = buildShopRich({
    user: starter1.user,
    epikCard,
    allCards: STARTER_CARDS,
    selectedCardId: SHOP_TELECRYSTAL_CARD_ID,
    photoMedia: 'tele-media',
  });
  const telePhoto = shopTele.blocks.find((b) => b.type === 'photo') as
    | { type: 'photo'; photo?: { media?: string } }
    | undefined;
  assert.equal(telePhoto?.photo?.media, 'tele-media');
  const teleSerialized = JSON.stringify(shopTele.blocks);
  assert.match(teleSerialized, /Магазин: TeleCrystal/);
  assert.doesNotMatch(teleSerialized, /Магазин: Епик/);
  const buyBtns = shopTele.blocks
    .filter((b) => b.type === 'buttons')
    .flatMap((b) => (Array.isArray(b.buttons) ? (b.buttons as Array<{ callback_data?: string }>) : []));
  assert.ok(buyBtns.some((b) => b.callback_data === `shop_buy:${teleCard.id}:stars`));
  assert.ok(buyBtns.some((b) => b.callback_data === `shop_view:${epikCard.id}`));
});

test('processBotTextMessage supports /pull25 bulk opening and keyboard button', () => {
  const start = processBotTextMessage({
    identity: { telegramId: '7777', username: 'bulk25', firstName: 'Масс' },
    rawText: '/start',
    allCards: STARTER_CARDS,
    now: 1_700_000_000_000,
  });
  assert.ok(start.keyboard.flat().some((k) => k.includes('25')));
  assert.match(start.text, /\/pull25/);

  const richUser = { ...start.user, credits: 3500 };
  const pull25 = processBotTextMessage({
    existingUser: richUser,
    identity: { telegramId: '7777' },
    rawText: '/pull25',
    allCards: STARTER_CARDS,
    now: 1_700_000_005_000,
    rng: () => 0.15,
  });

  assert.equal(pull25.user.totalPulls, 25);
  const totalCardsOwned = Object.values(pull25.user.ownedCounts).reduce((a, b) => a + b, 0);
  assert.equal(totalCardsOwned, 25);
  assert.ok(pull25.user.credits >= 500);
  assert.match(pull25.text, /Открытие ×25 \(-3000 кр\.\)/);
});

test('slash commands are not hijacked by phrase substrings and /trade shows active offers', async () => {
  const { buildMultiPullRich } = await import('../../server/telegramRich.ts');
  const start = processBotTextMessage({
    identity: { telegramId: '7788', username: 'slashguard', firstName: 'Гард' },
    rawText: '/start',
    allCards: STARTER_CARDS,
  });

  // /holders with a query mentioning "Рынок" must NOT open market
  const holdersMarket = processBotTextMessage({
    existingUser: start.user,
    identity: { telegramId: '7788' },
    rawText: '/holders Рынок',
    allCards: STARTER_CARDS,
    allUsers: [start.user],
  });
  assert.doesNotMatch(holdersMarket.text, /Рынок игроков/);

  // /promo with code containing "открыть 5" must NOT spend credits on /pull5
  const promoOpen = processBotTextMessage({
    existingUser: { ...start.user, credits: 2000 },
    identity: { telegramId: '7788' },
    rawText: '/promo открыть 5',
    allCards: STARTER_CARDS,
    promoCodes: [],
  });
  assert.equal(promoOpen.user.totalPulls, 0);
  assert.equal(promoOpen.user.credits, 2000);
  assert.match(promoOpen.text, /Промокод/i);

  // /trade displays incoming/outgoing offers
  const tradeReply = processBotTextMessage({
    existingUser: start.user,
    identity: { telegramId: '7788' },
    rawText: '/trade',
    allCards: STARTER_CARDS,
    tradeOffers: [
      {
        id: 'tr-test',
        shortCode: 55,
        fromPlayerId: 'tg:1234',
        fromDisplayName: '@sender',
        toPlayerId: 'tg:7788',
        toDisplayName: '@slashguard',
        offer: { credits: 750 },
        request: { credits: 200 },
        status: 'pending',
        createdAt: 1_700_000_000_000,
      },
    ],
  });
  assert.match(tradeReply.text, /#55/);
  assert.match(tradeReply.text, /@sender/);

  // buildMultiPullRich adds overflow row when >18 unique cards drop on x25
  const uniqueCards = STARTER_CARDS.filter((c) => !c.isHiddenInGacha).slice(0, 21);
  const items = uniqueCards.map((card, i) => ({
    card,
    isNew: true,
    duplicateRefund: 0,
    pullIndex: i + 1,
    wasPity: false,
  }));
  const multiDoc = buildMultiPullRich({
    user: start.user,
    allCards: STARTER_CARDS,
    creditsBefore: 3000,
    result: {
      items,
      spentCredits: 3000,
      refundedCredits: 0,
      newPityCounter: 5,
    },
    nextNonce: 'abc',
  });
  assert.match(JSON.stringify(multiDoc.blocks), /и ещё 3 уник\. карт/);
});

test('shop enforces up to 10 purchase limit, resets on epoch bump, and supports admin-added cards', async () => {
  const {
    DEFAULT_SHOP_PURCHASE_LIMIT,
    SHOP_EPIK_CARD_ID,
    normalizeShopPurchaseLimit,
    resolveShopOffers,
  } = await import('./telegramBotEngine.ts');
  const { buildShopRich } = await import('../../server/telegramRich.ts');

  assert.equal(DEFAULT_SHOP_PURCHASE_LIMIT, 10);
  assert.equal(normalizeShopPurchaseLimit(25), 10);
  assert.equal(normalizeShopPurchaseLimit(0), 1);
  assert.equal(normalizeShopPurchaseLimit(4), 4);

  const customCard = STARTER_CARDS.find((c) => c.id !== SHOP_EPIK_CARD_ID && c.stars >= 3)!;
  const offers = resolveShopOffers([
    {
      cardId: customCard.id,
      costStars: 12,
      costCredits: 25000,
      isCustomShopOffer: true,
    },
  ]);
  assert.ok(offers.some((o) => o.cardId === customCard.id && o.costCredits === 25000));

  let user = processBotTextMessage({
    identity: { telegramId: '9955', username: 'shoplimiter', firstName: 'Лимит' },
    rawText: '/start',
    allCards: STARTER_CARDS,
  }).user;
  user = { ...user, credits: 10_000_000, starsCurrency: 500 };

  for (let i = 1; i <= 10; i++) {
    const res = processBotShopPurchase({
      existingUser: user,
      identity: { telegramId: '9955' },
      currency: 'credits',
      cardId: customCard.id,
      allCards: STARTER_CARDS,
      shopOffers: offers,
      shopPurchaseLimit: 10,
      shopResetEpoch: 0,
    });
    assert.equal(res.ok, true, `Purchase #${i} should succeed`);
    assert.equal(res.shopPurchasesUsed, i);
    user = res.user;
  }

  // 11th purchase must be blocked
  const blocked = processBotShopPurchase({
    existingUser: user,
    identity: { telegramId: '9955' },
    currency: 'stars',
    cardId: customCard.id,
    allCards: STARTER_CARDS,
    shopOffers: offers,
    shopPurchaseLimit: 10,
    shopResetEpoch: 0,
  });
  assert.equal(blocked.ok, false);
  assert.match(blocked.text, /10\/10/);

  // Bumping shopResetEpoch unlocks fresh purchases
  const afterRefresh = processBotShopPurchase({
    existingUser: blocked.user,
    identity: { telegramId: '9955' },
    currency: 'stars',
    cardId: customCard.id,
    allCards: STARTER_CARDS,
    shopOffers: offers,
    shopPurchaseLimit: 10,
    shopResetEpoch: 1,
  });
  assert.equal(afterRefresh.ok, true);
  assert.equal(afterRefresh.shopPurchasesUsed, 1);

  const shopDoc = buildShopRich({
    user: afterRefresh.user,
    allCards: STARTER_CARDS,
    selectedCardId: customCard.id,
    shopOffers: offers,
    shopPurchaseLimit: 10,
    shopResetEpoch: 1,
    shopPurchasesUsed: 1,
  });
  const serialized = JSON.stringify(shopDoc.blocks);
  assert.match(serialized, new RegExp(customCard.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(serialized, /1\/10/);
});
