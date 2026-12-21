import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Clock,
  Coins,
  Download,
  Gift,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Shuffle,
  Star,
  Ticket,
  Trash2,
  Users,
} from 'lucide-react';
import type { CardDefinition, PromoCodeRecord, PromoRewardType } from '../types/gacha';
import type { BotUserRecord } from '../logic/telegramBotEngine';
import { formatSerialBadge } from '../logic/marketEngine';
import { formatPromoReward } from '../logic/promoEngine';
import { buildAuthHeaders } from '../utils/telegramAuth';

interface AdminUserRow extends BotUserRecord {
  ownedUnique: number;
  totalPoolCount: number;
  incomePerSecond: number;
}

interface AdminOverviewResponse {
  bot: {
    configured: boolean;
    online: boolean;
    botUsername: string;
    lastError: string | null;
  };
  summary: {
    totalUsers: number;
    totalPulls: number;
    totalCredits: number;
    totalStars: number;
    totalIncomePerSecond: number;
    totalMessagesProcessed: number;
    lastPollAt: number | null;
  };
  users: AdminUserRow[];
  promoCodes?: PromoCodeRecord[];
}

interface AdminPanelProps {
  allCards: CardDefinition[];
  localCredits: number;
  localStars: number;
  onGrantLocalCurrency: (currency: 'credits' | 'stars', amount: number) => void;
  onCardGranted?: () => void;
  onFullResetComplete?: (resetEpoch: number) => void;
}

type ExpiryPreset = '1h' | '24h' | '7d' | '30d' | 'never' | 'custom';

function formatDateTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function generateRandomPromoCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `DF-${suffix}`;
}

