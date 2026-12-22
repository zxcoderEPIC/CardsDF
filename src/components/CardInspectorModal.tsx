import { useEffect, useState } from 'react';
import { Shield, Star, Sword, Trash2, Users, Wrench, X } from 'lucide-react';
import type { CardDefinition } from '../types/gacha';
import type { PublicCardHolderSearchGroup } from '../logic/leaderboardEngine';
import {
  RARITY_LABELS,
  calculateDismantleCredits,
  getCardIncomePerSecond,
} from '../logic/gachaEngine';
import { CardVisual } from './CardVisual';

import { formatSerialBadge } from '../logic/marketEngine';

interface CardInspectorModalProps {
  card: CardDefinition | null;
  ownedCount: number;
  ownedSerials?: number[];
  limitedMintedCount?: number;
  onClose: () => void;
  onDismantleDuplicates?: (card: CardDefinition) => void;
  onDeleteCustomCard?: (cardId: string) => void;
}

export function CardInspectorModal({
  card,
  ownedCount,
  ownedSerials,
  limitedMintedCount = 0,
  onClose,
  onDismantleDuplicates,
  onDeleteCustomCard,
}: CardInspectorModalProps) {
  const [holderGroup, setHolderGroup] = useState<PublicCardHolderSearchGroup | null>(null);
  const [holdersLoading, setHoldersLoading] = useState(false);

  useEffect(() => {
    if (!card) {
      setHolderGroup(null);
      setHoldersLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setHoldersLoading(true);
    setHolderGroup(null);

    fetch(`/api/cards/holders?cardId=${encodeURIComponent(card.id)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { groups?: PublicCardHolderSearchGroup[] } | null) => {
        if (cancelled) return;
        setHolderGroup(payload?.groups?.[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setHolderGroup(null);
      })
      .finally(() => {
        if (!cancelled) setHoldersLoading(false);
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelled = true;
      controller.abort();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [card, onClose]);

  if (!card) return null;

  const dismantleGain = calculateDismantleCredits(card, ownedCount);
  const firstSerialBadge =
    (typeof card.maxSupply === 'number' || card.isNft) && ownedSerials && ownedSerials.length > 0
      ? formatSerialBadge(ownedSerials[0], card.maxSupply)
      : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Карточка ${card.name}`}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="df-panel max-w-2xl w-full p-5 grid grid-cols-1 sm:grid-cols-12 gap-5 max-h-[92vh] overflow-y-auto animate-modal-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:col-span-5 max-w-[260px] mx-auto w-full animate-card-reveal">
          <CardVisual
            card={card}
            ownedCount={ownedCount > 0 ? ownedCount : undefined}
            serialLabel={firstSerialBadge}
          />
        </div>

        <div className="sm:col-span-7 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2 border-b border-[#635d38] pb-3 mb-4">
              <div>
                <h2 className="text-base font-extrabold text-[#f4f1e1] df-text-shadow">{card.name}</h2>
                <div className="flex items-center gap-1 mt-1 flex-wrap">
                  {Array.from({ length: card.stars }).map((_, i) => (
                    <Star key={i} className="w-3.5 h-3.5 fill-[#f2cb46] text-[#f2cb46]" />
                  ))}
                  <span className="text-xs font-tactical-mono text-[#f2cb46] ml-1">
                    {RARITY_LABELS[card.stars]}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть просмотр карточки"
                className="df-btn p-1.5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 mb-4">
              <div className="df-panel-dark p-3 flex items-center justify-between">
                <span className="text-xs text-[#d2ccb0] flex items-center gap-1.5">
                  <Sword className="w-4 h-4 text-rose-400" /> Урон
                </span>
                <span className="text-base font-bold font-tactical-mono text-[#f4f1e1]">
                  {card.damage}
                </span>
              </div>
              <div className="df-panel-dark p-3 flex items-center justify-between">
                <span className="text-xs text-[#d2ccb0] flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-[#8ad4f5]" /> Защита
                </span>
                <span className="text-base font-bold font-tactical-mono text-[#f4f1e1]">
                  {card.defense}
                </span>
              </div>
            </div>

            <dl className="space-y-2 text-xs font-tactical-mono mb-4">
              <div className="flex items-center justify-between border-b border-[#4b472c] pb-1.5">
                <dt className="text-[#bdb696]">Класс</dt>
                <dd className="text-[#f4f1e1]">{card.cardClass}</dd>
              </div>
              <div className="flex items-center justify-between border-b border-[#4b472c] pb-1.5">
                <dt className="text-[#bdb696]">Коллекция</dt>
                <dd className="text-[#f2cb46]">{card.collection}</dd>
              </div>
              {card.isNft && (
                <div className="flex items-center justify-between border-b border-[#4b472c] pb-1.5">
                  <dt className="text-[#bdb696]">Формат</dt>
                  <dd className="text-[#7dd3fc] font-bold">✦ NFT</dd>
                </div>
              )}
              {card.ability && (
                <div className="flex items-start justify-between gap-3 border-b border-[#4b472c] pb-1.5">
                  <dt className="text-[#bdb696] shrink-0">Способность</dt>
                  <dd className="text-[#ffd84d] text-right">{card.ability}</dd>
                </div>
              )}
              {typeof card.maxSupply === 'number' && (
                <div className="flex items-center justify-between border-b border-[#4b472c] pb-1.5">
                  <dt className="text-[#bdb696]">Лимитированный тираж</dt>
                  <dd className="text-[#f472b6] font-bold">
                    {limitedMintedCount} / {card.maxSupply} выбито
                  </dd>
                </div>
              )}
              {card.isNft && typeof card.maxSupply !== 'number' && limitedMintedCount > 0 && (
                <div className="flex items-center justify-between border-b border-[#4b472c] pb-1.5">
                  <dt className="text-[#bdb696]">Выпущено NFT</dt>
                  <dd className="text-[#7dd3fc] font-bold">{limitedMintedCount} экз.</dd>
                </div>
              )}
              {ownedSerials && ownedSerials.length > 0 && (
                <div className="flex items-start justify-between gap-3 border-b border-[#4b472c] pb-1.5">
                  <dt className="text-[#bdb696] shrink-0">Ваши номера</dt>
                  <dd className="text-[#ffd84d] font-bold text-right">
                    {ownedSerials.map((s) => formatSerialBadge(s, card.maxSupply)).join(', ')}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between border-b border-[#4b472c] pb-1.5">
                <dt className="text-[#bdb696]">В наличии</dt>
                <dd className="text-[#9be87a]">{ownedCount} шт.</dd>
              </div>
              <div className="flex items-center justify-between border-b border-[#4b472c] pb-1.5">
                <dt className="text-[#bdb696]">Доход карты</dt>
                <dd className="text-[#9be87a] font-bold">
                  +{getCardIncomePerSecond(card)} кр./с
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#bdb696]">Источник</dt>
                <dd className="text-[#f4f1e1]">
                  {card.isCustom ? 'Добавлена вами' : 'Стартовый набор'}
                </dd>
              </div>
            </dl>

            <div className="df-panel-dark p-3 mb-4 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#ffd84d]">
                <span className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>У кого есть у игроков</span>
                </span>
                {holderGroup && (
                  <span className="font-tactical-mono text-[11px] text-[#bdb696]">
                    {holderGroup.totalHolders} игр. · {holderGroup.totalCopies} шт.
                  </span>
                )}
              </div>

              {holdersLoading && (
                <div className="text-[11px] font-tactical-mono text-[#bdb696]">
                  Поиск владельцев...
                </div>
              )}

              {!holdersLoading && (!holderGroup || holderGroup.holders.length === 0) && (
                <div className="text-[11px] font-tactical-mono text-[#bdb696]">
                  Пока ни у кого из игроков нет этой карты.
                </div>
              )}

              {!holdersLoading && holderGroup && holderGroup.holders.length > 0 && (
                <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                  {holderGroup.holders.map((holder, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 text-[11px] font-tactical-mono bg-[#151811] border border-[#4b472c] px-2 py-1"
                    >
                      <span className="text-[#f4f1e1] truncate">
                        {idx + 1}. {holder.displayName}
                      </span>
                      <span className="text-[#9be87a] font-bold shrink-0">
                        {holder.serialNumbers.length > 0 && (
                          <span className="text-[#ffd84d] mr-1.5">
                            {holder.serialNumbers
                              .map((s) => formatSerialBadge(s, card.maxSupply))
                              .join(', ')}
                          </span>
                        )}
                        ×{holder.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {dismantleGain > 0 && onDismantleDuplicates && (
              <button
                type="button"
                onClick={() => onDismantleDuplicates(card)}
                className="df-btn df-btn-green px-3 py-2 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Продать дубли (+{dismantleGain} кр.)</span>
              </button>
            )}

            {card.isCustom && onDeleteCustomCard && (
              <button
                type="button"
                onClick={() => onDeleteCustomCard(card.id)}
                className="df-btn bg-rose-900 border-rose-500 text-rose-100 px-3 py-2 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Удалить карту</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

