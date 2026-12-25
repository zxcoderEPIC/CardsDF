import type {
  CardDefinition,
  MarketListing,
  PromoCodeRecord,
  PullBatchResult,
  StarRarity,
  TradeOffer,
} from '../src/types/gacha.ts';
import {
  PITY_THRESHOLD,
  PULL_COST_FIVE,
  PULL_COST_SINGLE,
  PULL_COST_TWENTYFIVE,
  calculateTotalIncomePerSecond,
  getCardIncomePerSecond,
} from '../src/logic/gachaEngine.ts';
import {
  LEADERBOARD_METRIC_LABELS,
  buildLeaderboard,
  formatLeaderboardRankBadge,
  type CardHolderSearchGroup,
  type LeaderboardMetric,
} from '../src/logic/leaderboardEngine.ts';
import {
  MIN_MARKET_STARS,
  formatSerialBadge,
} from '../src/logic/marketEngine.ts';
import { formatPromoReward } from '../src/logic/promoEngine.ts';
import {
  SHOP_EPIK_CARD_ID,
  SHOP_EPIK_COST_CREDITS,
  SHOP_EPIK_COST_STARS,
  SHOP_OFFERS,
  getDailyRewardStatus,
  getPendingFarmPreview,
  getUserShopPurchasesUsed,
  normalizeShopPurchaseLimit,
  type BotUserRecord,
  type ShopOfferDefinition,
} from '../src/logic/telegramBotEngine.ts';
import { INITIAL_RATING, getRatingRankInfo } from '../src/logic/twentyOneEngine.ts';
import { formatTradeSideSummary } from '../src/logic/tradeEngine.ts';

// ---------------------------------------------------------------------------
// Bot API 10.5 RichMessage Primitives (modeled after @blgbottgbot)
// ---------------------------------------------------------------------------

export type RichTextNode =
  | string
  | { type: 'plain' | 'bold' | 'italic' | 'underline' | 'strikethrough' | 'code'; text: string }
  | { type: 'url'; text: string; url: string };

export type RichText = RichTextNode | RichTextNode[];

export interface RichTableCell {
  text?: RichText;
  is_header?: true;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'bottom';
  colspan?: number;
  rowspan?: number;
}

export interface RichButton {
  text: RichText;
  style?: 'primary' | 'success' | 'danger' | 'link';
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
  switch_inline_query?: string;
  switch_inline_query_current_chat?: string;
}

export type RichBlock = Record<string, unknown>;

export interface InputRichMessage {
  blocks: RichBlock[];
  skip_entity_detection?: boolean;
}

export const rtBold = (text: string): RichTextNode => ({ type: 'bold', text: String(text) });
export const rtItalic = (text: string): RichTextNode => ({ type: 'italic', text: String(text) });
export const rtCode = (text: string): RichTextNode => ({ type: 'code', text: String(text) });

export const heading = (text: RichText, size: 1 | 2 | 3 | 4 = 2): RichBlock => ({
  type: 'heading',
  size,
  text,
});

export const para = (text: RichText): RichBlock => ({
  type: 'paragraph',
  text,
});

export const footer = (text: RichText): RichBlock => ({
  type: 'footer',
  text,
});

export const divider = (): RichBlock => ({ type: 'divider' });

export const cell = (
  text: RichText,
  opts?: { header?: boolean; align?: 'left' | 'center' | 'right'; colspan?: number }
): RichTableCell => {
  const c: RichTableCell = {
    text,
    align: opts?.align ?? 'left',
    valign: 'middle',
  };
  if (opts?.header) c.is_header = true;
  if (opts?.colspan && opts.colspan > 1) c.colspan = opts.colspan;
  return c;
};

export const table = (
  rows: RichTableCell[][],
  opts?: { bordered?: boolean; compact?: boolean; striped?: boolean; caption?: RichText }
): RichBlock => {
  const t: RichBlock = {
    type: 'table',
    cells: rows,
  };
  if (opts?.bordered !== false) t.is_bordered = true;
  if (opts?.compact !== false) t.is_compact = true;
  if (opts?.striped) t.is_striped = true;
  if (opts?.caption) t.caption = opts.caption;
  return t;
};

export const details = (summary: RichText, blocks: RichBlock[], isOpen = false): RichBlock => ({
  type: 'details',
  summary,
  blocks,
  ...(isOpen ? { is_open: true } : {}),
});

export const btn = (
  text: string,
  opts: {
    cb?: string;
    url?: string;
    webAppUrl?: string;
    switchInline?: string;
    switchInlineCurrent?: string;
    style?: 'primary' | 'success' | 'danger' | 'link';
  }
): RichButton => {
  const b: RichButton = { text };
  if (opts.style) {
    // Telegram rule: style "link" is allowed only for callback buttons
    if (opts.style !== 'link' || opts.cb) {
      b.style = opts.style;
    }
  }
  if (opts.cb !== undefined) {
    b.callback_data = opts.cb.slice(0, 64);
  } else if (opts.webAppUrl) {
    b.web_app = { url: opts.webAppUrl };
  } else if (opts.url) {
    b.url = opts.url;
  } else if (opts.switchInline !== undefined) {
    b.switch_inline_query = opts.switchInline;
  } else if (opts.switchInlineCurrent !== undefined) {
    b.switch_inline_query_current_chat = opts.switchInlineCurrent;
  }
  return b;
};

export const btnRow = (...buttons: RichButton[]): RichBlock => ({
  type: 'buttons',
  buttons: buttons.slice(0, 8),
});

export const photoBlock = (media: string, captionText?: string): RichBlock => ({
  type: 'photo',
  photo: { type: 'photo', media },
  ...(captionText ? { caption: { text: captionText } } : {}),
});

export const richDoc = (blocks: RichBlock[], skipEntityDetection = false): InputRichMessage => ({
  blocks,
  ...(skipEntityDetection ? { skip_entity_detection: true } : {}),
});

// ---------------------------------------------------------------------------
// Formatting Helpers
// ---------------------------------------------------------------------------

export function fmtCredits(n: number): string {
  return `${Math.max(0, Math.floor(Number.isFinite(n) ? n : 0)).toLocaleString('ru-RU')} кр.`;
}

export function fmtStars(n: number): string {
  return `${Math.max(0, Math.floor(Number.isFinite(n) ? n : 0))} зв.`;
}

export function fmtIncome(n: number): string {
  return `+${Math.round(Math.max(0, n) * 1000) / 1000} кр./с`;
}

export function fmtUserLabel(u: Pick<BotUserRecord, 'username' | 'firstName' | 'telegramId'>): string {
  if (u.username?.trim()) return `@${u.username.trim().replace(/^@/, '')}`;
  if (u.firstName?.trim()) return u.firstName.trim();
  return `id:${u.telegramId}`;
}

export function starsStr(stars: StarRarity | number): string {
  const s = Math.max(1, Math.min(10, Math.floor(stars)));
  return '★'.repeat(s);
}

export function formatPlainFallback(rich: InputRichMessage): string {
  const lines: string[] = [];
  const flat = (rt: RichText | undefined): string => {
    if (!rt) return '';
    if (typeof rt === 'string') return rt;
    if (Array.isArray(rt)) return rt.map((part) => flat(part as RichText)).join('');
    return rt.text ?? '';
  };
  for (const b of rich.blocks) {
    const t = b.type;
    if (t === 'heading' || t === 'paragraph' || t === 'footer') {
      const s = flat(b.text as RichText).trim();
      if (s) lines.push(s);
    } else if (t === 'table' && Array.isArray(b.cells)) {
      for (const row of b.cells as RichTableCell[][]) {
        const vals = row.map((c) => flat(c.text)).filter(Boolean);
        if (vals.length > 0) lines.push(vals.join(' · '));
      }
    } else if (t === 'details') {
      const sum = flat(b.summary as RichText).trim();
      if (sum) lines.push(`\n${sum}`);
      if (Array.isArray(b.blocks)) {
        const inner = formatPlainFallback({ blocks: b.blocks as RichBlock[] });
        if (inner) lines.push(inner);
      }
    } else if (t === 'divider') {
      lines.push('──────────');
    }
  }
  return lines.join('\n').slice(0, 4000) || 'DroneflamesBruh';
}

