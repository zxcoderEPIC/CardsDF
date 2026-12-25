export type CardFrameMode = 'raw-card' | 'tactical-frame' | 'kawaii-frame';

export type StarRarity = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface CardDefinition {
  id: string;
  name: string;
  stars: StarRarity;
  damage: number;
  defense: number;
  cardClass: string;
  collection: string;
  ability?: string;
  imageUrl: string;
  frameMode: CardFrameMode;
  frameFinish?: 'gold' | 'olive' | 'steel';
  isStarter?: boolean;
  isCustom?: boolean;
  isHiddenInGacha?: boolean;
  isNft?: boolean;
  maxSupply?: number;
  dropWeightOverride?: number;
  createdAt: number;
}

export interface CardDropOverride {
  isHiddenInGacha?: boolean;
  maxSupply?: number | null;
  dropWeightOverride?: number | null;
}

export interface ShopOfferConfig {
  cardId: string;
  costStars: number;
  costCredits: number;
  isCustomShopOffer?: boolean;
  addedAt?: number;
}

export interface PullOutcomeItem {
  card: CardDefinition;
  isNew: boolean;
  duplicateRefund: number;
  pullIndex: number;
  serialNumber?: number;
}

export interface PullBatchResult {
  items: PullOutcomeItem[];
  spentCredits: number;
  refundedCredits: number;
  newPityCounter: number;
  pityResetByStars?: StarRarity;
  pityPullsAfterReset?: number;
}

export type AppTab =
  | 'gacha'
  | 'album'
  | 'shop'
  | 'market'
  | 'trades'
  | 'casino'
  | 'leaderboard'
  | 'promo'
  | 'quests'
  | 'upload'
  | 'admin';

export interface PlayerProgress {
  credits: number;
  starsCurrency: number;
  totalPulls: number;
  pityCounter: number;
  ownedCounts: Record<string, number>;
  ownedSerials?: Record<string, number[]>;
  bonusClaimed?: boolean;
}

export interface MarketListing {
  id: string;
  shortCode: number;
  cardId: string;
  cardName: string;
  stars: StarRarity;
  serialNumber?: number;
  sellerId: string;
  sellerName: string;
  price: number;
  createdAt: number;
  status: 'active' | 'sold' | 'cancelled';
  buyerId?: string;
  buyerName?: string;
  soldAt?: number;
}

export interface TradeCardItem {
  cardId: string;
  cardName: string;
  stars: StarRarity;
  serialNumber?: number;
}

export interface TradeSide {
  credits: number;
  card?: TradeCardItem;
}

export type TradeOfferStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

export interface TradeOffer {
  id: string;
  shortCode: number;
  fromPlayerId: string;
  fromDisplayName: string;
  toPlayerId: string;
  toDisplayName: string;
  offer: TradeSide;
  request: TradeSide;
  note?: string;
  status: TradeOfferStatus;
  createdAt: number;
  resolvedAt?: number;
  resolvedReason?: string;
}

export type PromoRewardType = 'credits' | 'card' | 'stars';

export interface PromoCodeRecord {
  id: string;
  code: string;
  rewardType: PromoRewardType;
  creditsAmount?: number;
  starsAmount?: number;
  cardId?: string;
  cardName?: string;
  maxUses?: number;
  usedBy: string[];
  expiresAt: number | null;
  createdAt: number;
  createdBy: string;
  telegramOnly?: boolean;
}
