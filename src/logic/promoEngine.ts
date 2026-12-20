import type { CardDefinition, PromoCodeRecord, PromoRewardType } from '../types/gacha.ts';

export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function validateNewPromoInput(params: {
  code: string;
  rewardType: PromoRewardType;
  creditsAmount?: number;
  starsAmount?: number;
  cardId?: string;
  allCards: CardDefinition[];
  maxUses?: number | null;
  expiresAt?: number | null;
  now?: number;
}): {
  valid: boolean;
  error?: string;
  normalizedCode: string;
  card?: CardDefinition;
  creditsAmount?: number;
  starsAmount?: number;
  maxUses?: number;
  expiresAt: number | null;
} {
  const {
    code,
    rewardType,
    creditsAmount,
    starsAmount,
    cardId,
    allCards,
    maxUses,
    expiresAt = null,
    now = Date.now(),
  } = params;

  const normalizedCode = normalizePromoCode(code);
  if (normalizedCode.length < 2 || normalizedCode.length > 32) {
    return {
      valid: false,
      error: 'Код должен быть от 2 до 32 символов.',
      normalizedCode,
      expiresAt: null,
    };
  }
  if (!/^[A-Z0-9_-]+$/.test(normalizedCode)) {
    return {
      valid: false,
      error: 'Код может содержать только латинские буквы, цифры, дефис и подчёркивание.',
      normalizedCode,
      expiresAt: null,
    };
  }

  let parsedExpiresAt: number | null = null;
  if (expiresAt !== null && expiresAt !== undefined) {
    if (!Number.isFinite(expiresAt) || expiresAt <= now) {
      return {
        valid: false,
        error: 'Срок действия должен быть в будущем.',
        normalizedCode,
        expiresAt: null,
      };
    }
    parsedExpiresAt = Math.floor(expiresAt);
  }

  let parsedMaxUses: number | undefined;
  if (maxUses !== null && maxUses !== undefined && maxUses !== 0) {
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100000) {
      return {
        valid: false,
        error: 'Лимит активаций должен быть целым числом от 1 до 100 000.',
        normalizedCode,
        expiresAt: null,
      };
    }
    parsedMaxUses = maxUses;
  }

  if (rewardType === 'credits') {
    const amount = Number(creditsAmount);
    if (!Number.isInteger(amount) || amount < 1 || amount > 10_000_000) {
      return {
        valid: false,
        error: 'Укажите количество кредитов от 1 до 10 000 000.',
        normalizedCode,
        expiresAt: null,
      };
    }
    return {
      valid: true,
      normalizedCode,
      creditsAmount: amount,
      maxUses: parsedMaxUses,
      expiresAt: parsedExpiresAt,
    };
  }

  if (rewardType === 'stars') {
    const amount = Number(starsAmount);
    if (!Number.isInteger(amount) || amount < 1 || amount > 100_000) {
      return {
        valid: false,
        error: 'Укажите количество звёзд от 1 до 100 000.',
        normalizedCode,
        expiresAt: null,
      };
    }
    return {
      valid: true,
      normalizedCode,
      starsAmount: amount,
      maxUses: parsedMaxUses,
      expiresAt: parsedExpiresAt,
    };
  }

  const card = allCards.find((c) => c.id === cardId);
  if (!card) {
    return {
      valid: false,
      error: 'Выберите существующую карточку для награды.',
      normalizedCode,
      expiresAt: null,
    };
  }

  return {
    valid: true,
    normalizedCode,
    card,
    maxUses: parsedMaxUses,
    expiresAt: parsedExpiresAt,
  };
}

export function checkPromoEligibility(
  promo: PromoCodeRecord | undefined,
  redeemerId: string,
  now: number = Date.now()
): { ok: boolean; error?: string } {
  if (!promo) {
    return { ok: false, error: 'Промокод не найден.' };
  }
  if (promo.telegramOnly && !/^tg:\d+$/.test(redeemerId)) {
    return { ok: false, error: 'Этот промокод доступен в Telegram.' };
  }
  if (promo.expiresAt !== null && now >= promo.expiresAt) {
    return { ok: false, error: 'Срок действия промокода истёк.' };
  }
  if (typeof promo.maxUses === 'number' && promo.usedBy.length >= promo.maxUses) {
    return { ok: false, error: 'Лимит активаций этого промокода исчерпан.' };
  }
  if (promo.usedBy.includes(redeemerId)) {
    return { ok: false, error: 'Вы уже активировали этот промокод.' };
  }
  return { ok: true };
}

export function formatPromoReward(promo: PromoCodeRecord): string {
  if (promo.rewardType === 'credits') {
    return `+${(promo.creditsAmount ?? 0).toLocaleString('ru-RU')} кр.`;
  }
  if (promo.rewardType === 'stars') {
    return `+${promo.starsAmount ?? 0} ⭐`;
  }
  return `Карта: ${promo.cardName || promo.cardId || '—'}`;
}
