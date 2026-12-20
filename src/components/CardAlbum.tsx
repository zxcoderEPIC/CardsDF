import { useState } from 'react';
import { ChevronRight, Eye, Filter, Trash2, Wrench } from 'lucide-react';
import type { CardDefinition, StarRarity } from '../types/gacha';
import {
  RARITY_LABELS,
  calculateDismantleCredits,
  calculateTotalIncomePerSecond,
  getCardIncomePerSecond,
  getUniqueCollections,
} from '../logic/gachaEngine';

import { formatSerialBadge } from '../logic/marketEngine';

interface CardAlbumProps {
  allCards: CardDefinition[];
  ownedCounts: Record<string, number>;
  ownedSerials: Record<string, number[]>;
  onInspectCard: (card: CardDefinition) => void;
  onDismantleAllDuplicates: () => void;
  onGoToUpload: () => void;
}

export function CardAlbum({
  allCards,
  ownedCounts,
  ownedSerials,
  onInspectCard,
  onDismantleAllDuplicates,
  onGoToUpload,
}: CardAlbumProps) {
  const [ownershipFilter, setOwnershipFilter] = useState<'owned' | 'all' | 'custom'>('owned');
  const [collectionFilter, setCollectionFilter] = useState<string>('all');
  const [starFilter, setStarFilter] = useState<number>(0);

  const collections = getUniqueCollections(allCards);

  const filteredCards = allCards.filter((card) => {
    const count = ownedCounts[card.id] ?? 0;
    if (ownershipFilter === 'owned' && count === 0) return false;
    if (ownershipFilter === 'custom' && !card.isCustom) return false;
    if (
      collectionFilter !== 'all' &&
      card.collection.trim().toLowerCase() !== collectionFilter.toLowerCase()
    ) {
      return false;
    }
    if (starFilter > 0 && card.stars !== starFilter) return false;
    return true;
  });

  const totalDuplicateCredits = allCards.reduce((sum, card) => {
    const owned = ownedCounts[card.id] ?? 0;
    return sum + calculateDismantleCredits(card, owned);
  }, 0);

  const ownedUnique = allCards.filter((c) => (ownedCounts[c.id] ?? 0) > 0).length;
  const totalIncome = calculateTotalIncomePerSecond(allCards, ownedCounts);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      <div className="df-panel p-5 mb-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#635d38] pb-4 mb-4">
          <div>
            <h1 className="text-base font-extrabold text-[#f2cb46] df-text-shadow mb-1">
              Мои карты
            </h1>
            <p className="text-xs text-[#d2ccb0] font-tactical-mono">
              Открыто {ownedUnique} из {allCards.length} · Общий доход:{' '}
              <span className="text-[#9be87a] font-bold">+{totalIncome} кр./с</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {totalDuplicateCredits > 0 && (
              <button
                type="button"
                onClick={onDismantleAllDuplicates}
                className="df-btn df-btn-green px-3 py-2 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Продать дубли (+{totalDuplicateCredits} кр.)</span>
              </button>
            )}

            <button
              type="button"
              onClick={onGoToUpload}
              className="df-btn df-btn-amber px-3.5 py-2 text-xs font-extrabold cursor-pointer whitespace-nowrap"
            >
              + Добавить карту
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-[#f2cb46] mr-1" aria-hidden="true" />
            {(
              [
                { id: 'owned', label: `Имеющиеся (${ownedUnique})` },
                { id: 'all', label: `Все (${allCards.length})` },
                { id: 'custom', label: 'Свои' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOwnershipFilter(tab.id)}
                className={`df-btn px-3 py-1 text-xs font-bold cursor-pointer whitespace-nowrap ${
                  ownershipFilter === tab.id ? 'df-btn-active-sky' : ''
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="album-collection-select" className="text-xs font-bold text-[#d2ccb0]">
              Коллекция:
            </label>
            <select
              id="album-collection-select"
              value={collectionFilter}
              onChange={(e) => setCollectionFilter(e.target.value)}
              className="df-panel-dark text-xs text-[#f4f1e1] px-2.5 py-1.5 focus:outline-none focus:border-[#f2cb46]"
            >
              <option value="all">Все коллекции</option>
              {collections.map((col) => (
                <option key={col} value={col}>
                  {col}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="album-star-select" className="text-xs font-bold text-[#d2ccb0]">
              Редкость:
            </label>
            <select
              id="album-star-select"
              value={starFilter}
              onChange={(e) => setStarFilter(Number(e.target.value))}
              className="df-panel-dark text-xs text-[#f4f1e1] px-2.5 py-1.5 focus:outline-none focus:border-[#f2cb46]"
            >
              <option value={0}>Любая</option>
              {([1, 2, 3, 4, 5, 6] as StarRarity[]).map((s) => (
                <option key={s} value={s}>
                  {s}★ {RARITY_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Single-Column Card Buttons List */}
      {filteredCards.length === 0 ? (
        <div className="df-panel p-10 text-center">
          <Trash2 className="w-8 h-8 text-[#bdb696] mx-auto mb-3" />
          <p className="text-sm font-extrabold text-[#f2cb46] mb-1">
            {ownershipFilter === 'owned' && ownedUnique === 0
              ? 'У вас пока нет открытых карт'
              : 'По этим фильтрам карт пока нет'}
          </p>
          <p className="text-xs text-[#d2ccb0] mb-4">
            Откройте наборы во вкладке «Открыть карты», добавьте свою карточку или посмотрите все карты в базе.
          </p>
          {ownershipFilter !== 'all' && (
            <button
              type="button"
              onClick={() => {
                setOwnershipFilter('all');
                setCollectionFilter('all');
                setStarFilter(0);
              }}
              className="df-btn df-btn-amber px-4 py-2 text-xs font-extrabold cursor-pointer"
            >
              Показать все карты ({allCards.length})
            </button>
          )}
        </div>
      ) : (
        <div className="df-panel p-4">
          <div className="flex items-center justify-between text-xs text-[#d2ccb0] mb-3 px-1">
            <span className="font-bold text-[#f2cb46]">
              {ownershipFilter === 'owned'
                ? `Имеющиеся карты (${filteredCards.length})`
                : `Список карт (${filteredCards.length})`}
            </span>
            <span>Нажмите на карту, чтобы посмотреть её фото и характеристики</span>
          </div>

          <div className="flex flex-col gap-2.5">
            {filteredCards.map((card) => {
              const count = ownedCounts[card.id] ?? 0;
              const isOwned = count > 0;
              const income = getCardIncomePerSecond(card);

              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onInspectCard(card)}
                  className={`df-btn w-full px-4 py-3 text-left flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 cursor-pointer ${
                    isOwned ? '' : 'opacity-80'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-extrabold text-[#f4f1e1]">
                        {card.name}
                      </span>
                      <span className="text-xs font-tactical-mono font-bold text-[#ffd84d] shrink-0">
                        {card.stars}★
                      </span>
                      {(card.maxSupply || card.isNft || (ownedSerials[card.id]?.length ?? 0) > 0) && (
                        <span className="text-xs font-tactical-mono font-bold text-[#f472b6] shrink-0">
                          {ownedSerials[card.id]?.length
                            ? `${card.isNft && !card.maxSupply ? 'NFT ' : ''}${ownedSerials[card.id]
                                .map((s) => formatSerialBadge(s, card.maxSupply))
                                .join(', ')}`
                            : card.maxSupply
                            ? `лимит /${card.maxSupply}`
                            : '✦ NFT'}
                        </span>
                      )}
                      <span className="text-xs text-[#d2ccb0] shrink-0">
                        · {card.collection}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 shrink-0 text-xs font-tactical-mono">
                    <div className="flex items-center gap-2.5">
                      <span className="text-[#9be87a] font-bold">+{income}/с</span>
                      <span className={isOwned ? 'text-[#f2cb46] font-bold' : 'text-[#bdb696]'}>
                        {isOwned ? `×${count}` : 'Не открыта'}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 bg-[#222719] border border-[#635d38] px-2.5 py-1 text-[#f4f1e1] font-sans font-bold whitespace-nowrap">
                      <Eye className="w-3.5 h-3.5 text-[#f2cb46]" />
                      <span>Фото и статы</span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#d2ccb0]" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
