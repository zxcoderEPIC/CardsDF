import type {
  CardDefinition,
  CardDropOverride,
  CardFrameMode,
  PullBatchResult,
  PullOutcomeItem,
  StarRarity,
} from '../types/gacha';

export function applyCardDropOverrides(
  cards: CardDefinition[],
  overrides?: Record<string, CardDropOverride>
): CardDefinition[] {
  if (!overrides || Object.keys(overrides).length === 0) return cards;
  return cards.map((card) => {
    const ov = overrides[card.id];
    if (!ov) return card;
    const next: CardDefinition = { ...card };
    if (typeof ov.isHiddenInGacha === 'boolean') {
      next.isHiddenInGacha = ov.isHiddenInGacha;
    }
    if (ov.maxSupply === null) {
      delete next.maxSupply;
    } else if (
      typeof ov.maxSupply === 'number' &&
      Number.isFinite(ov.maxSupply) &&
      ov.maxSupply >= 1
    ) {
      next.maxSupply = Math.floor(ov.maxSupply);
    }
    if (ov.dropWeightOverride === null) {
      delete next.dropWeightOverride;
    } else if (
      typeof ov.dropWeightOverride === 'number' &&
      Number.isFinite(ov.dropWeightOverride) &&
      ov.dropWeightOverride > 0
    ) {
      next.dropWeightOverride = ov.dropWeightOverride;
    }
    return next;
  });
}

export const PULL_COST_SINGLE = 150;
export const PULL_COST_FIVE = 600;
export const PULL_COST_TWENTYFIVE = 3000;
export const PITY_THRESHOLD = 60;
export const SUPPLY_DROP_AMOUNT = 500;

export const RARITY_WEIGHTS: Record<StarRarity, number> = {
  1: 87.5,
  2: 10.3,
  3: 1.75,
  4: 0.85,
  5: 0.15,
  6: 0.05,
  7: 0.01,
};

export const RARITY_LABELS: Record<StarRarity, string> = {
  1: 'Обычная',
  2: 'Необычная',
  3: 'Редкая',
  4: 'Эпическая',
  5: 'Легендарная',
  6: 'Мифическая',
  7: 'Божественная',
};

export const RARITY_COLORS: Record<
  StarRarity,
  { border: string; text: string; bg: string; badge: string }
> = {
  1: {
    border: 'border-slate-400/70',
    text: 'text-slate-300',
    bg: 'bg-slate-800/70',
    badge: '#94a3b8',
  },
  2: {
    border: 'border-sky-400/80',
    text: 'text-sky-300',
    bg: 'bg-sky-950/60',
    badge: '#38bdf8',
  },
  3: {
    border: 'border-purple-400/80',
    text: 'text-purple-300',
    bg: 'bg-purple-950/60',
    badge: '#c084fc',
  },
  4: {
    border: 'border-amber-400/90',
    text: 'text-amber-300',
    bg: 'bg-amber-950/60',
    badge: '#fbbf24',
  },
  5: {
    border: 'border-rose-400/90',
    text: 'text-rose-300',
    bg: 'bg-rose-950/60',
    badge: '#fb7185',
  },
  6: {
    border: 'border-orange-300/95',
    text: 'text-orange-200',
    bg: 'bg-orange-950/70',
    badge: '#fdba74',
  },
  7: {
    border: 'border-yellow-300',
    text: 'text-yellow-200',
    bg: 'bg-amber-950/80',
    badge: '#fde047',
  },
};

export function getPullCost(count: 1 | 5 | 25): number {
  if (count === 25) return PULL_COST_TWENTYFIVE;
  return count === 5 ? PULL_COST_FIVE : PULL_COST_SINGLE;
}

export function getUniqueCollections(cards: CardDefinition[]): string[] {
  const seen = new Set<string>();
  for (const card of cards) {
    const trimmed = card.collection.trim();
    if (trimmed) {
      seen.add(trimmed);
    }
  }
  return Array.from(seen);
}

export function filterPoolByCollection(
  cards: CardDefinition[],
  collectionFilter: string
): CardDefinition[] {
  if (!collectionFilter || collectionFilter === 'all') {
    return cards;
  }
  const filtered = cards.filter(
    (c) => c.collection.trim().toLowerCase() === collectionFilter.trim().toLowerCase()
  );
  return filtered.length > 0 ? filtered : cards;
}

export function getCardEffectiveWeight(card: CardDefinition): number {
  if (typeof card.dropWeightOverride === 'number' && card.dropWeightOverride > 0) {
    return card.dropWeightOverride;
  }
  return RARITY_WEIGHTS[card.stars] ?? 10;
}

export function isCardSoldOut(
  card: CardDefinition,
  limitedMinted?: Record<string, number>
): boolean {
  if (typeof card.maxSupply !== 'number') return false;
  const minted = Math.max(0, Math.floor(limitedMinted?.[card.id] ?? 0));
  return minted >= card.maxSupply;
}

export function pickWeightedCard(
  pool: CardDefinition[],
  pityTriggered: boolean,
  rng: () => number = Math.random,
  limitedMinted?: Record<string, number>
): CardDefinition {
  const eligiblePool = pool.filter(
    (c) => !c.isHiddenInGacha && !isCardSoldOut(c, limitedMinted)
  );
  if (eligiblePool.length === 0) {
    throw new Error('Cannot pull from an empty card pool');
  }

  let candidatePool = eligiblePool;
  if (pityTriggered) {
    const maxStarsInPool = Math.max(...eligiblePool.map((c) => c.stars)) as StarRarity;
    const minHighStar = maxStarsInPool >= 3 ? 3 : maxStarsInPool;
    const highTier = eligiblePool.filter((c) => c.stars >= minHighStar);
    if (highTier.length > 0) {
      candidatePool = highTier;
    }
  }

  const totalWeight = candidatePool.reduce(
    (sum, card) => sum + getCardEffectiveWeight(card),
    0
  );
  let roll = rng() * totalWeight;
  for (const card of candidatePool) {
    roll -= getCardEffectiveWeight(card);
    if (roll <= 0) {
      return card;
    }
  }
  return candidatePool[candidatePool.length - 1];
}

