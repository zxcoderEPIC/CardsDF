import type { AppTab, CardDefinition } from '../types/gacha';
import { CardVisual } from './CardVisual';
import { PixelMapBackdrop } from './PixelMapBackdrop';

interface TitleScreenProps {
  starterCards: CardDefinition[];
  totalPoolCount: number;
  ownedUniqueCount: number;
  credits: number;
  starsCurrency: number;
  incomePerSecond: number;
  onStart: () => void;
  onOpenTab: (tab: AppTab) => void;
}

export function TitleScreen({
  starterCards,
  totalPoolCount,
  ownedUniqueCount,
  credits,
  starsCurrency,
  incomePerSecond,
  onStart,
  onOpenTab,
}: TitleScreenProps) {
  return (
    <main className="relative min-h-screen w-full flex flex-col justify-between px-4 py-8 overflow-hidden">
      <PixelMapBackdrop />

      <div className="relative z-10 h-2" aria-hidden="true" />

      {/* Centered Clean DroneFlames Menu */}
      <div className="relative z-10 max-w-[540px] w-full mx-auto flex flex-col gap-4">
        {/* 1. Brand Lockup */}
        <header className="flex flex-col items-center text-center">
          <div className="flex items-center justify-center gap-3.5 mb-2">
            <img
              src="/assets/aistudio/____________1_20261216235215_ae8020ff.png"
              alt="Иконка игры DroneflamesBruh"
              referrerPolicy="no-referrer"
              className="w-14 h-14 sm:w-16 sm:h-16 object-cover border-2 border-[#f2cb46] shadow-[0_3px_0_#14160e] shrink-0"
            />
            <div className="text-left leading-none">
              <div className="flex items-center gap-2">
                <span className="font-pixel text-2xl sm:text-3xl df-logo-fire tracking-wide">
                  DRONEFLAMES
                </span>
                <svg
                  viewBox="0 0 24 14"
                  className="w-6 h-3.5 shrink-0"
                  aria-hidden="true"
                >
                  <rect x="1" y="2" width="6" height="2" fill="#f2cb46" />
                  <rect x="17" y="2" width="6" height="2" fill="#f2cb46" />
                  <rect x="3" y="4" width="2" height="3" fill="#2b2116" />
                  <rect x="19" y="4" width="2" height="3" fill="#2b2116" />
                  <rect x="6" y="6" width="12" height="4" fill="#d97706" />
                  <rect x="9" y="7" width="6" height="2" fill="#fde047" />
                </svg>
              </div>
              <div className="font-pixel text-lg sm:text-2xl text-[#ffd84d] df-text-shadow mt-0.5">
                BRUH
              </div>
            </div>
          </div>

          <p className="text-xs sm:text-sm font-semibold text-[#f2cb46] df-text-shadow">
            Собирай карточки, добавляй свои и зарабатывай кредиты каждую секунду
          </p>
        </header>

        {/* 2. Featured Cards Preview */}
        <section className="df-panel p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-[#f2cb46]">Новые карточки</span>
            <span className="text-xs font-tactical-mono text-[#d2ccb0]">
              Всего в базе: {totalPoolCount}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2 sm:gap-3">
            {starterCards.slice(-4).map((card) => (
              <div key={card.id} className="flex flex-col gap-1.5">
                <CardVisual card={card} compact />
                <span className="text-[11px] font-semibold text-[#f4f1e1] truncate text-center">
                  {card.name}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* 3. One Clear Primary Action */}
        <button
          type="button"
          data-start="true"
          onClick={onStart}
          className="df-btn df-btn-green w-full py-4 px-6 flex items-center justify-center gap-3 text-base sm:text-lg font-extrabold uppercase tracking-wide cursor-pointer"
        >
          <svg viewBox="0 0 20 16" className="w-5 h-4 shrink-0" aria-hidden="true">
            <polygon points="1,2 10,8 1,14" fill="#ffffff" />
            <polygon points="9,2 18,8 9,14" fill="#d9f99d" />
          </svg>
          <span>Играть</span>
        </button>

        {/* 4. Secondary Quick Links + Quiet Status Line */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onOpenTab('upload')}
            className="df-btn py-2.5 px-3 text-xs font-bold cursor-pointer"
          >
            + Добавить свою карту
          </button>
          <button
            type="button"
            onClick={() => onOpenTab('album')}
            className="df-btn py-2.5 px-3 text-xs font-bold cursor-pointer"
          >
            Мои карты ({ownedUniqueCount}/{totalPoolCount})
          </button>
        </div>

        <div className="text-center text-xs font-tactical-mono text-[#e6e0c5] df-text-shadow">
          Баланс: {credits} кр. · ⭐ {starsCurrency} зв. · Доход: +{incomePerSecond} кр./с
        </div>
      </div>

      {/* Bottom Hint */}
      <footer className="relative z-10 max-w-[540px] w-full mx-auto pt-4 flex items-center justify-between text-xs text-[#d2ccb0]">
        <button
          type="button"
          onClick={() => onOpenTab('admin')}
          className="hover:text-[#f2cb46] underline underline-offset-4 cursor-pointer"
        >
          Админ-панель бота
        </button>
        <span>Enter или Пробел — начать</span>
      </footer>
    </main>
  );
}
