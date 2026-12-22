import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Coins,
  Inbox,
  RefreshCw,
  Search,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import type { CardDefinition, TradeOffer, TradeSide } from '../types/gacha';
import type { TradeDirectoryCardEntry, TradePlayerDirectoryEntry } from '../logic/tradeEngine';
import { formatSerialBadge } from '../logic/marketEngine';
import type { TradesBucketState } from '../utils/onlineSocket';
import { buildAuthHeaders } from '../utils/telegramAuth';
import { tacticalAudio } from '../utils/audio';
import { CardVisual } from './CardVisual';

interface TradeViewProps {
  allCards: CardDefinition[];
  playerId: string;
  playerName: string;
  isTelegramUser: boolean;
  credits: number;
  ownedCounts: Record<string, number>;
  ownedSerials: Record<string, number[]>;
  trades: TradesBucketState;
  connected: boolean;
  onInspectCard: (card: CardDefinition) => void;
  onSyncAfterTrade: () => Promise<void> | void;
}

const STATUS_META: Record<
  TradeOffer['status'],
  { label: string; className: string }
> = {
  pending: {
    label: 'Ожидает',
    className: 'bg-[#3e361a] text-[#ffd84d] border border-[#9f8433]',
  },
  accepted: {
    label: 'Выполнен',
    className: 'bg-[#1c3a16] text-[#9be87a] border border-[#3d8b29]',
  },
  declined: {
    label: 'Отклонён',
    className: 'bg-[#3d1c1c] text-[#f7a8a8] border border-[#8e3a3a]',
  },
  cancelled: {
    label: 'Отменён',
    className: 'bg-[#2a2c24] text-[#c7c2aa] border border-[#595434]',
  },
};

