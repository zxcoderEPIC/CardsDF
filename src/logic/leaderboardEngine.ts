import type { CardDefinition } from '../types/gacha.ts';
import { calculateTotalIncomePerSecond } from './gachaEngine.ts';
import type { BotUserRecord } from './telegramBotEngine.ts';

import { INITIAL_RATING, type TwentyOneProfile } from './twentyOneEngine.ts';

/**
 * Merges `twentyOneProfiles` with `users` so Telegram users who played 21 before
 * /start (or whose user record lacked synced RP) ALWAYS show their real rating
 * and W/L/D stats everywhere — in /top, /api/leaderboard, inline mode, and profile.
 */
export function mergeUsersWithTwentyOneProfiles(
  users: BotUserRecord[],
  twentyOneProfiles?: Record<string, TwentyOneProfile>
): BotUserRecord[] {
  const byTgId = new Map<string, BotUserRecord>();
  for (const u of users) {
    byTgId.set(String(u.telegramId), { ...u });
  }

  for (const profile of Object.values(twentyOneProfiles ?? {})) {
    if (!profile || typeof profile.playerId !== 'string') continue;
    const played =
      Math.max(0, Math.floor(profile.wins ?? 0)) +
      Math.max(0, Math.floor(profile.losses ?? 0)) +
      Math.max(0, Math.floor(profile.draws ?? 0));

    if (profile.playerId.startsWith('tg:')) {
      const tgId = profile.playerId.slice(3);
      const existing = byTgId.get(tgId);
      if (existing) {
        const existingPlayed =
          Math.max(0, Math.floor(existing.twentyOneWins ?? 0)) +
          Math.max(0, Math.floor(existing.twentyOneLosses ?? 0)) +
          Math.max(0, Math.floor(existing.twentyOneDraws ?? 0));
        const profileHasData = played > 0 || typeof profile.rating === 'number';
        const userMissingRating = typeof existing.rating !== 'number';
        if (profileHasData && (userMissingRating || played > existingPlayed)) {
          existing.rating = Math.max(0, Math.floor(profile.rating ?? INITIAL_RATING));
          existing.twentyOneWins = Math.max(0, Math.floor(profile.wins ?? 0));
          existing.twentyOneLosses = Math.max(0, Math.floor(profile.losses ?? 0));
          existing.twentyOneDraws = Math.max(0, Math.floor(profile.draws ?? 0));
          existing.twentyOneStreak = Math.max(0, Math.floor(profile.streak ?? 0));
          existing.twentyOneBestStreak = Math.max(0, Math.floor(profile.bestStreak ?? 0));
        }
        continue;
      }
    }

    if (played <= 0) continue;
    byTgId.set(profile.playerId, {
      telegramId: profile.playerId,
      username: '',
      firstName: profile.displayName || 'Игрок',
      lastName: '',
      startedAt: profile.updatedAt,
      lastActiveAt: profile.updatedAt,
      lastFarmClaimAt: profile.updatedAt,
      credits: 0,
      starsCurrency: 0,
      totalPulls: 0,
      pityCounter: 0,
      ownedCounts: {},
      battlesWon: 0,
      battlesPlayed: 0,
      commandCount: 0,
      lastCommand: '',
      rating: Math.max(0, Math.floor(profile.rating ?? INITIAL_RATING)),
      twentyOneWins: Math.max(0, Math.floor(profile.wins ?? 0)),
      twentyOneLosses: Math.max(0, Math.floor(profile.losses ?? 0)),
      twentyOneDraws: Math.max(0, Math.floor(profile.draws ?? 0)),
      twentyOneStreak: Math.max(0, Math.floor(profile.streak ?? 0)),
      twentyOneBestStreak: Math.max(0, Math.floor(profile.bestStreak ?? 0)),
    });
  }

  return Array.from(byTgId.values());
}

export type LeaderboardMetric = 'credits' | 'income' | 'cards' | 'rating';

