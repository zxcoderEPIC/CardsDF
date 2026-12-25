import { useMemo, useState } from 'react';
import {
  Coins,
  RefreshCw,
  Search,
  ShoppingCart,
  Store,
  Tag,
  XCircle,
} from 'lucide-react';
import type { CardDefinition, MarketListing } from '../types/gacha';
import {
  MIN_MARKET_PRICE,
  MIN_MARKET_STARS,
  formatSerialBadge,
  isEligibleForMarket,
} from '../logic/marketEngine';
import { matchesCardSearchQuery } from '../logic/leaderboardEngine';
import { CardVisual } from './CardVisual';

interface MarketViewProps {
  allCards: CardDefinition[];
  ownedCounts: Record<string, number>;
  ownedSerials: Record<string, number[]>;
  credits: number;
  playerId: string;
  playerName: string;
  listings: MarketListing[];
  recentSales: MarketListing[];
  pendingPayout: number;
  loading: boolean;
  onChangePlayerName: (name: string) => void;
  onRefresh: () => void;
  onClaimPayout: () => Promise<void>;
  onCreateListing: (params: {
    card: CardDefinition;
    price: number;
    serialNumber?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onBuyListing: (listing: MarketListing) => Promise<{ ok: boolean; error?: string }>;
  onCancelListing: (listing: MarketListing) => Promise<{ ok: boolean; error?: string }>;
  onInspectCard: (card: CardDefinition) => void;
}

export function MarketView({
  allCards,
  ownedCounts,
  ownedSerials,
  credits,
  playerId,
  playerName,
  listings,
  recentSales,
  pendingPayout,
  loading,
  onChangePlayerName,
  onRefresh,
  onClaimPayout,
  onCreateListing,
  onBuyListing,
  onCancelListing,
  onInspectCard,
}: MarketViewProps) {
  const [section, setSection] = useState<'browse' | 'sell' | 'history'>('browse');
  const [starFilter, setStarFilter] = useState<0 | 4 | 5 | 6 | 7>(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCardId, setSelectedCardId] = useState('');
  const [selectedSerial, setSelectedSerial] = useState<string>('');
  const [priceInput, setPriceInput] = useState('5000');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const cardById = useMemo(
    () => new Map(allCards.map((c) => [c.id, c])),
    [allCards]
  );

  const eligibleOwnedCards = useMemo(
    () =>
      allCards.filter((c) => {
        if (!isEligibleForMarket(c)) return false;
        const qty = ownedCounts[c.id] ?? 0;
        if (qty <= 0) return false;
        if (typeof c.maxSupply === 'number' || (c.isNft && (ownedSerials[c.id]?.length ?? 0) > 0)) {
          return (ownedSerials[c.id]?.length ?? 0) > 0;
        }
        return true;
      }),
    [allCards, ownedCounts, ownedSerials]
  );

  const activeSellCard = useMemo(
    () => eligibleOwnedCards.find((c) => c.id === selectedCardId) ?? eligibleOwnedCards[0] ?? null,
    [eligibleOwnedCards, selectedCardId]
  );

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listings.filter((l) => {
      if (starFilter > 0 && l.stars !== starFilter) return false;
      if (!q) return true;
      const card = cardById.get(l.cardId);
      if (card && matchesCardSearchQuery(card, q)) return true;
      return (
        l.cardName.toLowerCase().includes(q) ||
        l.sellerName.toLowerCase().includes(q) ||
        `#${l.shortCode}`.includes(q)
      );
    });
  }, [listings, starFilter, searchQuery, cardById]);

