import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Bot,
  CheckCircle2,
  Clock,
  Coins,
  Download,
  Gift,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Shuffle,
  SlidersHorizontal,
  Star,
  Ticket,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  CardDefinition,
  CardDropOverride,
  PromoCodeRecord,
  PromoRewardType,
  ShopOfferConfig,
} from '../types/gacha';
import {
  DEFAULT_SHOP_PURCHASE_LIMIT,
  MAX_SHOP_PURCHASE_LIMIT,
  MIN_SHOP_PURCHASE_LIMIT,
  SHOP_OFFERS,
  type BotUserRecord,
} from '../logic/telegramBotEngine';
import { RARITY_WEIGHTS } from '../logic/gachaEngine';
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
  cardDropOverrides?: Record<string, CardDropOverride>;
  limitedMinted?: Record<string, number>;
  promoCodes?: PromoCodeRecord[];
  shopOffers?: ShopOfferConfig[];
  customShopOffers?: ShopOfferConfig[];
  shopPurchaseLimit?: number;
  shopResetEpoch?: number;
  shopPurchasesInEpoch?: number;
}

interface AdminPanelProps {
  allCards: CardDefinition[];
  localCredits: number;
  localStars: number;
  onGrantLocalCurrency: (currency: 'credits' | 'stars', amount: number) => void;
  onCardGranted?: () => void;
  onShopUpdated?: () => void;
  onCatalogUpdated?: (nextOverrides?: Record<string, CardDropOverride>) => void;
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
  onShopUpdated,
  onCatalogUpdated,
  onFullResetComplete,
}: AdminPanelProps) {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [grantSuccessMsg, setGrantSuccessMsg] = useState<string | null>(null);

  // Session self-issuance custom inputs
  const [selfCreditsAmount, setSelfCreditsAmount] = useState('5000');
  const [selfStarsAmount, setSelfStarsAmount] = useState('25');

  // Card & Currency grant form state
  const [grantTargetUserId, setGrantTargetUserId] = useState<string>('');
  const [grantCurrencyType, setGrantCurrencyType] = useState<'credits' | 'stars'>('credits');
  const [grantCurrencyMode, setGrantCurrencyMode] = useState<'add' | 'subtract' | 'set'>('add');
  const [grantCurrencyAmount, setGrantCurrencyAmount] = useState('10000');
  const [grantCurrencySubmitting, setGrantCurrencySubmitting] = useState(false);
  const [grantCurrencyFeedback, setGrantCurrencyFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [userCustomAmounts, setUserCustomAmounts] = useState<Record<string, string>>({});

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

  // Card drop restrictions state
  const [cardSearchQuery, setCardSearchQuery] = useState('');
  const [cardDropFilter, setCardDropFilter] = useState<
    'all' | 'hidden' | 'limited' | 'overridden'
  >('all');
  const [cardStarsFilter, setCardStarsFilter] = useState<string>('all');
  const [draftCardLimits, setDraftCardLimits] = useState<
    Record<string, { maxSupply: string; dropWeightOverride: string }>
  >({});
  const [savingCardDropId, setSavingCardDropId] = useState<string | null>(null);
  const [cardDropFeedback, setCardDropFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Shop limit & catalog management state
  const [shopLimitInput, setShopLimitInput] = useState<string>(String(DEFAULT_SHOP_PURCHASE_LIMIT));
  const [shopLimitBusy, setShopLimitBusy] = useState(false);
  const [shopAddCardId, setShopAddCardId] = useState<string>('');
  const [shopAddStars, setShopAddStars] = useState<string>('15');
  const [shopAddCredits, setShopAddCredits] = useState<string>('50000');
  const [shopOfferBusy, setShopOfferBusy] = useState(false);
  const [shopAdminFeedback, setShopAdminFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Full wipe reset state
  const [confirmingFullReset, setConfirmingFullReset] = useState(false);
  const [fullResetBusy, setFullResetBusy] = useState(false);
  const [fullResetFeedback, setFullResetFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const sortedCards = useMemo(
    () =>
      [...allCards].sort((a, b) => {
        if (b.stars !== a.stars) return b.stars - a.stars;
        return a.name.localeCompare(b.name, 'ru');
      }),
    [allCards]
  );

  const cardDropOverrides = overview?.cardDropOverrides ?? {};
  const limitedMintedMap = overview?.limitedMinted ?? {};

  const filteredRestrictionCards = useMemo(() => {
    const q = cardSearchQuery.trim().toLowerCase();
    return sortedCards.filter((card) => {
      if (cardDropFilter === 'hidden' && !card.isHiddenInGacha) return false;
      if (cardDropFilter === 'limited' && typeof card.maxSupply !== 'number' && !card.isNft) {
        return false;
      }
      if (cardDropFilter === 'overridden' && !cardDropOverrides[card.id]) return false;
      if (cardStarsFilter !== 'all' && card.stars !== Number(cardStarsFilter)) return false;
      if (!q) return true;
      return (
        card.name.toLowerCase().includes(q) ||
        card.collection.toLowerCase().includes(q) ||
        card.cardClass.toLowerCase().includes(q) ||
        card.id.toLowerCase().includes(q)
      );
    });
  }, [sortedCards, cardDropFilter, cardStarsFilter, cardSearchQuery, cardDropOverrides]);

  const hiddenCardsCount = useMemo(
    () => allCards.filter((c) => Boolean(c.isHiddenInGacha)).length,
    [allCards]
  );
  const cappedCardsCount = useMemo(
    () => allCards.filter((c) => typeof c.maxSupply === 'number').length,
    [allCards]
  );
  const overriddenCardsCount = Object.keys(cardDropOverrides).length;

  const getDraftForCard = (card: CardDefinition) => {
    const existing = draftCardLimits[card.id];
    if (existing) return existing;
    return {
      maxSupply: typeof card.maxSupply === 'number' ? String(card.maxSupply) : '',
      dropWeightOverride:
        typeof card.dropWeightOverride === 'number' ? String(card.dropWeightOverride) : '',
    };
  };

  const updateCardDraft = (
    card: CardDefinition,
    patch: Partial<{ maxSupply: string; dropWeightOverride: string }>
  ) => {
    const current = getDraftForCard(card);
    setDraftCardLimits((prev) => ({
      ...prev,
      [card.id]: {
        ...current,
        ...patch,
      },
    }));
  };

  const applyDropSettingsRequest = async (
    card: CardDefinition,
    payload: {
      isHiddenInGacha?: boolean | null;
      maxSupply?: number | null;
      dropWeightOverride?: number | null;
      reset?: boolean;
    },
    successText: string
  ) => {
    setSavingCardDropId(card.id);
    setCardDropFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/cards/${encodeURIComponent(card.id)}/drop-settings`,
        {
          method: payload.reset ? 'DELETE' : 'POST',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
          body: payload.reset ? undefined : JSON.stringify(payload),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        card?: CardDefinition;
        cardDropOverrides?: Record<string, CardDropOverride>;
        limitedMinted?: Record<string, number>;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setCardDropFeedback({
          type: 'err',
          text: data.error || 'Не удалось обновить ограничения выпадения.',
        });
        return;
      }

      if (payload.reset) {
        setDraftCardLimits((prev) => {
          const next = { ...prev };
          delete next[card.id];
          return next;
        });
      } else if (data.card) {
        setDraftCardLimits((prev) => ({
          ...prev,
          [card.id]: {
            maxSupply:
              typeof data.card!.maxSupply === 'number' ? String(data.card!.maxSupply) : '',
            dropWeightOverride:
              typeof data.card!.dropWeightOverride === 'number'
                ? String(data.card!.dropWeightOverride)
                : '',
          },
        }));
      }

      setCardDropFeedback({ type: 'ok', text: successText });
      onCatalogUpdated?.(data.cardDropOverrides);
      await loadOverview();
    } catch {
      setCardDropFeedback({ type: 'err', text: 'Сервер недоступен.' });
    } finally {
      setSavingCardDropId(null);
    }
  };

  const handleToggleCardDrop = async (card: CardDefinition) => {
    const nextHidden = !card.isHiddenInGacha;
    await applyDropSettingsRequest(
      card,
      { isHiddenInGacha: nextHidden },
      nextHidden
        ? `Выпадение карты «${card.name}» запрещено в паках и баттлах.`
        : `Выпадение карты «${card.name}» снова разрешено.`
    );
  };

  const handleSaveCardLimits = async (card: CardDefinition) => {
    const draft = getDraftForCard(card);
    const maxRaw = draft.maxSupply.trim();
    const weightRaw = draft.dropWeightOverride.trim();

    let maxSupply: number | null = null;
    if (maxRaw !== '') {
      const parsedMax = Number(maxRaw);
      if (!Number.isInteger(parsedMax) || parsedMax < 1 || parsedMax > 10000) {
        setCardDropFeedback({
          type: 'err',
          text: `Для «${card.name}» укажите целый лимит от 1 до 10 000 (или очистите поле).`,
        });
        return;
      }
      maxSupply = parsedMax;
    }

    let dropWeightOverride: number | null = null;
    if (weightRaw !== '') {
      const parsedWeight = Number(weightRaw.replace(',', '.'));
      if (!Number.isFinite(parsedWeight) || parsedWeight <= 0 || parsedWeight > 10000) {
        setCardDropFeedback({
          type: 'err',
          text: `Для «${card.name}» вес шанса должен быть от 0.0001 до 10 000 (или очистите поле).`,
        });
        return;
      }
      dropWeightOverride = parsedWeight;
    }

    await applyDropSettingsRequest(
      card,
      { maxSupply, dropWeightOverride },
      `Ограничения для карты «${card.name}» сохранены.`
    );
  };

  useEffect(() => {
    if (!promoCardId && sortedCards.length > 0) {
      setPromoCardId(sortedCards[0].id);
    }
    if (!grantCardId && sortedCards.length > 0) {
      const preferredNft = sortedCards.find((c) => c.isNft);
      setGrantCardId((preferredNft ?? sortedCards[0]).id);
    }
    if (!shopAddCardId && sortedCards.length > 0) {
      const activeIds = new Set((overview?.shopOffers ?? SHOP_OFFERS).map((o) => o.cardId));
      const nextCandidate = sortedCards.find((c) => !activeIds.has(c.id)) ?? sortedCards[0];
      setShopAddCardId(nextCandidate.id);
    }
  }, [promoCardId, grantCardId, shopAddCardId, sortedCards, overview?.shopOffers]);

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
      if (typeof data.shopPurchaseLimit === 'number') {
        setShopLimitInput(String(data.shopPurchaseLimit));
      }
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

  const handleUpdateShopLimit = async (resetPurchases: boolean) => {
    const parsedLimit = Number(shopLimitInput.trim());
    if (
      !Number.isInteger(parsedLimit) ||
      parsedLimit < MIN_SHOP_PURCHASE_LIMIT ||
      parsedLimit > MAX_SHOP_PURCHASE_LIMIT
    ) {
      setShopAdminFeedback({
        type: 'err',
        text: `Лимит покупок в магазине должен быть от ${MIN_SHOP_PURCHASE_LIMIT} до ${MAX_SHOP_PURCHASE_LIMIT}.`,
      });
      return;
    }

    setShopLimitBusy(true);
    setShopAdminFeedback(null);
    try {
      const res = await fetch('/api/admin/shop/limit', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ limit: parsedLimit, resetPurchases }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        shopPurchaseLimit?: number;
        shopResetEpoch?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setShopAdminFeedback({
          type: 'err',
          text: data.error || 'Не удалось обновить лимит покупок.',
        });
        return;
      }

      setShopAdminFeedback({
        type: 'ok',
        text: resetPurchases
          ? `Лимит покупок обновлён (${data.shopPurchaseLimit ?? parsedLimit} шт.) — все игроки снова могут покупать в магазине.`
          : `Лимит покупок в магазине изменён на ${data.shopPurchaseLimit ?? parsedLimit} шт.`,
      });
      onShopUpdated?.();
      await loadOverview();
    } catch {
      setShopAdminFeedback({ type: 'err', text: 'Сервер недоступен.' });
    } finally {
      setShopLimitBusy(false);
    }
  };

  const handleSaveShopOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopAddCardId) return;
    const costStars = Number(shopAddStars.trim());
    const costCredits = Number(shopAddCredits.trim());
    if (!Number.isInteger(costStars) || costStars < 1 || costStars > 100_000) {
      setShopAdminFeedback({
        type: 'err',
        text: 'Укажите цену в звёздах от 1 до 100 000.',
      });
      return;
    }
    if (!Number.isInteger(costCredits) || costCredits < 100 || costCredits > 100_000_000) {
      setShopAdminFeedback({
        type: 'err',
        text: 'Укажите цену в кредитах от 100 до 100 000 000.',
      });
      return;
    }

    setShopOfferBusy(true);
    setShopAdminFeedback(null);
    try {
      const res = await fetch('/api/admin/shop/offers', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          cardId: shopAddCardId,
          costStars,
          costCredits,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        card?: CardDefinition;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setShopAdminFeedback({
          type: 'err',
          text: data.error || 'Не удалось добавить карту в магазин.',
        });
        return;
      }

      setShopAdminFeedback({
        type: 'ok',
        text: `Карта «${data.card?.name ?? shopAddCardId}» добавлена/обновлена в магазине (⭐ ${costStars} / ${costCredits.toLocaleString('ru-RU')} кр.).`,
      });
      onShopUpdated?.();
      await loadOverview();
    } catch {
      setShopAdminFeedback({ type: 'err', text: 'Сервер недоступен.' });
    } finally {
      setShopOfferBusy(false);
    }
  };

  const handleRemoveShopOffer = async (cardId: string, cardName: string) => {
    setShopOfferBusy(true);
    setShopAdminFeedback(null);
    try {
      const res = await fetch(`/api/admin/shop/offers/${encodeURIComponent(cardId)}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setShopAdminFeedback({
          type: 'err',
          text: data.error || 'Не удалось убрать карту из магазина.',
        });
        return;
      }
      setShopAdminFeedback({
        type: 'ok',
        text: `Пользовательская позиция «${cardName}» убрана из магазина.`,
      });
      onShopUpdated?.();
      await loadOverview();
    } catch {
      setShopAdminFeedback({ type: 'err', text: 'Сервер недоступен.' });
    } finally {
      setShopOfferBusy(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleGrantCurrency = async (
    telegramId: string,
    currency: 'credits' | 'stars',
    amount: number,
    mode: 'add' | 'subtract' | 'set' = 'add'
  ): Promise<{ ok: boolean; text: string }> => {
    const minAllowed = mode === 'set' ? 0 : 1;
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount < minAllowed || amount > 10_000_000) {
      return {
        ok: false,
        text: `Введите целое число от ${minAllowed.toLocaleString('ru-RU')} до 10 000 000.`,
      };
    }

    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(telegramId)}/grant`, {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ amount, currency, mode }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: BotUserRecord;
        error?: string;
      };
      if (!res.ok || !data.user) {
        const errText = data.error || 'Не удалось изменить баланс игрока.';
        setGrantSuccessMsg(null);
        return { ok: false, text: errText };
      }
      const symbol = currency === 'stars' ? '⭐' : 'кр.';
      const playerLabel = data.user.username
        ? `@${data.user.username}`
        : `${data.user.firstName} (${data.user.telegramId})`;
      const formattedAmount = amount.toLocaleString('ru-RU');
      const newBalance =
        currency === 'stars'
          ? (data.user.starsCurrency ?? 0).toLocaleString('ru-RU')
          : data.user.credits.toLocaleString('ru-RU');
      const actionVerb =
        mode === 'subtract'
          ? `Списано -${formattedAmount}`
          : mode === 'set'
          ? `Установлено =${formattedAmount}`
          : `Начислено +${formattedAmount}`;
      const okText = `${actionVerb} ${symbol} игроку ${playerLabel} (баланс: ${newBalance} ${symbol}).`;
      setGrantSuccessMsg(okText);
      setTimeout(() => setGrantSuccessMsg(null), 4000);
      onCardGranted?.();
      await loadOverview();
      return { ok: true, text: okText };
    } catch {
      return { ok: false, text: 'Сервер недоступен.' };
    }
  };

  const handleGrantCurrencySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrantCurrencyFeedback(null);
    if (!grantTargetUserId) {
      setGrantCurrencyFeedback({ type: 'err', text: 'Выберите игрока.' });
      return;
    }
    const parsedAmount = Number(grantCurrencyAmount.trim());
    setGrantCurrencySubmitting(true);
    try {
      const result = await handleGrantCurrency(
        grantTargetUserId,
        grantCurrencyType,
        parsedAmount,
        grantCurrencyMode
      );
      setGrantCurrencyFeedback({
        type: result.ok ? 'ok' : 'err',
        text: result.text,
      });
    } finally {
      setGrantCurrencySubmitting(false);
    }
  };

  const handleSelfCustomGrant = (currency: 'credits' | 'stars') => {
    const raw = currency === 'credits' ? selfCreditsAmount : selfStarsAmount;
    const parsed = Math.floor(Number(raw.trim()));
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 10_000_000) {
      setGrantSuccessMsg('Введите сумму от 1 до 10 000 000.');
      setTimeout(() => setGrantSuccessMsg(null), 3000);
      return;
    }
    onGrantLocalCurrency(currency, parsed);
    const symbol = currency === 'stars' ? '⭐' : 'кр.';
    setGrantSuccessMsg(`Начислено себе +${parsed.toLocaleString('ru-RU')} ${symbol}.`);
    setTimeout(() => setGrantSuccessMsg(null), 3000);
    setTimeout(() => {
      void loadOverview();
    }, 350);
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

  const handleConfirmFullReset = async () => {
    setFullResetBusy(true);
    setFullResetFeedback(null);
    try {
      const res = await fetch('/api/admin/reset', {
        method: 'POST',
        headers: buildAuthHeaders(),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        resetEpoch?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setFullResetFeedback({
          type: 'err',
          text: data.error || 'Не удалось выполнить сброс прогресса.',
        });
        return;
      }

      setConfirmingFullReset(false);
      setExpandedUserId(null);
      setDraftCardLimits({});
      setFullResetFeedback({
        type: 'ok',
        text: 'Весь прогресс на сайте и в Telegram-боте полностью сброшен.',
      });
      onFullResetComplete?.(data.resetEpoch ?? Date.now());
      await loadOverview();
    } catch {
      setFullResetFeedback({ type: 'err', text: 'Сервер недоступен.' });
    } finally {
      setFullResetBusy(false);
    }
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

            <button
              type="button"
              onClick={() => {
                setFullResetFeedback(null);
                setConfirmingFullReset((prev) => !prev);
              }}
              disabled={fullResetBusy}
              className="df-btn px-3 py-2 text-xs font-bold flex items-center gap-1.5 border-rose-500/70 text-rose-300 hover:bg-rose-950/50 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Сбросить прогресс</span>
            </button>
          </div>
        </div>

        {confirmingFullReset && (
          <div className="mb-4 bg-[#261416] border-2 border-rose-500/80 p-4 space-y-3">
            <div className="flex items-start gap-2.5 text-rose-200">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-extrabold text-sm text-rose-300">
                  Подтвердите полный сброс всего прогресса
                </div>
                <p className="text-rose-200/90 leading-relaxed">
                  Это безвозвратно очистит всех игроков (включая /start и веб-кошельки), коллекции карт, балансы кр./⭐, рынок, трейды, промокоды, добавленные карты, ограничения дропа, статистику казино и настройки магазина.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={fullResetBusy}
                onClick={() => void handleConfirmFullReset()}
                className="df-btn px-4 py-2 text-xs font-extrabold bg-rose-700 hover:bg-rose-600 border-rose-400 text-white cursor-pointer disabled:opacity-50"
              >
                {fullResetBusy ? 'Сброс...' : 'Да, сбросить весь прогресс'}
              </button>
              <button
                type="button"
                disabled={fullResetBusy}
                onClick={() => setConfirmingFullReset(false)}
                className="df-btn px-3.5 py-2 text-xs font-bold text-[#e6e0c5] cursor-pointer disabled:opacity-50"
              >
                Отмена
              </button>
            </div>
          </div>
        )}

        {fullResetFeedback && (
          <div
            className={`mb-4 df-panel-dark p-3 text-xs font-bold ${
              fullResetFeedback.type === 'ok'
                ? 'border-[#9be87a] text-[#9be87a]'
                : 'border-rose-500 text-rose-300'
            }`}
          >
            {fullResetFeedback.text}
          </div>
        )}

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
        <div className="mt-4 pt-4 border-t border-[#635d38] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#ffd84d] flex items-center gap-1.5">
                <Star className="w-3.5 h-3.5 fill-[#ffd84d] text-[#ffd84d]" />
                <span>Начисление валюты себе в текущую сессию</span>
              </div>
              <div className="text-[11px] text-[#bdb696] mt-0.5 font-tactical-mono">
                Баланс: <strong className="text-[#f4f1e1]">{localCredits.toLocaleString('ru-RU')} кр.</strong> ·{' '}
                <strong className="text-[#ffd84d]">⭐ {localStars.toLocaleString('ru-RU')}</strong>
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

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={10000000}
                value={selfCreditsAmount}
                onChange={(e) => setSelfCreditsAmount(e.target.value)}
                aria-label="Сумма кредитов для начисления себе"
                placeholder="Кредиты"
                className="w-32 bg-[#181c12] border border-[#635d38] px-2.5 py-1 text-xs font-tactical-mono text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
              />
              <button
                type="button"
                onClick={() => handleSelfCustomGrant('credits')}
                className="df-btn df-btn-green px-2.5 py-1 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Coins className="w-3 h-3" />
                <span>Выдать кр.</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={10000000}
                value={selfStarsAmount}
                onChange={(e) => setSelfStarsAmount(e.target.value)}
                aria-label="Сумма звёзд для начисления себе"
                placeholder="Звёзды"
                className="w-24 bg-[#181c12] border border-[#635d38] px-2.5 py-1 text-xs font-tactical-mono text-[#ffd84d] focus:outline-none focus:border-[#f2cb46]"
              />
              <button
                type="button"
                onClick={() => handleSelfCustomGrant('stars')}
                className="df-btn df-btn-amber px-2.5 py-1 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Star className="w-3 h-3 fill-current" />
                <span>Выдать ⭐</span>
              </button>
            </div>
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

      {/* Grant / Subtract / Set Currency for Any Player */}
      <section className="df-panel p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#635d38] pb-3.5">
          <Coins className="w-5 h-5 text-[#9be87a]" />
          <h2 className="text-sm font-extrabold text-[#f2cb46] df-text-shadow">
            Выдача и изменение валюты игрока (до 10 000 000)
          </h2>
        </div>

        <form onSubmit={(e) => void handleGrantCurrencySubmit(e)} className="df-panel-dark p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label
                htmlFor="admin-currency-user"
                className="block text-xs font-bold text-[#e6e0c5] mb-1"
              >
                Игрок
              </label>
              <select
                id="admin-currency-user"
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
                      {u.username ? `@${u.username}` : u.firstName} · {u.credits.toLocaleString('ru-RU')} кр. · {u.starsCurrency ?? 0}⭐
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="admin-currency-type"
                className="block text-xs font-bold text-[#e6e0c5] mb-1"
              >
                Валюта
              </label>
              <select
                id="admin-currency-type"
                value={grantCurrencyType}
                onChange={(e) => {
                  const next = e.target.value as 'credits' | 'stars';
                  setGrantCurrencyType(next);
                  setGrantCurrencyAmount(next === 'stars' ? '25' : '10000');
                }}
                className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
              >
                <option value="credits">Кредиты (кр.)</option>
                <option value="stars">Звёзды (⭐)</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="admin-currency-mode"
                className="block text-xs font-bold text-[#e6e0c5] mb-1"
              >
                Действие
              </label>
              <select
                id="admin-currency-mode"
                value={grantCurrencyMode}
                onChange={(e) => setGrantCurrencyMode(e.target.value as 'add' | 'subtract' | 'set')}
                className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
              >
                <option value="add">Выдать (+)</option>
                <option value="subtract">Списать (-)</option>
                <option value="set">Установить (=)</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="admin-currency-amount"
                className="block text-xs font-bold text-[#e6e0c5] mb-1"
              >
                Количество
              </label>
              <input
                id="admin-currency-amount"
                type="number"
                min={grantCurrencyMode === 'set' ? 0 : 1}
                max={10000000}
                value={grantCurrencyAmount}
                onChange={(e) => setGrantCurrencyAmount(e.target.value)}
                placeholder="Введите сумму"
                className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs font-tactical-mono text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={grantCurrencySubmitting || !grantTargetUserId}
                className={`w-full df-btn ${
                  grantCurrencyMode === 'subtract' ? 'df-btn-amber' : 'df-btn-green'
                } px-3 py-2 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60`}
              >
                <Coins className="w-4 h-4 shrink-0" />
                <span>
                  {grantCurrencySubmitting
                    ? 'Применение...'
                    : grantCurrencyMode === 'subtract'
                    ? 'Списать'
                    : grantCurrencyMode === 'set'
                    ? 'Установить'
                    : 'Выдать'}
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-tactical-mono">
            <span className="text-[#bdb696] mr-1">Быстрый выбор:</span>
            {(grantCurrencyType === 'credits'
              ? [1000, 5000, 10000, 50000, 100000, 1000000]
              : [5, 10, 25, 100, 500, 1000]
            ).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setGrantCurrencyAmount(String(preset))}
                className="df-btn px-2 py-0.5 text-[11px] cursor-pointer text-[#e6e0c5]"
              >
                {preset.toLocaleString('ru-RU')} {grantCurrencyType === 'stars' ? '⭐' : 'кр.'}
              </button>
            ))}
          </div>

          {grantCurrencyFeedback && (
            <div
              className={`text-xs font-bold ${
                grantCurrencyFeedback.type === 'ok' ? 'text-[#9be87a]' : 'text-rose-300'
              }`}
            >
              {grantCurrencyFeedback.text}
            </div>
          )}
        </form>
      </section>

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

      {/* Shop Manager: purchase limit up to 10 & custom shop cards */}
      <section className="df-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#635d38] pb-3.5">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#f2cb46]" />
            <div>
              <h2 className="text-sm font-extrabold text-[#f2cb46] df-text-shadow">
                Управление магазином и лимитом покупок (до 10)
              </h2>
              <p className="text-[11px] text-[#bdb696] mt-0.5">
                Задавайте лимит покупок на игрока до 10 шт., обновляйте цикл покупок и добавляйте любые карты в магазин
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-tactical-mono">
            <span className="bg-[#181c12] border border-[#635d38] px-2.5 py-1 text-[#ffd84d]">
              Лимит: <strong>{overview?.shopPurchaseLimit ?? DEFAULT_SHOP_PURCHASE_LIMIT} / 10</strong>
            </span>
            <span className="bg-[#181c12] border border-[#635d38] px-2.5 py-1 text-[#9be87a]">
              Покупок в цикле: <strong>{overview?.shopPurchasesInEpoch ?? 0}</strong>
            </span>
            <span className="bg-[#181c12] border border-[#635d38] px-2.5 py-1 text-[#e6e0c5]">
              Цикл №<strong>{(overview?.shopResetEpoch ?? 0) + 1}</strong>
            </span>
          </div>
        </div>

        {/* Limit Config + Refresh All Players Button */}
        <div className="df-panel-dark p-4 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-2.5">
              <div>
                <label
                  htmlFor="admin-shop-limit"
                  className="block text-xs font-bold text-[#e6e0c5] mb-1"
                >
                  Лимит покупок в магазине (1–10)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="admin-shop-limit"
                    type="number"
                    min={MIN_SHOP_PURCHASE_LIMIT}
                    max={MAX_SHOP_PURCHASE_LIMIT}
                    value={shopLimitInput}
                    onChange={(e) => setShopLimitInput(e.target.value)}
                    className="w-24 bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs font-tactical-mono text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                  />
                  {[1, 3, 5, 10].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setShopLimitInput(String(preset))}
                      className={`df-btn px-2.5 py-2 text-xs font-tactical-mono cursor-pointer ${
                        shopLimitInput === String(preset) ? 'df-btn-amber' : 'text-[#e6e0c5]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={shopLimitBusy}
                onClick={() => void handleUpdateShopLimit(false)}
                className="df-btn px-3.5 py-2 text-xs font-bold text-[#f2cb46] cursor-pointer disabled:opacity-50"
              >
                Сохранить лимит
              </button>
            </div>

            <button
              type="button"
              disabled={shopLimitBusy}
              onClick={() => void handleUpdateShopLimit(true)}
              className="df-btn df-btn-green px-4 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${shopLimitBusy ? 'animate-spin' : ''}`} />
              <span>Обновить лимит для всех игроков</span>
            </button>
          </div>
          <p className="text-[11px] text-[#bdb696]">
            «Обновить лимит для всех игроков» сбрасывает счётчики купленных карт в магазине на сайте и в Telegram-боте, открывая всем новый лимит до {shopLimitInput || '10'} покупок.
          </p>
        </div>

        {/* Add Card to Shop Form */}
        <form onSubmit={(e) => void handleSaveShopOffer(e)} className="df-panel-dark p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label
                htmlFor="admin-shop-card"
                className="block text-xs font-bold text-[#e6e0c5] mb-1"
              >
                Карта для добавления / обновления цены в магазине
              </label>
              <select
                id="admin-shop-card"
                value={shopAddCardId}
                onChange={(e) => setShopAddCardId(e.target.value)}
                className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
              >
                {sortedCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.stars}★ {c.name} ({c.collection})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="admin-shop-stars"
                className="block text-xs font-bold text-[#e6e0c5] mb-1"
              >
                Цена в ⭐
              </label>
              <input
                id="admin-shop-stars"
                type="number"
                min={1}
                max={100000}
                value={shopAddStars}
                onChange={(e) => setShopAddStars(e.target.value)}
                className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs font-tactical-mono text-[#ffd84d] focus:outline-none focus:border-[#f2cb46]"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="admin-shop-credits"
                className="block text-xs font-bold text-[#e6e0c5] mb-1"
              >
                Цена в кр.
              </label>
              <input
                id="admin-shop-credits"
                type="number"
                min={100}
                max={100000000}
                value={shopAddCredits}
                onChange={(e) => setShopAddCredits(e.target.value)}
                className="w-full bg-[#181c12] border border-[#635d38] px-3 py-2 text-xs font-tactical-mono text-[#9be87a] focus:outline-none focus:border-[#f2cb46]"
              />
            </div>

            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={shopOfferBusy || !shopAddCardId}
                className="w-full df-btn df-btn-amber px-4 py-2 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{shopOfferBusy ? 'Сохранение...' : 'Добавить в магазин'}</span>
              </button>
            </div>
          </div>

          {shopAdminFeedback && (
            <div
              className={`text-xs font-bold ${
                shopAdminFeedback.type === 'ok' ? 'text-[#9be87a]' : 'text-rose-300'
              }`}
            >
              {shopAdminFeedback.text}
            </div>
          )}

          {/* Current Shop Offers List */}
          <div className="pt-2 border-t border-[#4b472c] space-y-2">
            <div className="text-xs font-bold text-[#e6e0c5]">
              Текущие товары магазина ({(overview?.shopOffers ?? SHOP_OFFERS).length}):
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {(overview?.shopOffers ?? SHOP_OFFERS).map((offer) => {
                const card = cardById.get(offer.cardId);
                const hasCustomOverride = (overview?.customShopOffers ?? []).some(
                  (c) => c.cardId === offer.cardId
                );
                const isBuiltIn = SHOP_OFFERS.some((b) => b.cardId === offer.cardId);
                return (
                  <div
                    key={offer.cardId}
                    className="bg-[#181c12] border border-[#4b472c] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[#ffd84d]">
                          {card ? `${card.stars}★` : '★'}
                        </span>
                        <span className="font-bold text-[#f4f1e1] truncate">
                          {card?.name ?? offer.cardId}
                        </span>
                        {hasCustomOverride && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 border border-[#9be87a]/60 text-[#9be87a]">
                            {isBuiltIn ? 'Цена изменена' : 'Добавлена'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-tactical-mono text-[#bdb696] mt-0.5">
                        ⭐ {offer.costStars} зв. · 💰 {offer.costCredits.toLocaleString('ru-RU')} кр.
                      </div>
                    </div>

                    {hasCustomOverride && (
                      <button
                        type="button"
                        disabled={shopOfferBusy}
                        onClick={() =>
                          void handleRemoveShopOffer(offer.cardId, card?.name ?? offer.cardId)
                        }
                        title={
                          isBuiltIn
                            ? 'Сбросить цену к стандартной'
                            : 'Убрать карту из магазина'
                        }
                        className="df-btn px-2 py-1 text-[11px] text-rose-300 flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{isBuiltIn ? 'Сброс' : 'Убрать'}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </form>
      </section>

      {/* Card Drop Restrictions Manager */}
      <section className="df-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#635d38] pb-3.5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-5 h-5 text-[#f2cb46]" />
            <div>
              <h2 className="text-sm font-extrabold text-[#f2cb46] df-text-shadow">
                Ограничение выпадения карт (паки и баттлы)
              </h2>
              <p className="text-[11px] text-[#bdb696] mt-0.5">
                Запрещайте дроп любых карт, задавайте максимальный тираж или свой вес шанса выпадения
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-tactical-mono">
            <span className="bg-[#181c12] border border-[#635d38] px-2.5 py-1 text-rose-300">
              Запрещено: <strong>{hiddenCardsCount}</strong>
            </span>
            <span className="bg-[#181c12] border border-[#635d38] px-2.5 py-1 text-[#ffd84d]">
              С лимитом тиража: <strong>{cappedCardsCount}</strong>
            </span>
            <span className="bg-[#181c12] border border-[#635d38] px-2.5 py-1 text-[#9be87a]">
              Изменено админом: <strong>{overriddenCardsCount}</strong>
            </span>
          </div>
        </div>

        <div className="df-panel-dark p-3.5 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5 justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'Все карты' },
                  { id: 'hidden', label: `Запрещённые (${hiddenCardsCount})` },
                  { id: 'limited', label: 'Лимит / NFT' },
                  { id: 'overridden', label: `Изменённые (${overriddenCardsCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCardDropFilter(tab.id)}
                  className={`df-btn px-2.5 py-1 text-xs font-bold cursor-pointer ${
                    cardDropFilter === tab.id ? 'df-btn-amber' : 'text-[#e6e0c5]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <select
                value={cardStarsFilter}
                onChange={(e) => setCardStarsFilter(e.target.value)}
                aria-label="Фильтр по звёздности"
                className="bg-[#181c12] border border-[#635d38] px-2.5 py-1.5 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
              >
                <option value="all">Все ★</option>
                <option value="7">7★</option>
                <option value="6">6★</option>
                <option value="5">5★</option>
                <option value="4">4★</option>
                <option value="3">3★</option>
                <option value="2">2★</option>
                <option value="1">1★</option>
              </select>

              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#bdb696] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={cardSearchQuery}
                  onChange={(e) => setCardSearchQuery(e.target.value)}
                  placeholder="Поиск карты по названию..."
                  className="w-full bg-[#181c12] border border-[#635d38] pl-8 pr-3 py-1.5 text-xs text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                />
              </div>
            </div>
          </div>

          {cardDropFeedback && (
            <div
              className={`text-xs font-bold ${
                cardDropFeedback.type === 'ok' ? 'text-[#9be87a]' : 'text-rose-300'
              }`}
            >
              {cardDropFeedback.text}
            </div>
          )}

          {filteredRestrictionCards.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#bdb696]">
              Подходящих карт не найдено.
            </div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto pr-1 space-y-2">
              {filteredRestrictionCards.map((card) => {
                const draft = getDraftForCard(card);
                const minted = limitedMintedMap[card.id] ?? 0;
                const isSoldOutNow =
                  typeof card.maxSupply === 'number' && minted >= card.maxSupply;
                const isBusy = savingCardDropId === card.id;
                const hasOverride = Boolean(cardDropOverrides[card.id]);
                const baseRarityWeight = RARITY_WEIGHTS[card.stars] ?? 10;

                return (
                  <div
                    key={card.id}
                    className={`border p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 ${
                      card.isHiddenInGacha
                        ? 'bg-[#211618] border-rose-500/50'
                        : isSoldOutNow
                        ? 'bg-[#211e14] border-amber-500/50'
                        : 'bg-[#181c12] border-[#4b472c]'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-black font-tactical-mono text-[#ffd84d]">
                          {card.stars}★
                        </span>
                        <span className="text-sm font-bold text-[#f4f1e1] truncate">
                          {card.name}
                        </span>
                        {card.isNft && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 border border-[#ffd84d]/60 text-[#ffd84d]">
                            NFT
                          </span>
                        )}
                        {card.isHiddenInGacha ? (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 border border-rose-400/70 text-rose-300">
                            Дроп запрещён
                          </span>
                        ) : isSoldOutNow ? (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 border border-amber-400/70 text-amber-300">
                            Тираж исчерпан ({minted}/{card.maxSupply})
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 border border-[#9be87a]/50 text-[#9be87a]">
                            Выпадает
                          </span>
                        )}
                        {hasOverride && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 border border-sky-400/60 text-sky-300">
                            Настроено
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-tactical-mono text-[#bdb696]">
                        <span>{card.collection}</span>
                        <span>
                          Тираж:{' '}
                          {typeof card.maxSupply === 'number'
                            ? `${minted}/${card.maxSupply} шт.`
                            : minted > 0
                            ? `${minted}/∞`
                            : 'без лимита'}
                        </span>
                        <span>
                          Вес:{' '}
                          {typeof card.dropWeightOverride === 'number'
                            ? `${card.dropWeightOverride} (база ${baseRarityWeight})`
                            : `${baseRarityWeight} (по редкости)`}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <label className="flex items-center gap-1 text-[11px] text-[#d2ccb0]">
                        <span>Лимит:</span>
                        <input
                          type="number"
                          min={1}
                          max={10000}
                          value={draft.maxSupply}
                          onChange={(e) =>
                            updateCardDraft(card, { maxSupply: e.target.value })
                          }
                          placeholder="∞"
                          aria-label={`Лимит тиража для ${card.name}`}
                          className="w-20 bg-[#23281b] border border-[#635d38] px-2 py-1 text-xs font-tactical-mono text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                        />
                      </label>

                      <label className="flex items-center gap-1 text-[11px] text-[#d2ccb0]">
                        <span>Вес:</span>
                        <input
                          type="number"
                          step="any"
                          min={0.0001}
                          max={10000}
                          value={draft.dropWeightOverride}
                          onChange={(e) =>
                            updateCardDraft(card, { dropWeightOverride: e.target.value })
                          }
                          placeholder={String(baseRarityWeight)}
                          aria-label={`Вес шанса для ${card.name}`}
                          className="w-20 bg-[#23281b] border border-[#635d38] px-2 py-1 text-xs font-tactical-mono text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                        />
                      </label>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSaveCardLimits(card)}
                        className="df-btn df-btn-green px-2.5 py-1 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        Сохранить
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleCardDrop(card)}
                        className={`df-btn px-2.5 py-1 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                          card.isHiddenInGacha
                            ? 'df-btn-green'
                            : 'text-rose-300'
                        }`}
                      >
                        {card.isHiddenInGacha ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Разрешить</span>
                          </>
                        ) : (
                          <>
                            <Ban className="w-3.5 h-3.5" />
                            <span>Запретить</span>
                          </>
                        )}
                      </button>

                      {hasOverride && (
                        <button
                          type="button"
                          disabled={isBusy}
                          title="Сбросить ограничения к стандартным"
                          onClick={() =>
                            void applyDropSettingsRequest(
                              card,
                              { reset: true },
                              `Ограничения для «${card.name}» сброшены к стандартным.`
                            )
                          }
                          className="df-btn px-2 py-1 text-xs text-[#bdb696] cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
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
                        {isExpanded ? 'Скрыть' : 'Управление'}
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
                    <div className="mt-3 pt-3 border-t border-[#4b472c] text-xs space-y-3">
                      <div className="flex flex-wrap items-center gap-2 bg-[#181c12] border border-[#4b472c] p-2.5">
                        <span className="text-[#e6e0c5] font-bold">Произвольная сумма:</span>
                        <input
                          type="number"
                          min={0}
                          max={10000000}
                          value={userCustomAmounts[user.telegramId] ?? '10000'}
                          onChange={(e) =>
                            setUserCustomAmounts((prev) => ({
                              ...prev,
                              [user.telegramId]: e.target.value,
                            }))
                          }
                          aria-label={`Сумма для игрока ${user.firstName}`}
                          className="w-32 bg-[#23281b] border border-[#635d38] px-2.5 py-1 text-xs font-tactical-mono text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void handleGrantCurrency(
                              user.telegramId,
                              'credits',
                              Number((userCustomAmounts[user.telegramId] ?? '10000').trim()),
                              'add'
                            )
                          }
                          className="df-btn df-btn-green px-2.5 py-1 text-xs font-bold cursor-pointer"
                        >
                          + Кредиты
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleGrantCurrency(
                              user.telegramId,
                              'credits',
                              Number((userCustomAmounts[user.telegramId] ?? '10000').trim()),
                              'subtract'
                            )
                          }
                          className="df-btn px-2.5 py-1 text-xs font-bold text-rose-300 cursor-pointer"
                        >
                          - Кредиты
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleGrantCurrency(
                              user.telegramId,
                              'credits',
                              Number((userCustomAmounts[user.telegramId] ?? '10000').trim()),
                              'set'
                            )
                          }
                          className="df-btn px-2.5 py-1 text-xs font-bold text-[#e6e0c5] cursor-pointer"
                        >
                          = Установить кр.
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleGrantCurrency(
                              user.telegramId,
                              'stars',
                              Number((userCustomAmounts[user.telegramId] ?? '10000').trim()),
                              'add'
                            )
                          }
                          className="df-btn df-btn-amber px-2.5 py-1 text-xs font-bold cursor-pointer"
                        >
                          + Звёзды ⭐
                        </button>
                      </div>

                      {ownedEntries.length === 0 ? (
                        <span className="text-[#bdb696] block">У игрока пока нет открытых карт.</span>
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
          <div>/pull25 — открыть 25 карт</div>
          <div>/balance — баланс и звёзды</div>
          <div>/cards — список карт и доход</div>
          <div>/farm — забрать доход карт</div>
          <div>/market — рынок игроков (4★+)</div>
          <div>/trade — обмены с игроками</div>
          <div>/quests — задания и уровни</div>
          <div>/holders — владельцы карт</div>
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