export function performGachaPull(params: {
  pool: CardDefinition[];
  count: 1 | 5 | 25;
  currentCredits: number;
  ownedCounts: Record<string, number>;
  pityCounter: number;
  limitedMinted?: Record<string, number>;
  rng?: () => number;
}): PullBatchResult {
  const {
    pool,
    count,
    currentCredits,
    ownedCounts,
    pityCounter,
    limitedMinted,
    rng = Math.random,
  } = params;

  const workingMinted: Record<string, number> = { ...(limitedMinted ?? {}) };
  const initialEligible = pool.filter(
    (c) => !c.isHiddenInGacha && !isCardSoldOut(c, workingMinted)
  );
  if (initialEligible.length === 0) {
    throw new Error('В выбранном баннере нет доступных карточек');
  }

  const cost = getPullCost(count);
  if (currentCredits < cost) {
    throw new Error('Недостаточно кредитов для открытия пака');
  }

  const workingOwned = { ...ownedCounts };
  const items: PullOutcomeItem[] = [];
  let pity = pityCounter;
  let refundedCredits = 0;
  let pityResetByStars: StarRarity | undefined;

  for (let i = 0; i < count; i++) {
    const eligibleNow = pool.filter(
      (c) => !c.isHiddenInGacha && !isCardSoldOut(c, workingMinted)
    );
    if (eligibleNow.length === 0) {
      throw new Error('Все лимитированные карточки в этом баннере уже выбиты');
    }

    pity += 1;
    const isPity = pity >= PITY_THRESHOLD;
    const pulled = pickWeightedCard(eligibleNow, isPity, rng, workingMinted);

    let serialNumber: number | undefined;
    if (typeof pulled.maxSupply === 'number' || pulled.isNft) {
      const nextSerial = Math.max(0, Math.floor(workingMinted[pulled.id] ?? 0)) + 1;
      workingMinted[pulled.id] = nextSerial;
      serialNumber = nextSerial;
    }

    const prevCount = workingOwned[pulled.id] ?? 0;
    const isNew = prevCount === 0;
    const duplicateRefund = isNew ? 0 : pulled.stars * 15;

    workingOwned[pulled.id] = prevCount + 1;
    refundedCredits += duplicateRefund;

    const maxStarsInPool = Math.max(...eligibleNow.map((c) => c.stars));
    const highStarThreshold = maxStarsInPool >= 3 ? 3 : maxStarsInPool;
    if (pulled.stars >= highStarThreshold) {
      pity = 0;
      pityResetByStars = pulled.stars;
    }

    items.push({
      card: pulled,
      isNew,
      duplicateRefund,
      pullIndex: i + 1,
      ...(serialNumber !== undefined ? { serialNumber } : {}),
    });
  }

  return {
    items,
    spentCredits: cost,
    refundedCredits,
    newPityCounter: pity,
    ...(pityResetByStars !== undefined
      ? { pityResetByStars, pityPullsAfterReset: pity }
      : {}),
  };
}

const INCOME_BY_STARS: Record<StarRarity, number> = {
  1: 0.0855,
  2: 0.171,
  3: 0.2565,
  4: 0.4275,
  5: 0.855,
  6: 1.14,
  7: 1.52,
};

export function getCardIncomePerSecond(card: Pick<CardDefinition, 'stars'>): number {
  return INCOME_BY_STARS[card.stars] ?? 0.0855;
}

export function calculateTotalIncomePerSecond(
  cards: CardDefinition[],
  ownedCounts: Record<string, number>
): number {
  const total = cards.reduce((sum, card) => {
    const owned = ownedCounts[card.id] ?? 0;
    if (owned <= 0) return sum;
    return sum + getCardIncomePerSecond(card);
  }, 0);
  return Math.round(total * 10000) / 10000;
}

export function calculateDismantleCredits(card: CardDefinition, ownedCount: number): number {
  if (ownedCount <= 1) return 0;
  return (ownedCount - 1) * card.stars * 25;
}

export function validateNewCardInput(input: {
  name: string;
  damage: number;
  defense: number;
  stars: number;
  cardClass: string;
  collection: string;
  imageUrl: string;
  frameMode: CardFrameMode;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.name.trim()) {
    errors.push('Укажите название карточки.');
  } else if (input.name.trim().length > 48) {
    errors.push('Название не должно превышать 48 символов.');
  }

  if (!input.imageUrl.trim()) {
    errors.push('Загрузите изображение карточки.');
  }

  if (!Number.isFinite(input.damage) || input.damage < 0 || input.damage > 99) {
    errors.push('Урон должен быть от 0 до 99.');
  }

  if (!Number.isFinite(input.defense) || input.defense < 0 || input.defense > 99) {
    errors.push('Защита должна быть от 0 до 99.');
  }

  if (![1, 2, 3, 4, 5].includes(input.stars)) {
    errors.push('Выберите звёздность от 1 до 5.');
  }

  if (!input.cardClass.trim()) {
    errors.push('Укажите класс карточки.');
  }

  if (!input.collection.trim()) {
    errors.push('Укажите название коллекции.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