export function TradeView({
  allCards,
  playerId,
  playerName,
  isTelegramUser,
  credits,
  ownedCounts,
  ownedSerials,
  trades,
  connected,
  onInspectCard,
  onSyncAfterTrade,
}: TradeViewProps) {
  const [section, setSection] = useState<'create' | 'incoming' | 'outgoing'>(() =>
    trades.incoming.length > 0 ? 'incoming' : 'create'
  );
  const [players, setPlayers] = useState<TradePlayerDirectoryEntry[]>([]);
  const [playersLoading, setPlayersLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTargetId, setSelectedTargetId] = useState<string>('');

  // Trade composer state
  const [requestCardId, setRequestCardId] = useState<string>('');
  const [requestSerial, setRequestSerial] = useState<string>('');
  const [requestCreditsInput, setRequestCreditsInput] = useState<string>('');

  const [offerCardId, setOfferCardId] = useState<string>('');
  const [offerSerial, setOfferSerial] = useState<string>('');
  const [offerCreditsInput, setOfferCreditsInput] = useState<string>('');
  const [noteInput, setNoteInput] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [busyTradeId, setBusyTradeId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const cardById = useMemo(
    () => new Map(allCards.map((c) => [c.id, c])),
    [allCards]
  );

  const showMessage = useCallback((type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 5000);
  }, []);

  const loadPlayers = useCallback(
    async (queryText: string) => {
      setPlayersLoading(true);
      try {
        const qs = new URLSearchParams({
          playerId,
          q: queryText.trim(),
        });
        const res = await fetch(`/api/trades/players?${qs.toString()}`, {
          headers: buildAuthHeaders(),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { players?: TradePlayerDirectoryEntry[] };
        const list = Array.isArray(data.players) ? data.players : [];
        setPlayers(list);
        setSelectedTargetId((prev) =>
          prev && list.some((p) => p.playerId === prev) ? prev : list[0]?.playerId ?? ''
        );
      } catch {
        // Ignore transient offline errors
      } finally {
        setPlayersLoading(false);
      }
    },
    [playerId]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPlayers(searchQuery);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery, loadPlayers]);

  const selectedTarget = useMemo(
    () => players.find((p) => p.playerId === selectedTargetId) ?? null,
    [players, selectedTargetId]
  );

  const myCardsList = useMemo<TradeDirectoryCardEntry[]>(() => {
    const entries: TradeDirectoryCardEntry[] = [];
    for (const card of allCards) {
      const qty = Math.max(0, Math.floor(ownedCounts[card.id] ?? 0));
      if (qty <= 0) continue;
      const rawSerials = ownedSerials[card.id] ?? [];
      const serialNumbers = [...rawSerials]
        .filter((n) => Number.isInteger(n) && n > 0)
        .sort((a, b) => a - b);
      entries.push({
        cardId: card.id,
        cardName: card.name,
        stars: card.stars,
        imageUrl: card.imageUrl,
        ...(card.isNft ? { isNft: true } : {}),
        ...(typeof card.maxSupply === 'number' ? { maxSupply: card.maxSupply } : {}),
        count: qty,
        serialNumbers,
      });
    }
    return entries.sort((a, b) => b.stars - a.stars || a.cardName.localeCompare(b.cardName, 'ru'));
  }, [allCards, ownedCounts, ownedSerials]);

  const selectedRequestCard = useMemo(
    () => selectedTarget?.cards.find((c) => c.cardId === requestCardId) ?? null,
    [selectedTarget, requestCardId]
  );

  const selectedOfferCard = useMemo(
    () => myCardsList.find((c) => c.cardId === offerCardId) ?? null,
    [myCardsList, offerCardId]
  );

  // Reset requested card if switching player
  useEffect(() => {
    setRequestCardId('');
    setRequestSerial('');
    setRequestCreditsInput('');
  }, [selectedTargetId]);

  // Clear offered card selection if it leaves inventory after a trade/sync
  useEffect(() => {
    if (offerCardId && !myCardsList.some((c) => c.cardId === offerCardId)) {
      setOfferCardId('');
      setOfferSerial('');
    }
  }, [myCardsList, offerCardId]);

  const parsePositiveInt = (val: string): number => {
    const n = Math.floor(Number(val));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const offerCreditsNum = parsePositiveInt(offerCreditsInput);
  const requestCreditsNum = parsePositiveInt(requestCreditsInput);

  const hasOfferAsset = Boolean(selectedOfferCard) || offerCreditsNum > 0;
  const hasRequestAsset = Boolean(selectedRequestCard) || requestCreditsNum > 0;
  const canSubmit = Boolean(selectedTarget && hasOfferAsset && hasRequestAsset && !submitting);

  const handleSubmitTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTarget) {
      showMessage('err', 'Выберите игрока для трейда.');
      return;
    }
    if (!hasOfferAsset || !hasRequestAsset) {
      showMessage(
        'err',
        'Укажите карту или сумму кредитов с обеих сторон (что предлагаете и что хотите получить).'
      );
      return;
    }
    if (offerCreditsNum > credits) {
      showMessage(
        'err',
        `Недостаточно кредитов для предложения (ваш баланс: ${credits.toLocaleString('ru-RU')} кр.).`
      );
      return;
    }
    if (requestCreditsNum > selectedTarget.credits) {
      showMessage(
        'err',
        `У игрока ${selectedTarget.displayName} только ${selectedTarget.credits.toLocaleString('ru-RU')} кр.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const parsedOfferSerial =
        selectedOfferCard && selectedOfferCard.serialNumbers.length > 0
          ? Number(offerSerial) || selectedOfferCard.serialNumbers[0]
          : undefined;
      const parsedRequestSerial =
        selectedRequestCard && selectedRequestCard.serialNumbers.length > 0
          ? Number(requestSerial) || selectedRequestCard.serialNumbers[0]
          : undefined;

      const res = await fetch('/api/trades', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          fromPlayerId: playerId,
          fromPlayerName: playerName.trim() || 'Игрок',
          toPlayerId: selectedTarget.playerId,
          offerCredits: offerCreditsNum,
          offerCardId: selectedOfferCard?.cardId,
          offerSerialNumber: parsedOfferSerial,
          requestCredits: requestCreditsNum,
          requestCardId: selectedRequestCard?.cardId,
          requestSerialNumber: parsedRequestSerial,
          note: noteInput.trim(),
        }),
      });

      const data = (await res.json()) as { trade?: TradeOffer; error?: string };
      if (!res.ok || !data.trade) {
        showMessage('err', data.error || 'Не удалось отправить трейд.');
        return;
      }

      tacticalAudio.playSupply();
      showMessage(
        'ok',
        `Предложение #${data.trade.shortCode} отправлено игроку ${selectedTarget.displayName}! Он сможет принять или отклонить его в удобное время.`
      );
      setOfferCardId('');
      setOfferSerial('');
      setOfferCreditsInput('');
      setRequestCardId('');
      setRequestSerial('');
      setRequestCreditsInput('');
      setNoteInput('');
      await onSyncAfterTrade();
      setSection('outgoing');
    } catch {
      showMessage('err', 'Сервер недоступен.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTradeAction = async (
    trade: TradeOffer,
    action: 'accept' | 'decline' | 'cancel'
  ) => {
    setBusyTradeId(trade.id);
    try {
      const res = await fetch(`/api/trades/${encodeURIComponent(trade.id)}/${action}`, {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
        }),
      });
      const data = (await res.json()) as { trade?: TradeOffer; error?: string };
      if (!res.ok || !data.trade) {
        showMessage('err', data.error || 'Не удалось обновить трейд.');
        return;
      }
      if (action === 'accept') {
        tacticalAudio.playCardReveal(trade.offer.card?.stars ?? trade.request.card?.stars ?? 4);
        showMessage('ok', `Трейд #${trade.shortCode} успешно выполнен!`);
      } else if (action === 'decline') {
        tacticalAudio.playClick();
        showMessage('ok', `Предложение #${trade.shortCode} отклонено.`);
      } else {
        tacticalAudio.playClick();
        showMessage('ok', `Предложение #${trade.shortCode} отменено.`);
      }
      await onSyncAfterTrade();
      void loadPlayers(searchQuery);
    } catch {
      showMessage('err', 'Сервер недоступен.');
    } finally {
      setBusyTradeId(null);
    }
  };

  const renderTradeSideBox = (label: string, side: TradeSide) => {
    const def = side.card ? cardById.get(side.card.cardId) : undefined;
    const serialBadge =
      side.card && typeof side.card.serialNumber === 'number'
        ? formatSerialBadge(side.card.serialNumber, def?.maxSupply)
        : '';
    return (
      <div className="df-panel-dark p-3 flex items-center gap-3">
        {def ? (
          <div className="w-20 shrink-0">
            <CardVisual
              card={def}
              serialLabel={serialBadge || undefined}
              compact
              onClick={() => onInspectCard(def)}
            />
          </div>
        ) : (
          <div className="w-20 h-24 shrink-0 bg-[#14170f] border border-[#595434] flex items-center justify-center text-[#ffd84d]">
            <Coins className="w-7 h-7" />
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-[#b6af8e]">{label}</p>
          {side.card && (
            <p className="text-xs sm:text-sm font-bold text-[#f7f4e4] truncate">
              {side.card.cardName} ({side.card.stars}★)
              {serialBadge ? ` ${serialBadge}` : ''}
            </p>
          )}
          {side.credits > 0 && (
            <p className="text-xs sm:text-sm font-tactical-mono font-bold text-[#ffd84d]">
              +{side.credits.toLocaleString('ru-RU')} кр.
            </p>
          )}
          {!side.card && side.credits <= 0 && (
            <p className="text-xs text-[#9c967a]">Ничего</p>
          )}
        </div>
      </div>
    );
  };

  const renderTradeRow = (trade: TradeOffer, mode: 'incoming' | 'outgoing' | 'history') => {
    const status = STATUS_META[trade.status];
    const isBusy = busyTradeId === trade.id;
    const isSender = trade.fromPlayerId === playerId;
    const createdStr = new Date(trade.createdAt).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

    const leftLabel = isSender ? 'Вы отдаёте' : `${trade.fromDisplayName} отдаёт`;
    const rightLabel = isSender ? `${trade.toDisplayName} отдаёт` : 'Вы отдаёте';

    return (
      <div key={trade.id} className="df-panel p-4 space-y-3 animate-card-reveal">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#595434] pb-2.5">
          <div className="flex items-center gap-2 text-xs sm:text-sm">
            <span className="font-tactical-mono font-bold text-[#ffd84d]">
              #{trade.shortCode}
            </span>
            <span className="text-[#f4f1e1] font-bold">
              {isSender ? `Кому: ${trade.toDisplayName}` : `От: ${trade.fromDisplayName}`}
            </span>
            <span className="text-[#a8a285] font-tactical-mono text-[11px]">{createdStr}</span>
          </div>
          <span className={`px-2 py-0.5 text-[11px] font-bold ${status.className}`}>
            {status.label}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
          {renderTradeSideBox(leftLabel, trade.offer)}
          {renderTradeSideBox(rightLabel, trade.request)}
        </div>

        {trade.note && (
          <p className="text-xs text-[#e3ddc0] bg-[#171a12] border border-[#4a452b] px-3 py-2">
            Комментарий: {trade.note}
          </p>
        )}

        {mode === 'incoming' && trade.status === 'pending' && (
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleTradeAction(trade, 'accept')}
              className="df-btn df-btn-green min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Принять обмен</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleTradeAction(trade, 'decline')}
              className="df-btn min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Отклонить</span>
            </button>
          </div>
        )}

        {mode === 'outgoing' && trade.status === 'pending' && (
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleTradeAction(trade, 'cancel')}
              className="df-btn min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Отменить предложение</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
      {/* Header */}
      <div className="df-panel p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#635d38] pb-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 df-panel-dark border-[#f2cb46] flex items-center justify-center shrink-0">
              <ArrowLeftRight className="w-6 h-6 text-[#f2cb46]" />
            </div>
            <div>
              <h1 className="text-base sm:text-xl font-extrabold text-[#f2cb46] df-text-shadow">
                Трейды с игроками
              </h1>
              <p className="text-xs sm:text-sm text-[#e6e0c5] mt-0.5">
                Предлагайте обмен картами и кредитами напрямую другим игрокам — получатель примет или отклонит сделку в удобное время.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-tactical-mono text-[#c5bfa3]">
              {connected ? 'Онлайн-синхронизация' : 'Ожидание сети'}
            </span>
            <button
              type="button"
              onClick={() => {
                tacticalAudio.playClick();
                void onSyncAfterTrade();
                void loadPlayers(searchQuery);
              }}
              className="df-btn min-h-[44px] px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${playersLoading ? 'animate-spin' : ''}`} />
              <span>Обновить</span>
            </button>
          </div>
        </div>

        {/* Subtabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                tacticalAudio.playClick();
                setSection('create');
              }}
              className={`df-btn min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer ${
                section === 'create' ? 'df-btn-green' : ''
              }`}
            >
              <Send className="w-4 h-4" />
              <span>Создать трейд</span>
            </button>
            <button
              type="button"
              onClick={() => {
                tacticalAudio.playClick();
                setSection('incoming');
              }}
              className={`df-btn min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer ${
                section === 'incoming' ? 'df-btn-amber' : ''
              }`}
            >
              <Inbox className="w-4 h-4" />
              <span>Входящие ({trades.incoming.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                tacticalAudio.playClick();
                setSection('outgoing');
              }}
              className={`df-btn min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer ${
                section === 'outgoing' ? 'df-btn-green' : ''
              }`}
            >
              <ArrowLeftRight className="w-4 h-4" />
              <span>
                Исходящие и история ({trades.outgoing.length + trades.history.length})
              </span>
            </button>
          </div>

          <div className="text-xs font-tactical-mono text-[#f4f1e1]">
            Баланс для трейда:{' '}
            <span className="text-[#ffd84d] font-bold">
              {credits.toLocaleString('ru-RU')} кр.
            </span>{' '}
            · Карт:{' '}
            <span className="text-[#9be87a] font-bold">
              {myCardsList.reduce((sum, c) => sum + c.count, 0)}
            </span>
          </div>
        </div>

        {!isTelegramUser && (
          <div className="df-panel-dark px-3.5 py-2.5 text-xs text-[#dfd8b8]">
            Для веб-игрока доступен серверный баланс трейдов (стартовые 600 кр., награды из 21, Батла паков, Рынка и промокодов). В Telegram Mini App используется весь баланс аккаунта.
          </div>
        )}

        {feedback && (
          <div
            className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border animate-feedback-pop ${
              feedback.type === 'ok'
                ? 'bg-[#1c3a16] text-[#bdf2a6] border-[#4c9a32]'
                : 'bg-[#3d1c1c] text-[#f7b2b2] border-[#963b3b]'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Section: Create Trade */}
      {section === 'create' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start animate-view-enter">
          {/* Left: Target player picker */}
          <div className="lg:col-span-5 df-panel p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-[#ffd84d]">
                1. Выберите игрока
              </h2>
              <span className="text-xs font-tactical-mono text-[#b9b292]">
                Найдено: {players.length}
              </span>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#b9b292] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Имя игрока, @ник или название карты..."
                className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-[#161910] border border-[#635d38] text-sm text-[#f4f1e1] placeholder-[#8c8669] focus:outline-none focus:border-[#f2cb46]"
              />
            </div>

            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {players.length === 0 ? (
                <div className="df-panel-dark p-4 text-xs text-[#bdb696] text-center">
                  {playersLoading
                    ? 'Загрузка списка игроков...'
                    : 'Игроки с картами или кредитами не найдены.'}
                </div>
              ) : (
                players.map((p) => {
                  const isSelected = p.playerId === selectedTargetId;
                  return (
                    <button
                      key={p.playerId}
                      type="button"
                      onClick={() => {
                        tacticalAudio.playClick();
                        setSelectedTargetId(p.playerId);
                      }}
                      className={`w-full text-left p-3 border transition-[transform,border-color,background-color] duration-150 cursor-pointer ${
                        isSelected
                          ? 'bg-[#2a351d] border-[#ffd84d]'
                          : 'bg-[#171a12] border-[#504b30] hover:border-[#8e8554] hover:translate-x-0.5'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#f7f4e4] truncate flex items-center gap-1.5">
                          {isSelected && <UserCheck className="w-4 h-4 text-[#9be87a] shrink-0" />}
                          <span>{p.displayName}</span>
                        </span>
                        <span className="text-xs font-tactical-mono text-[#ffd84d] shrink-0">
                          {p.credits.toLocaleString('ru-RU')} кр.
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-[#c4be9f]">
                        <span>{p.isTelegram ? 'Telegram' : 'Веб-игрок'}</span>
                        <span>Карт: {p.totalCards}</span>
                      </div>
                      {p.cards.length > 0 && (
                        <p className="text-[11px] text-[#a9a282] truncate mt-1">
                          {p.cards
                            .slice(0, 3)
                            .map((c) => `${c.cardName} (${c.stars}★)`)
                            .join(', ')}
                        </p>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Two-sided Trade Composer */}
          <form noValidate onSubmit={handleSubmitTrade} className="lg:col-span-7 df-panel p-4 sm:p-5 space-y-5">
            {!selectedTarget ? (
              <div className="df-panel-dark p-6 text-center text-sm text-[#cfc9ac]">
                Выберите игрока слева, чтобы посмотреть его карты и баланс и собрать предложение трейда.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#595434] pb-3">
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-[#ffd84d]">
                      2. Сделка с {selectedTarget.displayName}
                    </h2>
                    <p className="text-xs text-[#c7c0a2]">
                      Можно выбрать карту, кредиты или всё сразу с каждой стороны.
                    </p>
                  </div>
                  <span className="text-xs font-tactical-mono text-[#ffd84d]">
                    У игрока: {selectedTarget.credits.toLocaleString('ru-RU')} кр.
                  </span>
                </div>

                {/* Request Side (from target) */}
                <div className="df-panel-dark p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-bold text-[#9be87a]">
                      Что хотите получить от {selectedTarget.displayName}
                    </h3>
                    {selectedRequestCard && (
                      <button
                        type="button"
                        onClick={() => {
                          setRequestCardId('');
                          setRequestSerial('');
                        }}
                        className="text-xs underline text-[#e6e0c5] cursor-pointer"
                      >
                        Убрать карту
                      </button>
                    )}
                  </div>

                  {selectedTarget.cards.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-60 overflow-y-auto pr-1">
                      {selectedTarget.cards.map((entry) => {
                        const def = cardById.get(entry.cardId);
                        if (!def) return null;
                        const active = entry.cardId === requestCardId;
                        const badge =
                          entry.serialNumbers.length > 0
                            ? `#${entry.serialNumbers[0]}${entry.serialNumbers.length > 1 ? '+' : ''}`
                            : undefined;
                        return (
                          <button
                            key={entry.cardId}
                            type="button"
                            onClick={() => {
                              tacticalAudio.playClick();
                              setRequestCardId(active ? '' : entry.cardId);
                              setRequestSerial(
                                !active && entry.serialNumbers.length > 0
                                  ? String(entry.serialNumbers[0])
                                  : ''
                              );
                            }}
                            className={`text-left p-1.5 border transition-[transform,border-color,background-color] duration-150 cursor-pointer ${
                              active
                                ? 'border-[#9be87a] bg-[#243419] -translate-y-0.5'
                                : 'border-[#4a452b] bg-[#14170f] hover:border-[#8e8554] hover:-translate-y-0.5'
                            }`}
                          >
                            <CardVisual
                              card={def}
                              ownedCount={entry.count}
                              serialLabel={badge}
                              compact
                            />
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-[#9e987b]">
                      У этого игрока нет карт — можно запросить кредиты.
                    </p>
                  )}

                  {selectedRequestCard && selectedRequestCard.serialNumbers.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="text-xs text-[#d6cfb0]" htmlFor="req-serial-select">
                        Выберите номер экземпляра:
                      </label>
                      <select
                        id="req-serial-select"
                        value={requestSerial}
                        onChange={(e) => setRequestSerial(e.target.value)}
                        className="min-h-[40px] px-2.5 bg-[#161910] border border-[#635d38] text-xs font-tactical-mono text-[#ffd84d]"
                      >
                        {selectedRequestCard.serialNumbers.map((s) => (
                          <option key={s} value={String(s)}>
                            {formatSerialBadge(s, selectedRequestCard.maxSupply)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      htmlFor="req-credits-input"
                      className="text-xs text-[#d6cfb0] whitespace-nowrap"
                    >
                      Запросить кредитов:
                    </label>
                    <input
                      id="req-credits-input"
                      type="number"
                      min={0}
                      max={selectedTarget.credits}
                      step={1}
                      value={requestCreditsInput}
                      onChange={(e) => setRequestCreditsInput(e.target.value)}
                      placeholder="0"
                      className="w-40 min-h-[44px] px-3 py-1.5 bg-[#161910] border border-[#635d38] text-sm font-tactical-mono text-[#ffd84d] focus:outline-none focus:border-[#f2cb46]"
                    />
                    <span className="text-[11px] font-tactical-mono text-[#9e987b]">
                      макс. {selectedTarget.credits.toLocaleString('ru-RU')}
                    </span>
                  </div>
                </div>

                {/* Offer Side (yours) */}
                <div className="df-panel-dark p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-bold text-[#ffd84d]">
                      Что предлагаете взамен (ваш инвентарь)
                    </h3>
                    {selectedOfferCard && (
                      <button
                        type="button"
                        onClick={() => {
                          setOfferCardId('');
                          setOfferSerial('');
                        }}
                        className="text-xs underline text-[#e6e0c5] cursor-pointer"
                      >
                        Убрать карту
                      </button>
                    )}
                  </div>

                  {myCardsList.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-60 overflow-y-auto pr-1">
                      {myCardsList.map((entry) => {
                        const def = cardById.get(entry.cardId);
                        if (!def) return null;
                        const active = entry.cardId === offerCardId;
                        const badge =
                          entry.serialNumbers.length > 0
                            ? `#${entry.serialNumbers[0]}${entry.serialNumbers.length > 1 ? '+' : ''}`
                            : undefined;
                        return (
                          <button
                            key={entry.cardId}
                            type="button"
                            onClick={() => {
                              tacticalAudio.playClick();
                              setOfferCardId(active ? '' : entry.cardId);
                              setOfferSerial(
                                !active && entry.serialNumbers.length > 0
                                  ? String(entry.serialNumbers[0])
                                  : ''
                              );
                            }}
                            className={`text-left p-1.5 border transition-[transform,border-color,background-color] duration-150 cursor-pointer ${
                              active
                                ? 'border-[#ffd84d] bg-[#312d17] -translate-y-0.5'
                                : 'border-[#4a452b] bg-[#14170f] hover:border-[#8e8554] hover:-translate-y-0.5'
                            }`}
                          >
                            <CardVisual
                              card={def}
                              ownedCount={entry.count}
                              serialLabel={badge}
                              compact
                            />
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-[#9e987b]">
                      У вас пока нет карт в серверном инвентаре — вы можете предложить кредиты.
                    </p>
                  )}

                  {selectedOfferCard && selectedOfferCard.serialNumbers.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="text-xs text-[#d6cfb0]" htmlFor="offer-serial-select">
                        Выберите ваш номер:
                      </label>
                      <select
                        id="offer-serial-select"
                        value={offerSerial}
                        onChange={(e) => setOfferSerial(e.target.value)}
                        className="min-h-[40px] px-2.5 bg-[#161910] border border-[#635d38] text-xs font-tactical-mono text-[#ffd84d]"
                      >
                        {selectedOfferCard.serialNumbers.map((s) => (
                          <option key={s} value={String(s)}>
                            {formatSerialBadge(s, selectedOfferCard.maxSupply)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      htmlFor="offer-credits-input"
                      className="text-xs text-[#d6cfb0] whitespace-nowrap"
                    >
                      Предложить кредитов:
                    </label>
                    <input
                      id="offer-credits-input"
                      type="number"
                      min={0}
                      max={credits}
                      step={1}
                      value={offerCreditsInput}
                      onChange={(e) => setOfferCreditsInput(e.target.value)}
                      placeholder="0"
                      className="w-40 min-h-[44px] px-3 py-1.5 bg-[#161910] border border-[#635d38] text-sm font-tactical-mono text-[#ffd84d] focus:outline-none focus:border-[#f2cb46]"
                    />
                    <span className="text-[11px] font-tactical-mono text-[#9e987b]">
                      ваш баланс: {credits.toLocaleString('ru-RU')}
                    </span>
                  </div>
                </div>

                {/* Note + Live Summary + Submit */}
                <div className="space-y-3">
                  <input
                    type="text"
                    maxLength={120}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Комментарий к предложению (необязательно)"
                    className="w-full min-h-[44px] px-3 py-2 bg-[#161910] border border-[#635d38] text-xs sm:text-sm text-[#f4f1e1] placeholder-[#8c8669] focus:outline-none focus:border-[#f2cb46]"
                  />

                  <div className="df-panel-dark p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="text-[#bdb696]">Отдаёте: </span>
                      <span className="font-bold text-[#ffd84d]">
                        {[
                          selectedOfferCard ? `${selectedOfferCard.cardName} (${selectedOfferCard.stars}★)` : '',
                          offerCreditsNum > 0 ? `${offerCreditsNum.toLocaleString('ru-RU')} кр.` : '',
                        ]
                          .filter(Boolean)
                          .join(' + ') || 'ничего'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#bdb696]">Получаете: </span>
                      <span className="font-bold text-[#9be87a]">
                        {[
                          selectedRequestCard ? `${selectedRequestCard.cardName} (${selectedRequestCard.stars}★)` : '',
                          requestCreditsNum > 0 ? `${requestCreditsNum.toLocaleString('ru-RU')} кр.` : '',
                        ]
                          .filter(Boolean)
                          .join(' + ') || 'ничего'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className="w-full df-btn df-btn-green min-h-[48px] px-5 py-2.5 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {submitting
                        ? 'Отправляем предложение...'
                        : `Отправить трейд игроку ${selectedTarget.displayName}`}
                    </span>
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

      {/* Section: Incoming */}
      {section === 'incoming' && (
        <div className="space-y-4 animate-view-enter">
          {trades.incoming.length === 0 ? (
            <div className="df-panel p-8 text-center space-y-2">
              <p className="text-sm font-bold text-[#ffd84d]">Входящих трейдов пока нет</p>
              <p className="text-xs text-[#c7c0a2]">
                Когда другой игрок отправит вам предложение обмена, оно сразу появится здесь и в Telegram-боте.
              </p>
            </div>
          ) : (
            trades.incoming.map((t) => renderTradeRow(t, 'incoming'))
          )}
        </div>
      )}

      {/* Section: Outgoing & History */}
      {section === 'outgoing' && (
        <div className="space-y-5 animate-view-enter">
          <div className="space-y-3">
            <h2 className="text-sm sm:text-base font-bold text-[#ffd84d]">
              Активные исходящие ({trades.outgoing.length})
            </h2>
            {trades.outgoing.length === 0 ? (
              <div className="df-panel p-5 text-xs text-[#bdb696]">
                Нет активных исходящих предложений.
              </div>
            ) : (
              trades.outgoing.map((t) => renderTradeRow(t, 'outgoing'))
            )}
          </div>

          <div className="space-y-3">
            <h2 className="text-sm sm:text-base font-bold text-[#d6cfb0]">
              Завершённые трейды ({trades.history.length})
            </h2>
            {trades.history.length === 0 ? (
              <div className="df-panel p-5 text-xs text-[#bdb696]">
                История завершённых трейдов пока пуста.
              </div>
            ) : (
              trades.history.map((t) => renderTradeRow(t, 'history'))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