export function extractLegacyInlineKeyboard(
  rich: InputRichMessage
): Array<Array<{ text: string; callback_data?: string; url?: string; web_app?: { url: string }; switch_inline_query?: string; switch_inline_query_current_chat?: string }>> {
  const rows: Array<Array<{ text: string; callback_data?: string; url?: string; web_app?: { url: string }; switch_inline_query?: string; switch_inline_query_current_chat?: string }>> = [];
  for (const b of rich.blocks) {
    if (b.type === 'buttons' && Array.isArray(b.buttons)) {
      const row = (b.buttons as RichButton[])
        .map((button) => {
          const text = typeof button.text === 'string' ? button.text : 'Кнопка';
          if (button.callback_data) return { text, callback_data: button.callback_data };
          if (button.web_app) return { text, web_app: button.web_app };
          if (button.url) return { text, url: button.url };
          if (button.switch_inline_query !== undefined) {
            return { text, switch_inline_query: button.switch_inline_query };
          }
          if (button.switch_inline_query_current_chat !== undefined) {
            return { text, switch_inline_query_current_chat: button.switch_inline_query_current_chat };
          }
          return null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
      if (row.length > 0) rows.push(row);
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Screen Builders (Entertainment DroneflamesBruh Style + RichMessage UX)
// ---------------------------------------------------------------------------

export function buildHomeMenuRich(params: {
  user: BotUserRecord;
  allCards: CardDefinition[];
  isNewStart?: boolean;
  isAdmin?: boolean;
  isGroup?: boolean;
  isInline?: boolean;
  publicAppUrl?: string;
  resetEpoch?: number;
  now?: number;
}): InputRichMessage {
  const {
    user,
    allCards,
    isNewStart = false,
    isAdmin = false,
    isGroup = false,
    isInline = false,
    publicAppUrl = '',
    resetEpoch,
    now = Date.now(),
  } = params;

  const ownedUnique = allCards.filter((c) => (user.ownedCounts[c.id] ?? 0) > 0).length;
  const farm = getPendingFarmPreview(user, allCards, now, resetEpoch);
  const rp = Math.max(0, Math.floor(user.rating ?? INITIAL_RATING));
  const rank = getRatingRankInfo(rp);
  const bonusClaimed = Boolean(user.bonusClaimed);
  const daily = getDailyRewardStatus(user, now);

  const title = isNewStart
    ? '🎉 Добро пожаловать в DroneflamesBruh!'
    : isGroup
    ? '🎮 DroneflamesBruh · Игровой чат'
    : `🎮 DroneflamesBruh · ${fmtUserLabel(user)}`;

  const subtitle = isNewStart
    ? 'На старте зачислено 600 кр. Выбивай карточки, фарми кредиты, торгуй 4★+ и поднимайся в топе 21!'
    : farm.pendingCredits > 0
    ? `Накоплено на ферме: +${fmtCredits(farm.pendingCredits)} — нажми «Фарм», чтобы забрать!`
    : 'Выбивай мемы-карточки, собирай коллекцию и соревнуйся в рейтинге 21♠';

  const rows: RichTableCell[][] = [
    [cell('Показатель', { header: true }), cell('Значение', { header: true, align: 'right' })],
    [cell('💳 Кредиты'), cell(rtBold(fmtCredits(user.credits)), { align: 'right' })],
    [cell('⭐ Звёзды'), cell(rtBold(fmtStars(user.starsCurrency ?? 0)), { align: 'right' })],
    [cell('⚡ Доход'), cell(fmtIncome(farm.incomePerSecond), { align: 'right' })],
    [cell('🃏 Коллекция'), cell(`${ownedUnique} / ${allCards.length} карт`, { align: 'right' })],
    [cell('🎯 Гарант'), cell(`${user.pityCounter} / ${PITY_THRESHOLD}`, { align: 'right' })],
    [cell('♠ Рейтинг 21'), cell(`${rp} RP · ${rank.name}`, { align: 'right' })],
  ];

  const blocks: RichBlock[] = [
    heading(title, 2),
    para(subtitle),
    table(rows, { bordered: true, compact: true }),
    btnRow(
      btn(`🎴 ×1 (${PULL_COST_SINGLE})`, { cb: 'act:pull1', style: 'success' }),
      btn(`📦 ×5 (${PULL_COST_FIVE})`, { cb: 'act:pull5', style: 'primary' }),
      btn(`⚡ ×25 (${PULL_COST_TWENTYFIVE})`, { cb: 'act:pull25', style: 'primary' })
    ),
    btnRow(
      btn(farm.pendingCredits > 0 ? `💰 Фарм (+${farm.pendingCredits})` : '💰 Фарм', {
        cb: 'act:farm',
      }),
      btn('🃏 Карты', { cb: 'nav:cards:0' }),
      btn('🤝 Трейды', { cb: 'nav:trades' }),
      btn('🏆 Топ', { cb: 'top:credits' })
    ),
    btnRow(
      btn('🛍 Магазин', { cb: 'nav:shop' }),
      btn('🏪 Рынок', { cb: 'nav:market:0' }),
      daily.available
        ? btn(`📅 Дейли +${daily.nextReward}`, { cb: 'act:daily', style: 'success' })
        : bonusClaimed
        ? btn('❓ Помощь', { cb: 'nav:help' })
        : btn('🎁 +500 кр.', { cb: 'act:bonus', style: 'success' })
    ),
  ];

  const bottomRow: RichButton[] = [];
  if (publicAppUrl && !isGroup && !isInline) {
    bottomRow.push(btn('🎮 Mini App · 21 и Рынок', { webAppUrl: publicAppUrl, style: 'primary' }));
  } else if (publicAppUrl) {
    bottomRow.push(btn('🌐 Открыть Mini App', { url: publicAppUrl }));
  }
  if (!isGroup && !isInline) {
    blocks.push(btnRow(
      btn('🔥 Квесты и обмен', { cb: 'nav:quests' }),
      btn('🎨 Предложить карту', { cb: 'nav:suggest' }),
    ));
  }
  if (!isInline) {
    bottomRow.push(btn('📤 Поделиться в чат', { switchInline: 'профиль' }));
  }
  if (bottomRow.length > 0) {
    blocks.push(btnRow(...bottomRow));
  }

  if (isAdmin && !isGroup && !isInline) {
    blocks.push(btnRow(btn('🛡 Админ-панель', { cb: 'adm:home', style: 'primary' })));
  }

  return richDoc(blocks);
}

export function buildProfileRich(params: {
  user: BotUserRecord;
  allCards: CardDefinition[];
  rankPos?: number;
  totalPlayers?: number;
  isInline?: boolean;
  publicAppUrl?: string;
  resetEpoch?: number;
  now?: number;
}): InputRichMessage {
  const {
    user,
    allCards,
    rankPos,
    totalPlayers,
    isInline = false,
    publicAppUrl = '',
    resetEpoch,
    now = Date.now(),
  } = params;

  const ownedUnique = allCards.filter((c) => (user.ownedCounts[c.id] ?? 0) > 0).length;
  const totalCopies = Object.values(user.ownedCounts).reduce((a, b) => a + (b > 0 ? b : 0), 0);
  const farm = getPendingFarmPreview(user, allCards, now, resetEpoch);
  const rp = Math.max(0, Math.floor(user.rating ?? INITIAL_RATING));
  const rank = getRatingRankInfo(rp);
  const w = user.twentyOneWins ?? 0;
  const l = user.twentyOneLosses ?? 0;
  const d = user.twentyOneDraws ?? 0;

  const rows: RichTableCell[][] = [
    [cell('💳 Кредиты'), cell(rtBold(fmtCredits(user.credits)), { align: 'right' })],
    [cell('⭐ Звёзды'), cell(rtBold(fmtStars(user.starsCurrency ?? 0)), { align: 'right' })],
    [cell('⚡ Доход'), cell(fmtIncome(farm.incomePerSecond), { align: 'right' })],
    [cell('💰 К сбору'), cell(fmtCredits(farm.pendingCredits), { align: 'right' })],
    [cell('🃏 Карты'), cell(`${ownedUnique}/${allCards.length} (всего ${totalCopies})`, { align: 'right' })],
    [cell('🎯 Гарант'), cell(`${user.pityCounter}/${PITY_THRESHOLD}`, { align: 'right' })],
    [cell('♠ Рейтинг 21'), cell(`${rp} RP · ${rank.name} (${w}В/${l}П/${d}Н)`, { align: 'right' })],
  ];
  if (rankPos && totalPlayers) {
    rows.push([cell('🏆 Место в топе'), cell(`#${rankPos} из ${totalPlayers}`, { align: 'right' })]);
  }

  const blocks: RichBlock[] = [
    heading(`👤 Профиль ${fmtUserLabel(user)}`, 2),
    table(rows, { bordered: true, compact: true }),
    btnRow(
      btn('🎴 Открыть ×1', { cb: 'act:pull1', style: 'success' }),
      btn('💰 Фарм', { cb: 'act:farm' }),
      btn('🏆 Топ', { cb: 'top:rating' })
    ),
  ];

  if (!isInline) {
    blocks.push(
      btnRow(
        btn('🃏 Мои карты', { cb: 'nav:cards:0' }),
        btn('🏠 Меню', { cb: 'nav:home' }),
        btn('📤 В чат', { switchInline: 'профиль' })
      )
    );
  } else if (publicAppUrl) {
    blocks.push(btnRow(btn('🎮 Открыть игру', { url: publicAppUrl }), btn('🏠 Меню', { cb: 'nav:home' })));
  }

  return richDoc(blocks);
}

export function buildSinglePullRich(params: {
  user: BotUserRecord;
  allCards: CardDefinition[];
  result: PullBatchResult;
  creditsBefore: number;
  photoMedia?: string;
  label?: string;
  nextNonce?: string;
}): InputRichMessage {
  const { user, allCards, result, creditsBefore, photoMedia, label = '🎴 Открытие ×1', nextNonce } = params;
  const item = result.items[0];
  const card = item.card;
  const cardIncome = getCardIncomePerSecond(card);
  const nextIncome = calculateTotalIncomePerSecond(allCards, user.ownedCounts);
  const serialTag =
    typeof item.serialNumber === 'number'
      ? ` · ЛИМИТ ${formatSerialBadge(item.serialNumber, card.maxSupply)}`
      : '';
  const statusText = item.isNew ? `НОВАЯ (+${cardIncome}/с)` : `дубль (+${item.duplicateRefund} кр.)`;
  const balanceMath =
    result.refundedCredits > 0
      ? `${creditsBefore.toLocaleString('ru-RU')} − ${result.spentCredits} + ${result.refundedCredits} = ${user.credits.toLocaleString('ru-RU')} кр.`
      : `${creditsBefore.toLocaleString('ru-RU')} − ${result.spentCredits} = ${user.credits.toLocaleString('ru-RU')} кр.`;

  const pityNote =
    result.pityResetByStars !== undefined
      ? `${user.pityCounter}/${PITY_THRESHOLD} (сброс ${result.pityResetByStars}★)`
      : `${user.pityCounter}/${PITY_THRESHOLD}`;

  const blocks: RichBlock[] = [heading(`${label}: ${card.name}`, 2)];
  if (photoMedia) {
    blocks.push(photoBlock(photoMedia, `${starsStr(card.stars)} ${card.name}${serialTag}`));
  }

  const rows: RichTableCell[][] = [
    [cell('Редкость'), cell(rtBold(`${starsStr(card.stars)} (${card.stars}★)`), { align: 'right' })],
    [cell('Статус'), cell(rtBold(statusText), { align: 'right' })],
    [cell('Статы'), cell(`⚔️ ${card.damage}  ·  🛡️ ${card.defense}`, { align: 'right' })],
    [cell('Коллекция'), cell(`${card.collection} · ${card.cardClass}`, { align: 'right' })],
    [cell('Баланс'), cell(balanceMath, { align: 'right' })],
    [cell('Доход / Гарант'), cell(`${fmtIncome(nextIncome)} · 🎯 ${pityNote}`, { align: 'right' })],
  ];
  blocks.push(table(rows, { bordered: true, compact: true }));

  if (card.ability) {
    blocks.push(para([rtBold('✨ Способность: '), card.ability]));
  }

  const p1Cb = nextNonce ? `act:pull1:${nextNonce}` : 'act:pull1';
  const p5Cb = nextNonce ? `act:pull5:${nextNonce}` : 'act:pull5';
  const p25Cb = nextNonce ? `act:pull25:${nextNonce}` : 'act:pull25';
  blocks.push(
    btnRow(
      btn(`🔄 ×1 (${PULL_COST_SINGLE})`, { cb: p1Cb, style: 'success' }),
      btn(`📦 ×5 (${PULL_COST_FIVE})`, { cb: p5Cb, style: 'primary' }),
      btn(`⚡ ×25 (${PULL_COST_TWENTYFIVE})`, { cb: p25Cb, style: 'primary' })
    ),
    btnRow(
      btn('🃏 Мои карты', { cb: 'nav:cards:0' }),
      btn('🤝 Трейды', { cb: 'nav:trades' }),
      btn('🏠 Меню', { cb: 'nav:home' })
    )
  );

  return richDoc(blocks);
}

export function buildMultiPullRich(params: {
  user: BotUserRecord;
  allCards: CardDefinition[];
  result: PullBatchResult;
  creditsBefore: number;
  photoMedia?: string;
  photoCaption?: string;
  nextNonce?: string;
}): InputRichMessage {
  const { user, allCards, result, creditsBefore, photoMedia, photoCaption, nextNonce } = params;
  const nextIncome = calculateTotalIncomePerSecond(allCards, user.ownedCounts);
  const newCount = result.items.filter((i) => i.isNew).length;

  const dropRows: RichTableCell[][] = [
    [
      cell('#', { header: true, align: 'center' }),
      cell('Карта', { header: true }),
      cell('★', { header: true, align: 'center' }),
      cell('Итог', { header: true, align: 'right' }),
    ],
  ];

  result.items.forEach((item, idx) => {
    const serial =
      typeof item.serialNumber === 'number'
        ? ` ${formatSerialBadge(item.serialNumber, item.card.maxSupply)}`
        : '';
    const outcome = item.isNew
      ? `НОВАЯ +${getCardIncomePerSecond(item.card)}/с`
      : `дубль +${item.duplicateRefund}`;
    dropRows.push([
      cell(String(idx + 1), { align: 'center' }),
      cell(rtBold(`${item.card.name}${serial}`)),
      cell(starsStr(item.card.stars), { align: 'center' }),
      cell(outcome, { align: 'right' }),
    ]);
  });

  const balanceMath =
    result.refundedCredits > 0
      ? `${creditsBefore.toLocaleString('ru-RU')} − ${result.spentCredits} + ${result.refundedCredits} = ${user.credits.toLocaleString('ru-RU')} кр.`
      : `${creditsBefore.toLocaleString('ru-RU')} − ${result.spentCredits} = ${user.credits.toLocaleString('ru-RU')} кр.`;

  const pityNote =
    result.pityResetByStars !== undefined
      ? `${user.pityCounter}/${PITY_THRESHOLD} (сброс ${result.pityResetByStars}★)`
      : `${user.pityCounter}/${PITY_THRESHOLD}`;

  const summaryRows: RichTableCell[][] = [
    [cell('Открыто карт'), cell(rtBold(`${result.items.length} из ${result.items.length}`), { align: 'right' })],
    [cell('Баланс'), cell(rtBold(balanceMath), { align: 'right' })],
    [cell('Новых / Дублей'), cell(`${newCount} / ${result.items.length - newCount} (+${result.refundedCredits} кр.)`, { align: 'right' })],
    [cell('Доход / Гарант'), cell(`${fmtIncome(nextIncome)} · 🎯 ${pityNote}`, { align: 'right' })],
  ];

  const p1Cb = nextNonce ? `act:pull1:${nextNonce}` : 'act:pull1';
  const p5Cb = nextNonce ? `act:pull5:${nextNonce}` : 'act:pull5';
  const p25Cb = nextNonce ? `act:pull25:${nextNonce}` : 'act:pull25';
  const isLargeBatch = result.items.length > 10;

  let displayDropRows: RichTableCell[][];
  let inspectCandidates: CardDefinition[];

  if (!isLargeBatch) {
    displayDropRows = dropRows;
    inspectCandidates = result.items.slice(0, 5).map((it) => it.card);
  } else {
    const grouped = new Map<
      string,
      {
        card: CardDefinition;
        count: number;
        newCount: number;
        refund: number;
        serials: number[];
      }
    >();
    for (const item of result.items) {
      const entry = grouped.get(item.card.id) ?? {
        card: item.card,
        count: 0,
        newCount: 0,
        refund: 0,
        serials: [],
      };
      entry.count += 1;
      if (item.isNew) entry.newCount += 1;
      entry.refund += item.duplicateRefund;
      if (typeof item.serialNumber === 'number') entry.serials.push(item.serialNumber);
      grouped.set(item.card.id, entry);
    }
    const sortedGroups = Array.from(grouped.values()).sort(
      (a, b) => b.card.stars - a.card.stars || b.newCount - a.newCount || b.count - a.count
    );

    displayDropRows = [
      [
        cell('Шт.', { header: true, align: 'center' }),
        cell('Карта', { header: true }),
        cell('★', { header: true, align: 'center' }),
        cell('Итог', { header: true, align: 'right' }),
      ],
    ];
    for (const g of sortedGroups.slice(0, 18)) {
      const serial =
        g.serials.length > 0
          ? ` ${g.serials.map((s) => formatSerialBadge(s, g.card.maxSupply)).join(',')}`
          : '';
      const dupesInGroup = g.count - g.newCount;
      const outcome =
        g.newCount > 0
          ? dupesInGroup > 0
            ? `НОВАЯ +${g.refund} кр.`
            : `НОВАЯ +${getCardIncomePerSecond(g.card)}/с`
          : `+${g.refund} кр.`;
      displayDropRows.push([
        cell(`×${g.count}`, { align: 'center' }),
        cell(rtBold(`${g.card.name}${serial}`)),
        cell(starsStr(g.card.stars), { align: 'center' }),
        cell(outcome, { align: 'right' }),
      ]);
    }
    if (sortedGroups.length > 18) {
      const hiddenCount = sortedGroups.length - 18;
      displayDropRows.push([
        cell('+', { align: 'center' }),
        cell(`и ещё ${hiddenCount} уник. карт`),
        cell('…', { align: 'center' }),
        cell('', { align: 'right' }),
      ]);
    }
    inspectCandidates = sortedGroups.slice(0, 5).map((g) => g.card);
  }

  const repeatLabel = isLargeBatch ? `🔄 Ещё ×25 (${PULL_COST_TWENTYFIVE})` : `🔄 Ещё ×5 (${PULL_COST_FIVE})`;
  const repeatCb = isLargeBatch ? p25Cb : p5Cb;
  const altLabel = isLargeBatch ? `📦 ×5 (${PULL_COST_FIVE})` : `⚡ ×25 (${PULL_COST_TWENTYFIVE})`;
  const altCb = isLargeBatch ? p5Cb : p25Cb;

  const blocks: RichBlock[] = [
    heading(`📦 Открытие ×${result.items.length} (-${result.spentCredits} кр.)`, 2),
  ];
  if (photoMedia) {
    blocks.push(photoBlock(photoMedia, photoCaption || 'Выпала NFT-карта!'));
  }
  blocks.push(
    table(displayDropRows, { bordered: true, compact: true }),
    table(summaryRows, { bordered: true, compact: true }),
  );
  if (isLargeBatch) {
    blocks.push(
      details(
        `📋 Все ${result.items.length} открытых карт (#1–#${result.items.length})`,
        [table(dropRows, { bordered: true, compact: true })],
        false
      )
    );
  }
  blocks.push(
    btnRow(
      ...inspectCandidates.map((c, idx) =>
        btn(`${idx + 1}. ${c.name.slice(0, 12)}`, { cb: `inspect:${c.id}` })
      )
    ),
    btnRow(
      btn(repeatLabel, { cb: repeatCb, style: 'primary' }),
      btn(altLabel, { cb: altCb }),
      btn(`🎴 ×1 (${PULL_COST_SINGLE})`, { cb: p1Cb, style: 'success' }),
      btn('🏠 Меню', { cb: 'nav:home' })
    )
  );

  return richDoc(blocks);
}

export function buildCardListRich(params: {
  user: BotUserRecord;
  allCards: CardDefinition[];
  page?: number;
}): InputRichMessage {
  const { user, allCards } = params;
  const pageSize = 8;
  const ownedList = allCards
    .filter((c) => (user.ownedCounts[c.id] ?? 0) > 0)
    .sort((a, b) => (b.stars !== a.stars ? b.stars - a.stars : a.name.localeCompare(b.name, 'ru')));

  if (ownedList.length === 0) {
    return richDoc([
      heading('🃏 Мои карты', 2),
      para('У тебя пока нет открытых карт. Нажми кнопку ниже и выбей свою первую!'),
      btnRow(
        btn(`🎴 Открыть ×1 (${PULL_COST_SINGLE})`, { cb: 'act:pull1', style: 'success' }),
        btn('🏠 Меню', { cb: 'nav:home' })
      ),
    ]);
  }

  const totalPages = Math.max(1, Math.ceil(ownedList.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, Math.floor(params.page ?? 0)));
  const slice = ownedList.slice(safePage * pageSize, (safePage + 1) * pageSize);
  const income = calculateTotalIncomePerSecond(allCards, user.ownedCounts);

  const rows: RichTableCell[][] = [
    [
      cell('Карта', { header: true }),
      cell('★', { header: true, align: 'center' }),
      cell('Шт.', { header: true, align: 'center' }),
      cell('Доход', { header: true, align: 'right' }),
    ],
  ];

  for (const card of slice) {
    const qty = user.ownedCounts[card.id] ?? 0;
    const serials = user.ownedSerials?.[card.id];
    const serialPart =
      Array.isArray(serials) && serials.length > 0
        ? ` [${serials.map((s) => formatSerialBadge(s, card.maxSupply)).join(',')}]`
        : '';
    rows.push([
      cell(rtBold(`${card.name}${serialPart}`)),
      cell(starsStr(card.stars), { align: 'center' }),
      cell(`×${qty}`, { align: 'center' }),
      cell(`+${getCardIncomePerSecond(card)}/с`, { align: 'right' }),
    ]);
  }

  const blocks: RichBlock[] = [
    heading(`🃏 Мои карты (${ownedList.length}/${allCards.length}) · стр. ${safePage + 1}/${totalPages}`, 2),
    para(`⚡ Доход: ${fmtIncome(income)} · 💳 ${fmtCredits(user.credits)} · ⭐ ${fmtStars(user.starsCurrency ?? 0)}`),
    table(rows, { bordered: true, compact: true }),
  ];

  // Compact inspect button rows (4 per row)
  for (let i = 0; i < slice.length; i += 4) {
    const chunk = slice.slice(i, i + 4);
    blocks.push(
      btnRow(
        ...chunk.map((c) =>
          btn(`🔍 ${c.name.slice(0, 14)}`, { cb: `inspect:${c.id}` })
        )
      )
    );
  }

  const navBtns: RichButton[] = [];
  if (safePage > 0) navBtns.push(btn('◀ Назад', { cb: `nav:cards:${safePage - 1}` }));
  navBtns.push(btn('🏠 Меню', { cb: 'nav:home' }));
  if (safePage < totalPages - 1) navBtns.push(btn('Вперёд ▶', { cb: `nav:cards:${safePage + 1}` }));
  blocks.push(btnRow(...navBtns));

  return richDoc(blocks);
}

export function buildCardInspectRich(params: {
  card: CardDefinition;
  user?: BotUserRecord;
  limitedMinted?: Record<string, number>;
  photoMedia?: string;
  isInline?: boolean;
}): InputRichMessage {
  const { card, user, limitedMinted, photoMedia, isInline = false } = params;
  const ownedQty = user?.ownedCounts[card.id] ?? 0;
  const income = getCardIncomePerSecond(card);
  const serials = user?.ownedSerials?.[card.id];

  const blocks: RichBlock[] = [heading(`🃏 ${card.name} · ${starsStr(card.stars)}`, 2)];
  if (photoMedia) {
    blocks.push(photoBlock(photoMedia, `${card.name} (${card.stars}★)`));
  }

  const rows: RichTableCell[][] = [
    [cell('⚔️ Урон / 🛡️ Защита'), cell(`${card.damage} / ${card.defense}`, { align: 'right' })],
    [cell('🏷 Класс'), cell(card.cardClass, { align: 'right' })],
    [cell('📦 Коллекция'), cell(card.collection, { align: 'right' })],
    [cell('⚡ Доход'), cell(fmtIncome(income), { align: 'right' })],
  ];
  if (card.isNft) {
    rows.push([cell('✦ Формат'), cell(rtBold('NFT'), { align: 'right' })]);
  }
  if (typeof card.maxSupply === 'number') {
    rows.push([
      cell('💎 Тираж'),
      cell(`${limitedMinted?.[card.id] ?? 0}/${card.maxSupply}`, { align: 'right' }),
    ]);
  }
  if (Array.isArray(serials) && serials.length > 0) {
    rows.push([
      cell('Твои номера'),
      cell(serials.map((s) => formatSerialBadge(s, card.maxSupply)).join(', '), { align: 'right' }),
    ]);
  }
  if (user) {
    rows.push([cell('🎒 В наличии'), cell(`${ownedQty} шт.`, { align: 'right' })]);
  }
  blocks.push(table(rows, { bordered: true, compact: true }));

  if (card.ability) {
    blocks.push(para([rtBold('✨ Способность: '), card.ability]));
  }

  if (isInline) {
    blocks.push(
      btnRow(
        btn(`🎴 Открыть ×1`, { cb: 'act:pull1', style: 'success' }),
        btn('📤 Другая карта', { switchInlineCurrent: '' })
      )
    );
  } else {
    blocks.push(
      btnRow(
        btn('👥 У кого есть', { cb: `holders:${card.id}`, style: 'primary' }),
        btn('🃏 Мои карты', { cb: 'nav:cards:0' }),
        btn('🏪 Рынок', { cb: 'nav:market:0' }),
        btn('🏠 Меню', { cb: 'nav:home' })
      )
    );
  }

  return richDoc(blocks);
}

export function buildCardHoldersRich(params: {
  groups: CardHolderSearchGroup[];
  query: string;
  backCardId?: string;
}): InputRichMessage {
  const { groups, query, backCardId } = params;
  const cleanQuery = query.trim();

  if (groups.length === 0) {
    return richDoc([
      heading('🔍 Поиск карты у игроков', 2),
      para(
        cleanQuery
          ? `По запросу «${cleanQuery}» карты не найдены. Попробуй часть названия, коллекции или слово «nft».`
          : 'Укажи название карты, например: /holders Epic NFT'
      ),
      btnRow(
        ...(backCardId ? [btn('🔙 К карте', { cb: `inspect:${backCardId}` })] : []),
        btn('🃏 Мои карты', { cb: 'nav:cards:0' }),
        btn('🏠 Меню', { cb: 'nav:home' })
      ),
    ]);
  }

  const blocks: RichBlock[] = [
    heading(
      cleanQuery ? `🔍 Поиск: «${cleanQuery}»` : '🔍 Владельцы карт',
      2
    ),
  ];

  for (const group of groups.slice(0, 3)) {
    const { card, holders, totalHolders, totalCopies } = group;
    const tagParts: string[] = [starsStr(card.stars)];
    if (card.isNft) tagParts.push('NFT');
    if (typeof card.maxSupply === 'number') tagParts.push(`тираж /${card.maxSupply}`);

    blocks.push(
      para([
        rtBold(`🃏 ${card.name}`),
        ` (${tagParts.join(' · ')}) — у ${totalHolders} игр., всего ${totalCopies} шт.`,
      ])
    );

    if (holders.length === 0) {
      blocks.push(para('Пока ни у кого из игроков нет этой карты.'));
    } else {
      const rows: RichTableCell[][] = [
        [
          cell('#', { header: true, align: 'center' }),
          cell('Игрок', { header: true }),
          cell('Шт.', { header: true, align: 'center' }),
          cell('Номера', { header: true, align: 'right' }),
        ],
      ];
      holders.slice(0, 12).forEach((h, idx) => {
        const serialsStr =
          h.serialNumbers.length > 0
            ? h.serialNumbers.map((s) => formatSerialBadge(s, card.maxSupply)).join(', ')
            : '—';
        rows.push([
          cell(String(idx + 1), { align: 'center' }),
          cell(rtBold(h.displayName)),
          cell(`×${h.count}`, { align: 'center' }),
          cell(serialsStr, { align: 'right' }),
        ]);
      });
      blocks.push(table(rows, { bordered: true, compact: true }));
      if (holders.length > 12) {
        blocks.push(footer(`…и ещё ${holders.length - 12} игроков`));
      }
    }
  }

  if (groups.length > 3) {
    blocks.push(footer(`Показаны первые 3 совпадения из ${groups.length}. Уточни запрос.`));
  }

  const navBtns: RichButton[] = [];
  if (backCardId) {
    navBtns.push(btn('🔙 К карте', { cb: `inspect:${backCardId}`, style: 'primary' }));
  } else if (groups[0]) {
    navBtns.push(btn(`🃏 ${groups[0].card.name.slice(0, 14)}`, { cb: `inspect:${groups[0].card.id}`, style: 'primary' }));
  }
  navBtns.push(btn('🏆 Топ', { cb: 'top:cards' }));
  navBtns.push(btn('🏠 Меню', { cb: 'nav:home' }));
  blocks.push(btnRow(...navBtns));

  return richDoc(blocks);
}

export function buildFarmRich(params: {
  user: BotUserRecord;
  farmedCredits: number;
  incomePerSecond: number;
}): InputRichMessage {
  const { user, farmedCredits, incomePerSecond } = params;
  const title =
    farmedCredits > 0
      ? `💰 Собрано +${fmtCredits(farmedCredits)}!`
      : incomePerSecond > 0
      ? '💰 Ферма работает'
      : '💰 Ферма пуста';
  const note =
    farmedCredits > 0
      ? 'Кредиты зачислены на твой баланс!'
      : incomePerSecond > 0
      ? 'Кредиты накапливаются каждую секунду — загляни чуть позже.'
      : 'Выбей первую карту, чтобы запустить пассивный доход.';

  return richDoc([
    heading(title, 2),
    para(note),
    table(
      [
        [cell('Собрано сейчас'), cell(rtBold(`+${fmtCredits(farmedCredits)}`), { align: 'right' })],
        [cell('⚡ Доход'), cell(fmtIncome(incomePerSecond), { align: 'right' })],
        [cell('💳 Кредиты'), cell(rtBold(fmtCredits(user.credits)), { align: 'right' })],
        [cell('⭐ Звёзды'), cell(fmtStars(user.starsCurrency ?? 0), { align: 'right' })],
      ],
      { bordered: true, compact: true }
    ),
    btnRow(
      btn(`🎴 ×1 (${PULL_COST_SINGLE})`, { cb: 'act:pull1', style: 'success' }),
      btn(`📦 ×5 (${PULL_COST_FIVE})`, { cb: 'act:pull5', style: 'primary' }),
      btn(`⚡ ×25 (${PULL_COST_TWENTYFIVE})`, { cb: 'act:pull25', style: 'primary' }),
      btn('🏠 Меню', { cb: 'nav:home' })
    ),
  ]);
}

export function buildShopRich(params: {
  user: BotUserRecord;
  epikCard?: CardDefinition;
  allCards?: CardDefinition[];
  selectedCardId?: string;
  photoMedia?: string;
  shopOffers?: ShopOfferDefinition[];
  shopPurchaseLimit?: number;
  shopResetEpoch?: number;
  shopPurchasesUsed?: number;
}): InputRichMessage {
  const {
    user,
    epikCard,
    allCards,
    selectedCardId,
    photoMedia,
    shopOffers,
    shopPurchaseLimit,
    shopResetEpoch = 0,
    shopPurchasesUsed,
  } = params;
  const activeOfferList =
    shopOffers && shopOffers.length > 0 ? shopOffers : SHOP_OFFERS;
  const effectiveLimit = normalizeShopPurchaseLimit(shopPurchaseLimit);
  const usedPurchases =
    typeof shopPurchasesUsed === 'number' && Number.isFinite(shopPurchasesUsed)
      ? Math.max(0, Math.floor(shopPurchasesUsed))
      : getUserShopPurchasesUsed(user, shopResetEpoch);
  const remainingPurchases = Math.max(0, effectiveLimit - usedPurchases);

  const offers = allCards
    ? activeOfferList
        .map((offer) => ({
          offer,
          card: allCards.find((c) => c.id === offer.cardId),
        }))
        .filter((x): x is { offer: ShopOfferDefinition; card: CardDefinition } =>
          Boolean(x.card)
        )
    : epikCard
    ? [
        {
          offer: {
            cardId: epikCard.id,
            costStars: SHOP_EPIK_COST_STARS,
            costCredits: SHOP_EPIK_COST_CREDITS,
          },
          card: epikCard,
        },
      ]
    : [];

  if (offers.length === 0) {
    return richDoc([
      heading('🛍 Магазин DroneflamesBruh', 2),
      para('Магазин временно пуст.'),
      btnRow(btn('🏠 Меню', { cb: 'nav:home' })),
    ]);
  }

  const selected =
    (selectedCardId ? offers.find((o) => o.card.id === selectedCardId) : undefined) ?? offers[0];
  const selectedCard = selected.card;
  const selectedOffer = selected.offer;
  const isEpik = selectedCard.id === SHOP_EPIK_CARD_ID;
  const selectedOwned = user.ownedCounts[selectedCard.id] ?? 0;

  const blocks: RichBlock[] = [
    heading(`🛍 Магазин: ${selectedCard.name}`, 2),
    para(
      `Лимит покупок: ${usedPurchases}/${effectiveLimit} (осталось ${remainingPurchases}) · Баланс: ${fmtCredits(user.credits)} · ${fmtStars(user.starsCurrency ?? 0)}`
    ),
  ];

  if (photoMedia) {
    blocks.push(photoBlock(photoMedia, `${selectedCard.name} (${selectedCard.stars}★)`));
  }

  blocks.push(
    table(
      [
        [
          cell('Выбрана карта'),
          cell(rtBold(`${selectedCard.name} ${starsStr(selectedCard.stars)}`), { align: 'right' }),
        ],
        [
          cell('Статы / Доход'),
          cell(`⚔️${selectedCard.damage} · 🛡️${selectedCard.defense} · ⚡${fmtIncome(getCardIncomePerSecond(selectedCard))}`, {
            align: 'right',
          }),
        ],
        [
          cell('Цена / В наличии'),
          cell(
            rtBold(
              `⭐ ${selectedOffer.costStars} зв. | 💰 ${selectedOffer.costCredits.toLocaleString('ru-RU')} кр. · у тебя ${selectedOwned} шт.`
            ),
            { align: 'right' }
          ),
        ],
        [
          cell('Лимит магазина'),
          cell(
            rtBold(`${usedPurchases} / ${effectiveLimit} покупок`),
            { align: 'right' }
          ),
        ],
      ],
      { bordered: true, compact: true }
    )
  );

  if (selectedCard.ability) {
    blocks.push(para([rtBold('✨ Способность: '), selectedCard.ability]));
  }

  if (remainingPurchases <= 0) {
    blocks.push(
      para(
        `⛔ Лимит покупок в магазине (${effectiveLimit}) исчерпан — дождись обновления в админ-панели.`
      )
    );
  }

  if (offers.length > 1) {
    for (let i = 0; i < offers.length; i += 3) {
      const slice = offers.slice(i, i + 3);
      blocks.push(
        btnRow(
          ...slice.map(({ card }) =>
            btn(card.id === selectedCard.id ? `✅ ${card.name}` : card.name, {
              cb: `shop_view:${card.id}`,
              ...(card.id === selectedCard.id ? { style: 'primary' as const } : {}),
            })
          )
        )
      );
    }
  }

  blocks.push(
    btnRow(
      btn(`⭐ Купить (${selectedOffer.costStars} зв.)`, {
        cb: isEpik ? 'shop_buy:stars' : `shop_buy:${selectedCard.id}:stars`,
        style: 'primary',
      }),
      btn(`💰 Купить (${selectedOffer.costCredits.toLocaleString('ru-RU')} кр.)`, {
        cb: isEpik ? 'shop_buy:credits' : `shop_buy:${selectedCard.id}:credits`,
        style: 'success',
      })
    ),
    btnRow(
      btn(`🔍 Подробнее`, { cb: `inspect:${selectedCard.id}` }),
      btn('🏠 Меню', { cb: 'nav:home' })
    )
  );

  return richDoc(blocks);
}

export function buildMarketRich(params: {
  user: BotUserRecord;
  allCards: CardDefinition[];
  listings: MarketListing[];
  page?: number;
  publicAppUrl?: string;
}): InputRichMessage {
  const { user, allCards, listings, publicAppUrl = '' } = params;
  const activeListings = listings
    .filter((l) => l.status === 'active')
    .sort((a, b) => b.createdAt - a.createdAt);
  const cardMap = new Map(allCards.map((c) => [c.id, c]));
  const sellerId = `tg:${user.telegramId}`;

  if (activeListings.length === 0) {
    const blocks: RichBlock[] = [
      heading(`🏪 Рынок игроков (${MIN_MARKET_STARS}★+)`, 2),
      para('Активных лотов пока нет. Выставь свою редкую карту командой /sell или через Mini App!'),
      btnRow(
        btn('🏷 Мои 4★+ для продажи', { cb: 'nav:sell_help' }),
        btn('🔄 Обновить', { cb: 'nav:market:0' }),
        btn('🏠 Меню', { cb: 'nav:home' })
      ),
    ];
    if (publicAppUrl) {
      blocks.push(btnRow(btn('🌐 Открыть рынок в Mini App', { url: publicAppUrl })));
    }
    return richDoc(blocks);
  }

  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(activeListings.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, Math.floor(params.page ?? 0)));
  const slice = activeListings.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const rows: RichTableCell[][] = [
    [
      cell('#', { header: true, align: 'center' }),
      cell('Карта', { header: true }),
      cell('Цена', { header: true, align: 'right' }),
      cell('Продавец', { header: true, align: 'right' }),
    ],
  ];

  for (const l of slice) {
    const card = cardMap.get(l.cardId);
    const serial =
      typeof l.serialNumber === 'number'
        ? ` ${formatSerialBadge(l.serialNumber, card?.maxSupply)}`
        : '';
    rows.push([
      cell(String(l.shortCode), { align: 'center' }),
      cell(rtBold(`${l.cardName} ${starsStr(l.stars)}${serial}`)),
      cell(fmtCredits(l.price), { align: 'right' }),
      cell(l.sellerName, { align: 'right' }),
    ]);
  }

  const blocks: RichBlock[] = [
    heading(`🏪 Рынок (${activeListings.length} лот.) · стр. ${safePage + 1}/${totalPages}`, 2),
    para(`💳 Твой баланс: ${fmtCredits(user.credits)}`),
    table(rows, { bordered: true, compact: true }),
  ];

  for (const l of slice) {
    const isMine = l.sellerId === sellerId;
    blocks.push(
      btnRow(
        isMine
          ? btn(`❌ Снять #${l.shortCode} (${l.cardName})`, {
              cb: `market_cancel:${l.id}`,
              style: 'danger',
            })
          : btn(`💰 Купить #${l.shortCode} — ${l.price.toLocaleString('ru-RU')} кр.`, {
              cb: `market_buy:${l.id}`,
              style: 'success',
            })
      )
    );
  }

  const navBtns: RichButton[] = [];
  if (safePage > 0) navBtns.push(btn('◀', { cb: `nav:market:${safePage - 1}` }));
  navBtns.push(btn('🔄 Обновить', { cb: `nav:market:${safePage}` }));
  navBtns.push(btn('🏷 Продать', { cb: 'nav:sell_help' }));
  if (safePage < totalPages - 1) navBtns.push(btn('▶', { cb: `nav:market:${safePage + 1}` }));
  navBtns.push(btn('🏠 Меню', { cb: 'nav:home' }));
  blocks.push(btnRow(...navBtns));

  return richDoc(blocks);
}

export function buildLeaderboardRich(params: {
  users: BotUserRecord[];
  allCards: CardDefinition[];
  metric: LeaderboardMetric;
  viewerTelegramId?: string;
}): InputRichMessage {
  const { users, allCards, metric, viewerTelegramId } = params;
  const full = buildLeaderboard(users, allCards, metric, Math.max(users.length, 10));
  const metricLabel = LEADERBOARD_METRIC_LABELS[metric];

  const blocks: RichBlock[] = [heading(`🏆 Лидеры — ${metricLabel}`, 2)];

  if (full.length === 0) {
    blocks.push(para('Пока нет игроков. Нажми кнопку ниже, чтобы начать!'));
  } else {
    const valHeader =
      metric === 'income'
        ? 'Доход'
        : metric === 'cards'
        ? 'Карты'
        : metric === 'rating'
        ? 'Рейтинг'
        : 'Кредиты';
    const rows: RichTableCell[][] = [
      [
        cell('#', { header: true, align: 'center' }),
        cell('Игрок', { header: true }),
        cell(valHeader, { header: true, align: 'right' }),
      ],
    ];
    for (const entry of full.slice(0, 10)) {
      const value =
        metric === 'income'
          ? fmtIncome(entry.incomePerSecond)
          : metric === 'cards'
          ? `${entry.uniqueCards}/${allCards.length} (${entry.totalCards})`
          : metric === 'rating'
          ? `${entry.rating} RP (${entry.twentyOneWins}В/${entry.twentyOneLosses}П)`
          : fmtCredits(entry.credits);
      rows.push([
        cell(formatLeaderboardRankBadge(entry.rank), { align: 'center' }),
        cell(entry.displayName),
        cell(rtBold(value), { align: 'right' }),
      ]);
    }
    blocks.push(table(rows, { bordered: true, compact: true }));

    if (viewerTelegramId) {
      const viewer = full.find(
        (e) => e.telegramId === String(viewerTelegramId) || e.telegramId === `tg:${viewerTelegramId}`
      );
      if (viewer && viewer.rank > 10) {
        const value =
          metric === 'income'
            ? fmtIncome(viewer.incomePerSecond)
            : metric === 'cards'
            ? `${viewer.uniqueCards}/${allCards.length}`
            : metric === 'rating'
            ? `${viewer.rating} RP`
            : fmtCredits(viewer.credits);
        blocks.push(footer(`Твоё место: #${viewer.rank} из ${full.length} (${value})`));
      }
    }
  }

  blocks.push(
    btnRow(
      btn('💰 Деньги', { cb: 'top:credits', style: metric === 'credits' ? 'primary' : undefined }),
      btn('⚡ Доход', { cb: 'top:income', style: metric === 'income' ? 'primary' : undefined }),
      btn('🃏 Карты', { cb: 'top:cards', style: metric === 'cards' ? 'primary' : undefined }),
      btn('♠ 21 RP', { cb: 'top:rating', style: metric === 'rating' ? 'primary' : undefined })
    ),
    btnRow(
      btn('🏠 Меню', { cb: 'nav:home' }),
      btn('📤 Поделиться', { switchInline: `топ ${metric === 'rating' ? 'рейтинг' : metric === 'income' ? 'доход' : metric === 'cards' ? 'карты' : ''}`.trim() })
    )
  );

  return richDoc(blocks);
}

export function buildHelpRich(params: {
  botUsername: string;
  isAdmin?: boolean;
  isGroup?: boolean;
  publicAppUrl?: string;
}): InputRichMessage {
  const { botUsername, isAdmin = false, isGroup = false, publicAppUrl = '' } = params;

  const cmdRows: RichTableCell[][] = [
    [cell('Команда', { header: true }), cell('Что делает', { header: true })],
    [cell(rtCode('/start')), cell('Главное меню с кнопками')],
    [cell(rtCode('/cardsdf')), cell(`Открыть 1 карту (${PULL_COST_SINGLE} кр.)`)],
    [cell(rtCode('/pull5')), cell(`Открыть 5 карт (${PULL_COST_FIVE} кр.)`)],
    [cell(rtCode('/pull25')), cell(`Открыть 25 карт (${PULL_COST_TWENTYFIVE} кр.)`)],
    [cell(rtCode('/balance')), cell('Профиль, доход и рейтинг 21')],
    [cell(rtCode('/farm')), cell('Собрать накопленный фарм')],
    [cell(rtCode('/daily')), cell('Ежедневная награда +300–500 кр.')],
    [cell(rtCode('/cards')), cell('Альбом твоих карт')],
    [cell(rtCode('/holders')), cell('Поиск карты у игроков')],
    [cell(rtCode('/trade')), cell('Трейды картами и кредитами')],
    [cell(rtCode('/shop')), cell('Магазин эксклюзивов (5★)')],
    [cell(rtCode('/market')), cell('Рынок игроков (4★+)')],
    [cell(rtCode('/sell')), cell('Выставить карту: /sell Имя Цена')],
    [cell(rtCode('/promo')), cell('Активировать промокод')],
    [cell(rtCode('/suggestcard')), cell('Предложить свою карту')],
    [cell(rtCode('/top')), cell('Таблица лидеров')],
  ];
  if (isAdmin && !isGroup) {
    cmdRows.push([cell(rtCode('/admin')), cell('Админ-панель (только в ЛС)')]);
    cmdRows.push([cell(rtCode('/cardsuggest')), cell('Очередь предложенных карт')]);
    cmdRows.push([cell(rtCode('/newcard')), cell('Создать карту от админа')]);
  }

  const blocks: RichBlock[] = [
    heading('🎮 DroneflamesBruh — Помощь', 2),
    para(
      `Все основные действия доступны кнопками прямо в меню! А ещё бот работает в любом чате через @${botUsername} (инлайн и гостевой режим).`
    ),
    details('📜 Список текстовых команд', [table(cmdRows, { bordered: true, compact: true })], false),
    details(
      '✨ Инлайн и гостевой режим',
      [
        para(
          `• Инлайн: в любом чате набери @${botUsername} — можно отправить карточку, свой профиль, топ или рынок.\n` +
            `• Гостевой режим: упомяни @${botUsername} профиль / топ / рынок / открыть — бот ответит прямо в чате без добавления в участники!`
        ),
      ],
      false
    ),
    btnRow(
      btn(`🎴 Открыть ×1`, { cb: 'act:pull1', style: 'success' }),
      btn('🏆 Топ', { cb: 'top:credits' }),
      btn('🏠 Меню', { cb: 'nav:home' })
    ),
    btnRow(
      btn('📤 Попробовать инлайн', { switchInlineCurrent: 'профиль' }),
      ...(publicAppUrl ? [btn('🌐 Mini App', { url: publicAppUrl })] : [])
    ),
  ];

  return richDoc(blocks);
}

export function buildDailyRich(params: {
  ok: boolean;
  user: BotUserRecord;
  reward: number;
  streak: number;
  waitMs: number;
}): InputRichMessage {
  const { ok, user, reward, streak, waitMs } = params;
  if (!ok) {
    const hrs = Math.floor(waitMs / 3_600_000);
    const mins = Math.max(1, Math.floor((waitMs % 3_600_000) / 60_000));
    return richDoc([
      heading('📅 Ежедневный бонус', 2),
      para(`Ты уже забрал награду! Следующая откроется через ${hrs} ч. ${mins} мин.`),
      table(
        [
          [cell('Серия'), cell(`${streak} дн.`, { align: 'right' })],
          [cell('💳 Кредиты'), cell(fmtCredits(user.credits), { align: 'right' })],
        ],
        { bordered: true, compact: true }
      ),
      btnRow(
        btn(`🎴 Открыть ×1 (${PULL_COST_SINGLE})`, { cb: 'act:pull1', style: 'success' }),
        btn('🏠 Меню', { cb: 'nav:home' })
      ),
    ]);
  }
  return richDoc([
    heading(`🎁 Ежедневный бонус +${fmtCredits(reward)}!`, 2),
    para(`Серия дней: ${streak}. Заходи каждый день — награда растёт до 500 кр.!`),
    table(
      [
        [cell('Получено'), cell(rtBold(`+${fmtCredits(reward)}`), { align: 'right' })],
        [cell('Серия'), cell(`${streak} дн.`, { align: 'right' })],
        [cell('💳 Кредиты'), cell(rtBold(fmtCredits(user.credits)), { align: 'right' })],
      ],
      { bordered: true, compact: true }
    ),
    btnRow(
      btn(`🎴 ×1 (${PULL_COST_SINGLE})`, { cb: 'act:pull1', style: 'success' }),
      btn(`📦 ×5 (${PULL_COST_FIVE})`, { cb: 'act:pull5', style: 'primary' }),
      btn(`⚡ ×25 (${PULL_COST_TWENTYFIVE})`, { cb: 'act:pull25', style: 'primary' }),
      btn('🏠 Меню', { cb: 'nav:home' })
    ),
  ]);
}

export function buildNoticeRich(params: {
  title: string;
  body: string;
  buttons?: RichButton[];
}): InputRichMessage {
  const blocks: RichBlock[] = [
    heading(params.title, 2),
    para(params.body),
  ];
  if (params.buttons && params.buttons.length > 0) {
    blocks.push(btnRow(...params.buttons));
  } else {
    blocks.push(btnRow(btn('🏠 Меню', { cb: 'nav:home' })));
  }
  return richDoc(blocks);
}

export function buildGuestWelcomeRich(botUsername: string, publicAppUrl?: string): InputRichMessage {
  const blocks: RichBlock[] = [
    heading('🎮 DroneflamesBruh (гостевой режим)', 2),
    para(
      `Работаю прямо здесь без добавления в чат!\n` +
        `Напиши @${botUsername} и команду:`
    ),
    table(
      [
        [cell(rtCode('профиль')), cell('Баланс, доход и рейтинг 21')],
        [cell(rtCode('открыть')), cell(`Выбить 1 карту (${PULL_COST_SINGLE} кр.)`)],
        [cell(rtCode('фарм')), cell('Собрать накопленный доход')],
        [cell(rtCode('топ')), cell('Таблица лидеров')],
        [cell(rtCode('рынок')), cell('Активные лоты 4★+')],
        [cell(rtCode('карта <имя>')), cell('Посмотреть любую карту')],
      ],
      { bordered: true, compact: true }
    ),
    btnRow(
      btn('👤 Мой профиль', { cb: 'nav:profile', style: 'primary' }),
      btn('🎴 Открыть ×1', { cb: 'act:pull1', style: 'success' }),
      btn('🏆 Топ', { cb: 'top:rating' })
    ),
  ];
  if (publicAppUrl) {
    blocks.push(btnRow(btn('🎮 Играть в 21 и Рынок', { url: publicAppUrl })));
  }
  return richDoc(blocks);
}

// ---------------------------------------------------------------------------
// Admin Panel RichMessage Screens (/admin — strictly DM & admins only)
// ---------------------------------------------------------------------------

export function buildAdminHomeRich(params: {
  botUsername: string;
  inlineEnabled: boolean;
  guestEnabled: boolean;
  publicAppUrl: string;
  usersCount: number;
  totalCredits: number;
  totalStars: number;
  totalPulls: number;
  promosCount: number;
  activeListingsCount: number;
  twentyOneCount: number;
  lastPollAt: number | null;
}): InputRichMessage {
  const lastPollStr = params.lastPollAt
    ? new Date(params.lastPollAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '—';

  const kpiRows: RichTableCell[][] = [
    [cell('Показатель', { header: true }), cell('Значение', { header: true, align: 'right' })],
    [cell('👥 Игроков'), cell(rtBold(String(params.usersCount)), { align: 'right' })],
    [cell('💳 Кредитов всего'), cell(fmtCredits(params.totalCredits), { align: 'right' })],
    [cell('⭐ Звёзд всего'), cell(fmtStars(params.totalStars), { align: 'right' })],
    [cell('🎴 Открытий'), cell(String(params.totalPulls), { align: 'right' })],
    [cell('🎟 Промокодов'), cell(String(params.promosCount), { align: 'right' })],
    [cell('🏪 Лотов на рынке'), cell(String(params.activeListingsCount), { align: 'right' })],
    [cell('♠ Профилей 21'), cell(String(params.twentyOneCount), { align: 'right' })],
  ];

  const statusRows: RichTableCell[][] = [
    [cell('Инлайн / Гостевой'), cell(`${params.inlineEnabled ? '✅' : '⚠️'} / ${params.guestEnabled ? '✅' : '⚠️'}`, { align: 'right' })],
    [cell('Mini App'), cell(params.publicAppUrl || 'не задан', { align: 'right' })],
    [cell('Опрос'), cell(lastPollStr, { align: 'right' })],
  ];

  const blocks: RichBlock[] = [
    heading(`🛡 Админ-панель @${params.botUsername}`, 2),
    table(kpiRows, { bordered: true, compact: true }),
    table(statusRows, { bordered: true, compact: true }),
    btnRow(
      btn('👥 Игроки', { cb: 'adm:users:0', style: 'primary' }),
      btn('🎟 Промокоды', { cb: 'adm:promos:0', style: 'primary' }),
      btn('💰 Выдать', { cb: 'adm:grant', style: 'success' }),
      btn('🎨 Предложения', { cb: 'adm:sq:0' })
    ),
    btnRow(
      btn('⚙️ Синхр. Bot API', { cb: 'adm:sync_bot' }),
      btn('🔄 Обновить', { cb: 'adm:home' })
    ),
    btnRow(
      ...(params.publicAppUrl
        ? [btn('🌐 Веб-админка', { webAppUrl: params.publicAppUrl })]
        : []),
      btn('🏠 Меню', { cb: 'nav:home' })
    ),
  ];

  return richDoc(blocks);
}

export function buildAdminUsersRich(params: {
  users: BotUserRecord[];
  allCards: CardDefinition[];
  page?: number;
}): InputRichMessage {
  const sorted = [...params.users].sort((a, b) => b.lastActiveAt - a.lastActiveAt);
  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, Math.floor(params.page ?? 0)));
  const slice = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const rows: RichTableCell[][] = [
    [
      cell('Игрок', { header: true }),
      cell('Кредиты', { header: true, align: 'right' }),
      cell('⭐', { header: true, align: 'center' }),
      cell('21 RP', { header: true, align: 'right' }),
    ],
  ];

  for (const u of slice) {
    rows.push([
      cell(fmtUserLabel(u)),
      cell(u.credits.toLocaleString('ru-RU'), { align: 'right' }),
      cell(String(u.starsCurrency ?? 0), { align: 'center' }),
      cell(String(Math.floor(u.rating ?? INITIAL_RATING)), { align: 'right' }),
    ]);
  }

  const blocks: RichBlock[] = [
    heading(`👥 Игроки (${sorted.length}) · стр. ${safePage + 1}/${totalPages}`, 2),
    sorted.length > 0
      ? table(rows, { bordered: true, compact: true })
      : para('Пользователей пока нет.'),
  ];

  for (let i = 0; i < slice.length; i += 2) {
    blocks.push(
      btnRow(
        ...slice.slice(i, i + 2).map((u) =>
          btn(`+1000 кр. ${fmtUserLabel(u).slice(0, 12)}`, {
            cb: `adm:gc:${u.telegramId}:1000`,
            style: 'success',
          })
        )
      )
    );
  }
  if (slice.length > 0) {
    blocks.push(
      btnRow(
        ...slice.slice(0, 3).map((u) =>
          btn(`+10⭐ ${fmtUserLabel(u).slice(0, 10)}`, { cb: `adm:gs:${u.telegramId}:10` })
        )
      )
    );
  }
  blocks.push(btnRow(btn('✍️ Ввести любую сумму', { cb: 'adm:grant', style: 'primary' })));

  const nav: RichButton[] = [];
  if (safePage > 0) nav.push(btn('◀', { cb: `adm:users:${safePage - 1}` }));
  nav.push(btn('🔙 Админка', { cb: 'adm:home' }));
  if (safePage < totalPages - 1) nav.push(btn('▶', { cb: `adm:users:${safePage + 1}` }));
  blocks.push(btnRow(...nav));

  return richDoc(blocks);
}

export function buildAdminPromosRich(params: {
  promos: PromoCodeRecord[];
  page?: number;
}): InputRichMessage {
  const sorted = [...params.promos].sort((a, b) => b.createdAt - a.createdAt);
  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, Math.floor(params.page ?? 0)));
  const slice = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const blocks: RichBlock[] = [
    heading(`🎟 Промокоды (${sorted.length})`, 2),
  ];

  if (sorted.length === 0) {
    blocks.push(para('Активных промокодов пока нет. Нажми «Создать» ниже!'));
  } else {
    const rows: RichTableCell[][] = [
      [
        cell('Код', { header: true }),
        cell('Награда', { header: true }),
        cell('Исп.', { header: true, align: 'right' }),
      ],
    ];
    for (const p of slice) {
      rows.push([
        cell(rtCode(p.code)),
        cell(formatPromoReward(p)),
        cell(`${p.usedBy.length}/${p.maxUses ?? '∞'}`, { align: 'right' }),
      ]);
    }
    blocks.push(table(rows, { bordered: true, compact: true }));
    for (let i = 0; i < slice.length; i += 2) {
      blocks.push(
        btnRow(
          ...slice.slice(i, i + 2).map((p) =>
            btn(`🗑 ${p.code}`, { cb: `adm:pdel:${p.id}`, style: 'danger' })
          )
        )
      );
    }
  }

  const nav: RichButton[] = [btn('➕ Создать промо', { cb: 'adm:pnew', style: 'success' })];
  if (safePage > 0) nav.push(btn('◀', { cb: `adm:promos:${safePage - 1}` }));
  if (safePage < totalPages - 1) nav.push(btn('▶', { cb: `adm:promos:${safePage + 1}` }));
  nav.push(btn('🔙 Админка', { cb: 'adm:home' }));
  blocks.push(btnRow(...nav));

  return richDoc(blocks);
}

export function buildAdminResetConfirmRich(): InputRichMessage {
  return richDoc([
    heading('🧨 Подтверждение сброса', 2),
    para(
      'Это полностью удалит всех пользователей, кредиты, карты, промокоды, лоты рынка и статистику 21. Действие необратимо!'
    ),
    btnRow(
      btn('🔥 Да, сбросить всё', { cb: 'adm:reset_confirm', style: 'danger' }),
      btn('Отмена', { cb: 'adm:home', style: 'primary' })
    ),
  ]);
}

export function buildTradesRich(params: {
  user: BotUserRecord;
  allCards: CardDefinition[];
  incoming: TradeOffer[];
  outgoing: TradeOffer[];
  publicAppUrl?: string;
}): InputRichMessage {
  const { user, allCards, incoming, outgoing, publicAppUrl = '' } = params;

  const blocks: RichBlock[] = [
    heading(`🤝 Трейды (${incoming.length} вх. · ${outgoing.length} исх.)`, 2),
    para(
      `💳 Баланс: ${fmtCredits(user.credits)}. Создать новое предложение можно визуально в Mini App или просматривать и подтверждать здесь.`
    ),
  ];

  if (incoming.length === 0 && outgoing.length === 0) {
    blocks.push(para('Активных предложений обмена пока нет.'));
  }

  if (incoming.length > 0) {
    const rows: RichTableCell[][] = [
      [
        cell('#', { header: true, align: 'center' }),
        cell('От кого', { header: true }),
        cell('Тебе дают', { header: true }),
        cell('Просят', { header: true }),
      ],
    ];
    for (const t of incoming.slice(0, 6)) {
      rows.push([
        cell(String(t.shortCode), { align: 'center' }),
        cell(rtBold(t.fromDisplayName)),
        cell(formatTradeSideSummary(t.offer, allCards)),
        cell(formatTradeSideSummary(t.request, allCards)),
      ]);
    }
    blocks.push(heading('📥 Входящие предложения', 3));
    blocks.push(table(rows, { bordered: true, compact: true }));
    for (const t of incoming.slice(0, 4)) {
      blocks.push(
        btnRow(
          btn(`✅ Принять #${t.shortCode}`, { cb: `trd:acc:${t.id}`, style: 'success' }),
          btn(`❌ Отклонить #${t.shortCode}`, { cb: `trd:dec:${t.id}`, style: 'danger' })
        )
      );
    }
  }

  if (outgoing.length > 0) {
    const rows: RichTableCell[][] = [
      [
        cell('#', { header: true, align: 'center' }),
        cell('Кому', { header: true }),
        cell('Предлагаешь', { header: true }),
        cell('Хочешь', { header: true }),
      ],
    ];
    for (const t of outgoing.slice(0, 6)) {
      rows.push([
        cell(String(t.shortCode), { align: 'center' }),
        cell(rtBold(t.toDisplayName)),
        cell(formatTradeSideSummary(t.offer, allCards)),
        cell(formatTradeSideSummary(t.request, allCards)),
      ]);
    }
    blocks.push(heading('📤 Исходящие (ожидают ответа)', 3));
    blocks.push(table(rows, { bordered: true, compact: true }));
    for (const t of outgoing.slice(0, 3)) {
      blocks.push(
        btnRow(btn(`🚫 Отменить #${t.shortCode} (${t.toDisplayName})`, { cb: `trd:can:${t.id}`, style: 'danger' }))
      );
    }
  }

  const navBtns: RichButton[] = [btn('🔄 Обновить', { cb: 'nav:trades' })];
  if (publicAppUrl) {
    navBtns.push(btn('🤝 Предложить трейд (Mini App)', { webAppUrl: publicAppUrl }));
  }
  navBtns.push(btn('🏠 Меню', { cb: 'nav:home' }));
  blocks.push(btnRow(...navBtns));

  return richDoc(blocks);
}

export function buildTradeOfferDmRich(params: {
  trade: TradeOffer;
  allCards: CardDefinition[];
  publicAppUrl?: string;
}): InputRichMessage {
  const { trade, allCards, publicAppUrl = '' } = params;
  const rows: RichTableCell[][] = [
    [cell('От игрока'), cell(rtBold(trade.fromDisplayName), { align: 'right' })],
    [cell('Тебе предлагают'), cell(rtBold(formatTradeSideSummary(trade.offer, allCards)), { align: 'right' })],
    [cell('Взамен просят'), cell(rtBold(formatTradeSideSummary(trade.request, allCards)), { align: 'right' })],
  ];
  if (trade.note) {
    rows.push([cell('Комментарий'), cell(trade.note, { align: 'right' })]);
  }

  const blocks: RichBlock[] = [
    heading(`🤝 Новое предложение трейда #${trade.shortCode}`, 2),
    table(rows, { bordered: true, compact: true }),
    btnRow(
      btn(`✅ Принять #${trade.shortCode}`, { cb: `trd:acc:${trade.id}`, style: 'success' }),
      btn(`❌ Отклонить #${trade.shortCode}`, { cb: `trd:dec:${trade.id}`, style: 'danger' })
    ),
    btnRow(
      btn('🤝 Все трейды', { cb: 'nav:trades' }),
      ...(publicAppUrl ? [btn('🌐 Mini App', { webAppUrl: publicAppUrl })] : [])
    ),
  ];

  return richDoc(blocks);
}

