import { ArrowLeftRight, Coins, Dices, Flame, ShieldCheck, ShoppingBag, Spade, Star, Store, Swords, Ticket, Trophy, Volume2, VolumeX } from 'lucide-react';
import type { AppTab } from '../types/gacha';

interface TopCommandBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  credits: number;
  starsCurrency: number;
  isAdmin: boolean;
  displayName?: string | null;
  isTelegramUser?: boolean;
  incomingTradesCount?: number;
  muted: boolean;
  onToggleMute: () => void;
  onGoHome: () => void;
}

export function TopCommandBar({
  activeTab,
  onSelectTab,
  credits,
  starsCurrency,
  isAdmin,
  displayName,
  isTelegramUser = false,
  incomingTradesCount = 0,
  muted,
  onToggleMute,
  onGoHome,
}: TopCommandBarProps) {
  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'market', label: 'Рынок', icon: <Store className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'quests', label: 'Квесты', icon: <Flame className="w-3.5 h-3.5 shrink-0" /> },
    {
      id: 'trades',
      label: incomingTradesCount > 0 ? `Трейды (${incomingTradesCount})` : 'Трейды',
      icon: <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />,
    },
    { id: 'packbattle', label: 'Батл', icon: <Swords className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'casino', label: 'Казино', icon: <Dices className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'shop', label: 'Магазин', icon: <ShoppingBag className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'twentyone', label: '21', icon: <Spade className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'leaderboard', label: 'Лидеры', icon: <Trophy className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'promo', label: 'Промокоды', icon: <Ticket className="w-3.5 h-3.5 shrink-0" /> },
  ];

  if (isAdmin) {
    navItems.push({
      id: 'admin',
      label: 'Админ',
      icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0" />,
    });
  }

  return (
    <header className="w-full bg-[#24281b] border-b-2 border-[#7d774a] shadow-[0_3px_0_#10130b] md:sticky md:top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Zone 1: Brand */}
        <button
          type="button"
          onClick={onGoHome}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer group"
        >
          <img
            src="/assets/df/icon.png"
            alt="Иконка DroneflamesBruh"
            className="w-8 h-8 object-contain bg-[#1b2016] p-0.5 border-2 border-[#c8b252] shrink-0 transition-transform duration-150 group-hover:scale-105"
            style={{ imageRendering: 'pixelated' }}
          />
          <div className="text-left leading-tight">
            <span className="font-pixel text-xs sm:text-sm text-[#ffd84d] group-hover:text-white transition-colors duration-150 df-text-shadow block">
              DroneflamesBruh
            </span>
            <span className="text-[11px] text-[#bdb696] font-tactical-mono block">
              Рынок карт
            </span>
          </div>
        </button>

        {/* Zone 2: Market-first Navigation Tabs */}
        <nav aria-label="Основные разделы" className="flex items-center gap-2 overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`df-btn px-3.5 py-1.5 text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? item.id === 'admin'
                      ? 'df-btn-amber'
                      : 'df-btn-green'
                    : ''
                }`}
              >
                {item.icon}
                <span
                  key={item.id === 'trades' ? `tr-${incomingTradesCount}` : item.id}
                  className={item.id === 'trades' && incomingTradesCount > 0 ? 'animate-feedback-pop' : undefined}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Balance + Profile + Mute */}
        <div className="flex items-center gap-2 shrink-0">
          {isTelegramUser && displayName && (
            <span className="hidden sm:inline-block df-panel-dark px-2.5 py-1.5 text-xs font-tactical-mono text-[#9be87a] whitespace-nowrap">
              {displayName}
            </span>
          )}

          <div
            className="df-panel-dark px-3 py-1.5 flex items-center gap-2 text-xs font-tactical-mono text-[#f2cb46] whitespace-nowrap"
            aria-label={`Баланс: ${credits} кредитов, ${starsCurrency} звёзд`}
          >
            <Coins className="w-3.5 h-3.5 text-[#ffd84d] shrink-0" />
            <span className="font-bold">{credits.toLocaleString('ru-RU')} кр.</span>
            <span className="text-[#ffd84d] font-bold border-l border-[#595434] pl-2 flex items-center gap-1">
              <Star className="w-3.5 h-3.5 fill-[#ffd84d] text-[#ffd84d] shrink-0" />
              <span>{starsCurrency}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            title={muted ? 'Включить звук [M]' : 'Выключить звук [M]'}
            className="df-btn p-1.5 shrink-0 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
