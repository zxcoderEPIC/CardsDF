import assert from 'node:assert/strict';
import test from 'node:test';
import { STARTER_CARDS } from '../catalog/starterCards.ts';
import type { TradeOffer } from '../types/gacha.ts';
import {
  buildTradePlayerDirectory,
  executeTradeInventorySwap,
  filterTradesForPlayer,
  hasTradeSideAsset,
  validateAndResolveTradeSide,
  type TradeInventorySnapshot,
} from './tradeEngine.ts';
import { createNewBotUser } from './telegramBotEngine.ts';

const aliceCard = STARTER_CARDS.find((c) => c.id === 'starter-pig-napoleon')!;
const nftCard = STARTER_CARDS.find((c) => c.id === 'starter-bogatyy-bak-nft')!;
const bobCard = STARTER_CARDS.find((c) => c.id === 'starter-zloy-bak')!;

const makeInventories = (): {
  alice: TradeInventorySnapshot;
  bob: TradeInventorySnapshot;
} => ({
  alice: {
    playerId: 'tg:101',
    displayName: '@alice',
    isTelegram: true,
    credits: 5000,
    ownedCounts: {
      [aliceCard.id]: 1,
      [nftCard.id]: 2,
    },
    ownedSerials: {
      [nftCard.id]: [3, 9],
    },
  },
  bob: {
    playerId: 'tg:202',
    displayName: '@bob',
    isTelegram: true,
    credits: 12000,
    ownedCounts: {
      [bobCard.id]: 1,
    },
    ownedSerials: {},
  },
});

test('validateAndResolveTradeSide validates credits, card ownership, and NFT serials', () => {
  const { alice, bob } = makeInventories();

  const badCredits = validateAndResolveTradeSide({
    rawCredits: 99999,
    allCards: STARTER_CARDS,
    inventory: alice,
    ownerLabel: 'yours',
  });
  assert.equal(badCredits.ok, false);

  const okOffer = validateAndResolveTradeSide({
    rawCredits: 1000,
    rawCardId: nftCard.id,
    rawSerialNumber: 9,
    allCards: STARTER_CARDS,
    inventory: alice,
    ownerLabel: 'yours',
  });
  assert.equal(okOffer.ok, true);
  if (okOffer.ok) {
    assert.equal(okOffer.side.credits, 1000);
    assert.equal(okOffer.side.card?.serialNumber, 9);
    assert.equal(hasTradeSideAsset(okOffer.side), true);
  }

  const wrongSerial = validateAndResolveTradeSide({
    rawCredits: 0,
    rawCardId: nftCard.id,
    rawSerialNumber: 777,
    allCards: STARTER_CARDS,
    inventory: alice,
    ownerLabel: 'yours',
  });
  assert.equal(wrongSerial.ok, false);

  const okRequest = validateAndResolveTradeSide({
    rawCredits: 2500,
    rawCardId: bobCard.id,
    allCards: STARTER_CARDS,
    inventory: bob,
    ownerLabel: 'target',
  });
  assert.equal(okRequest.ok, true);
});

test('executeTradeInventorySwap atomically transfers cards, NFT serials, and credits', () => {
  const { alice, bob } = makeInventories();
  const trade: TradeOffer = {
    id: 'tr-1',
    shortCode: 101,
    fromPlayerId: alice.playerId,
    fromDisplayName: alice.displayName,
    toPlayerId: bob.playerId,
    toDisplayName: bob.displayName,
    offer: {
      credits: 500,
      card: {
        cardId: nftCard.id,
        cardName: nftCard.name,
        stars: nftCard.stars,
        serialNumber: 9,
      },
    },
    request: {
      credits: 4000,
      card: {
        cardId: bobCard.id,
        cardName: bobCard.name,
        stars: bobCard.stars,
      },
    },
    status: 'pending',
    createdAt: 1_700_000_000_000,
  };

  const swapped = executeTradeInventorySwap({
    trade,
    fromInventory: alice,
    toInventory: bob,
    allCards: STARTER_CARDS,
  });
  assert.equal(swapped.ok, true);
  if (!swapped.ok) return;

  // Alice: 5000 - 500 + 4000 = 8500; loses NFT #9 (keeps #3), gains bobCard
  assert.equal(swapped.nextFrom.credits, 8500);
  assert.equal(swapped.nextFrom.ownedCounts[nftCard.id], 1);
  assert.deepEqual(swapped.nextFrom.ownedSerials[nftCard.id], [3]);
  assert.equal(swapped.nextFrom.ownedCounts[bobCard.id], 1);

  // Bob: 12000 - 4000 + 500 = 8500; loses bobCard, gains NFT #9
  assert.equal(swapped.nextTo.credits, 8500);
  assert.equal(swapped.nextTo.ownedCounts[bobCard.id] ?? 0, 0);
  assert.equal(swapped.nextTo.ownedCounts[nftCard.id], 1);
  assert.deepEqual(swapped.nextTo.ownedSerials[nftCard.id], [9]);
});

test('executeTradeInventorySwap fails cleanly when serial or credits were spent before accept', () => {
  const { alice, bob } = makeInventories();
  const trade: TradeOffer = {
    id: 'tr-2',
    shortCode: 102,
    fromPlayerId: alice.playerId,
    fromDisplayName: alice.displayName,
    toPlayerId: bob.playerId,
    toDisplayName: bob.displayName,
    offer: {
      credits: 0,
      card: {
        cardId: nftCard.id,
        cardName: nftCard.name,
        stars: nftCard.stars,
        serialNumber: 9,
      },
    },
    request: {
      credits: 5000,
    },
    status: 'pending',
    createdAt: 1_700_000_000_000,
  };

  // Alice already traded #9 away
  alice.ownedSerials[nftCard.id] = [3];
  const res = executeTradeInventorySwap({
    trade,
    fromInventory: alice,
    toInventory: bob,
    allCards: STARTER_CARDS,
  });
  assert.equal(res.ok, false);
});

