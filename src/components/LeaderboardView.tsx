import { useCallback, useEffect, useState } from 'react';
import { Coins, Layers, RefreshCw, Spade, Trophy, Zap } from 'lucide-react';
import type { LeaderboardEntry, LeaderboardMetric } from '../logic/leaderboardEngine';

interface LeaderboardResponse {
  metric: LeaderboardMetric;
  totalPlayers: number;
  totalCatalogCards: number;
  entries: LeaderboardEntry[];
}

interface LeaderboardViewProps {
  currentPlayerId?: string | null;
  initialMetric?: LeaderboardMetric;
}

const METRIC_TABS: Array<{
  id: LeaderboardMetric;
  label: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'credits',
    label: 'По деньгам',
    icon: <Coins className="w-3.5 h-3.5 shrink-0" />,
  },
  {
    id: 'income',
    label: 'По доходу',
    icon: <Zap className="w-3.5 h-3.5 shrink-0" />,
  },
  {
    id: 'cards',
    label: 'По картам',
    icon: <Layers className="w-3.5 h-3.5 shrink-0" />,
  },
  {
    id: 'rating',
    label: 'По рейтингу',
    icon: <Spade className="w-3.5 h-3.5 shrink-0" />,
  },
];

function getRankStyle(rank: number): string {
  if (rank === 1) return 'text-[#ffd84d] border-[#ffd84d] bg-[#3f3818]';
  if (rank === 2) return 'text-[#e2e8f0] border-[#94a3b8] bg-[#2a313a]';
  if (rank === 3) return 'text-[#f6ad55] border-[#c07a36] bg-[#3a2818]';
  return 'text-[#d2ccb0] border-[#595434] bg-[#1e2217]';
}

function getRankLabel(rank: number): string {
  if (rank === 1) return '1';
  if (rank === 2) return '2';
  if (rank === 3) return '3';
  return String(rank);
}

