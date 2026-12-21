import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Coins, Layers, RefreshCw, Search, Spade, Trophy, Users, Zap } from 'lucide-react';
import type {
  PublicCardHolderSearchGroup,
  LeaderboardEntry,
  LeaderboardMetric,
} from '../logic/leaderboardEngine';
import { buildAuthHeaders } from '../utils/telegramAuth';
import { formatSerialBadge } from '../logic/marketEngine';

interface LeaderboardResponse {
  metric: LeaderboardMetric;
  totalPlayers: number;
  totalCatalogCards: number;
  entries: LeaderboardEntry[];
}

interface CardHoldersResponse {
  query: string;
  cardId: string | null;
  totalPlayers: number;
  totalCatalogCards?: number;
  groups: PublicCardHolderSearchGroup[];
}

interface LeaderboardViewProps {
  currentPlayerId?: string | null;
  initialMetric?: LeaderboardMetric;
}

type LeaderboardTab = LeaderboardMetric | 'search';

const METRIC_TABS: Array<{
  id: LeaderboardMetric;
  label: string;
  icon: ReactNode;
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

const QUICK_SEARCH_PRESETS: Array<{ label: string; query: string }> = [
  { label: 'Epic NFT', query: 'Epic NFT' },
  { label: 'Все NFT', query: 'nft' },
  { label: 'Лимитки', query: 'лимит' },
  { label: 'Бог Absolut', query: 'Бог Absolut' },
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
  const [activeTab, setActiveTab] = useState<LeaderboardTab>(initialMetric);
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [holdersData, setHoldersData] = useState<CardHoldersResponse | null>(null);
  const [holdersLoading, setHoldersLoading] = useState(false);
  const [holdersError, setHoldersError] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialMetric);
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

  const loadCardHolders = useCallback(async (q: string) => {
    setHoldersLoading(true);
    setHoldersError(null);
    try {
      const res = await fetch(`/api/cards/holders?q=${encodeURIComponent(q.trim())}`, {
        headers: buildAuthHeaders(),
      });
      if (!res.ok) {
        throw new Error('Не удалось выполнить поиск владельцев');
      }
      const payload = (await res.json()) as CardHoldersResponse;
      setHoldersData(payload);
    } catch (err) {
      setHoldersError(err instanceof Error ? err.message : 'Ошибка поиска');
    } finally {
      setHoldersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'search') {
      void loadCardHolders(activeSearchQuery);
    } else {
      void loadLeaderboard(activeTab);
    }
  }, [activeTab, activeSearchQuery, loadCardHolders, loadLeaderboard]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setActiveSearchQuery(searchInput.trim());
  };

  const handlePresetClick = (presetQuery: string) => {
    setSearchInput(presetQuery);
    setActiveSearchQuery(presetQuery);
  };

  const myTelegramId =
    currentPlayerId && currentPlayerId.startsWith('tg:') ? currentPlayerId.slice(3) : null;

  const metric: LeaderboardMetric = activeTab === 'search' ? 'credits' : activeTab;

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <section className="df-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#3f3818] border-2 border-[#ffd84d] flex items-center justify-center shrink-0">
              {activeTab === 'search' ? (
                <Search className="w-5 h-5 text-[#ffd84d]" />
              ) : (
                <Trophy className="w-5 h-5 text-[#ffd84d]" />
              )}
            </div>
            <div>
              <h1 className="font-pixel text-sm sm:text-base text-[#ffd84d] df-text-shadow">
                {activeTab === 'search' ? 'Поиск карты у игроков' : 'Таблица лидеров'}
              </h1>
              <p className="text-xs text-[#d2ccb0] mt-0.5">
                Игроков в базе: {activeTab === 'search' ? holdersData?.totalPlayers ?? data?.totalPlayers ?? 0 : data?.totalPlayers ?? 0} · Карт в каталоге:{' '}
                {activeTab === 'search'
                  ? holdersData?.totalCatalogCards ?? data?.totalCatalogCards ?? 0
                  : data?.totalCatalogCards ?? 0}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              activeTab === 'search'
                ? void loadCardHolders(activeSearchQuery)
                : void loadLeaderboard(activeTab)
            }
            disabled={activeTab === 'search' ? holdersLoading : loading}
            className="df-btn px-3 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${(activeTab === 'search' ? holdersLoading : loading) ? 'animate-spin' : ''}`}
            />
            <span>Обновить</span>
          </button>
        </div>

        <div className="mt-4 pt-4 border-t border-[#635d38] flex flex-wrap gap-2">
          {METRIC_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`df-btn px-3.5 py-2 text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
                  active ? 'df-btn-amber' : ''
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setActiveTab('search')}
            className={`df-btn px-3.5 py-2 text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'search' ? 'df-btn-amber' : ''
            }`}
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span>Поиск карты</span>
          </button>
        </div>
      </section>

      {activeTab === 'search' ? (
        <section className="df-panel p-4 sm:p-5 space-y-4">
          <form onSubmit={handleSearchSubmit} className="df-panel-dark p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Название (нфт эпик, Epic NFT), коллекция, класс или «nft»..."
                  aria-label="Поиск карты у игроков"
                  className="w-full bg-[#151811] border-2 border-[#595434] focus:border-[#ffd84d] outline-none px-3 py-2 text-xs sm:text-sm text-[#f4f1e1] placeholder-[#8f896c]"
                />
              </div>
              <button
                type="submit"
                disabled={holdersLoading}
                className="df-btn df-btn-amber px-4 py-2 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Найти</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#bdb696] mr-1">Быстро:</span>
              {QUICK_SEARCH_PRESETS.map((preset) => (
                <button
                  key={preset.query}
                  type="button"
                  onClick={() => handlePresetClick(preset.query)}
                  className={`df-btn px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                    activeSearchQuery.toLowerCase() === preset.query.toLowerCase()
                      ? 'df-btn-amber'
                      : ''
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              {activeSearchQuery && (
                <button
                  type="button"
                  onClick={() => handlePresetClick('')}
                  className="df-btn px-2.5 py-1 text-[11px] font-bold cursor-pointer text-[#d2ccb0]"
                >
                  Сбросить
                </button>
              )}
            </div>
          </form>

          {holdersError && (
            <div className="df-panel-dark p-4 border-[#e05252] text-sm text-[#ff9b9b]">
              {holdersError}
            </div>
          )}

          {!holdersError && holdersLoading && !holdersData && (
            <div className="df-panel-dark p-6 text-center text-xs text-[#d2ccb0]">
              Поиск владельцев карт...
            </div>
          )}

          {!holdersError && holdersData && holdersData.groups.length === 0 && (
            <div className="df-panel-dark p-8 text-center space-y-2">
              <Search className="w-8 h-8 text-[#bdb696] mx-auto opacity-70" />
              <div className="text-sm font-bold text-[#f4f1e1]">Карты по запросу не найдены</div>
              <p className="text-xs text-[#bdb696]">
                Попробуй часть названия, коллекции (например, Epic) или слово «nft».
              </p>
            </div>
          )}

          {!holdersError && holdersData && holdersData.groups.length > 0 && (
            <div className="space-y-3">
              {holdersData.groups.map((group) => {
                const { card, holders, totalHolders, totalCopies } = group;
                return (
                  <div key={card.id} className="df-panel-dark p-3.5 space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-14 h-20 border-2 border-[#635d38] bg-[#151811] overflow-hidden shrink-0">
                        <img
                          src={card.imageUrl}
                          alt={card.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-[#f4f1e1] truncate">
                            {card.name}
                          </span>
                          <span className="px-1.5 py-0.5 text-[10px] font-tactical-mono font-bold bg-[#3f3818] border border-[#ffd84d] text-[#ffd84d]">
                            {card.stars}★
                          </span>
                          {card.isNft && (
                            <span className="px-1.5 py-0.5 text-[10px] font-tactical-mono font-bold bg-[#172c3a] border border-[#38bdf8] text-[#7dd3fc]">
                              NFT
                            </span>
                          )}
                          {typeof card.maxSupply === 'number' && (
                            <span className="px-1.5 py-0.5 text-[10px] font-tactical-mono font-bold bg-[#3a1f31] border border-[#f472b6] text-[#f9a8d4]">
                              Тираж /{card.maxSupply}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-tactical-mono text-[#bdb696]">
                          {card.collection} · {card.cardClass} · ⚔️ {card.damage} / 🛡️ {card.defense}
                        </div>
                        <div className="text-xs font-tactical-mono text-[#9be87a] flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Владельцев: {totalHolders} · Всего экземпляров: {totalCopies} шт.
                          </span>
                        </div>
                      </div>
                    </div>

                    {holders.length === 0 ? (
                      <div className="border-t border-[#4b472c] pt-2 text-xs text-[#bdb696]">
                        Пока ни у кого из игроков нет этой карты.
                      </div>
                    ) : (
                      <div className="border-t border-[#4b472c] pt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {holders.map((holder, idx) => {
                          const isMe = holder.isViewer;
                          return (
                            <div
                              key={`${card.id}:${idx}`}
                              className={`bg-[#151811] border px-2.5 py-2 flex items-center justify-between gap-2 ${
                                isMe ? 'border-[#9be87a]' : 'border-[#4b472c]'
                              }`}
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <span className="text-[11px] font-tactical-mono text-[#bdb696] shrink-0">
                                  #{idx + 1}
                                </span>
                                <span className="text-xs font-bold text-[#f4f1e1] truncate">
                                  {holder.displayName}
                                </span>
                                {isMe && (
                                  <span className="text-[10px] font-tactical-mono text-[#9be87a] shrink-0">
                                    (вы)
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0 font-tactical-mono text-[11px]">
                                {holder.serialNumbers.length > 0 && (
                                  <span className="text-[#ffd84d] font-bold">
                                    {holder.serialNumbers
                                      .map((s) => formatSerialBadge(s, card.maxSupply))
                                      .join(', ')}
                                  </span>
                                )}
                                <span className="text-[#9be87a] font-bold">×{holder.count}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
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
      )}
    </div>
  );
}

