import { ShoppingBag, Star, Coins, Lock } from 'lucide-react';
import type { CardDefinition } from '../types/gacha';
import { CardVisual } from './CardVisual';

interface ShopViewProps {
  allCards: CardDefinition[];
  credits: number;
  starsCurrency: number;
  ownedCounts: Record<string, number>;
  onBuyCard: (card: CardDefinition, costCredits: number, costStars: number) => void;
  onInspectCard: (card: CardDefinition) => void;
}

const SHOP_BANNER_IMAGE = '/assets/aistudio/IMG_20261218_173001_801_0deceeb8.jpg';

export function ShopView({
  allCards,
  credits,
  starsCurrency,
  ownedCounts,
  onBuyCard,
  onInspectCard,
}: ShopViewProps) {
  // Exclusive shop-only 5-star card: Епик (starter-epik-ss)
  const epikCard =
    allCards.find((c) => c.id === 'starter-epik-ss') ??
    allCards.find((c) => c.name.trim().toLowerCase() === 'епик');
  const ownedQty = epikCard ? ownedCounts[epikCard.id] ?? 0 : 0;

  const costStars = 10;
  const costCredits = 85000;

  const canAffordStars = starsCurrency >= costStars;
  const canAffordCredits = credits >= costCredits;

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {/* Shop Header Banner with user-provided image */}
      <div className="df-panel overflow-hidden border-2 border-[#635d38] bg-[#14170f]">
        <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-24 h-24 sm:w-28 sm:h-28 shrink-0 overflow-hidden border-2 border-[#f2cb46] bg-[#0f120b] shadow-[0_3px_0_#10130b]">
              <img
                src={SHOP_BANNER_IMAGE}
                alt="Шапка магазина"
                className="w-full h-full object-cover object-top"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[#f2cb46] shrink-0" />
                <h1 className="text-base sm:text-xl font-extrabold text-[#f2cb46] df-text-shadow">
                  Игровой Магазин Карточек
                </h1>
              </div>
              <p className="text-xs sm:text-sm text-[#e6e0c5] mt-1.5 max-w-lg">
                Эксклюзивные карты, которые нельзя выбить в обычной гаче — только за Звёзды или Кредиты.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 font-tactical-mono text-xs sm:text-sm">
            <div className="df-panel-dark px-3.5 py-2 flex items-center gap-2 text-[#ffd84d] border border-[#635d38]">
              <Star className="w-4 h-4 fill-[#ffd84d] text-[#ffd84d]" />
              <span className="font-bold">{starsCurrency} зв.</span>
            </div>
            <div className="df-panel-dark px-3.5 py-2 flex items-center gap-2 text-[#ffd84d] border border-[#635d38]">
              <Coins className="w-4 h-4 text-[#ffd84d]" />
              <span className="font-bold">{credits} кр.</span>
            </div>
          </div>
        </div>
      </div>

      {/* Shop Offers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {epikCard && (
          <div className="df-panel p-5 flex flex-col justify-between gap-4 border-2 border-[#f2cb46]/60">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#ffd84d] uppercase font-tactical-mono">
                  Эксклюзив магазина
                </span>
                <span className="text-xs font-tactical-mono text-[#9be87a]">
                  В наличии: {ownedQty} шт.
                </span>
              </div>

              <div
                onClick={() => onInspectCard(epikCard)}
                className="cursor-pointer transition-transform hover:scale-102 flex justify-center py-2"
              >
                <div className="w-52">
                  <CardVisual card={epikCard} />
                </div>
              </div>

              <div className="text-center space-y-1">
                <h3 className="text-base font-extrabold text-[#f4f1e1]">
                  {epikCard.name} ({'★'.repeat(epikCard.stars)})
                </h3>
                <p className="text-xs text-[#d2ccb0]">
                  Класс: {epikCard.cardClass} · Коллекция: {epikCard.collection}
                </p>
                {epikCard.ability && (
                  <p className="text-xs text-[#9be87a]">
                    Способность: {epikCard.ability}
                  </p>
                )}
                <p className="inline-flex items-center justify-center gap-1.5 text-[11px] font-tactical-mono text-[#fb7185] pt-1">
                  <Lock className="w-3 h-3" />
                  <span>Не выпадает в гаче</span>
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#635d38]">
              <button
                type="button"
                disabled={!canAffordStars}
                onClick={() => onBuyCard(epikCard, 0, costStars)}
                className={`w-full df-btn py-2.5 px-4 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer ${
                  canAffordStars ? 'df-btn-amber' : 'opacity-60 cursor-not-allowed'
                }`}
              >
                <Star className="w-4 h-4 fill-current shrink-0" />
                <span>Купить за {costStars} звёзд</span>
              </button>

              <button
                type="button"
                disabled={!canAffordCredits}
                onClick={() => onBuyCard(epikCard, costCredits, 0)}
                className={`w-full df-btn py-2.5 px-4 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer ${
                  canAffordCredits ? 'df-btn-green' : 'opacity-60 cursor-not-allowed'
                }`}
              >
                <Coins className="w-4 h-4 shrink-0" />
                <span>Купить за 85 000 кр.</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
