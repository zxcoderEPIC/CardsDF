import assert from 'node:assert/strict';
import test from 'node:test';
import { STARTER_CARDS } from '../catalog/starterCards.ts';
import {
  buildLeaderboard,
  findBestCardByQuery,
  formatBotCardHoldersText,
  formatBotLeaderboardText,
  mergeUsersWithTwentyOneProfiles,
  normalizeLeaderboardMetric,
  searchCardHolders,
} from './leaderboardEngine.ts';
import type { BotUserRecord } from './telegramBotEngine.ts';

function makeUser(partial: Partial<BotUserRecord> & { telegramId: string; firstName: string }): BotUserRecord {
  return {
    username: '',
    lastName: '',
    startedAt: 1_700_000_000_000,
    lastActiveAt: 1_700_000_000_000,
    lastFarmClaimAt: 1_700_000_000_000,
    credits: 0,
    starsCurrency: 0,
    totalPulls: 0,
    pityCounter: 0,
    ownedCounts: {},
    ownedSerials: {},
    battlesWon: 0,
    battlesPlayed: 0,
    commandCount: 0,
    lastCommand: '/start',
    ...partial,
  };
}

test('buildLeaderboard sorts accurately by credits, income, and cards', () => {
  const users: BotUserRecord[] = [
    makeUser({
      telegramId: '1',
      username: 'rich',
      firstName: 'Богач',
      credits: 10000,
      ownedCounts: { 'starter-nogi-o5': 10 }, // 1 unique, 10 total, 0.095/s
    }),
    makeUser({
      telegramId: '2',
      username: 'farmer',
      firstName: 'Фармер',
      credits: 500,
      ownedCounts: { 'starter-zloy-bak': 1, 'starter-glavkoverh-bak': 1 }, // 2 unique, 2 total, 1.9/s
    }),
    makeUser({
      telegramId: '3',
      username: 'collector',
      firstName: 'Коллекционер',
      credits: 2000,
      ownedCounts: {
        'starter-nogi-o5': 1,
        'starter-clalm-1star': 1,
        'starter-simpson': 1,
        'starter-aleksandr': 1,
      }, // 4 unique, 4 total, 0.665/s
    }),
  ];

  const byCredits = buildLeaderboard(users, STARTER_CARDS, 'credits');
  assert.deepEqual(
    byCredits.map((u) => u.telegramId),
    ['1', '3', '2']
  );

  const byIncome = buildLeaderboard(users, STARTER_CARDS, 'income');
  assert.deepEqual(
    byIncome.map((u) => u.telegramId),
    ['2', '3', '1']
  );

  const byCards = buildLeaderboard(users, STARTER_CARDS, 'cards');
  assert.deepEqual(
    byCards.map((u) => u.telegramId),
    ['3', '2', '1']
  );
  assert.equal(byCards[0].uniqueCards, 4);
  assert.equal(byCards[2].totalCards, 10);
});

test('normalizeLeaderboardMetric and formatBotLeaderboardText handle empty and populated lists', () => {
  assert.equal(normalizeLeaderboardMetric('income'), 'income');
  assert.equal(normalizeLeaderboardMetric('доход'), 'income');
  assert.equal(normalizeLeaderboardMetric('cards'), 'cards');
  assert.equal(normalizeLeaderboardMetric('карты'), 'cards');
  assert.equal(normalizeLeaderboardMetric('unknown'), 'credits');

  const emptyText = formatBotLeaderboardText({
    users: [],
    allCards: STARTER_CARDS,
    metric: 'credits',
  });
  assert.match(emptyText, /Пока нет игроков/);

  const populated = formatBotLeaderboardText({
    users: [
      makeUser({
        telegramId: '10',
        username: 'champ',
        firstName: 'Чемпион',
        credits: 7777,
        ownedCounts: { 'starter-aleksandr': 1 },
      }),
    ],
    allCards: STARTER_CARDS,
    metric: 'cards',
  });
  assert.match(populated, /🥇 @champ/);
  assert.match(populated, new RegExp(`1\\/${STARTER_CARDS.length} уник\\.`));
});

test('mergeUsersWithTwentyOneProfiles keeps real 21 RP when existing TG user lacks rating', () => {
  const users = [
    makeUser({ telegramId: '6387231859', username: 'yzjix', firstName: 'yzjix', credits: 452 }),
  ];
  const profiles = {
    'tg:6387231859': {
      playerId: 'tg:6387231859',
      displayName: '@yzjix',
      rating: 1292,
      wins: 37,
      losses: 45,
      draws: 9,
      streak: 1,
      bestStreak: 4,
      updatedAt: 1_797_690_228_335,
    },
    'web:guest1234': {
      playerId: 'web:guest1234',
      displayName: 'Гость',
      rating: 1050,
      wins: 4,
      losses: 2,
      draws: 0,
      streak: 2,
      bestStreak: 2,
      updatedAt: 1_797_690_228_335,
    },
  };
  const merged = mergeUsersWithTwentyOneProfiles(users, profiles);
  const lb = buildLeaderboard(merged, STARTER_CARDS, 'rating', 10);
  const yzjix = lb.find((e) => e.telegramId === '6387231859');
  assert.ok(yzjix);
  assert.equal(yzjix.rating, 1292);
  assert.equal(yzjix.twentyOneWins, 37);
  assert.equal(yzjix.twentyOneLosses, 45);
  assert.equal(lb.find((e) => e.telegramId === 'web:guest1234')?.rating, 1050);
});