test('buildTradePlayerDirectory supports phonetic search and filterTradesForPlayer partitions queues', () => {
  const u1 = {
    ...createNewBotUser({ telegramId: '101', username: 'alice', firstName: 'Алиса' }),
    credits: 3000,
    ownedCounts: { [nftCard.id]: 1 },
    ownedSerials: { [nftCard.id]: [1] },
  };
  const u2 = {
    ...createNewBotUser({ telegramId: '202', username: 'bob', firstName: 'Боб' }),
    credits: 900,
    ownedCounts: { [bobCard.id]: 1 },
    ownedSerials: {},
  };

  const dir = buildTradePlayerDirectory({
    users: { '101': u1, '202': u2 },
    allCards: STARTER_CARDS,
    excludePlayerId: 'tg:202',
    query: 'богатый бак nft',
  });
  assert.equal(dir.length, 1);
  assert.equal(dir[0].playerId, 'tg:101');
  assert.deepEqual(dir[0].cards[0].serialNumbers, [1]);

  const { incoming, outgoing, history } = filterTradesForPlayer(
    [
      {
        id: 't1',
        shortCode: 101,
        fromPlayerId: 'tg:101',
        fromDisplayName: '@alice',
        toPlayerId: 'tg:202',
        toDisplayName: '@bob',
        offer: { credits: 100 },
        request: { credits: 50 },
        status: 'pending',
        createdAt: 10,
      },
      {
        id: 't2',
        shortCode: 102,
        fromPlayerId: 'tg:202',
        fromDisplayName: '@bob',
        toPlayerId: 'tg:101',
        toDisplayName: '@alice',
        offer: { credits: 200 },
        request: { credits: 300 },
        status: 'declined',
        createdAt: 20,
      },
    ],
    'tg:202'
  );
  assert.equal(incoming.length, 1);
  assert.equal(outgoing.length, 0);
  assert.equal(history.length, 1);
});

test('executeTradeInventorySwap transfers 6★ Epic NFT serial to web guest and credits back cleanly', () => {
  const epicNft = STARTER_CARDS.find((c) => c.id === 'starter-epic-nft')!;
  const tgOwner: TradeInventorySnapshot = {
    playerId: 'tg:501',
    displayName: '@owner',
    isTelegram: true,
    credits: 100,
    ownedCounts: { [epicNft.id]: 1 },
    ownedSerials: { [epicNft.id]: [2] },
  };
  const webGuest: TradeInventorySnapshot = {
    playerId: 'web:guest_01',
    displayName: 'Гость',
    isTelegram: false,
    credits: 25000,
    ownedCounts: {},
    ownedSerials: {},
  };

  const trade: TradeOffer = {
    id: 'tr-6star',
    shortCode: 202,
    fromPlayerId: tgOwner.playerId,
    fromDisplayName: tgOwner.displayName,
    toPlayerId: webGuest.playerId,
    toDisplayName: webGuest.displayName,
    offer: {
      credits: 0,
      card: {
        cardId: epicNft.id,
        cardName: epicNft.name,
        stars: epicNft.stars,
        serialNumber: 2,
      },
    },
    request: { credits: 25000 },
    status: 'pending',
    createdAt: 1_700_000_000_000,
  };

  const swapped = executeTradeInventorySwap({
    trade,
    fromInventory: tgOwner,
    toInventory: webGuest,
    allCards: STARTER_CARDS,
  });
  assert.equal(swapped.ok, true);
  if (!swapped.ok) return;

  assert.equal(swapped.nextFrom.credits, 25100);
  assert.equal(swapped.nextFrom.ownedCounts[epicNft.id] ?? 0, 0);
  assert.equal(swapped.nextTo.credits, 0);
  assert.equal(swapped.nextTo.ownedCounts[epicNft.id], 1);
  assert.deepEqual(swapped.nextTo.ownedSerials[epicNft.id], [2]);
});

test('validateAndResolveTradeSide and swap handle limited cards owned without legacy serial numbers', () => {
  const cappedCards = STARTER_CARDS.map((c) =>
    c.id === bobCard.id ? { ...c, maxSupply: 25 } : c
  );
  const { alice, bob } = makeInventories();

  const resolvedReq = validateAndResolveTradeSide({
    rawCredits: 0,
    rawCardId: bobCard.id,
    allCards: cappedCards,
    inventory: bob,
    ownerLabel: 'target',
  });
  assert.equal(resolvedReq.ok, true);
  if (!resolvedReq.ok) return;
  assert.equal(resolvedReq.side.card?.serialNumber, undefined);

  const trade: TradeOffer = {
    id: 'tr-unserialed-cap',
    shortCode: 203,
    fromPlayerId: alice.playerId,
    fromDisplayName: alice.displayName,
    toPlayerId: bob.playerId,
    toDisplayName: bob.displayName,
    offer: { credits: 300 },
    request: resolvedReq.side,
    status: 'pending',
    createdAt: 1_700_000_000_000,
  };

  const swapped = executeTradeInventorySwap({
    trade,
    fromInventory: alice,
    toInventory: bob,
    allCards: cappedCards,
  });
  assert.equal(swapped.ok, true);
  if (!swapped.ok) return;
  assert.equal(swapped.nextFrom.ownedCounts[bobCard.id], 1);
  assert.equal(swapped.nextTo.ownedCounts[bobCard.id] ?? 0, 0);
  assert.equal(swapped.nextFrom.credits, 4700);
  assert.equal(swapped.nextTo.credits, 12300);
});

