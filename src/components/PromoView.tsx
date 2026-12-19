import { useState } from 'react';
import { CheckCircle2, Coins, Gift, Star, Ticket, XCircle } from 'lucide-react';
import type { CardDefinition } from '../types/gacha';
import { formatSerialBadge } from '../logic/marketEngine';
import { buildAuthHeaders } from '../utils/telegramAuth';
import { CardVisual } from './CardVisual';

export interface RedeemedPromoReward {
  type: 'credits' | 'stars' | 'card';
  creditsAmount?: number;
  starsAmount?: number;
  card?: CardDefinition;
  serialNumber?: number;
}

export interface SyncedTelegramWallet {
  credits: number;
  starsCurrency: number;
  ownedCounts: Record<string, number>;
  ownedSerials: Record<string, number[]>;
  incomePerSecond: number;
}

interface PromoViewProps {
  playerId: string;
  isTelegramUser: boolean;
  onAdminUnlocked: (token: string) => void;
  onRewardApplied: (payload: {
    reward?: RedeemedPromoReward;
    syncedUser?: SyncedTelegramWallet;
    limitedMinted?: Record<string, number>;
  }) => void;
}

interface RedeemApiResponse {
  ok?: boolean;
  adminUnlocked?: boolean;
  adminToken?: string;
  code?: string;
  reward?: RedeemedPromoReward;
  syncedUser?: SyncedTelegramWallet;
  limitedMinted?: Record<string, number>;
  message?: string;
  error?: string;
}

export function PromoView({
  playerId,
  isTelegramUser,
  onAdminUnlocked,
  onRewardApplied,
}: PromoViewProps) {
  const [codeInput, setCodeInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{
    type: 'ok' | 'err';
    message: string;
    reward?: RedeemedPromoReward;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = codeInput.trim();
    if (!trimmed) {
      setStatus({ type: 'err', message: 'Введите промокод.' });
      return;
    }

    setSubmitting(true);
    setStatus(null);
    try {
      const res = await fetch('/api/promos/redeem', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ code: trimmed, playerId }),
      });
      const data = (await res.json()) as RedeemApiResponse;

      if (!res.ok || !data.ok) {
        setStatus({
          type: 'err',
          message: data.error || 'Не удалось активировать промокод.',
        });
        return;
      }

      if (data.adminUnlocked && data.adminToken) {
        setCodeInput('');
        onAdminUnlocked(data.adminToken);
        setStatus({
          type: 'ok',
          message: data.message || 'Специальный доступ активирован.',
        });
        return;
      }

      setCodeInput('');
      onRewardApplied({
        reward: data.reward,
        syncedUser: data.syncedUser,
        limitedMinted: data.limitedMinted,
      });
      setStatus({
        type: 'ok',
        message: data.message || 'Промокод успешно активирован!',
        reward: data.reward,
      });
    } catch {
      setStatus({
        type: 'err',
        message: 'Сервер недоступен. Попробуйте ещё раз чуть позже.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
      <section className="df-panel p-5 sm:p-6">
        <div className="flex items-start gap-3 border-b border-[#635d38] pb-4 mb-5">
          <Ticket className="w-6 h-6 text-[#f2cb46] shrink-0 mt-0.5" />
          <div>
            <h1 className="text-lg font-extrabold text-[#f2cb46] df-text-shadow">
              Промокоды
            </h1>
            <p className="text-xs sm:text-sm text-[#d2ccb0] mt-1">
              Введите код, чтобы получить кредиты, звёзды или редкую карту прямо на{' '}
              {isTelegramUser ? 'ваш аккаунт Telegram' : 'ваш баланс'}.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <label htmlFor="promo-code-input" className="block text-xs font-bold text-[#e6e0c5]">
            Код активации
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="promo-code-input"
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Например: BONUS500"
              autoComplete="off"
              spellCheck={false}
              className="flex-1 df-panel-dark px-3.5 py-2.5 text-sm font-tactical-mono text-[#f4f1e1] placeholder:text-[#7e7858] focus:outline-none focus:border-[#f2cb46]"
            />
            <button
              type="submit"
              disabled={submitting}
              className="df-btn df-btn-green px-5 py-2.5 text-sm font-bold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <Gift className="w-4 h-4 shrink-0" />
              <span>{submitting ? 'Проверка...' : 'Активировать'}</span>
            </button>
          </div>
        </form>

        {status && (
          <div
            className={`mt-5 df-panel-dark p-4 border ${
              status.type === 'ok' ? 'border-[#9be87a]' : 'border-rose-500'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {status.type === 'ok' ? (
                <CheckCircle2 className="w-5 h-5 text-[#9be87a] shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <p
                  className={`text-sm font-bold ${
                    status.type === 'ok' ? 'text-[#9be87a]' : 'text-rose-300'
                  }`}
                >
                  {status.message}
                </p>

                {status.reward?.type === 'credits' && (
                  <div className="mt-2 inline-flex items-center gap-1.5 text-base font-black font-tactical-mono text-[#ffd84d]">
                    <Coins className="w-4 h-4" />
                    <span>+{(status.reward.creditsAmount ?? 0).toLocaleString('ru-RU')} кр.</span>
                  </div>
                )}

                {status.reward?.type === 'stars' && (
                  <div className="mt-2 inline-flex items-center gap-1.5 text-base font-black font-tactical-mono text-[#ffd84d]">
                    <Star className="w-4 h-4 fill-[#ffd84d]" />
                    <span>+{status.reward.starsAmount ?? 0} зв.</span>
                  </div>
                )}

                {status.reward?.type === 'card' && status.reward.card && (
                  <div className="mt-4 max-w-[220px]">
                    <CardVisual
                      card={status.reward.card}
                      serialLabel={
                        typeof status.reward.serialNumber === 'number'
                          ? formatSerialBadge(
                              status.reward.serialNumber,
                              status.reward.card.maxSupply
                            )
                          : undefined
                      }
                      showNewBadge
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="df-panel-dark p-4 text-xs text-[#d2ccb0] space-y-1.5">
        <div className="font-bold text-[#f2cb46]">Как использовать в Telegram-боте</div>
        <p className="font-tactical-mono">
          Те же самые промокоды действуют и в @CardsDF_bot — отправьте команду{' '}
          <span className="text-[#f4f1e1]">/promo КОД</span>.
        </p>
        <p>Каждый промокод можно активировать один раз на аккаунт до окончания срока действия.</p>
      </section>
    </div>
  );
}