function computeExpiryTimestamp(preset: ExpiryPreset, customValue: string): number | null {
  const now = Date.now();
  if (preset === '1h') return now + 60 * 60 * 1000;
  if (preset === '24h') return now + 24 * 60 * 60 * 1000;
  if (preset === '7d') return now + 7 * 24 * 60 * 60 * 1000;
  if (preset === '30d') return now + 30 * 24 * 60 * 60 * 1000;
  if (preset === 'custom') {
    if (!customValue.trim()) return null;
    const parsed = new Date(customValue).getTime();
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function AdminPanel({
  allCards,
  localCredits,
  localStars,
  onGrantLocalCurrency,
  onCardGranted,
  onFullResetComplete,
}: AdminPanelProps) {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [grantSuccessMsg, setGrantSuccessMsg] = useState<string | null>(null);

  // Card grant form state
  const [grantTargetUserId, setGrantTargetUserId] = useState<string>('');
  const [grantCardId, setGrantCardId] = useState<string>(allCards[0]?.id ?? '');
  const [grantCardSubmitting, setGrantCardSubmitting] = useState(false);
  const [grantCardFeedback, setGrantCardFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Promocode creation form state
  const [promoCode, setPromoCode] = useState('');
  const [rewardType, setRewardType] = useState<PromoRewardType>('credits');
  const [promoCredits, setPromoCredits] = useState('1000');
  const [promoStars, setPromoStars] = useState('5');
  const [promoCardId, setPromoCardId] = useState<string>(allCards[0]?.id ?? '');
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>('7d');
  const [customExpiry, setCustomExpiry] = useState('');
  const [promoMaxUses, setPromoMaxUses] = useState('');
  const [promoSubmitting, setPromoSubmitting] = useState(false);
  const [promoFeedback, setPromoFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const sortedCards = useMemo(
    () =>
      [...allCards].sort((a, b) => {
        if (b.stars !== a.stars) return b.stars - a.stars;
        return a.name.localeCompare(b.name, 'ru');
      }),
    [allCards]
  );

  useEffect(() => {
    if (!promoCardId && sortedCards.length > 0) {
      setPromoCardId(sortedCards[0].id);
    }
    if (!grantCardId && sortedCards.length > 0) {
      const preferredNft = sortedCards.find((c) => c.isNft);
      setGrantCardId((preferredNft ?? sortedCards[0]).id);
    }
  }, [promoCardId, grantCardId, sortedCards]);

  const cardById = useMemo(() => {
    const map = new Map<string, CardDefinition>();
    for (const c of allCards) {
      map.set(c.id, c);
    }
    return map;
  }, [allCards]);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const res = await fetch('/api/admin/overview', {
        headers: buildAuthHeaders(),
      });
      if (res.status === 403) {
        throw new Error('Нет доступа к админ-панели. Выполните вход с аккаунта администратора.');
      }
      if (!res.ok) {
        throw new Error('Не удалось загрузить данные админ-панели');
      }
      const data = (await res.json()) as AdminOverviewResponse;
      setOverview(data);
      if (data.users.length > 0) {
        setGrantTargetUserId((prev) =>
          prev && data.users.some((u) => u.telegramId === prev)
            ? prev
            : data.users[0].telegramId
        );
      }
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Ошибка загрузки данных');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleGrantCurrency = async (
    telegramId: string,
    currency: 'credits' | 'stars',
    amount: number
  ) => {
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(telegramId)}/grant`, {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ amount, currency }),
      });
      if (res.ok) {
        const symbol = currency === 'stars' ? '⭐ звёзд' : 'кр.';
        setGrantSuccessMsg(`Начислено +${amount} ${symbol} игроку ${telegramId}`);
        setTimeout(() => setGrantSuccessMsg(null), 3000);
        await loadOverview();
      }
    } catch {
      // ignore transient error
    }
  };

  const handleGrantCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrantCardFeedback(null);
    if (!grantTargetUserId || !grantCardId) {
      setGrantCardFeedback({ type: 'err', text: 'Выберите игрока и карту.' });
      return;
    }
    setGrantCardSubmitting(true);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(grantTargetUserId)}/grant-card`,
        {
          method: 'POST',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ cardId: grantCardId }),
        }
      );
      const data = (await res.json()) as {
        user?: BotUserRecord;
        card?: CardDefinition;
        serialNumber?: number;
        error?: string;
      };
      if (!res.ok || !data.card || !data.user) {
        setGrantCardFeedback({
          type: 'err',
          text: data.error || 'Не удалось выдать карту.',
        });
        return;
      }
      const serialText =
        typeof data.serialNumber === 'number'
          ? ` (${formatSerialBadge(data.serialNumber, data.card.maxSupply)})`
          : '';
      const playerLabel = data.user.username
        ? `@${data.user.username}`
        : `${data.user.firstName} (${data.user.telegramId})`;
      setGrantCardFeedback({
        type: 'ok',
        text: `Выдана карта «${data.card.name}»${serialText} игроку ${playerLabel}.`,
      });
      onCardGranted?.();
      await loadOverview();
    } catch {
      setGrantCardFeedback({ type: 'err', text: 'Сервер недоступен.' });
    } finally {
      setGrantCardSubmitting(false);
    }
  };

  const handleDeleteUser = async (telegramId: string) => {
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(telegramId)}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(),
      });
      if (res.ok) {
        if (expandedUserId === telegramId) setExpandedUserId(null);
        await loadOverview();
      }
    } catch {
      // ignore transient error
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoFeedback(null);
    const trimmedCode = promoCode.trim();
    if (!trimmedCode) {
      setPromoFeedback({ type: 'err', text: 'Введите код промокода.' });
      return;
    }

    const expiresAt = computeExpiryTimestamp(expiryPreset, customExpiry);
    if (expiryPreset === 'custom' && expiresAt === null) {
      setPromoFeedback({ type: 'err', text: 'Выберите корректную дату и время окончания.' });
      return;
    }

    const maxUsesNum = promoMaxUses.trim() ? Number(promoMaxUses.trim()) : null;

    setPromoSubmitting(true);
    try {
      const res = await fetch('/api/admin/promos', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          code: trimmedCode,
          rewardType,
          creditsAmount: rewardType === 'credits' ? Number(promoCredits) : undefined,
          starsAmount: rewardType === 'stars' ? Number(promoStars) : undefined,
          cardId: rewardType === 'card' ? promoCardId : undefined,
          expiresAt,
          maxUses: maxUsesNum,
        }),
      });
      const data = (await res.json()) as { promo?: PromoCodeRecord; error?: string };
      if (!res.ok || !data.promo) {
        setPromoFeedback({
          type: 'err',
          text: data.error || 'Не удалось создать промокод.',
        });
        return;
      }

      setPromoCode('');
      setPromoMaxUses('');
      setPromoFeedback({
        type: 'ok',
        text: `Промокод ${data.promo.code} создан (${formatPromoReward(data.promo)}).`,
      });
      await loadOverview();
    } catch {
      setPromoFeedback({ type: 'err', text: 'Сервер недоступен.' });
    } finally {
      setPromoSubmitting(false);
    }
  };

  const handleDeletePromo = async (promoId: string) => {
    try {
      const res = await fetch(`/api/admin/promos/${encodeURIComponent(promoId)}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(),
      });
      if (res.ok) {
        await loadOverview();
      }
    } catch {
      // ignore transient error
    }
  };

  const handleExportJson = () => {
    if (!overview) return;
    const blob = new Blob([JSON.stringify(overview.users, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cardsdf-bot-users-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return overview.users;
    return overview.users.filter(
      (u) =>
        u.telegramId.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.firstName.toLowerCase().includes(q) ||
        u.lastName.toLowerCase().includes(q)
    );
  }, [overview, searchQuery]);

  const promoCodes = overview?.promoCodes ?? [];
  const nowTs = Date.now();

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
      {/* Header & Bot Status */}
      <section className="df-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#635d38] pb-4 mb-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-6 h-6 text-[#f2cb46] shrink-0 mt-0.5" />
            <div>
              <h1 className="text-base font-extrabold text-[#f2cb46] df-text-shadow">
                Админ-панель @{overview?.bot.botUsername || 'CardsDF_bot'}
              </h1>
              <p className="text-xs text-[#d2ccb0] mt-0.5">
                {overview?.bot.configured
                  ? overview.bot.online
                    ? 'Бот активен: управление промокодами и игроками синхронизировано в реальном времени'
                    : `Ошибка Telegram: ${overview.bot.lastError || 'проверьте токен бота'}`
                  : 'Добавьте TELEGRAM_BOT_TOKEN в Настройки → Secrets'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadOverview()}
              disabled={loadingOverview}
              className="df-btn px-3 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
              <span>Обновить</span>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              disabled={!overview || overview.users.length === 0}
              className="df-btn df-btn-amber px-3 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Скачать JSON</span>
            </button>
          </div>
        </div>

        {/* KPI Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="df-panel-dark p-3.5">
            <div className="text-xs text-[#bdb696]">Написали /start</div>
            <div className="text-xl font-black font-tactical-mono text-[#f2cb46] mt-0.5">
              {overview?.summary.totalUsers ?? 0}
            </div>
          </div>
          <div className="df-panel-dark p-3.5 border-[#f2cb46]">
            <div className="text-xs text-[#ffd84d] flex items-center gap-1 font-bold">
              <Star className="w-3.5 h-3.5 fill-[#ffd84d] text-[#ffd84d]" />
              <span>Звёзд у игроков</span>
            </div>
            <div className="text-xl font-black font-tactical-mono text-[#ffd84d] mt-0.5">
              {overview?.summary.totalStars ?? 0} ⭐
            </div>
          </div>
          <div className="df-panel-dark p-3.5">
            <div className="text-xs text-[#bdb696]">Кредитов у игроков</div>
            <div className="text-xl font-black font-tactical-mono text-[#f4f1e1] mt-0.5">
              {(overview?.summary.totalCredits ?? 0).toLocaleString('ru-RU')} кр.
            </div>
          </div>
          <div className="df-panel-dark p-3.5">
            <div className="text-xs text-[#bdb696]">Промокодов</div>
            <div className="text-xl font-black font-tactical-mono text-[#9be87a] mt-0.5">
              {promoCodes.length}
            </div>
          </div>
          <div className="df-panel-dark p-3.5">
            <div className="text-xs text-[#bdb696]">Всего открытий</div>
            <div className="text-xl font-black font-tactical-mono text-[#f4f1e1] mt-0.5">
              {overview?.summary.totalPulls ?? 0}
            </div>
          </div>
        </div>

        {/* Local Admin Self-Issuance */}
        <div className="mt-4 pt-4 border-t border-[#635d38] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-[#ffd84d] flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5 fill-[#ffd84d] text-[#ffd84d]" />
              <span>Быстрое начисление в текущую сессию</span>
            </div>
            <div className="text-[11px] text-[#bdb696] mt-0.5 font-tactical-mono">
              Баланс: <strong className="text-[#f4f1e1]">{localCredits.toLocaleString('ru-RU')} кр.</strong> ·{' '}
              <strong className="text-[#ffd84d]">⭐ {localStars}</strong>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onGrantLocalCurrency('stars', 10)}
              className="df-btn px-2.5 py-1 text-xs font-bold flex items-center gap-1 text-[#ffd84d] cursor-pointer"
            >
              <Star className="w-3 h-3 fill-[#ffd84d]" />
              <span>+10 ⭐</span>
            </button>
            <button
              type="button"
              onClick={() => onGrantLocalCurrency('credits', 1000)}
              className="df-btn df-btn-green px-2.5 py-1 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Coins className="w-3 h-3" />
              <span>+1000 кр.</span>
            </button>
          </div>
        </div>
      </section>

      {grantSuccessMsg && (
        <div className="df-panel-dark border-[#9be87a] p-3 text-xs text-[#9be87a] font-bold">
          {grantSuccessMsg}
        </div>
      )}

      {overviewError && (
        <div className="df-panel-dark border-rose-500 p-3 text-xs text-rose-300">
          {overviewError}
        </div>
      )}

      {/* Grant Card to Player (auto assigns NFT / limited serial #) */}
      <section className="df-panel p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#635d38] pb-3.5">
          <Gift className="w-5 h-5 text-[#f2cb46]" />
          <h2 className="text-sm font-extrabold text-[#f2cb46] df-text-shadow">
            Выдать карту игроку (с присвоением номера NFT)
          </h2>
        </div>

        <form onSubmit={(e) => void handleGrantCard(e)} className="df-panel-dark p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label
                htmlFor="admin-grant-user"
                className="block text-xs font-bold text-[#e6e0c5] mb-1"
              >
                Игрок
              </label>
              <select
                id="admin-grant-user"
                value={grantTargetUserId}
                onChange={(e) => setGrantTargetUserId(e.target.value)}
                disabled={!overview || overview.users.length === 0}
                className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
              >
                {!overview || overview.users.length === 0 ? (
                  <option value="">Нет зарегистрированных игроков</option>
                ) : (
                  overview.users.map((u) => (
                    <option key={u.telegramId} value={u.telegramId}>
                      {u.username ? `@${u.username}` : u.firstName} (ID: {u.telegramId})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="md:col-span-5">
              <label
                htmlFor="admin-grant-card"
                className="block text-xs font-bold text-[#e6e0c5] mb-1"
              >
                Карточка
              </label>
              <select
                id="admin-grant-card"
                value={grantCardId}
                onChange={(e) => setGrantCardId(e.target.value)}
                className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
              >
                {sortedCards.map((c) => {
                  const tags = [
                    c.isNft ? 'NFT' : '',
                    typeof c.maxSupply === 'number' ? `лимит ${c.maxSupply}` : '',
                  ]
                    .filter(Boolean)
                    .join(', ');
                  return (
                    <option key={c.id} value={c.id}>
                      {c.stars}★ {c.name}
                      {tags ? ` [${tags}]` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={grantCardSubmitting || !grantTargetUserId || !grantCardId}
                className="w-full df-btn df-btn-amber px-4 py-2 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Gift className="w-4 h-4 shrink-0" />
                <span>{grantCardSubmitting ? 'Выдача...' : 'Выдать карту'}</span>
              </button>
            </div>
          </div>

          {grantCardFeedback && (
            <div
              className={`text-xs font-bold ${
                grantCardFeedback.type === 'ok' ? 'text-[#9be87a]' : 'text-rose-300'
              }`}
            >
              {grantCardFeedback.text}
            </div>
          )}
        </form>
      </section>

      {/* Promocodes Manager */}
      <section className="df-panel p-5 space-y-5">
        <div className="flex items-center gap-2 border-b border-[#635d38] pb-3.5">
          <Ticket className="w-5 h-5 text-[#f2cb46]" />
          <h2 className="text-sm font-extrabold text-[#f2cb46] df-text-shadow">
            Создание и управление промокодами
          </h2>
        </div>

        <form onSubmit={(e) => void handleCreatePromo(e)} className="df-panel-dark p-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label htmlFor="admin-promo-code" className="block text-xs font-bold text-[#e6e0c5] mb-1">
                Код промокода
              </label>
              <div className="flex gap-1.5">
                <input
                  id="admin-promo-code"
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="Например: SUMMER2026"
                  className="flex-1 min-w-0 bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs font-tactical-mono text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                />
                <button
                  type="button"
                  onClick={() => setPromoCode(generateRandomPromoCode())}
                  title="Сгенерировать случайный код"
                  className="df-btn px-2.5 py-2 text-xs shrink-0 cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="admin-promo-type" className="block text-xs font-bold text-[#e6e0c5] mb-1">
                Тип награды
              </label>
              <select
                id="admin-promo-type"
                value={rewardType}
                onChange={(e) => setRewardType(e.target.value as PromoRewardType)}
                className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
              >
                <option value="credits">Кредиты (кр.)</option>
                <option value="card">Карточка</option>
                <option value="stars">Звёзды (⭐)</option>
              </select>
            </div>

            <div>
              {rewardType === 'credits' && (
                <>
                  <label htmlFor="admin-promo-credits" className="block text-xs font-bold text-[#e6e0c5] mb-1">
                    Количество кредитов
                  </label>
                  <input
                    id="admin-promo-credits"
                    type="number"
                    min={1}
                    max={10000000}
                    value={promoCredits}
                    onChange={(e) => setPromoCredits(e.target.value)}
                    className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs font-tactical-mono text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                  />
                </>
              )}
              {rewardType === 'stars' && (
                <>
                  <label htmlFor="admin-promo-stars" className="block text-xs font-bold text-[#e6e0c5] mb-1">
                    Количество звёзд
                  </label>
                  <input
                    id="admin-promo-stars"
                    type="number"
                    min={1}
                    max={100000}
                    value={promoStars}
                    onChange={(e) => setPromoStars(e.target.value)}
                    className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs font-tactical-mono text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                  />
                </>
              )}
              {rewardType === 'card' && (
                <>
                  <label htmlFor="admin-promo-card" className="block text-xs font-bold text-[#e6e0c5] mb-1">
                    Карточка в награду
                  </label>
                  <select
                    id="admin-promo-card"
                    value={promoCardId}
                    onChange={(e) => setPromoCardId(e.target.value)}
                    className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                  >
                    {sortedCards.map((c) => {
                      const tags = [
                        c.isNft ? 'NFT' : '',
                        typeof c.maxSupply === 'number' ? `лимит ${c.maxSupply}` : '',
                      ]
                        .filter(Boolean)
                        .join(', ');
                      return (
                        <option key={c.id} value={c.id}>
                          {c.stars}★ {c.name}
                          {tags ? ` [${tags}]` : ''}
                        </option>
                      );
                    })}
                  </select>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
            <div>
              <label htmlFor="admin-promo-expiry" className="block text-xs font-bold text-[#e6e0c5] mb-1">
                Срок действия
              </label>
              <select
                id="admin-promo-expiry"
                value={expiryPreset}
                onChange={(e) => setExpiryPreset(e.target.value as ExpiryPreset)}
                className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
              >
                <option value="1h">1 час</option>
                <option value="24h">24 часа</option>
                <option value="7d">7 дней</option>
                <option value="30d">30 дней</option>
                <option value="never">Бессрочно</option>
                <option value="custom">Своя дата и время</option>
              </select>
            </div>

            {expiryPreset === 'custom' && (
              <div>
                <label htmlFor="admin-promo-custom-dt" className="block text-xs font-bold text-[#e6e0c5] mb-1">
                  Действует до
                </label>
                <input
                  id="admin-promo-custom-dt"
                  type="datetime-local"
                  value={customExpiry}
                  onChange={(e) => setCustomExpiry(e.target.value)}
                  className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs font-tactical-mono text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                />
              </div>
            )}

            <div>
              <label htmlFor="admin-promo-maxuses" className="block text-xs font-bold text-[#e6e0c5] mb-1">
                Лимит активаций (пусто = ∞)
              </label>
              <input
                id="admin-promo-maxuses"
                type="number"
                min={1}
                max={100000}
                value={promoMaxUses}
                onChange={(e) => setPromoMaxUses(e.target.value)}
                placeholder="Без лимита"
                className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs font-tactical-mono text-[#f4f1e1] placeholder:text-[#7e7858] focus:outline-none focus:border-[#f2cb46]"
              />
            </div>

            <div>
              <button
                type="submit"
                disabled={promoSubmitting}
                className="w-full df-btn df-btn-green px-4 py-2 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{promoSubmitting ? 'Создание...' : 'Создать промокод'}</span>
              </button>
            </div>
          </div>

          {promoFeedback && (
            <div
              className={`text-xs font-bold ${
                promoFeedback.type === 'ok' ? 'text-[#9be87a]' : 'text-rose-300'
              }`}
            >
              {promoFeedback.text}
            </div>
          )}
        </form>

        {promoCodes.length === 0 ? (
          <div className="df-panel-dark p-6 text-center text-xs text-[#bdb696]">
            Промокодов пока нет. Создайте первый выше — он сразу заработает на сайте и в Telegram-боте.
          </div>
        ) : (
          <div className="space-y-2">
            {promoCodes.map((promo) => {
              const isExpired = promo.expiresAt !== null && nowTs >= promo.expiresAt;
              const isExhausted =
                typeof promo.maxUses === 'number' && promo.usedBy.length >= promo.maxUses;
              const statusLabel = isExpired ? 'Истёк' : isExhausted ? 'Исчерпан' : 'Активен';
              const statusColor = isExpired
                ? 'text-rose-300 border-rose-500/60'
                : isExhausted
                ? 'text-amber-300 border-amber-500/60'
                : 'text-[#9be87a] border-[#9be87a]/60';

              return (
                <div
                  key={promo.id}
                  className="df-panel-dark p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-tactical-mono text-sm font-black text-[#f2cb46]">
                        {promo.code}
                      </span>
                      <span className="text-xs font-bold text-[#f4f1e1]">
                        {formatPromoReward(promo)}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 border ${statusColor}`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-tactical-mono text-[#bdb696]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>
                          {promo.expiresAt ? `До ${formatDateTime(promo.expiresAt)}` : 'Бессрочно'}
                        </span>
                      </span>
                      <span>
                        Активаций: {promo.usedBy.length}
                        {typeof promo.maxUses === 'number' ? ` / ${promo.maxUses}` : ' / ∞'}
                      </span>
                      <span>Создал: {promo.createdBy}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDeletePromo(promo.id)}
                    aria-label={`Удалить промокод ${promo.code}`}
                    className="df-btn px-2.5 py-1.5 text-xs text-rose-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Удалить</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Users Registry */}
      <section className="df-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#635d38] pb-3.5 mb-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#f2cb46]" />
            <h2 className="text-sm font-extrabold text-[#f2cb46] df-text-shadow">
              Сохранённые пользователи ({filteredUsers.length})
            </h2>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-[#bdb696] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по @username, имени или ID"
              className="w-full df-panel-dark pl-8 pr-3 py-1.5 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
            />
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <div className="df-panel-dark p-8 text-center">
            <Bot className="w-8 h-8 text-[#bdb696] mx-auto mb-2.5" />
            <p className="text-sm font-bold text-[#f2cb46] mb-1">
              Пока никто не написал /start
            </p>
            <p className="text-xs text-[#d2ccb0] max-w-md mx-auto">
              Как только пользователь отправит команду /start боту @
              {overview?.bot.botUsername || 'CardsDF_bot'}, он появится в этой таблице.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredUsers.map((user) => {
              const isExpanded = expandedUserId === user.telegramId;
              const ownedEntries = Object.entries(user.ownedCounts).filter(([, qty]) => qty > 0);
              return (
                <div key={user.telegramId} className="df-panel-dark p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#f4f1e1]">
                          {user.firstName} {user.lastName}
                        </span>
                        <span className="text-xs font-tactical-mono text-[#f2cb46]">
                          {user.username ? `@${user.username}` : 'без username'}
                        </span>
                        <span className="text-[11px] font-tactical-mono text-[#bdb696]">
                          ID: {user.telegramId}
                        </span>
                      </div>
                      <div className="text-[11px] font-tactical-mono text-[#bdb696] mt-1">
                        Старт: {formatDateTime(user.startedAt)} · Активность:{' '}
                        {formatDateTime(user.lastActiveAt)} · Команда: {user.lastCommand}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 text-xs font-tactical-mono">
                      <span className="text-[#ffd84d] font-bold">{user.credits} кр.</span>
                      <span className="text-[#ffd84d] font-bold flex items-center gap-1 border-l border-[#595434] pl-2">
                        <Star className="w-3 h-3 fill-[#ffd84d]" />
                        <span>{user.starsCurrency ?? 0}</span>
                      </span>
                      <span className="text-[#9be87a] font-bold border-l border-[#595434] pl-2">
                        +{user.incomePerSecond}/с
                      </span>
                      <span className="text-[#e6e0c5]">
                        Карт: {user.ownedUnique}/{user.totalPoolCount}
                      </span>
                      <span className="text-[#d2ccb0]">Круток: {user.totalPulls}</span>

                      <button
                        type="button"
                        onClick={() => setExpandedUserId(isExpanded ? null : user.telegramId)}
                        className="df-btn px-2.5 py-1 text-xs font-bold cursor-pointer"
                      >
                        {isExpanded ? 'Скрыть' : 'Карты'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleGrantCurrency(user.telegramId, 'credits', 500)}
                        title="Выдать +500 кредитов"
                        className="df-btn df-btn-green px-2 py-1 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Coins className="w-3 h-3" />
                        <span>+500</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleGrantCurrency(user.telegramId, 'stars', 5)}
                        title="Выдать +5 звёзд"
                        className="df-btn df-btn-amber px-2 py-1 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Star className="w-3 h-3 fill-current" />
                        <span>+5 ⭐</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteUser(user.telegramId)}
                        aria-label={`Удалить пользователя ${user.firstName}`}
                        className="df-btn px-2 py-1 text-xs text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-[#4b472c] text-xs">
                      {ownedEntries.length === 0 ? (
                        <span className="text-[#bdb696]">У игрока пока нет открытых карт.</span>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {ownedEntries.map(([cardId, qty]) => {
                            const card = cardById.get(cardId);
                            const serials = user.ownedSerials?.[cardId];
                            const serialSuffix =
                              serials && serials.length > 0
                                ? ` (${serials
                                    .map((s) => formatSerialBadge(s, card?.maxSupply))
                                    .join(', ')})`
                                : '';
                            return (
                              <span
                                key={cardId}
                                className="bg-[#23281b] border border-[#635d38] px-2.5 py-1 font-tactical-mono text-[#f4f1e1]"
                              >
                                {card ? `${card.stars}★ ${card.name}` : cardId} ×{qty}
                                {serialSuffix && (
                                  <span className="text-[#ffd84d]">{serialSuffix}</span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Supported Text Bot Commands */}
      <section className="df-panel p-4">
        <h2 className="text-xs font-extrabold text-[#f2cb46] mb-2">
          Команды Telegram-бота @{overview?.bot.botUsername || 'CardsDF_bot'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs text-[#e6e0c5] font-tactical-mono">
          <div>/start — регистрация и профиль</div>
          <div>/cardsdf — открыть 1 карту (1.5 с)</div>
          <div>/pull5 — открыть 5 карт (2 с)</div>
          <div>/balance — баланс и звёзды</div>
          <div>/cards — список карт и доход</div>
          <div>/farm — забрать доход карт</div>
          <div>/market — рынок игроков (4★+)</div>
          <div>/sell &lt;название&gt; &lt;цена&gt;</div>
          <div>/promo &lt;код&gt; — промокод</div>
          <div>/bonus — бонус +500 кр.</div>
          <div>/shop — магазин (Епик 5★)</div>
          <div>/help — справка</div>
        </div>
      </section>
    </div>
  );
}