export function LeaderboardView({ currentPlayerId, initialMetric = 'credits' }: LeaderboardViewProps) {
  const [metric, setMetric] = useState<LeaderboardMetric>(initialMetric);
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMetric(initialMetric);
  }, [initialMetric]);

  const loadLeaderboard = useCallback(async (selected: LeaderboardMetric) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/leaderboard?metric=${encodeURIComponent(selected)}`);
      if (!res.ok) {
        throw new Error('Не удалось загрузить таблицу лидеров');
      }
      const payload = (await res.json()) as LeaderboardResponse;
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaderboard(metric);
  }, [metric, loadLeaderboard]);

  const myTelegramId =
    currentPlayerId && currentPlayerId.startsWith('tg:') ? currentPlayerId.slice(3) : null;

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <section className="df-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#3f3818] border-2 border-[#ffd84d] flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5 text-[#ffd84d]" />
            </div>
            <div>
              <h1 className="font-pixel text-sm sm:text-base text-[#ffd84d] df-text-shadow">
                Таблица лидеров
              </h1>
              <p className="text-xs text-[#d2ccb0] mt-0.5">
                Игроков в рейтинге: {data?.totalPlayers ?? 0} · Карт в каталоге:{' '}
                {data?.totalCatalogCards ?? 0}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadLeaderboard(metric)}
            disabled={loading}
            className="df-btn px-3 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Обновить</span>
          </button>
        </div>

        <div className="mt-4 pt-4 border-t border-[#635d38] flex flex-wrap gap-2">
          {METRIC_TABS.map((tab) => {
            const active = metric === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMetric(tab.id)}
                className={`df-btn px-3.5 py-2 text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
                  active ? 'df-btn-amber' : ''
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="df-panel p-4 sm:p-5">
        {error && (
          <div className="df-panel-dark p-4 border-[#e05252] text-sm text-[#ff9b9b]">
            {error}
          </div>
        )}

        {!error && loading && !data && (
          <div className="df-panel-dark p-6 text-center text-xs text-[#d2ccb0]">
            Загрузка таблицы лидеров...
          </div>
        )}

        {!error && data && data.entries.length === 0 && (
          <div className="df-panel-dark p-8 text-center space-y-2">
            <Trophy className="w-8 h-8 text-[#bdb696] mx-auto opacity-70" />
            <div className="text-sm font-bold text-[#f4f1e1]">Пока нет ни одного игрока</div>
            <p className="text-xs text-[#bdb696]">
              Прогресс был сброшен — напишите /start в боте, чтобы занять первое место!
            </p>
          </div>
        )}

        {!error && data && data.entries.length > 0 && (
          <div className="space-y-2">
            <div className="hidden sm:grid grid-cols-12 gap-2 px-3 pb-1 text-[11px] font-bold text-[#bdb696] uppercase">
              <div className="col-span-1">#</div>
              <div className="col-span-4">Игрок</div>
              <div className="col-span-2 text-right">Деньги</div>
              <div className="col-span-2 text-right">Доход</div>
              <div className="col-span-1 text-right">Карты</div>
              <div className="col-span-2 text-right">Рейтинг 21</div>
            </div>

            {data.entries.map((entry) => {
              const isMe =
                (myTelegramId !== null && entry.telegramId === myTelegramId) ||
                (Boolean(currentPlayerId) && entry.telegramId === currentPlayerId);
              return (
                <div
                  key={entry.telegramId}
                  className={`df-panel-dark px-3 py-2.5 grid grid-cols-12 items-center gap-2 ${
                    isMe ? 'border-[#9be87a]' : ''
                  }`}
                >
                  <div className="col-span-2 sm:col-span-1 flex items-center">
                    <span
                      className={`w-7 h-7 border-2 font-pixel text-[11px] flex items-center justify-center shrink-0 ${getRankStyle(
                        entry.rank
                      )}`}
                    >
                      {getRankLabel(entry.rank)}
                    </span>
                  </div>

                  <div className="col-span-10 sm:col-span-4 min-w-0">
                    <div className="font-bold text-sm text-[#f4f1e1] truncate flex items-center gap-2">
                      <span className="truncate">{entry.displayName}</span>
                      {isMe && (
                        <span className="text-[10px] font-tactical-mono text-[#9be87a] shrink-0">
                          (вы)
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#bdb696] font-tactical-mono sm:hidden mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                      <span className={metric === 'credits' ? 'text-[#ffd84d] font-bold' : ''}>
                        {entry.credits.toLocaleString('ru-RU')} кр.
                      </span>
                      <span className={metric === 'income' ? 'text-[#9be87a] font-bold' : ''}>
                        +{entry.incomePerSecond}/с
                      </span>
                      <span className={metric === 'cards' ? 'text-[#7dd3fc] font-bold' : ''}>
                        {entry.uniqueCards}/{data.totalCatalogCards} ({entry.totalCards} шт.)
                      </span>
                      <span className={metric === 'rating' ? 'text-[#ffd84d] font-bold' : ''}>
                        {entry.rating} RP ({entry.twentyOneWins}В/{entry.twentyOneLosses}П)
                      </span>
                    </div>
                  </div>

                  <div
                    className={`hidden sm:block col-span-2 text-right font-tactical-mono text-xs ${
                      metric === 'credits' ? 'text-[#ffd84d] font-bold text-sm' : 'text-[#f4f1e1]'
                    }`}
                  >
                    {entry.credits.toLocaleString('ru-RU')} кр.
                  </div>

                  <div
                    className={`hidden sm:block col-span-2 text-right font-tactical-mono text-xs ${
                      metric === 'income' ? 'text-[#9be87a] font-bold text-sm' : 'text-[#f4f1e1]'
                    }`}
                  >
                    +{entry.incomePerSecond} кр./с
                  </div>

                  <div
                    className={`hidden sm:block col-span-1 text-right font-tactical-mono text-xs ${
                      metric === 'cards' ? 'text-[#7dd3fc] font-bold text-sm' : 'text-[#f4f1e1]'
                    }`}
                  >
                    {entry.uniqueCards}/{data.totalCatalogCards}
                  </div>

                  <div
                    className={`hidden sm:block col-span-2 text-right font-tactical-mono text-xs ${
                      metric === 'rating' ? 'text-[#ffd84d] font-bold text-sm' : 'text-[#f4f1e1]'
                    }`}
                  >
                    {entry.rating} RP
                    <span className="block text-[10px] text-[#bdb696]">
                      {entry.twentyOneWins}В / {entry.twentyOneLosses}П
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