export interface LeaderboardEntry {
  rank: number;
  telegramId: string;
  displayName: string;
  credits: number;
  incomePerSecond: number;
  uniqueCards: number;
  totalCards: number;
  starsCurrency: number;
  totalPulls: number;
  rating: number;
  twentyOneWins: number;
  twentyOneLosses: number;
  twentyOneDraws: number;
  isWebOnly?: boolean;
}

export const LEADERBOARD_METRIC_LABELS: Record<LeaderboardMetric, string> = {
  credits: 'По деньгам',
  income: 'По доходу',
  cards: 'По картам',
  rating: 'По рейтингу',
};

export function normalizeLeaderboardMetric(raw: unknown): LeaderboardMetric {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val === 'income' || val === 'farm' || val === 'доход') return 'income';
  if (val === 'cards' || val === 'card' || val === 'карты') return 'cards';
  if (val === 'rating' || val === 'rp' || val === '21' || val === 'рейтинг') return 'rating';
  return 'credits';
}

export function buildLeaderboard(
  users: BotUserRecord[],
  allCards: CardDefinition[],
  metric: LeaderboardMetric,
  limit = 50
): LeaderboardEntry[] {
  const cardIds = new Set(allCards.map((c) => c.id));

  const enriched = users.map((u) => {
    let uniqueCards = 0;
    let totalCards = 0;
    const owned = u.ownedCounts ?? {};
    for (const [cardId, rawQty] of Object.entries(owned)) {
      if (!cardIds.has(cardId)) continue;
      const qty = typeof rawQty === 'number' && Number.isFinite(rawQty) ? Math.floor(rawQty) : 0;
      if (qty > 0) {
        uniqueCards += 1;
        totalCards += qty;
      }
    }

    const incomePerSecond = calculateTotalIncomePerSecond(allCards, owned);
    const displayName = u.username?.trim()
      ? `@${u.username.trim().replace(/^@/, '')}`
      : (u.firstName || 'Игрок').trim();

    return {
      telegramId: String(u.telegramId),
      displayName,
      credits: Math.max(0, Math.floor(Number.isFinite(u.credits) ? u.credits : 0)),
      incomePerSecond,
      uniqueCards,
      totalCards,
      starsCurrency: Math.max(0, Math.floor(Number.isFinite(u.starsCurrency ?? 0) ? (u.starsCurrency ?? 0) : 0)),
      totalPulls: Math.max(0, Math.floor(Number.isFinite(u.totalPulls) ? u.totalPulls : 0)),
      rating:
        typeof u.rating === 'number' && Number.isFinite(u.rating)
          ? Math.max(0, Math.floor(u.rating))
          : INITIAL_RATING,
      twentyOneWins:
        typeof u.twentyOneWins === 'number' && Number.isFinite(u.twentyOneWins)
          ? Math.max(0, Math.floor(u.twentyOneWins))
          : 0,
      twentyOneLosses:
        typeof u.twentyOneLosses === 'number' && Number.isFinite(u.twentyOneLosses)
          ? Math.max(0, Math.floor(u.twentyOneLosses))
          : 0,
      twentyOneDraws:
        typeof u.twentyOneDraws === 'number' && Number.isFinite(u.twentyOneDraws)
          ? Math.max(0, Math.floor(u.twentyOneDraws))
          : 0,
    };
  });

  enriched.sort((a, b) => {
    if (metric === 'income') {
      if (b.incomePerSecond !== a.incomePerSecond) return b.incomePerSecond - a.incomePerSecond;
      if (b.uniqueCards !== a.uniqueCards) return b.uniqueCards - a.uniqueCards;
      if (b.credits !== a.credits) return b.credits - a.credits;
    } else if (metric === 'cards') {
      if (b.uniqueCards !== a.uniqueCards) return b.uniqueCards - a.uniqueCards;
      if (b.totalCards !== a.totalCards) return b.totalCards - a.totalCards;
      if (b.incomePerSecond !== a.incomePerSecond) return b.incomePerSecond - a.incomePerSecond;
      if (b.credits !== a.credits) return b.credits - a.credits;
    } else if (metric === 'rating') {
      if (b.rating !== a.rating) return b.rating - a.rating;
      if (b.twentyOneWins !== a.twentyOneWins) return b.twentyOneWins - a.twentyOneWins;
      if (b.credits !== a.credits) return b.credits - a.credits;
    } else {
      if (b.credits !== a.credits) return b.credits - a.credits;
      if (b.incomePerSecond !== a.incomePerSecond) return b.incomePerSecond - a.incomePerSecond;
      if (b.uniqueCards !== a.uniqueCards) return b.uniqueCards - a.uniqueCards;
    }
    return a.displayName.localeCompare(b.displayName, 'ru');
  });

  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  return enriched.slice(0, safeLimit).map((item, idx) => ({
    rank: idx + 1,
    ...item,
  }));
}