  const showMessage = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 4000);
  };

  const handleSubmitListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSellCard) return;
    const numericPrice = Math.floor(Number(priceInput));
    if (!Number.isFinite(numericPrice) || numericPrice < MIN_MARKET_PRICE) {
      showMessage('err', `Укажите цену не меньше ${MIN_MARKET_PRICE} кр.`);
      return;
    }

    let serialNumber: number | undefined;
    if (
      typeof activeSellCard.maxSupply === 'number' ||
      (activeSellCard.isNft && (ownedSerials[activeSellCard.id]?.length ?? 0) > 0)
    ) {
      const availableSerials = ownedSerials[activeSellCard.id] ?? [];
      const chosen = Number(selectedSerial);
      serialNumber =
        selectedSerial && availableSerials.includes(chosen)
          ? chosen
          : availableSerials[0];
    }

    setBusyId('create');
    const result = await onCreateListing({
      card: activeSellCard,
      price: numericPrice,
      serialNumber,
    });
    setBusyId(null);

    if (result.ok) {
      showMessage(
        'ok',
        `Карта «${activeSellCard.name}» выставлена на рынок за ${numericPrice.toLocaleString('ru-RU')} кр.`
      );
      setSelectedSerial('');
      setSection('browse');
    } else {
      showMessage('err', result.error || 'Не удалось выставить карту.');
    }
  };

  const handleBuy = async (listing: MarketListing) => {
    setBusyId(listing.id);
    const result = await onBuyListing(listing);
    setBusyId(null);
    if (result.ok) {
      showMessage(
        'ok',
        `Вы купили «${listing.cardName}» за ${listing.price.toLocaleString('ru-RU')} кр.!`
      );
    } else {
      showMessage('err', result.error || 'Не удалось купить лот.');
    }
  };

  const handleCancel = async (listing: MarketListing) => {
    setBusyId(listing.id);
    const result = await onCancelListing(listing);
    setBusyId(null);
    if (result.ok) {
      showMessage('ok', `Лот #${listing.shortCode} снят с продажи и возвращён в коллекцию.`);
    } else {
      showMessage('err', result.error || 'Не удалось снять лот.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
      {/* Header */}
      <div className="df-panel p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#635d38] pb-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 df-panel-dark border-[#f2cb46] flex items-center justify-center shrink-0">
              <Store className="w-6 h-6 text-[#f2cb46]" />
            </div>
            <div>
              <h1 className="text-base sm:text-xl font-extrabold text-[#f2cb46] df-text-shadow">
                Рынок игроков (от {MIN_MARKET_STARS}★)
              </h1>
              <p className="text-xs sm:text-sm text-[#e6e0c5] mt-0.5">
                Продавайте свои карты 4★ и 5★ по своей цене и покупайте редкие карты у других игроков.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 font-tactical-mono text-xs">
            <div className="df-panel-dark px-3 py-2 flex items-center gap-2 text-[#ffd84d]">
              <Coins className="w-4 h-4 text-[#ffd84d]" />
              <span className="font-bold">{credits.toLocaleString('ru-RU')} кр.</span>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="df-btn px-3 py-2 flex items-center gap-1.5 font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Обновить</span>
            </button>
          </div>
        </div>

        {/* Pending payout banner for web sellers */}
        {pendingPayout > 0 && (
          <div className="df-panel-dark border-2 border-[#9be87a] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs sm:text-sm text-[#e6ffd9] font-bold">
              Ваши карты купили на рынке! К получению:{' '}
              <span className="text-[#9be87a] font-tactical-mono">
                +{pendingPayout.toLocaleString('ru-RU')} кр.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void onClaimPayout()}
              className="df-btn df-btn-green px-4 py-2 text-xs font-extrabold cursor-pointer"
            >
              Забрать кредиты
            </button>
          </div>
        )}

        {/* Controls row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSection('browse')}
              className={`df-btn px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                section === 'browse' ? 'df-btn-green' : ''
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Лоты ({listings.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('sell')}
              className={`df-btn px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                section === 'sell' ? 'df-btn-amber' : ''
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Продать карту 4★+ ({eligibleOwnedCards.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('history')}
              className={`df-btn px-3.5 py-2 text-xs font-bold cursor-pointer ${
                section === 'history' ? 'df-btn-active-sky' : ''
              }`}
            >
              Недавние продажи ({recentSales.length})
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#d2ccb0]">
            <span>Ваш ник:</span>
            <input
              type="text"
              value={playerName}
              maxLength={24}
              onChange={(e) => onChangePlayerName(e.target.value)}
              placeholder="Игрок"
              className="df-panel-dark px-2.5 py-1.5 text-xs text-[#f4f1e1] w-36 focus:outline-none focus:border-[#f2cb46]"
            />
          </label>
        </div>

        {feedback && (
          <div
            className={`px-3.5 py-2.5 text-xs font-bold border animate-feedback-pop ${
              feedback.type === 'ok'
                ? 'bg-emerald-950/70 border-emerald-500 text-emerald-200'
                : 'bg-rose-950/70 border-rose-500 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Browse active listings */}
      {section === 'browse' && (
        <div className="space-y-4 animate-view-enter">
          <div className="df-panel p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {([0, 4, 5, 6, 7] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStarFilter(s)}
                  className={`df-btn px-3 py-1.5 text-xs font-bold cursor-pointer ${
                    starFilter === s ? 'df-btn-active-sky' : ''
                  }`}
                >
                  {s === 0 ? 'Все (4★+)' : `${s}★`}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#bdb696] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск карты или продавца..."
                className="df-panel-dark w-full pl-8 pr-3 py-1.5 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
              />
            </div>
          </div>

          {filteredListings.length === 0 ? (
            <div className="df-panel p-10 text-center space-y-2">
              <Store className="w-9 h-9 text-[#bdb696] mx-auto" />
              <p className="text-sm font-extrabold text-[#f2cb46]">
                Активных лотов пока нет
              </p>
              <p className="text-xs text-[#d2ccb0]">
                Выставьте свою первую карту от 4★ во вкладке «Продать карту 4★+» или в Telegram-боте командой /sell.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredListings.map((listing, idx) => {
                const card = cardById.get(listing.cardId);
                const isMine = listing.sellerId === playerId;
                const canAfford = credits >= listing.price;
                const serialText =
                  typeof listing.serialNumber === 'number'
                    ? formatSerialBadge(listing.serialNumber, card?.maxSupply)
                    : '';

                return (
                  <div
                    key={listing.id}
                    style={{ animationDelay: `${Math.min(idx, 8) * 35}ms` }}
                    className="df-panel p-4 flex flex-col justify-between gap-3 animate-card-reveal transition-colors duration-150 hover:border-[#c8b252]"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-tactical-mono">
                        <span className="text-[#d2ccb0]">Лот #{listing.shortCode}</span>
                        <span className="text-[#ffd84d] font-bold">
                          {'★'.repeat(listing.stars)}
                        </span>
                      </div>

                      {card && (
                        <div className="max-w-[190px] mx-auto">
                          <CardVisual
                            card={card}
                            compact
                            serialLabel={serialText || undefined}
                            onClick={() => onInspectCard(card)}
                          />
                        </div>
                      )}

                      <div className="space-y-0.5 text-center">
                        <h3 className="text-sm font-extrabold text-[#f4f1e1] truncate">
                          {listing.cardName}
                        </h3>
                        {serialText && (
                          <p className="text-xs font-tactical-mono font-bold text-[#f472b6]">
                            {card?.maxSupply ? `Лимит номер: ${serialText}` : `NFT номер: ${serialText}`}
                          </p>
                        )}
                        <p className="text-xs text-[#d2ccb0]">
                          Продавец: <span className="text-[#f4f1e1]">{listing.sellerName}</span>
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[#635d38]">
                      <div className="text-center font-tactical-mono text-sm font-bold text-[#ffd84d]">
                        {listing.price.toLocaleString('ru-RU')} кр.
                      </div>

                      {isMine ? (
                        <button
                          type="button"
                          disabled={busyId === listing.id}
                          onClick={() => void handleCancel(listing)}
                          className="df-btn bg-rose-900 border-rose-500 text-rose-100 w-full py-2 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Снять с продажи</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!canAfford || busyId === listing.id}
                          onClick={() => void handleBuy(listing)}
                          className={`df-btn w-full py-2 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                            canAfford ? 'df-btn-green' : 'opacity-60 cursor-not-allowed'
                          }`}
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                          <span>
                            {canAfford ? 'Купить карту' : 'Недостаточно кредитов'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Sell own 4★+ card */}
      {section === 'sell' && (
        <div className="df-panel p-5 max-w-3xl animate-view-enter">
          {eligibleOwnedCards.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <Tag className="w-8 h-8 text-[#bdb696] mx-auto" />
              <p className="text-sm font-extrabold text-[#f2cb46]">
                У вас пока нет карт от {MIN_MARKET_STARS}★ для продажи
              </p>
              <p className="text-xs text-[#d2ccb0]">
                На рынке разрешено продавать карты редкостью от 4★ и выше. Выбейте их в гаче или купите в магазине.
              </p>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleSubmitListing(e)}
              className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start"
            >
              <div className="md:col-span-5 max-w-[230px] mx-auto w-full">
                {activeSellCard && (
                  <CardVisual
                    card={activeSellCard}
                    ownedCount={ownedCounts[activeSellCard.id]}
                    serialLabel={
                      (activeSellCard.maxSupply || activeSellCard.isNft) &&
                      (ownedSerials[activeSellCard.id]?.length ?? 0) > 0
                        ? formatSerialBadge(
                            Number(selectedSerial) || ownedSerials[activeSellCard.id]![0],
                            activeSellCard.maxSupply
                          )
                        : undefined
                    }
                  />
                )}
              </div>

              <div className="md:col-span-7 space-y-4">
                <div>
                  <label
                    htmlFor="market-card-select"
                    className="block text-xs font-bold text-[#e6e0c5] mb-1.5"
                  >
                    Выберите карту (4★+)
                  </label>
                  <select
                    id="market-card-select"
                    value={activeSellCard?.id ?? ''}
                    onChange={(e) => {
                      setSelectedCardId(e.target.value);
                      setSelectedSerial('');
                    }}
                    className="df-panel-dark w-full px-3 py-2 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                  >
                    {eligibleOwnedCards.map((card) => (
                      <option key={card.id} value={card.id}>
                        {card.name} ({card.stars}★) — {ownedCounts[card.id] ?? 0} шт.
                      </option>
                    ))}
                  </select>
                </div>

                {activeSellCard &&
                  (typeof activeSellCard.maxSupply === 'number' ||
                    (activeSellCard.isNft &&
                      (ownedSerials[activeSellCard.id]?.length ?? 0) > 0)) && (
                  <div>
                    <label
                      htmlFor="market-serial-select"
                      className="block text-xs font-bold text-[#f472b6] mb-1.5"
                    >
                      Серийный номер экземпляра
                    </label>
                    <select
                      id="market-serial-select"
                      value={selectedSerial || String(ownedSerials[activeSellCard.id]?.[0] ?? '')}
                      onChange={(e) => setSelectedSerial(e.target.value)}
                      className="df-panel-dark w-full px-3 py-2 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f472b6]"
                    >
                      {(ownedSerials[activeSellCard.id] ?? []).map((num) => (
                        <option key={num} value={num}>
                          {formatSerialBadge(num, activeSellCard.maxSupply)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="market-price-input"
                    className="block text-xs font-bold text-[#e6e0c5] mb-1.5"
                  >
                    Ваша цена продажи (в кредитах)
                  </label>
                  <input
                    id="market-price-input"
                    type="number"
                    min={MIN_MARKET_PRICE}
                    max={10000000}
                    step={1}
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    className="df-panel-dark w-full px-3 py-2 text-sm font-tactical-mono text-[#ffd84d] focus:outline-none focus:border-[#f2cb46]"
                  />
                  <p className="text-[11px] text-[#bdb696] mt-1">
                    После выставления карта временно спишется из коллекции, пока её не купят или вы не снимете лот.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={busyId === 'create'}
                  className="df-btn df-btn-amber w-full py-3 text-xs sm:text-sm font-extrabold cursor-pointer"
                >
                  {busyId === 'create' ? 'Публикация...' : 'Выставить на рынок'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Recent sales history */}
      {section === 'history' && (
        <div className="df-panel p-4 animate-view-enter">
          {recentSales.length === 0 ? (
            <p className="text-xs text-[#d2ccb0] text-center py-6">
              Продаж на рынке пока не было.
            </p>
          ) : (
            <div className="space-y-2">
              {recentSales.map((sale) => {
                const card = cardById.get(sale.cardId);
                const serialText =
                  typeof sale.serialNumber === 'number'
                    ? ` ${formatSerialBadge(sale.serialNumber, card?.maxSupply)}`
                    : '';
                return (
                  <div
                    key={sale.id}
                    className="df-panel-dark px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-tactical-mono"
                  >
                    <div>
                      <span className="text-[#f4f1e1] font-bold">
                        {sale.cardName} ({sale.stars}★){serialText}
                      </span>
                      <span className="text-[#bdb696] ml-2">
                        {sale.sellerName} → {sale.buyerName || 'игрок'}
                      </span>
                    </div>
                    <span className="text-[#9be87a] font-bold">
                      {sale.price.toLocaleString('ru-RU')} кр.
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
