import { useState } from 'react';
import { PackageOpen, RotateCcw, Sparkles } from 'lucide-react';
import type { CardDefinition, PullBatchResult, StarRarity } from '../types/gacha';
import {
  PITY_THRESHOLD,
  PULL_COST_FIVE,
  PULL_COST_SINGLE,
  PULL_COST_TWENTYFIVE,
  filterPoolByCollection,
  getCardEffectiveWeight,
  getCardIncomePerSecond,
  getPullCost,
  getUniqueCollections,
  isCardSoldOut,
} from '../logic/gachaEngine';
import { formatSerialBadge } from '../logic/marketEngine';
import { CardVisual } from './CardVisual';

interface GachaTerminalProps {
  allCards: CardDefinition[];
  credits: number;
  incomePerSecond: number;
  pityCounter: number;
  totalPulls: number;
  ownedCounts: Record<string, number>;
  limitedMinted: Record<string, number>;
  lastPull: PullBatchResult | null;
  isOpening: boolean;
  bonusClaimed: boolean;
  onPull: (count: 1 | 5 | 25, collectionFilter: string) => void;
  onClaimSupply: () => void;
  onGoToUpload: () => void;
  onInspectCard: (card: CardDefinition) => void;
}

export function GachaTerminal({
  allCards,
  credits,
  incomePerSecond,
  pityCounter,
  ownedCounts,
  limitedMinted,
  lastPull,
  isOpening,
  bonusClaimed,
  onPull,
  onClaimSupply,
  onGoToUpload,
  onInspectCard,
}: GachaTerminalProps) {
  const [selectedCollection, setSelectedCollection] = useState<string>('all');
  const gachaPool = allCards.filter((c) => !c.isHiddenInGacha && !isCardSoldOut(c, limitedMinted));
  const collections = getUniqueCollections(gachaPool);
  const activePool = filterPoolByCollection(gachaPool, selectedCollection);

  const rarityRates = ([1, 2, 3, 4, 5, 6, 7] as StarRarity[])
    .map((star) => {
      const matching = activePool.filter((c) => c.stars === star);
      const count = matching.length;
      const weight = matching.reduce((sum, c) => sum + getCardEffectiveWeight(c), 0);
      return { star, count, weight };
    })
    .filter((r) => r.count > 0);

  const totalWeight = rarityRates.reduce((acc, item) => acc + item.weight, 0);
  const pityProgressPct = Math.min(100, Math.round((pityCounter / PITY_THRESHOLD) * 100));

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Simple Controls */}
      <section className="lg:col-span-5 df-panel p-5 flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3 border-b border-[#635d38] pb-3.5">
          <div>
            <h1 className="text-base font-extrabold text-[#f2cb46] df-text-shadow">
              Открытие карточек
            </h1>
            <p className="text-xs text-[#d2ccb0] mt-0.5">
              Выбирайте набор и открывайте новые карты для фарма кредитов
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToUpload}
            className="text-xs font-bold text-[#9be87a] hover:text-white underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
          >
            + Своя карта
          </button>
        </div>

        {/* Collection Filter */}
        <div>
          <span className="block text-xs font-bold text-[#e6e0c5] mb-2">
            Из какой коллекции открывать
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCollection('all')}
              className={`df-btn px-3 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
                selectedCollection === 'all' ? 'df-btn-active-sky' : ''
              }`}
            >
              Все ({gachaPool.length})
            </button>
            {collections.map((col) => {
              const count = gachaPool.filter(
                (c) => c.collection.trim().toLowerCase() === col.toLowerCase()
              ).length;
              return (
                <button
                  key={col}
                  type="button"
                  onClick={() => setSelectedCollection(col)}
                  className={`df-btn px-3 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
                    selectedCollection === col ? 'df-btn-active-sky' : ''
                  }`}
                >
                  {col} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Pull Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={isOpening || credits < PULL_COST_SINGLE}
            onClick={() => onPull(1, selectedCollection)}
            className="df-btn df-btn-green py-3.5 px-3 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          >
            <span className="text-sm font-extrabold whitespace-nowrap">Открыть ×1</span>
            <span className="text-xs font-tactical-mono font-bold text-[#e6ffd9]">
              {PULL_COST_SINGLE} кр.
            </span>
          </button>

          <button
            type="button"
            disabled={isOpening || credits < PULL_COST_FIVE}
            onClick={() => onPull(5, selectedCollection)}
            className="df-btn df-btn-amber py-3.5 px-3 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          >
            <span className="text-sm font-extrabold whitespace-nowrap">Открыть ×5</span>
            <span className="text-xs font-tactical-mono font-bold text-[#fff3d1]">
              {PULL_COST_FIVE} кр.
            </span>
          </button>

          <button
            type="button"
            disabled={isOpening || credits < PULL_COST_TWENTYFIVE}
            onClick={() => onPull(25, selectedCollection)}
            className="df-btn df-btn-amber py-3.5 px-3 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          >
            <span className="text-sm font-extrabold whitespace-nowrap">Открыть ×25</span>
            <span className="text-xs font-tactical-mono font-bold text-[#fff3d1]">
              {PULL_COST_TWENTYFIVE.toLocaleString('ru-RU')} кр.
            </span>
          </button>
        </div>

        {credits < PULL_COST_SINGLE && (
          <div className="df-panel-dark p-3 border-[#d98a18] flex items-center justify-between gap-3">
            <span className="text-xs text-[#f2cb46] font-semibold">
              {bonusClaimed
                ? incomePerSecond > 0
                  ? `Не хватает кредитов — карты приносят +${incomePerSecond} кр./с`
                  : 'Не хватает кредитов на открытие'
                : 'Не хватает кредитов на открытие'}
            </span>
            {!bonusClaimed && (
              <button
                type="button"
                onClick={onClaimSupply}
                className="df-btn df-btn-green px-3 py-1.5 text-xs font-extrabold whitespace-nowrap cursor-pointer"
              >
                +500 кр.
              </button>
            )}
          </div>
        )}

        {/* Simple Pity & Farming Status */}
        <div className="df-panel-dark p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#e6e0c5]">До гарантированной редкой карты</span>
            <span className="text-[#f2cb46] font-tactical-mono font-bold">
              {pityCounter} / {PITY_THRESHOLD}
            </span>
          </div>
          <div
            className="w-full h-3 bg-[#12140d] border border-[#635d38] overflow-hidden"
            role="progressbar"
            aria-valuenow={pityCounter}
            aria-valuemin={0}
            aria-valuemax={PITY_THRESHOLD}
          >
            <div
              className="h-full bg-[#36ac1d] transition-all duration-200"
              style={{ width: `${pityProgressPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs font-tactical-mono text-[#d2ccb0]">
            <span>Карт в наборе: {activePool.length}</span>
            <span className="text-[#9be87a] font-bold">Доход: +{incomePerSecond} кр./с</span>
          </div>
        </div>

        {/* Quiet Inline Drop Chances */}
        <div className="text-xs text-[#bdb696] flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-[#e6e0c5] font-semibold">Шансы:</span>
          {rarityRates.map((r) => {
            const rawPct = totalWeight > 0 ? (r.weight / totalWeight) * 100 : 0;
            const pctStr =
              rawPct < 1
                ? `${rawPct.toFixed(2)}%`
                : rawPct % 1 === 0
                ? `${rawPct}%`
                : `${rawPct.toFixed(1)}%`;
            return (
              <span key={r.star} className="font-tactical-mono">
                {r.star}★ — {pctStr}
              </span>
            );
          })}
        </div>
      </section>

      {/* Right: Result / Preview Stage */}
      <section className="lg:col-span-7 df-panel p-5 min-h-[460px] flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#635d38] pb-3.5 mb-5">
          <div className="flex items-center gap-2">
            <PackageOpen className="w-4 h-4 text-[#f2cb46]" aria-hidden="true" />
            <h2 className="text-sm font-extrabold text-[#f2cb46] df-text-shadow">
              {lastPull && !isOpening ? 'Выпавшие карточки' : 'Доступные карточки в наборе'}
            </h2>
          </div>
          {lastPull && !isOpening && (
            <div className="text-xs font-tactical-mono text-[#9be87a] font-bold">
              Потрачено: {lastPull.spentCredits} кр.
              {lastPull.refundedCredits > 0 ? ` · Возврат за дубли: +${lastPull.refundedCredits}` : ''}
            </div>
          )}
        </div>

        {isOpening ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
            <div className="w-16 h-16 df-panel-dark border-[#f2cb46] flex items-center justify-center mb-4 animate-pulse">
              <Sparkles className="w-8 h-8 text-[#f2cb46]" />
            </div>
            <p className="text-sm font-extrabold text-[#f2cb46] df-text-shadow mb-1">
              Открываем набор...
            </p>
            <p className="text-xs text-[#d2ccb0]">Подождите секунду</p>
          </div>
        ) : lastPull ? (
          <div className="flex-1 flex flex-col justify-between">
            <div
              className={`grid gap-4 ${
                lastPull.items.length === 1
                  ? 'grid-cols-1 max-w-[260px] mx-auto w-full my-auto'
                  : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
              }`}
            >
              {lastPull.items.map((item, idx) => (
                <div
                  key={`${item.card.id}-${idx}`}
                  style={{ animationDelay: `${idx * 65}ms` }}
                  className="animate-card-reveal flex flex-col gap-2"
                >
                  <CardVisual
                    card={item.card}
                    showNewBadge={item.isNew}
                    ownedCount={ownedCounts[item.card.id]}
                    serialLabel={
                      typeof item.serialNumber === 'number'
                        ? formatSerialBadge(item.serialNumber, item.card.maxSupply)
                        : undefined
                    }
                    onClick={() => onInspectCard(item.card)}
                  />
                  <div className="text-center">
                    <p className="text-xs font-bold text-[#f4f1e1] truncate">{item.card.name}</p>
                    {typeof item.serialNumber === 'number' && (
                      <p className="text-[11px] font-tactical-mono font-bold text-[#f472b6]">
                        Номер: {formatSerialBadge(item.serialNumber, item.card.maxSupply)}
                      </p>
                    )}
                    <p className="text-[11px] font-tactical-mono">
                      {item.isNew ? (
                        <span className="text-[#9be87a] font-bold">
                          Новая · +{getCardIncomePerSecond(item.card)}/с
                        </span>
                      ) : (
                        <span className="text-[#f2cb46]">Дубль (+{item.duplicateRefund} кр.)</span>
                      )}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 pt-4 border-t border-[#635d38] flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#d2ccb0]">
                Нажмите на любую карточку, чтобы посмотреть подробности
              </span>
              <button
                type="button"
                disabled={
                  credits <
                  getPullCost(
                    lastPull.items.length === 25 ? 25 : lastPull.items.length === 5 ? 5 : 1
                  )
                }
                onClick={() =>
                  onPull(
                    lastPull.items.length === 25 ? 25 : lastPull.items.length === 5 ? 5 : 1,
                    selectedCollection
                  )
                }
                className="df-btn df-btn-green px-4 py-2 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Открыть ещё ×{lastPull.items.length}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center py-6 text-center">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl w-full mb-5">
              {activePool.slice(0, 8).map((card) => (
                <div key={card.id} className="flex flex-col gap-1.5">
                  <CardVisual
                    card={card}
                    compact
                    onClick={() => onInspectCard(card)}
                  />
                  <span className="text-[11px] font-semibold text-[#e6e0c5] truncate">
                    {card.name}
                  </span>
                </div>
              ))}
            </div>
            <p className="text-sm font-bold text-[#f2cb46] mb-1">
              Всё готово к открытию
            </p>
            <p className="text-xs text-[#d2ccb0] max-w-md">
              Нажмите «Открыть ×1», «Открыть ×5» или «Открыть ×25» слева. Каждая карта в коллекции приносит кредиты каждую секунду.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
