import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { STARTER_CARDS } from './catalog/starterCards';
import { addSerial, removeOneSerial } from './logic/marketEngine';
import { applyCardDropOverrides } from './logic/gachaEngine';
import { DEFAULT_SHOP_PURCHASE_LIMIT, SHOP_OFFERS } from './logic/telegramBotEngine';
import type {
  AppTab,
  CardDefinition,
  CardDropOverride,
  MarketListing,
  PlayerProgress,
  ShopOfferConfig,
} from './types/gacha';
import { tacticalAudio } from './utils/audio';
import {
  DEFAULT_PROGRESS,
  getOrCreateWebPlayerId,
  loadCardDropOverrides,
  loadCustomCards,
  loadMutedPreference,
  loadPlayerProgress,
  loadResetEpoch,
  loadWebPlayerName,
  saveCardDropOverrides,
  saveCustomCards,
  saveMutedPreference,
  savePlayerProgress,
  saveResetEpoch,
  saveWebPlayerName,
} from './utils/storage';
import {
  buildAuthHeaders,
  initTelegramWebApp,
  saveAdminToken,
} from './utils/telegramAuth';
import { AdminPanel } from './components/AdminPanel';
import { CardInspectorModal } from './components/CardInspectorModal';
import { LeaderboardView } from './components/LeaderboardView';
import { MarketView } from './components/MarketView';
import { PixelMapBackdrop } from './components/PixelMapBackdrop';
import { PromoView, type RedeemedPromoReward, type SyncedTelegramWallet } from './components/PromoView';
import { ShopView } from './components/ShopView';
import { TopCommandBar } from './components/TopCommandBar';
import { TradeView } from './components/TradeView';
import { CasinoView } from './components/CasinoView';
import { ProgressionView, requestProgression } from './components/ProgressionView';
import { useOnlineLobbySync } from './utils/onlineSocket';
import type { PackBattleRoom } from './logic/packBattleEngine';
import type { LeaderboardMetric } from './logic/leaderboardEngine';