export function formatLeaderboardRankBadge(rank: number): string {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return `${rank}.`;
}

export function formatBotLeaderboardText(params: {
  users: BotUserRecord[];
  allCards: CardDefinition[];
  metric: LeaderboardMetric;
  viewerTelegramId?: string;
}): string {
  const { users, allCards, metric, viewerTelegramId } = params;
  const full = buildLeaderboard(users, allCards, metric, Math.max(users.length, 10));
  const titleMap: Record<LeaderboardMetric, string> = {
    credits: '🏆 Таблица лидеров — по деньгам',
    income: '🏆 Таблица лидеров — по доходу',
    cards: '🏆 Таблица лидеров — по картам',
    rating: '🏆 Таблица лидеров — по рейтингу (21)',
  };

  if (full.length === 0) {
    return `${titleMap[metric]}\n\nПока нет игроков. Напиши /start, чтобы стать первым!`;
  }

  const top = full.slice(0, 10);
  const lines = top.map((entry) => {
    const badge = formatLeaderboardRankBadge(entry.rank);
    if (metric === 'income') {
      return `${badge} ${entry.displayName} — +${entry.incomePerSecond} кр./с (${entry.uniqueCards} карт)`;
    }
    if (metric === 'cards') {
      return `${badge} ${entry.displayName} — ${entry.uniqueCards}/${allCards.length} уник. (всего ${entry.totalCards} шт.)`;
    }
    if (metric === 'rating') {
      return `${badge} ${entry.displayName} — ${entry.rating} RP (${entry.twentyOneWins}В/${entry.twentyOneLosses}П)`;
    }
    return `${badge} ${entry.displayName} — ${entry.credits.toLocaleString('ru-RU')} кр.`;
  });

  let footer = '';
  if (viewerTelegramId) {
    const viewer = full.find((e) => e.telegramId === String(viewerTelegramId));
    if (viewer && viewer.rank > 10) {
      const valueText =
        metric === 'income'
          ? `+${viewer.incomePerSecond} кр./с`
          : metric === 'cards'
          ? `${viewer.uniqueCards}/${allCards.length} уник.`
          : metric === 'rating'
          ? `${viewer.rating} RP`
          : `${viewer.credits.toLocaleString('ru-RU')} кр.`;
      footer = `\n\nТвоё место: #${viewer.rank} из ${full.length} (${valueText})`;
    }
  }

  return `${titleMap[metric]}\n\n${lines.join('\n')}${footer}`;
}

export function getLeaderboardInlineKeyboard(activeMetric: LeaderboardMetric): Array<Array<{ text: string; callback_data: string }>> {
  return [
    [
      {
        text: `${activeMetric === 'credits' ? '• ' : ''}💰 Деньги`,
        callback_data: 'top:credits',
      },
      {
        text: `${activeMetric === 'income' ? '• ' : ''}⚡ Доход`,
        callback_data: 'top:income',
      },
    ],
    [
      {
        text: `${activeMetric === 'cards' ? '• ' : ''}🃏 Карты`,
        callback_data: 'top:cards',
      },
      {
        text: `${activeMetric === 'rating' ? '• ' : ''}🏆 Рейтинг 21`,
        callback_data: 'top:rating',
      },
    ],
  ];
}