test('mergeUsersWithTwentyOneProfiles keeps real 21 RP when existing TG user lacks rating', () => {
  const users = [
    makeUser({ telegramId: '6387231859', username: 'yzjix', firstName: 'yzjix', credits: 452 }),
  ];
  const profiles = {
    'tg:6387231859': {
      playerId: 'tg:6387231859',
      displayName: '@yzjix',
      rating: 1292,
      wins: 37,
      losses: 45,
      draws: 9,
      streak: 1,
      bestStreak: 4,
      updatedAt: 1_797_690_228_335,
    },
    'web:guest1234': {
      playerId: 'web:guest1234',
      displayName: 'Гость',
      rating: 1050,
      wins: 4,
      losses: 2,
      draws: 0,
      streak: 2,
      bestStreak: 2,
      updatedAt: 1_797_690_228_335,
    },
  };
  const merged = mergeUsersWithTwentyOneProfiles(users, profiles);
  const lb = buildLeaderboard(merged, STARTER_CARDS, 'rating', 10);
  const yzjix = lb.find((e) => e.telegramId === '6387231859');
  assert.ok(yzjix);
  assert.equal(yzjix.rating, 1292);
  assert.equal(yzjix.twentyOneWins, 37);
  assert.equal(yzjix.twentyOneLosses, 45);
  assert.equal(lb.find((e) => e.telegramId === 'web:guest1234')?.rating, 1050);
});

test('searchCardHolders locates NFT, limited, and named cards with serial numbers across players', () => {
  const users: BotUserRecord[] = [
    makeUser({
      telegramId: '101',
      username: 'nft_king',
      firstName: 'Король',
      ownedCounts: { 'starter-epic-nft': 1, 'starter-bog-absolut': 2 },
      ownedSerials: { 'starter-epic-nft': [1], 'starter-bog-absolut': [1, 3] },
    }),
    makeUser({
      telegramId: '102',
      username: 'collector',
      firstName: 'Собиратель',
      ownedCounts: { 'starter-epic-nft': 1 },
      ownedSerials: { 'starter-epic-nft': [2] },
    }),
  ];

  const nftGroups = searchCardHolders({
    users,
    allCards: STARTER_CARDS,
    query: 'nft',
  });
  assert.equal(nftGroups.length, 3);
  assert.ok(nftGroups.some((g) => g.card.id === 'starter-epic-nft'));
  assert.ok(nftGroups.some((g) => g.card.id === 'starter-kamen-nft'));
  assert.ok(nftGroups.some((g) => g.card.id === 'starter-bogatyy-bak-nft'));
  const epicGroup = nftGroups.find((g) => g.card.id === 'starter-epic-nft')!;
  assert.equal(epicGroup.totalHolders, 2);
  assert.equal(epicGroup.totalCopies, 2);
  assert.equal(epicGroup.holders[0].displayName, '@nft_king');
  assert.deepEqual(epicGroup.holders[0].serialNumbers, [1]);

  const text = formatBotCardHoldersText({ groups: [epicGroup], query: 'Epic NFT' });
  assert.match(text, /Epic NFT/);
  assert.match(text, /#1\/2/);
  assert.match(text, /@collector/);

  // Cyrillic queries find Latin-named NFT and starter cards ("нфт эпик" -> Epic NFT, "бог абсолют" -> Бог Absolut)
  for (const q of ['нфт эпик', 'эпик нфт', 'нфт епик', 'епик нфт']) {
    const groups = searchCardHolders({ users, allCards: STARTER_CARDS, query: q });
    assert.equal(groups.length, 1, `Query "${q}" should match Epic NFT`);
    assert.equal(groups[0].card.id, 'starter-epic-nft');
    assert.equal(groups[0].totalHolders, 2);
  }

  const epikAll = searchCardHolders({ users, allCards: STARTER_CARDS, query: 'эпик' });
  assert.ok(epikAll.some((g) => g.card.id === 'starter-epic-nft'));
  assert.ok(epikAll.some((g) => g.card.id === 'starter-epik-ss'));
  assert.ok(epikAll.some((g) => g.card.id === 'starter-epic'));

  const absolutGroups = searchCardHolders({ users, allCards: STARTER_CARDS, query: 'бог абсолют' });
  assert.equal(absolutGroups.length, 1);
  assert.equal(absolutGroups[0].card.id, 'starter-bog-absolut');
  assert.equal(absolutGroups[0].holders[0].displayName, '@nft_king');

  assert.equal(findBestCardByQuery(STARTER_CARDS, 'нфт эпик')?.id, 'starter-epic-nft');
});