interface AuthMeResponse {
  isAdmin: boolean;
  adminReason: 'telegram' | 'bot_unlock' | 'token' | null;
  isTelegramUser: boolean;
  playerId: string | null;
  displayName: string | null;
  resetEpoch?: number;
  shopPurchaseLimit?: number;
  shopResetEpoch?: number;
  shopPurchasesUsed?: number;
  tgUser?: {
    telegramId: string;
    username: string;
    firstName: string;
    credits: number;
    starsCurrency: number;
    ownedCounts: Record<string, number>;
    ownedSerials: Record<string, number[]>;
    totalPulls: number;
    pityCounter: number;
    bonusClaimed: boolean;
    incomePerSecond: number;
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('market');
  const [leaderboardMetric, setLeaderboardMetric] = useState<LeaderboardMetric>('credits');
  const [progress, setProgress] = useState<PlayerProgress>(() => loadPlayerProgress());
  const [customCards, setCustomCards] = useState<CardDefinition[]>(() => loadCustomCards());
  const [cardDropOverrides, setCardDropOverrides] = useState<Record<string, CardDropOverride>>(() =>
    loadCardDropOverrides()
  );
  const [muted, setMuted] = useState<boolean>(() => {
    const initial = loadMutedPreference();
    tacticalAudio.setMuted(initial);
    return initial;
  });
  const [inspectedCard, setInspectedCard] = useState<CardDefinition | null>(null);
  const [limitedMinted, setLimitedMinted] = useState<Record<string, number>>({});
  const [marketListings, setMarketListings] = useState<MarketListing[]>([]);
  const [recentSales, setRecentSales] = useState<MarketListing[]>([]);
  const [pendingPayout, setPendingPayout] = useState(0);
  const [marketLoading, setMarketLoading] = useState(false);
  const [shopBusy, setShopBusy] = useState(false);
  const [shopFeedback, setShopFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [shopOffers, setShopOffers] = useState<ShopOfferConfig[]>(SHOP_OFFERS);
  const [shopPurchaseLimit, setShopPurchaseLimit] = useState<number>(DEFAULT_SHOP_PURCHASE_LIMIT);
  const [shopPurchasesUsed, setShopPurchasesUsed] = useState<number>(0);
  const [playerName, setPlayerName] = useState<string>(() => loadWebPlayerName());
  const webPlayerId = useMemo(() => getOrCreateWebPlayerId(), []);

  // Auth & Telegram Mini App state
  const [isAdmin, setIsAdmin] = useState(false);
  const [isTelegramUser, setIsTelegramUser] = useState(false);
  const [tgPlayerId, setTgPlayerId] = useState<string | null>(null);
  const [tgDisplayName, setTgDisplayName] = useState<string | null>(null);
  const [tgWallet, setTgWallet] = useState<SyncedTelegramWallet | null>(null);

  const effectivePlayerId = tgPlayerId ?? webPlayerId;
  const effectivePlayerName = tgDisplayName ?? playerName;
  const effectiveCredits = tgWallet ? tgWallet.credits : progress.credits;
  const effectiveStars = tgWallet ? tgWallet.starsCurrency : (progress.starsCurrency ?? 0);
  const effectiveOwnedCounts = tgWallet ? tgWallet.ownedCounts : progress.ownedCounts;
  const effectiveOwnedSerials = tgWallet ? tgWallet.ownedSerials : (progress.ownedSerials ?? {});

  const allCards = useMemo(
    () => applyCardDropOverrides([...STARTER_CARDS, ...customCards], cardDropOverrides),
    [customCards, cardDropOverrides]
  );

  const onlineLobby = useOnlineLobbySync({
    playerId: effectivePlayerId,
    playerName: effectivePlayerName,
    enabled: true,
  });

  // Set body state attribute
  useEffect(() => {
    document.body.dataset.state = 'playing';
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetch(`/api/auth/me?playerId=${encodeURIComponent(webPlayerId)}`, {
        headers: buildAuthHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as AuthMeResponse;
      setIsAdmin(Boolean(data.isAdmin));
      setIsTelegramUser(Boolean(data.isTelegramUser));
      if (typeof data.shopPurchaseLimit === 'number') {
        setShopPurchaseLimit(data.shopPurchaseLimit);
      }
      if (typeof data.shopPurchasesUsed === 'number') {
        setShopPurchasesUsed(data.shopPurchasesUsed);
      }
      if (data.isTelegramUser && data.playerId && data.tgUser) {
        setTgPlayerId(data.playerId);
        setTgDisplayName(data.displayName || data.tgUser.firstName);
        setTgWallet({
          credits: data.tgUser.credits,
          starsCurrency: data.tgUser.starsCurrency,
          ownedCounts: data.tgUser.ownedCounts,
          ownedSerials: data.tgUser.ownedSerials ?? {},
          incomePerSecond: data.tgUser.incomePerSecond,
        });
      } else {
        setTgPlayerId(null);
        setTgDisplayName(null);
        setTgWallet(null);
      }
    } catch {
      // Offline fallback: admin remains hidden
    }
  }, [webPlayerId]);

  // Init Telegram WebApp and check auth on mount
  useEffect(() => {
    initTelegramWebApp();
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    if (!isTelegramUser || activeTab === 'quests') return;
    const checkIn = () => {
      if (!document.hidden) void requestProgression('visit').catch(() => undefined);
    };
    checkIn();
    document.addEventListener('visibilitychange', checkIn);
    return () => document.removeEventListener('visibilitychange', checkIn);
  }, [isTelegramUser, activeTab]);

  // Keep admin tab unreachable if not unlocked
  useEffect(() => {
    if (activeTab === 'admin' && !isAdmin) {
      setActiveTab('market');
    }
  }, [activeTab, isAdmin]);

  // Refresh Telegram or web wallet automatically when another player accepts a live trade
  const seenAcceptedTradesRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const newAccepted = onlineLobby.trades.history.filter(
      (t) => t.status === 'accepted' && !seenAcceptedTradesRef.current.has(t.id)
    );
    if (newAccepted.length === 0) return;

    for (const t of newAccepted) {
      seenAcceptedTradesRef.current.add(t.id);
    }

    if (isTelegramUser) {
      void refreshAuth();
      return;
    }

    void onlineLobby.refreshLobby();

    const STORAGE_KEY = 'df_synced_web_trades_v1';
    let syncedIds: string[] = [];
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      if (Array.isArray(parsed)) {
        syncedIds = parsed.filter((id): id is string => typeof id === 'string');
      }
    } catch {
      syncedIds = [];
    }
    const syncedSet = new Set(syncedIds);
    const toApply = newAccepted.filter(
      (t) =>
        !syncedSet.has(t.id) &&
        (t.fromPlayerId === webPlayerId || t.toPlayerId === webPlayerId)
    );
    if (toApply.length === 0) return;

    for (const t of toApply) {
      syncedSet.add(t.id);
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...syncedSet].slice(-120)));
    } catch {
      // Ignore storage quota errors
    }

    setProgress((prev) => {
      let creditsDelta = 0;
      const nextOwned = { ...prev.ownedCounts };
      let nextSerials = { ...(prev.ownedSerials ?? {}) };

      for (const t of toApply) {
        const isSender = t.fromPlayerId === webPlayerId;
        const given = isSender ? t.offer : t.request;
        const received = isSender ? t.request : t.offer;

        creditsDelta += (received.credits ?? 0) - (given.credits ?? 0);

        if (given.card) {
          const cid = given.card.cardId;
          const rem = Math.max(0, (nextOwned[cid] ?? 0) - 1);
          if (rem > 0) nextOwned[cid] = rem;
          else delete nextOwned[cid];
          nextSerials = removeOneSerial(nextSerials, cid, given.card.serialNumber);
        }
        if (received.card) {
          const cid = received.card.cardId;
          nextOwned[cid] = (nextOwned[cid] ?? 0) + 1;
          nextSerials = addSerial(nextSerials, cid, received.card.serialNumber);
        }
      }

      return {
        ...prev,
        credits: Math.max(0, prev.credits + creditsDelta),
        ownedCounts: nextOwned,
        ownedSerials: nextSerials,
      };
    });
  }, [onlineLobby, isTelegramUser, refreshAuth, webPlayerId]);

  // Sync custom cards, drop overrides & shop configuration from server
  const refreshCards = useCallback(async () => {
    try {
      const res = await fetch(`/api/cards?playerId=${encodeURIComponent(effectivePlayerId)}`, {
        headers: buildAuthHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        customCards?: CardDefinition[];
        cardDropOverrides?: Record<string, CardDropOverride>;
        resetEpoch?: number;
        shopOffers?: ShopOfferConfig[];
        shopPurchaseLimit?: number;
        shopPurchasesUsed?: number;
        limitedMinted?: Record<string, number>;
      };
      const serverCards = Array.isArray(data.customCards) ? data.customCards : [];
      const serverOverrides =
        data.cardDropOverrides && typeof data.cardDropOverrides === 'object'
          ? data.cardDropOverrides
          : {};
      setCustomCards(serverCards);
      saveCustomCards(serverCards);
      setCardDropOverrides(serverOverrides);
      saveCardDropOverrides(serverOverrides);
      if (Array.isArray(data.shopOffers) && data.shopOffers.length > 0) {
        setShopOffers(data.shopOffers);
      }
      if (typeof data.shopPurchaseLimit === 'number') {
        setShopPurchaseLimit(data.shopPurchaseLimit);
      }
      if (typeof data.shopPurchasesUsed === 'number') {
        setShopPurchasesUsed(data.shopPurchasesUsed);
      }
      if (data.limitedMinted && typeof data.limitedMinted === 'object') {
        setLimitedMinted(data.limitedMinted);
      }
      if (typeof data.resetEpoch === 'number' && data.resetEpoch > loadResetEpoch()) {
        saveResetEpoch(data.resetEpoch);
        setProgress({ ...DEFAULT_PROGRESS });
        savePlayerProgress({ ...DEFAULT_PROGRESS });
        setTgWallet(null);
        seenAcceptedTradesRef.current.clear();
        try {
          window.localStorage.removeItem('df_synced_web_trades_v1');
          window.localStorage.removeItem('df_claimed_web_battles_v1');
        } catch {
          // Ignore storage error
        }
        void refreshAuth();
        void onlineLobby.refreshLobby();
      }
    } catch {
      // Fallback to localStorage cached catalog
    }
  }, [effectivePlayerId, refreshAuth]);

  useEffect(() => {
    void refreshCards();
  }, [refreshCards]);

  const refreshMarket = useCallback(async () => {
    setMarketLoading(true);
    try {
      const res = await fetch(`/api/market?playerId=${encodeURIComponent(effectivePlayerId)}`, {
        headers: buildAuthHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        listings?: MarketListing[];
        recentSales?: MarketListing[];
        limitedMinted?: Record<string, number>;
        pendingPayout?: number;
      };
      setMarketListings(Array.isArray(data.listings) ? data.listings : []);
      setRecentSales(Array.isArray(data.recentSales) ? data.recentSales : []);
      if (data.limitedMinted && typeof data.limitedMinted === 'object') {
        setLimitedMinted(data.limitedMinted);
      }
      setPendingPayout(typeof data.pendingPayout === 'number' ? data.pendingPayout : 0);
    } catch {
      // Ignore offline errors
    } finally {
      setMarketLoading(false);
    }
  }, [effectivePlayerId]);

  useEffect(() => {
    void refreshMarket();
  }, [refreshMarket]);

  // Persist local web player progress (only when not using Telegram wallet)
  useEffect(() => {
    savePlayerProgress(progress);
  }, [progress]);

  // Keyboard shortcut: M for sound toggle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (!isTyping && (e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь')) {
        setMuted((prev) => {
          const next = !prev;
          tacticalAudio.setMuted(next);
          saveMutedPreference(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      tacticalAudio.setMuted(next);
      saveMutedPreference(next);
      if (!next) tacticalAudio.playClick();
      return next;
    });
  };

  const handleSelectTab = (tab: AppTab) => {
    if (tab === 'admin' && !isAdmin) return;
    tacticalAudio.playClick();
    setActiveTab(tab);
  };

  const handleGrantLocalCurrency = (currency: 'credits' | 'stars', amount: number) => {
    const safeAmount = Math.max(1, Math.min(10_000_000, Math.floor(amount)));
    tacticalAudio.playSupply();
    if (tgPlayerId && tgPlayerId.startsWith('tg:')) {
      const tgId = tgPlayerId.slice(3);
      void (async () => {
        try {
          const res = await fetch(`/api/admin/users/${encodeURIComponent(tgId)}/grant`, {
            method: 'POST',
            headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ amount: safeAmount, currency, mode: 'add' }),
          });
          if (res.ok) {
            await refreshAuth();
            return;
          }
        } catch {
          // fallback below if transient
        }
        setTgWallet((prev) =>
          prev
            ? {
                ...prev,
                credits: currency === 'credits' ? prev.credits + safeAmount : prev.credits,
                starsCurrency:
                  currency === 'stars' ? prev.starsCurrency + safeAmount : prev.starsCurrency,
              }
            : prev
        );
      })();
      return;
    }
    if (tgWallet) {
      setTgWallet((prev) =>
        prev
          ? {
              ...prev,
              credits: currency === 'credits' ? prev.credits + safeAmount : prev.credits,
              starsCurrency:
                currency === 'stars' ? prev.starsCurrency + safeAmount : prev.starsCurrency,
            }
          : prev
      );
      return;
    }
    setProgress((prev) => ({
      ...prev,
      credits: currency === 'credits' ? prev.credits + safeAmount : prev.credits,
      starsCurrency:
        currency === 'stars' ? (prev.starsCurrency ?? 0) + safeAmount : (prev.starsCurrency ?? 0),
    }));
    if (currency === 'credits' && isAdmin) {
      void fetch('/api/admin/web-wallet/grant', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ playerId: webPlayerId, currency: 'credits', amount: safeAmount }),
      })
        .then((r) => (r.ok ? onlineLobby.refreshLobby() : undefined))
        .catch(() => undefined);
    }
  };

  const handleChangePlayerName = (name: string) => {
    if (isTelegramUser) return;
    setPlayerName(name);
    saveWebPlayerName(name);
  };

  const handleClaimMarketPayout = async () => {
    if (isTelegramUser) return;
    try {
      const res = await fetch('/api/market/claim-payout', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ playerId: webPlayerId }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { claimedCredits?: number };
      const claimed = Math.max(0, Math.floor(data.claimedCredits ?? 0));
      if (claimed > 0) {
        tacticalAudio.playSupply();
        setProgress((prev) => ({ ...prev, credits: prev.credits + claimed }));
        setPendingPayout(0);
        void onlineLobby.refreshLobby();
      }
    } catch {
      // Ignore error
    }
  };

  const handleCreateMarketListing = async (params: {
    card: CardDefinition;
    price: number;
    serialNumber?: number;
  }): Promise<{ ok: boolean; error?: string }> => {
    const owned = effectiveOwnedCounts[params.card.id] ?? 0;
    if (owned <= 0) return { ok: false, error: 'У вас нет этой карты.' };
    try {
      const res = await fetch('/api/market/listings', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          cardId: params.card.id,
          sellerId: effectivePlayerId,
          sellerName: effectivePlayerName.trim() || 'Игрок',
          price: params.price,
          serialNumber: params.serialNumber,
        }),
      });
      const data = (await res.json()) as { listing?: MarketListing; error?: string };
      if (!res.ok || !data.listing) {
        return { ok: false, error: data.error || 'Не удалось создать лот.' };
      }

      tacticalAudio.playSupply();
      if (isTelegramUser) {
        await refreshAuth();
      } else {
        setProgress((prev) => {
          const nextOwned = { ...prev.ownedCounts };
          const nextQty = Math.max(0, (nextOwned[params.card.id] ?? 0) - 1);
          if (nextQty > 0) nextOwned[params.card.id] = nextQty;
          else delete nextOwned[params.card.id];
          return {
            ...prev,
            ownedCounts: nextOwned,
            ownedSerials: removeOneSerial(prev.ownedSerials, params.card.id, params.serialNumber),
          };
        });
      }
      await refreshMarket();
      if (!isTelegramUser) void onlineLobby.refreshLobby();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Сервер недоступен.' };
    }
  };

  const handleBuyMarketListing = async (
    listing: MarketListing
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch(`/api/market/listings/${encodeURIComponent(listing.id)}/buy`, {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          buyerId: effectivePlayerId,
          buyerName: effectivePlayerName.trim() || 'Игрок',
          buyerCredits: effectiveCredits,
        }),
      });
      const data = (await res.json()) as {
        listing?: MarketListing;
        paidCredits?: number;
        error?: string;
      };
      if (!res.ok || !data.listing) {
        return { ok: false, error: data.error || 'Не удалось купить лот.' };
      }
      const paid = data.paidCredits ?? listing.price;
      tacticalAudio.playCardReveal(listing.stars);
      if (isTelegramUser) {
        await refreshAuth();
      } else {
        setProgress((prev) => ({
          ...prev,
          credits: Math.max(0, prev.credits - paid),
          ownedCounts: {
            ...prev.ownedCounts,
            [listing.cardId]: (prev.ownedCounts[listing.cardId] ?? 0) + 1,
          },
          ownedSerials: addSerial(prev.ownedSerials, listing.cardId, listing.serialNumber),
        }));
      }
      await refreshMarket();
      if (!isTelegramUser) void onlineLobby.refreshLobby();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Сервер недоступен.' };
    }
  };

  const handleCancelMarketListing = async (
    listing: MarketListing
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch(`/api/market/listings/${encodeURIComponent(listing.id)}/cancel`, {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ requesterId: effectivePlayerId }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        return { ok: false, error: data.error || 'Не удалось снять лот.' };
      }
      tacticalAudio.playClick();
      if (isTelegramUser) {
        await refreshAuth();
      } else {
        setProgress((prev) => ({
          ...prev,
          ownedCounts: {
            ...prev.ownedCounts,
            [listing.cardId]: (prev.ownedCounts[listing.cardId] ?? 0) + 1,
          },
          ownedSerials: addSerial(prev.ownedSerials, listing.cardId, listing.serialNumber),
        }));
      }
      await refreshMarket();
      if (!isTelegramUser) void onlineLobby.refreshLobby();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Сервер недоступен.' };
    }
  };

  const handleBuyShopCard = async (
    card: CardDefinition,
    currency: 'credits' | 'stars',
    _costCredits: number,
    _costStars: number
  ) => {
    setShopFeedback(null);
    setShopBusy(true);
    try {
      const res = await fetch('/api/shop/buy', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          cardId: card.id,
          currency,
          playerId: effectivePlayerId,
          playerName: effectivePlayerName,
          clientCredits: effectiveCredits,
          clientStars: effectiveStars,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        serialNumber?: number;
        credits?: number;
        starsCurrency?: number;
        ownedCounts?: Record<string, number>;
        ownedSerials?: Record<string, number[]>;
        shopPurchasesUsed?: number;
        shopPurchaseLimit?: number;
        limitedMinted?: Record<string, number>;
      };
      if (typeof data.shopPurchasesUsed === 'number') {
        setShopPurchasesUsed(data.shopPurchasesUsed);
      }
      if (typeof data.shopPurchaseLimit === 'number') {
        setShopPurchaseLimit(data.shopPurchaseLimit);
      }
      if (data.limitedMinted && typeof data.limitedMinted === 'object') {
        setLimitedMinted(data.limitedMinted);
      }
      if (!res.ok || !data.ok) {
        setShopFeedback({ type: 'err', text: data.error || 'Не удалось купить карту.' });
        return;
      }

      tacticalAudio.playCardReveal(card.stars);
      if (isTelegramUser) {
        setTgWallet((prev) =>
          prev
            ? {
                ...prev,
                credits: typeof data.credits === 'number' ? data.credits : prev.credits,
                starsCurrency:
                  typeof data.starsCurrency === 'number' ? data.starsCurrency : prev.starsCurrency,
                ownedCounts: data.ownedCounts ?? {
                  ...prev.ownedCounts,
                  [card.id]: (prev.ownedCounts[card.id] ?? 0) + 1,
                },
                ownedSerials:
                  data.ownedSerials ??
                  (typeof data.serialNumber === 'number'
                    ? addSerial(prev.ownedSerials, card.id, data.serialNumber)
                    : prev.ownedSerials),
              }
            : prev
        );
        void refreshAuth();
      } else {
        setProgress((prev) => ({
          ...prev,
          credits: typeof data.credits === 'number' ? data.credits : prev.credits,
          starsCurrency:
            typeof data.starsCurrency === 'number' ? data.starsCurrency : prev.starsCurrency,
          ownedCounts: data.ownedCounts ?? {
            ...prev.ownedCounts,
            [card.id]: (prev.ownedCounts[card.id] ?? 0) + 1,
          },
          ownedSerials:
            data.ownedSerials ??
            (typeof data.serialNumber === 'number'
              ? addSerial(prev.ownedSerials, card.id, data.serialNumber)
              : prev.ownedSerials),
        }));
        if (typeof data.credits === 'number') {
          onlineLobby.setWebWalletCredits(data.credits);
        }
        void onlineLobby.refreshLobby();
      }

      const usedLabel =
        typeof data.shopPurchasesUsed === 'number' && typeof data.shopPurchaseLimit === 'number'
          ? ` Лимит: ${data.shopPurchasesUsed}/${data.shopPurchaseLimit}.`
          : '';
      const serialLabel =
        typeof data.serialNumber === 'number' ? ` #${data.serialNumber}` : '';
      setShopFeedback({
        type: 'ok',
        text: `Куплено: ${card.name}${serialLabel} (${'★'.repeat(card.stars)})!${usedLabel}`,
      });
    } catch {
      setShopFeedback({ type: 'err', text: 'Сервер недоступен.' });
    } finally {
      setShopBusy(false);
    }
  };

  const handleAdminUnlocked = (token: string) => {
    saveAdminToken(token);
    setIsAdmin(true);
    tacticalAudio.playSupply();
    setActiveTab('admin');
  };

  const handlePromoRewardApplied = (payload: {
    reward?: RedeemedPromoReward;
    syncedUser?: SyncedTelegramWallet;
    limitedMinted?: Record<string, number>;
  }) => {
    if (payload.limitedMinted) {
      setLimitedMinted(payload.limitedMinted);
    }
    if (payload.syncedUser) {
      setTgWallet(payload.syncedUser);
      tacticalAudio.playSupply();
      return;
    }
    const reward = payload.reward;
    if (!reward) return;
    tacticalAudio.playCardReveal(reward.card?.stars ?? 3);
    if (reward.type === 'credits' && reward.creditsAmount) {
      setProgress((prev) => ({
        ...prev,
        credits: prev.credits + reward.creditsAmount!,
      }));
    } else if (reward.type === 'stars' && reward.starsAmount) {
      setProgress((prev) => ({
        ...prev,
        starsCurrency: (prev.starsCurrency ?? 0) + reward.starsAmount!,
      }));
    } else if (reward.type === 'card' && reward.card) {
      setProgress((prev) => ({
        ...prev,
        ownedCounts: {
          ...prev.ownedCounts,
          [reward.card!.id]: (prev.ownedCounts[reward.card!.id] ?? 0) + 1,
        },
        ownedSerials:
          typeof reward.serialNumber === 'number'
            ? addSerial(prev.ownedSerials, reward.card!.id, reward.serialNumber)
            : prev.ownedSerials,
      }));
    }
    if (!isTelegramUser) {
      void onlineLobby.refreshLobby();
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col">
      <PixelMapBackdrop dimmed />
      <div className="relative z-10 min-h-screen flex flex-col">
        <TopCommandBar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          credits={effectiveCredits}
          starsCurrency={effectiveStars}
          isAdmin={isAdmin}
          displayName={tgDisplayName}
          isTelegramUser={isTelegramUser}
          incomingTradesCount={onlineLobby.trades.incoming.length}
          muted={muted}
          onToggleMute={handleToggleMute}
          onGoHome={() => handleSelectTab('market')}
        />

        <main className="flex-1">
          <div key={activeTab} className="animate-view-enter">
          {activeTab === 'market' && (
            <MarketView
              allCards={allCards}
              ownedCounts={effectiveOwnedCounts}
              ownedSerials={effectiveOwnedSerials}
              credits={effectiveCredits}
              playerId={effectivePlayerId}
              playerName={effectivePlayerName}
              listings={marketListings}
              recentSales={recentSales}
              pendingPayout={pendingPayout}
              loading={marketLoading}
              onChangePlayerName={handleChangePlayerName}
              onRefresh={() => {
                void refreshMarket();
                if (isTelegramUser) void refreshAuth();
              }}
              onClaimPayout={handleClaimMarketPayout}
              onCreateListing={handleCreateMarketListing}
              onBuyListing={handleBuyMarketListing}
              onCancelListing={handleCancelMarketListing}
              onInspectCard={(card) => {
                tacticalAudio.playClick();
                setInspectedCard(card);
              }}
            />
          )}

          {activeTab === 'trades' && (
            <TradeView
              allCards={allCards}
              playerId={effectivePlayerId}
              playerName={effectivePlayerName}
              isTelegramUser={isTelegramUser}
              credits={
                isTelegramUser
                  ? effectiveCredits
                  : (onlineLobby.webWallet?.credits ?? 600)
              }
              ownedCounts={
                isTelegramUser
                  ? effectiveOwnedCounts
                  : (onlineLobby.webWallet?.ownedCounts ?? {})
              }
              ownedSerials={
                isTelegramUser
                  ? effectiveOwnedSerials
                  : (onlineLobby.webWallet?.ownedSerials ?? {})
              }
              trades={onlineLobby.trades}
              connected={onlineLobby.connected}
              onInspectCard={(card) => {
                tacticalAudio.playClick();
                setInspectedCard(card);
              }}
              onSyncAfterTrade={async () => {
                await onlineLobby.refreshLobby();
                if (isTelegramUser) {
                  await refreshAuth();
                }
              }}
            />
          )}

          {activeTab === 'quests' && (
            <ProgressionView authenticated={isTelegramUser} onWalletChange={refreshAuth} />
          )}

          {activeTab === 'shop' && (
            <ShopView
              allCards={allCards}
              shopOffers={shopOffers}
              shopPurchaseLimit={shopPurchaseLimit}
              shopPurchasesUsed={shopPurchasesUsed}
              credits={effectiveCredits}
              starsCurrency={effectiveStars}
              ownedCounts={effectiveOwnedCounts}
              busy={shopBusy}
              feedback={shopFeedback}
              onBuyCard={handleBuyShopCard}
              onInspectCard={(card) => {
                tacticalAudio.playClick();
                setInspectedCard(card);
              }}
            />
          )}

          {activeTab === 'casino' && (
            <CasinoView
              allCards={allCards}
              playerId={effectivePlayerId}
              playerName={effectivePlayerName}
              isTelegramUser={isTelegramUser}
              credits={
                isTelegramUser
                  ? effectiveCredits
                  : (onlineLobby.webWallet?.credits ?? effectiveCredits)
              }
              onlineLobby={onlineLobby}
              onInspectCard={(card) => {
                tacticalAudio.playClick();
                setInspectedCard(card);
              }}
              onOpenLeaderboard={() => {
                tacticalAudio.playClick();
                setLeaderboardMetric('rating');
                setActiveTab('leaderboard');
              }}
              onCreditsChange={(_delta, creditsAfter) => {
                if (isTelegramUser) {
                  if (typeof creditsAfter === 'number') {
                    setTgWallet((prev) => (prev ? { ...prev, credits: creditsAfter } : prev));
                  }
                  void refreshAuth();
                } else if (typeof creditsAfter === 'number') {
                  onlineLobby.setWebWalletCredits(creditsAfter);
                  setProgress((prev) => ({ ...prev, credits: creditsAfter }));
                }
              }}
              onTwentyOneCreditsEarned={(reward, creditsAfter) => {
                if (tgWallet) {
                  setTgWallet((prev) =>
                    prev
                      ? {
                          ...prev,
                          credits:
                            typeof creditsAfter === 'number'
                              ? creditsAfter
                              : prev.credits + reward,
                        }
                      : prev
                  );
                } else {
                  setProgress((prev) => ({
                    ...prev,
                    credits:
                      typeof creditsAfter === 'number' ? creditsAfter : prev.credits + reward,
                  }));
                  void onlineLobby.refreshLobby();
                }
              }}
              onSyncAfterBattle={(wonRoom: PackBattleRoom | null) => {
                if (isTelegramUser) {
                  void refreshAuth();
                } else if (wonRoom && wonRoom.winnerId === effectivePlayerId) {
                  const CLAIMED_KEY = 'df_claimed_web_battles_v1';
                  let claimedIds: string[] = [];
                  try {
                    const raw = window.localStorage.getItem(CLAIMED_KEY);
                    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
                    if (Array.isArray(parsed)) {
                      claimedIds = parsed.filter((id): id is string => typeof id === 'string');
                    }
                  } catch {
                    claimedIds = [];
                  }
                  if (!claimedIds.includes(wonRoom.roomId)) {
                    try {
                      window.localStorage.setItem(
                        CLAIMED_KEY,
                        JSON.stringify([...claimedIds, wonRoom.roomId].slice(-120))
                      );
                    } catch {
                      // Ignore storage error
                    }
                    const allDrops = wonRoom.results.flatMap((r) => r.drops);
                    setProgress((prev) => {
                      const nextOwnedCounts = { ...prev.ownedCounts };
                      let nextOwnedSerials = prev.ownedSerials ?? {};
                      for (const drop of allDrops) {
                        nextOwnedCounts[drop.cardId] = (nextOwnedCounts[drop.cardId] ?? 0) + 1;
                        if (typeof drop.serialNumber === 'number') {
                          nextOwnedSerials = addSerial(
                            nextOwnedSerials,
                            drop.cardId,
                            drop.serialNumber
                          );
                        }
                      }
                      return {
                        ...prev,
                        ownedCounts: nextOwnedCounts,
                        ownedSerials: nextOwnedSerials,
                      };
                    });
                  }
                }
                void onlineLobby.refreshLobby();
              }}
            />
          )}

          {activeTab === 'leaderboard' && (
            <LeaderboardView
              currentPlayerId={effectivePlayerId}
              initialMetric={leaderboardMetric}
            />
          )}

          {activeTab === 'promo' && (
            <PromoView
              playerId={effectivePlayerId}
              isTelegramUser={isTelegramUser}
              onAdminUnlocked={handleAdminUnlocked}
              onRewardApplied={handlePromoRewardApplied}
            />
          )}

          {activeTab === 'admin' && isAdmin && (
            <AdminPanel
              allCards={allCards}
              localCredits={effectiveCredits}
              localStars={effectiveStars}
              onGrantLocalCurrency={handleGrantLocalCurrency}
              onCardGranted={() => {
                void refreshAuth();
                void refreshMarket();
                void refreshCards();
              }}
              onShopUpdated={() => {
                void refreshCards();
                void refreshAuth();
              }}
              onCatalogUpdated={(nextOverrides) => {
                if (nextOverrides) {
                  setCardDropOverrides(nextOverrides);
                  saveCardDropOverrides(nextOverrides);
                } else {
                  void refreshCards();
                }
                void refreshMarket();
              }}
              onFullResetComplete={(newResetEpoch) => {
                saveResetEpoch(newResetEpoch);
                setProgress({ ...DEFAULT_PROGRESS });
                savePlayerProgress({ ...DEFAULT_PROGRESS });
                setCustomCards([]);
                saveCustomCards([]);
                setCardDropOverrides({});
                saveCardDropOverrides({});
                setShopOffers(SHOP_OFFERS);
                setShopPurchaseLimit(DEFAULT_SHOP_PURCHASE_LIMIT);
                setShopPurchasesUsed(0);
                setMarketListings([]);
                setRecentSales([]);
                setPendingPayout(0);
                setLimitedMinted({});
                seenAcceptedTradesRef.current.clear();
                try {
                  window.localStorage.removeItem('df_synced_web_trades_v1');
                  window.localStorage.removeItem('df_claimed_web_battles_v1');
                } catch {
                  // Ignore storage error
                }
                void refreshAuth();
                void refreshMarket();
                void onlineLobby.refreshLobby();
              }}
            />
          )}
          </div>
        </main>

        <CardInspectorModal
          card={inspectedCard}
          ownedCount={inspectedCard ? effectiveOwnedCounts[inspectedCard.id] ?? 0 : 0}
          ownedSerials={inspectedCard ? effectiveOwnedSerials[inspectedCard.id] : undefined}
          limitedMintedCount={inspectedCard ? limitedMinted[inspectedCard.id] ?? 0 : 0}
          onClose={() => setInspectedCard(null)}
        />
      </div>
    </div>
  );
}
