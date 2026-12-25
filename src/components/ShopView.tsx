import { useEffect, useState } from 'react';
import { Check, Coins, Eye, Lock, ShoppingBag, Star } from 'lucide-react';
import type { CardDefinition, ShopOfferConfig } from '../types/gacha';
import { getCardIncomePerSecond } from '../logic/gachaEngine';
import {
  DEFAULT_SHOP_PURCHASE_LIMIT,
  SHOP_OFFERS,
  normalizeShopPurchaseLimit,
} from '../logic/telegramBotEngine';
import { CardVisual } from './CardVisual';

interface ShopViewProps {
  allCards: CardDefinition[];
  shopOffers?: ShopOfferConfig[];
  shopPurchaseLimit?: number;
  shopPurchasesUsed?: number;
  credits: number;
  starsCurrency: number;
  ownedCounts: Record<string, number>;
  busy?: boolean;
  feedback?: { type: 'ok' | 'err'; text: string } | null;
  onBuyCard: (
    card: CardDefinition,
    currency: 'credits' | 'stars',
    costCredits: number,
    costStars: number
  ) => void;
  onInspectCard: (card: CardDefinition) => void;
}

const SHOP_BANNER_IMAGE = '/assets/aistudio/IMG_20261218_173001_801_0deceeb8.jpg';

export function ShopView({
  allCards,
  shopOffers,
  shopPurchaseLimit = DEFAULT_SHOP_PURCHASE_LIMIT,
  shopPurchasesUsed = 0,
  credits,
  starsCurrency,
  ownedCounts,
  busy = false,
  feedback = null,
  onBuyCard,
  onInspectCard,
}: ShopViewProps) {
  const activeOfferList =
    shopOffers && shopOffers.length > 0 ? shopOffers : SHOP_OFFERS;
  const effectiveLimit = normalizeShopPurchaseLimit(shopPurchaseLimit);
  const usedPurchases = Math.max(0, Math.floor(shopPurchasesUsed));
  const remainingPurchases = Math.max(0, effectiveLimit - usedPurchases);
  const limitExhausted = remainingPurchases <= 0;

  const offers = activeOfferList
    .map((offer) => ({
      offer,
      card: allCards.find((c) => c.id === offer.cardId),
    }))
    .filter((item): item is { offer: ShopOfferConfig; card: CardDefinition } =>
      Boolean(item.card)
    );

  const [selectedCardId, setSelectedCardId] = useState<string>(() => offers[0]?.card.id ?? '');

  useEffect(() => {
    if (!offers.some((o) => o.card.id === selectedCardId) && offers.length > 0) {
      setSelectedCardId(offers[0].card.id);
    }
  }, [offers, selectedCardId]);

  const activeEntry = offers.find((o) => o.card.id === selectedCardId) ?? offers[0] ?? null;

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {/* Shop Header Banner */}
      <div className="df-panel overflow-hidden border-2 border-[#635d38] bg-[#14170f]">
        <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 overflow-hidden border-2 border-[#f2cb46] bg-[#0f120b] shadow-[0_3px_0_#10130b]">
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
                Выберите любую карту ниже — покупайте карты за Звёзды или Кредиты. Лимит покупок до обновления в админ-панели: до {effectiveLimit} шт.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 font-tactical-mono text-xs sm:text-sm">
            <div
              className={`df-panel-dark px-3.5 py-2 flex items-center gap-2 border ${
                limitExhausted
                  ? 'border-rose-500/70 text-rose-300'
                  : 'border-[#635d38] text-[#9be87a]'
              }`}
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span className="font-bold">
                Лимит: {usedPurchases}/{effectiveLimit}
              </span>
            </div>
            <div className="df-panel-dark px-3.5 py-2 flex items-center gap-2 text-[#ffd84d] border border-[#635d38]">
              <Star className="w-4 h-4 fill-[#ffd84d] text-[#ffd84d]" />
              <span className="font-bold">{starsCurrency} зв.</span>
            </div>
            <div className="df-panel-dark px-3.5 py-2 flex items-center gap-2 text-[#ffd84d] border border-[#635d38]">
              <Coins className="w-4 h-4 text-[#ffd84d]" />
              <span className="font-bold">{credits.toLocaleString('ru-RU')} кр.</span>
            </div>
          </div>
        </div>
      </div>

      {limitExhausted && (
        <div className="df-panel-dark p-3.5 text-xs sm:text-sm border border-rose-500/70 text-rose-200">
          ⛔ Лимит покупок в магазине ({usedPurchases}/{effectiveLimit}) исчерпан. Покупки снова откроются после обновления лимита в админ-панели.
        </div>
      )}

      {feedback && (
        <div
          className={`df-panel-dark p-3 text-xs sm:text-sm border animate-feedback-pop ${
            feedback.type === 'ok'
              ? 'border-[#63b252] text-[#9be87a]'
              : 'border-[#e05252] text-[#ff9b9b]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Interactive Shop Layout: Card Selector + Active Selected Showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Selectable Shop Cards List */}
        <div className="lg:col-span-5 space-y-3">
          <div className="df-panel p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#635d38] pb-2.5">
              <h2 className="text-xs sm:text-sm font-extrabold text-[#f2cb46] uppercase font-tactical-mono">
                Выберите карту ({offers.length})
              </h2>
              <span className="text-[11px] font-tactical-mono text-[#bdb696]">
                Осталось покупок: {remainingPurchases}
              </span>
            </div>

            <div className="space-y-2.5">
              {offers.map(({ offer, card }) => {
                const isSelected = activeEntry?.card.id === card.id;
                const ownedQty = ownedCounts[card.id] ?? 0;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setSelectedCardId(card.id)}
                    aria-pressed={isSelected}
                    className={`w-full text-left p-3 border-2 transition-[transform,border-color,background-color] duration-150 flex items-center gap-3 cursor-pointer ${
                      isSelected
                        ? 'bg-[#2a311e] border-[#f2cb46] shadow-[0_3px_0_#10130b]'
                        : 'bg-[#191d13] border-[#595434] hover:border-[#9e9357] hover:translate-x-0.5'
                    }`}
                  >
                    <div className="w-16 h-20 shrink-0 border border-[#635d38] bg-[#0f120b] overflow-hidden">
                      <img
                        src={card.imageUrl}
                        alt={card.name}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-[#f4f1e1] truncate">
                          {card.name}
                        </span>
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-tactical-mono font-bold text-[#ffd84d] bg-[#161910] border border-[#f2cb46] px-1.5 py-0.5 shrink-0">
                            <Check className="w-3 h-3" />
                            <span>Выбрано</span>
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-tactical-mono">
                        <span className="text-[#ffd84d]">{'★'.repeat(card.stars)}</span>
                        <span className="text-[#bdb696]">⚔️ {card.damage}</span>
                        <span className="text-[#8ad4f5]">🛡 {card.defense}</span>
                        <span className="text-[#9be87a]">×{ownedQty}</span>
                      </div>
                      <div className="text-[11px] font-tactical-mono text-[#e6e0c5]">
                        ⭐ {offer.costStars} зв. · 💰 {offer.costCredits.toLocaleString('ru-RU')} кр.
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Featured Active Card Showcase */}
        {activeEntry && (
          <div className="lg:col-span-7 df-panel p-5 border-2 border-[#f2cb46]/70">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#635d38] pb-3 mb-5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#ffd84d] uppercase font-tactical-mono">
                  Выбранная карта
                </span>
                {activeEntry.card.isHiddenInGacha ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-tactical-mono text-[#fb7185]">
                    <Lock className="w-3 h-3" />
                    <span>Эксклюзив магазина</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-tactical-mono text-[#9be87a]">
                    <ShoppingBag className="w-3 h-3" />
                    <span>Товар магазина</span>
                  </span>
                )}
              </div>
              <span className="text-xs font-tactical-mono font-bold text-[#9be87a]">
                У вас в наличии: {ownedCounts[activeEntry.card.id] ?? 0} шт.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
              <div className="sm:col-span-5 flex flex-col items-center gap-2.5">
                <div
                  key={activeEntry.card.id}
                  onClick={() => onInspectCard(activeEntry.card)}
                  className="w-56 max-w-full cursor-pointer animate-card-reveal"
                >
                  <CardVisual
                    card={activeEntry.card}
                    ownedCount={ownedCounts[activeEntry.card.id] ?? 0}
                    onClick={() => onInspectCard(activeEntry.card)}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onInspectCard(activeEntry.card)}
                  className="df-btn px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-[#f2cb46]" />
                  <span>Подробнее и владельцы</span>
                </button>
              </div>

              <div className="sm:col-span-7 space-y-4">
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-[#f4f1e1] df-text-shadow">
                    {activeEntry.card.name}
                  </h2>
                  <p className="text-xs font-tactical-mono text-[#ffd84d] mt-0.5">
                    {'★'.repeat(activeEntry.card.stars)} ({activeEntry.card.stars}★) · Класс:{' '}
                    {activeEntry.card.cardClass}
                  </p>
                </div>

                <dl className="space-y-2 text-xs font-tactical-mono">
                  <div className="flex items-center justify-between border-b border-[#4b472c] pb-1.5">
                    <dt className="text-[#bdb696]">Коллекция</dt>
                    <dd className="text-[#f2cb46] font-bold">{activeEntry.card.collection}</dd>
                  </div>
                  <div className="flex items-center justify-between border-b border-[#4b472c] pb-1.5">
                    <dt className="text-[#bdb696]">Урон / Защита</dt>
                    <dd className="text-[#f4f1e1] font-bold">
                      ⚔️ {activeEntry.card.damage} / 🛡 {activeEntry.card.defense}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between border-b border-[#4b472c] pb-1.5">
                    <dt className="text-[#bdb696]">Доход карты</dt>
                    <dd className="text-[#9be87a] font-bold">
                      +{getCardIncomePerSecond(activeEntry.card)} кр./с
                    </dd>
                  </div>
                  <div className="flex items-center justify-between border-b border-[#4b472c] pb-1.5">
                    <dt className="text-[#bdb696]">Лимит покупок</dt>
                    <dd
                      className={`font-bold ${
                        limitExhausted ? 'text-rose-300' : 'text-[#ffd84d]'
                      }`}
                    >
                      {usedPurchases} / {effectiveLimit} (осталось {remainingPurchases})
                    </dd>
                  </div>
                  {activeEntry.card.ability && (
                    <div className="flex items-start justify-between gap-3 border-b border-[#4b472c] pb-1.5">
                      <dt className="text-[#bdb696] shrink-0">Способность</dt>
                      <dd className="text-[#9be87a] text-right">{activeEntry.card.ability}</dd>
                    </div>
                  )}
                </dl>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={starsCurrency < activeEntry.offer.costStars || busy || limitExhausted}
                    onClick={() =>
                      onBuyCard(activeEntry.card, 'stars', 0, activeEntry.offer.costStars)
                    }
                    className={`w-full df-btn min-h-[44px] py-2.5 px-4 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 ${
                      starsCurrency >= activeEntry.offer.costStars && !busy && !limitExhausted
                        ? 'df-btn-amber cursor-pointer'
                        : 'opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <Star className="w-4 h-4 fill-current shrink-0" />
                    <span>
                      {limitExhausted
                        ? `Лимит покупок (${effectiveLimit}) исчерпан`
                        : `Купить за ${activeEntry.offer.costStars} звёзд`}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={credits < activeEntry.offer.costCredits || busy || limitExhausted}
                    onClick={() =>
                      onBuyCard(activeEntry.card, 'credits', activeEntry.offer.costCredits, 0)
                    }
                    className={`w-full df-btn min-h-[44px] py-2.5 px-4 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 ${
                      credits >= activeEntry.offer.costCredits && !busy && !limitExhausted
                        ? 'df-btn-green cursor-pointer'
                        : 'opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <Coins className="w-4 h-4 shrink-0" />
                    <span>
                      {limitExhausted
                        ? `Лимит покупок (${effectiveLimit}) исчерпан`
                        : `Купить за ${activeEntry.offer.costCredits.toLocaleString('ru-RU')} кр.`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
