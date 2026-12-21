import type { CardDefinition } from '../src/types/gacha.ts';
import { RARITY_LABELS } from '../src/logic/gachaEngine.ts';
import {
  CARD_CLASSES,
  CARD_FINISHES,
  MAX_CARD_STARS,
  SUGGESTION_BONUS,
  SUGGESTION_FEE,
  type CardEditField,
  type CardSuggestion,
} from './cardSuggestions.ts';
import {
  btn,
  btnRow,
  cell,
  fmtCredits,
  footer,
  heading,
  para,
  photoBlock,
  richDoc,
  rtBold,
  rtCode,
  starsStr,
  table,
  type InputRichMessage,
  type RichBlock,
  type RichButton,
  type RichTableCell,
} from './telegramRich.ts';

export type SuggestionFieldMenu =
  | 'name'
  | 'stars'
  | 'class'
  | 'col'
  | 'dmg'
  | 'def'
  | 'fin'
  | 'abi'
  | 'nft';

const FIELD_META: Record<CardEditField, { label: string; hint: string; example: string }> = {
  name: {
    label: 'Название',
    hint: 'От 1 до 48 символов в одну строку.',
    example: 'Злой бак',
  },
  stars: {
    label: 'Редкость (звёзды)',
    hint: `Целое число от 1 до ${MAX_CARD_STARS}.`,
    example: '5',
  },
  cardClass: {
    label: 'Класс',
    hint: 'Любой текст от 1 до 32 символов в одну строку.',
    example: 'Танк',
  },
  collection: {
    label: 'Коллекция',
    hint: 'Любой текст от 1 до 48 символов в одну строку.',
    example: 'Сообщество',
  },
  frameFinish: {
    label: 'Рамка',
    hint: 'gold (Золото), olive (Олива) или steel (Сталь).',
    example: 'gold',
  },
  damage: {
    label: 'Урон',
    hint: 'Целое число от 0 до 99.',
    example: '4',
  },
  defense: {
    label: 'Защита',
    hint: 'Целое число от 0 до 99.',
    example: '3',
  },
  ability: {
    label: 'Способность',
    hint: 'До 450 символов. Чтобы убрать способность, отправь «-» или «нет».',
    example: 'С шансом 25% блокирует атаку',
  },
  isNft: {
    label: 'Статус NFT',
    hint: 'Отправь «да» или «нет».',
    example: 'да',
  },
  maxSupply: {
    label: 'Лимит тиража',
    hint: 'Целое число от 1 до 9999. Чтобы снять лимит, отправь «0» или «без лимита».',
    example: '10',
  },
  isHiddenInGacha: {
    label: 'Выпадение в паках',
    hint: 'Отправь «да», чтобы скрыть карту из обычных открытий, или «нет», чтобы оставить в паках.',
    example: 'нет',
  },
};

function chunkButtons(items: RichButton[], perRow: number): RichBlock[] {
  const rows: RichBlock[] = [];
  for (let i = 0; i < items.length; i += perRow) {
    rows.push(btnRow(...items.slice(i, i + perRow)));
  }
  return rows;
}

function buildCardParamsTable(card: CardDefinition): RichBlock {
  const finishLabel = CARD_FINISHES[card.frameFinish ?? 'gold'] ?? 'Золото';
  const rows: RichTableCell[][] = [
    [cell('Параметр', { header: true }), cell('Значение', { header: true, align: 'right' })],
    [cell('🏷 Название'), cell(rtBold(card.name), { align: 'right' })],
    [cell('⭐ Редкость'), cell(`${starsStr(card.stars)} (${card.stars}★ · ${RARITY_LABELS[card.stars]})`, { align: 'right' })],
    [cell('🛡 Класс'), cell(card.cardClass, { align: 'right' })],
    [cell('⚔️ Урон / Защита'), cell(`${card.damage}  ·  ${card.defense}`, { align: 'right' })],
    [cell('📦 Коллекция'), cell(card.collection, { align: 'right' })],
    [cell('🎨 Рамка'), cell(finishLabel, { align: 'right' })],
    [
      cell('✦ NFT / Тираж'),
      cell(
        `${card.isNft ? 'Да' : 'Нет'} · ${typeof card.maxSupply === 'number' ? `/${card.maxSupply}` : 'без лимита'}`,
        { align: 'right' }
      ),
    ],
    [cell('🎴 В паках'), cell(card.isHiddenInGacha ? 'Скрыта' : 'Выпадает', { align: 'right' })],
  ];
  return table(rows, { bordered: true, compact: true });
}

function getCardFieldDisplayValue(card: CardDefinition, field: CardEditField): string {
  switch (field) {
    case 'name':
      return card.name;
    case 'stars':
      return `${card.stars}★ (${RARITY_LABELS[card.stars]})`;
    case 'cardClass':
      return card.cardClass;
    case 'collection':
      return card.collection;
    case 'frameFinish':
      return CARD_FINISHES[card.frameFinish ?? 'gold'] ?? 'Золото';
    case 'damage':
      return String(card.damage);
    case 'defense':
      return String(card.defense);
    case 'ability':
      return card.ability?.trim() || '— (нет)';
    case 'isNft':
      return card.isNft ? 'Да' : 'Нет';
    case 'maxSupply':
      return typeof card.maxSupply === 'number' ? `/${card.maxSupply}` : 'без лимита';
    case 'isHiddenInGacha':
      return card.isHiddenInGacha ? 'Скрыта из паков' : 'Выпадает в паках';
  }
}

export function buildSuggestionStartRich(params: {
  admin?: boolean;
  error?: string;
}): InputRichMessage {
  const { admin = false, error } = params;
  if (error) {
    return richDoc([
      heading('🎨 Предложить карту', 2),
      para(error),
      btnRow(
        btn('💳 Профиль', { cb: 'nav:profile', style: 'primary' }),
        btn('🏠 Меню', { cb: 'nav:home' })
      ),
    ]);
  }

  const rows: RichTableCell[][] = admin
    ? [
        [cell('Параметр', { header: true }), cell('Условие', { header: true, align: 'right' })],
        [cell('💰 Взнос'), cell(rtBold('Бесплатно (админ)'), { align: 'right' })],
        [cell('🖼 Формат'), cell('Обычное фото до 8 МБ', { align: 'right' })],
        [cell('✏️ Название'), cell('В подписи или отдельным сообщением', { align: 'right' })],
      ]
    : [
        [cell('Параметр', { header: true }), cell('Условие', { header: true, align: 'right' })],
        [cell('💳 Взнос'), cell(rtBold(fmtCredits(SUGGESTION_FEE)), { align: 'right' })],
        [cell('🎁 При одобрении'), cell(rtBold(`возврат + ${fmtCredits(SUGGESTION_BONUS)}`), { align: 'right' })],
        [cell('❌ При отказе'), cell('Взнос удерживается', { align: 'right' })],
        [cell('⏱ Лимит'), cell('Без лимита', { align: 'right' })],
      ];

  const blocks: RichBlock[] = [
    heading(admin ? '🎨 Создать карту' : '🎨 Предложить карту', 2),
    para(
      admin
        ? 'Пришли картинку как обычное фото — с названием в подписи или без неё (тогда бот спросит название следующим сообщением). После сохранения можно настроить все параметры карты прямо в очереди.'
        : 'Пришли картинку как обычное фото — с названием в подписи или без неё (тогда бот спросит название следующим сообщением).'
    ),
    table(rows, { bordered: true, compact: true }),
    para(
      admin
        ? 'После создания ты сразу попадёшь в экран настройки и публикации карты.'
        : 'Перед списанием кредитов бот покажет пример того, как карта может выглядеть. Итоговый класс, редкость, характеристики, коллекцию, рамку и способность определят администраторы.'
    ),
  ];

  const navBtns: RichButton[] = [btn('✖️ Отмена', { cb: 'suggest:abort', style: 'danger' })];
  if (admin) {
    navBtns.push(btn('📋 Очередь', { cb: 'adm:sq:0' }));
    navBtns.push(btn('🛡 Админка', { cb: 'adm:home' }));
  } else {
    navBtns.push(btn('🏠 Меню', { cb: 'nav:home' }));
  }
  blocks.push(btnRow(...navBtns));

  return richDoc(blocks);
}

export function buildSuggestionAskNameRich(params: {
  renaming?: boolean;
  currentName?: string;
  error?: string;
} = {}): InputRichMessage {
  const { renaming = false, currentName, error } = params;
  const blocks: RichBlock[] = [
    heading(renaming ? '✏️ Новое название карты' : '🖼 Фото получено!', 2),
    para(
      error
        ? error
        : renaming
        ? 'Отправь новое название карты следующим сообщением (до 48 символов в одну строку).'
        : 'Теперь отправь название карты следующим сообщением (до 48 символов в одну строку).'
    ),
  ];
  if (currentName) {
    blocks.push(
      table(
        [[cell('Текущее название'), cell(rtCode(currentName), { align: 'right' })]],
        { bordered: true, compact: true }
      )
    );
  }
  blocks.push(
    btnRow(
      ...(renaming ? [] : [btn('✖️ Отмена', { cb: 'suggest:abort', style: 'danger' })]),
      btn('🏠 Меню', { cb: 'nav:home' })
    )
  );
  return richDoc(blocks);
}

export function buildSuggestionDraftPreviewRich(params: {
  entry: CardSuggestion;
  photoMedia: string;
}): InputRichMessage {
  const { entry, photoMedia } = params;
  const isAdminDraft = entry.origin === 'admin';
  const id = entry.id;

  const blocks: RichBlock[] = [
    heading(`🎨 Черновик: ${entry.card.name}`, 2),
    photoBlock(photoMedia, `Пример карты «${entry.card.name}»`),
    para(
      isAdminDraft
        ? [
            rtBold('Предварительный вид карты. '),
            'После сохранения откроется меню, где можно настроить класс, редкость, урон, защиту, коллекцию, рамку, способность и NFT-параметры.',
          ]
        : [
            rtBold('⚠️ Это пример того, как карта будет выглядеть. '),
            'Итоговый класс, редкость, урон, защиту, коллекцию, рамку и способность определят администраторы при рассмотрении.',
          ]
    ),
    table(
      [
        [cell('Название'), cell(rtBold(entry.card.name), { align: 'right' })],
        [
          cell('Взнос'),
          cell(isAdminDraft ? 'Без взноса (админ)' : rtBold(fmtCredits(entry.fee)), { align: 'right' }),
        ],
        [
          cell('При одобрении'),
          cell(
            isAdminDraft
              ? 'Появится в каталоге'
              : `возврат ${fmtCredits(entry.fee)} + ${fmtCredits(SUGGESTION_BONUS)}`,
            { align: 'right' }
          ),
        ],
      ],
      { bordered: true, compact: true }
    ),
    btnRow(
      btn(isAdminDraft ? '✅ Сохранить и настроить' : `✅ Отправить · ${fmtCredits(entry.fee)}`, {
        cb: `suggest:send:${id}`,
        style: 'success',
      })
    ),
    btnRow(
      btn('✏️ Изменить название', { cb: `suggest:rename:${id}` }),
      btn('✖️ Отмена', { cb: `suggest:cancel:${id}`, style: 'danger' })
    ),
  ];

  return richDoc(blocks);
}

export function buildSuggestionSubmittedRich(params: {
  entry: CardSuggestion;
  isAdmin?: boolean;
}): InputRichMessage {
  const { entry, isAdmin = false } = params;
  const rows: RichTableCell[][] = [
    [cell('ID заявки'), cell(rtCode(entry.id), { align: 'right' })],
    [cell('Название'), cell(rtBold(entry.card.name), { align: 'right' })],
    [cell('Списан взнос'), cell(fmtCredits(entry.fee), { align: 'right' })],
    [cell('Статус'), cell('⏳ На рассмотрении', { align: 'right' })],
  ];

  const blocks: RichBlock[] = [
    heading('✅ Заявка отправлена!', 2),
    para('Карта передана администраторам. Они проверят её и определят финальные параметры. Результат придёт прямо сюда.'),
    table(rows, { bordered: true, compact: true }),
    btnRow(
      ...(isAdmin ? [btn('🔍 Рассмотреть сейчас', { cb: `adm:sv:${entry.id}`, style: 'primary' })] : []),
      btn('🏠 Меню', { cb: 'nav:home' })
    ),
  ];

  return richDoc(blocks);
}

export function buildSuggestionQueueRich(params: {
  queue: CardSuggestion[];
  page?: number;
  proposerLabels?: Record<string, string>;
}): InputRichMessage {
  const { queue, proposerLabels = {} } = params;
  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(queue.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, Math.floor(params.page ?? 0)));
  const slice = queue.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const blocks: RichBlock[] = [
    heading(
      queue.length > 0
        ? `🎨 Предложения (${queue.length}) · стр. ${safePage + 1}/${totalPages}`
        : '🎨 Предложения карт',
      2
    ),
  ];

  if (queue.length === 0) {
    blocks.push(para('Новых заявок на рассмотрении пока нет.'));
  } else {
    const rows: RichTableCell[][] = [
      [
        cell('#', { header: true, align: 'center' }),
        cell('Карта', { header: true }),
        cell('★', { header: true, align: 'center' }),
        cell('От кого', { header: true, align: 'right' }),
      ],
    ];
    slice.forEach((entry, idx) => {
      const from = entry.origin === 'admin' ? 'админ' : proposerLabels[entry.proposerId] ?? `id:${entry.proposerId}`;
      rows.push([
        cell(String(safePage * pageSize + idx + 1), { align: 'center' }),
        cell(rtBold(entry.card.name)),
        cell(starsStr(entry.card.stars), { align: 'center' }),
        cell(from, { align: 'right' }),
      ]);
    });
    blocks.push(table(rows, { bordered: true, compact: true }));
    blocks.push(
      ...chunkButtons(
        slice.map((entry, idx) =>
          btn(`${safePage * pageSize + idx + 1}. ${entry.card.name.slice(0, 18)}`, {
            cb: `adm:sv:${entry.id}`,
            style: 'primary',
          })
        ),
        2
      )
    );
  }

  const pager: RichButton[] = [];
  if (safePage > 0) pager.push(btn('◀', { cb: `adm:sq:${safePage - 1}` }));
  pager.push(btn('🔙 Админка', { cb: 'adm:home' }));
  if (safePage < totalPages - 1) pager.push(btn('▶', { cb: `adm:sq:${safePage + 1}` }));
  blocks.push(
    btnRow(
      btn('➕ Создать карту', { cb: 'adm:newcard', style: 'success' }),
      btn('🔄 Обновить', { cb: `adm:sq:${safePage}` })
    ),
    btnRow(...pager)
  );

  return richDoc(blocks);
}

export function buildSuggestionReviewRich(params: {
  entry: CardSuggestion;
  photoMedia?: string;
  proposerLabel?: string;
  isSelfReview?: boolean;
}): InputRichMessage {
  const { entry, photoMedia, proposerLabel, isSelfReview = false } = params;
  const id = entry.id;
  const rev = entry.revision ?? 0;
  const card = entry.card;

  const metaParts = [`ID: ${id}`];
  if (entry.origin === 'admin') metaParts.push('черновик админа');
  else if (proposerLabel) metaParts.push(`от ${proposerLabel}`);
  if (entry.fee > 0) metaParts.push(`взнос ${fmtCredits(entry.fee)}`);
  if (isSelfReview) metaParts.push('своя заявка');

  const blocks: RichBlock[] = [heading(`🎨 Заявка: ${card.name}`, 2)];
  if (photoMedia) {
    blocks.push(photoBlock(photoMedia, `${starsStr(card.stars)} ${card.name}`));
  }
  blocks.push(
    para(metaParts.join(' · ')),
    buildCardParamsTable(card),
    para([rtBold('✨ Способность: '), card.ability?.trim() || '—'])
  );

  blocks.push(
    btnRow(
      btn('✏️ Название', { cb: `adm:sm:name:${id}` }),
      btn('⭐ Редкость', { cb: `adm:sm:stars:${id}` }),
      btn('🏷 Класс', { cb: `adm:sm:class:${id}` })
    ),
    btnRow(
      btn('⚔️ Урон', { cb: `adm:sm:dmg:${id}` }),
      btn('🛡 Защита', { cb: `adm:sm:def:${id}` }),
      btn('🎨 Рамка', { cb: `adm:sm:fin:${id}` })
    ),
    btnRow(
      btn('📦 Коллекция', { cb: `adm:sm:col:${id}` }),
      btn('✨ Способность', { cb: `adm:sm:abi:${id}` }),
      btn('✦ NFT/Тираж', { cb: `adm:sm:nft:${id}` })
    ),
    btnRow(
      btn('✅ Принять', { cb: `adm:sa:${id}:${rev}`, style: 'success' }),
      btn('❌ Отклонить', { cb: `adm:sr:${id}:${rev}`, style: 'danger' })
    ),
    btnRow(
      btn('📋 Очередь', { cb: 'adm:sq:0' }),
      btn('🔄 Обновить', { cb: `adm:sv:${id}` }),
      btn('🛡 Админка', { cb: 'adm:home' })
    )
  );

  return richDoc(blocks);
}

export function buildSuggestionFieldMenuRich(params: {
  entry: CardSuggestion;
  menu: SuggestionFieldMenu;
  catalogClasses: string[];
  catalogCollections: string[];
}): InputRichMessage {
  const { entry, menu, catalogClasses, catalogCollections } = params;
  const id = entry.id;
  const card = entry.card;
  const blocks: RichBlock[] = [];

  if (menu === 'stars') {
    blocks.push(
      heading(`⭐ Редкость · ${card.name}`, 2),
      table(
        [[cell('Сейчас'), cell(rtBold(`${starsStr(card.stars)} (${card.stars}★ · ${RARITY_LABELS[card.stars]})`), { align: 'right' })]],
        { bordered: true, compact: true }
      ),
      para('Выбери готовую редкость или введи число вручную.'),
      ...chunkButtons(
        Array.from({ length: MAX_CARD_STARS }, (_, i) => {
          const s = i + 1;
          return btn(card.stars === s ? `✅ ${s}★` : `${s}★`, {
            cb: `adm:sp:${id}:st:${s}`,
            style: card.stars === s ? 'primary' : undefined,
          });
        }),
        4
      ),
      btnRow(btn('✏️ Ввести своё число', { cb: `adm:si:${id}:stars`, style: 'primary' }))
    );
  } else if (menu === 'class') {
    const presets = Object.entries(CARD_CLASSES).map(([key, preset]) =>
      btn(
        card.cardClass.toLowerCase() === preset.cardClass.toLowerCase()
          ? `✅ ${preset.cardClass} (${preset.damage}/${preset.defense})`
          : `${preset.cardClass} (${preset.damage}/${preset.defense})`,
        {
          cb: `adm:sp:${id}:cls:${key}`,
          style: card.cardClass.toLowerCase() === preset.cardClass.toLowerCase() ? 'primary' : undefined,
        }
      )
    );
    const catalogBtns = catalogClasses.map((label, idx) =>
      btn(card.cardClass.toLowerCase() === label.toLowerCase() ? `✅ ${label}` : label, {
        cb: `adm:sp:${id}:cx:${idx}`,
      })
    );
    blocks.push(
      heading(`🏷 Класс · ${card.name}`, 2),
      table(
        [
          [cell('Текущий класс'), cell(rtBold(card.cardClass), { align: 'right' })],
          [cell('Текущие статы'), cell(`⚔️ ${card.damage} · 🛡️ ${card.defense}`, { align: 'right' })],
        ],
        { bordered: true, compact: true }
      ),
      para('Базовые шаблоны меняют класс вместе со стартовыми характеристиками. Кнопки из каталога меняют только название класса.'),
      ...chunkButtons(presets, 2),
      ...(catalogBtns.length > 0
        ? [para(rtBold('📚 Классы из каталога:')), ...chunkButtons(catalogBtns, 2)]
        : []),
      btnRow(btn('✏️ Свой класс', { cb: `adm:si:${id}:cardClass`, style: 'primary' }))
    );
  } else if (menu === 'col') {
    const colBtns = catalogCollections.map((label, idx) =>
      btn(card.collection.toLowerCase() === label.toLowerCase() ? `✅ ${label}` : label, {
        cb: `adm:sp:${id}:col:${idx}`,
        style: card.collection.toLowerCase() === label.toLowerCase() ? 'primary' : undefined,
      })
    );
    blocks.push(
      heading(`📦 Коллекция · ${card.name}`, 2),
      table(
        [[cell('Текущая коллекция'), cell(rtBold(card.collection), { align: 'right' })]],
        { bordered: true, compact: true }
      ),
      para('Выбери готовую коллекцию из каталога или задай свою.'),
      ...chunkButtons(colBtns, 2),
      btnRow(btn('✏️ Своя коллекция', { cb: `adm:si:${id}:collection`, style: 'primary' }))
    );
  } else if (menu === 'fin') {
    const finBtns = Object.entries(CARD_FINISHES).map(([key, label]) =>
      btn((card.frameFinish ?? 'gold') === key ? `✅ ${label}` : label, {
        cb: `adm:sp:${id}:fn:${key}`,
        style: (card.frameFinish ?? 'gold') === key ? 'primary' : undefined,
      })
    );
    blocks.push(
      heading(`🎨 Рамка · ${card.name}`, 2),
      table(
        [[cell('Текущая рамка'), cell(rtBold(CARD_FINISHES[card.frameFinish ?? 'gold'] ?? 'Золото'), { align: 'right' })]],
        { bordered: true, compact: true }
      ),
      btnRow(...finBtns)
    );
  } else if (menu === 'dmg' || menu === 'def') {
    const isDmg = menu === 'dmg';
    const current = isDmg ? card.damage : card.defense;
    const key = isDmg ? 'dg' : 'df';
    const field: CardEditField = isDmg ? 'damage' : 'defense';
    const values = [0, 1, 2, 3, 4, 5, 6, 8, 10];
    blocks.push(
      heading(`${isDmg ? '⚔️ Урон' : '🛡 Защита'} · ${card.name}`, 2),
      table(
        [[cell('Текущее значение'), cell(rtBold(String(current)), { align: 'right' })]],
        { bordered: true, compact: true }
      ),
      para('Выбери значение кнопкой или задай любое число от 0 до 99.'),
      ...chunkButtons(
        values.map((v) =>
          btn(current === v ? `✅ ${v}` : String(v), {
            cb: `adm:sp:${id}:${key}:${v}`,
            style: current === v ? 'primary' : undefined,
          })
        ),
        5
      ),
      btnRow(btn('✏️ Своё значение (0–99)', { cb: `adm:si:${id}:${field}`, style: 'primary' }))
    );
  } else if (menu === 'abi') {
    blocks.push(
      heading(`✨ Способность · ${card.name}`, 2),
      para([rtBold('Сейчас: '), card.ability?.trim() || '— (без способности)']),
      btnRow(
        btn('✏️ Задать свою способность', { cb: `adm:si:${id}:ability`, style: 'primary' }),
        btn('🗑 Убрать', { cb: `adm:sp:${id}:ab:clear`, style: 'danger' })
      )
    );
  } else if (menu === 'nft') {
    const supplies = [
      { label: 'Без лимита', val: '0' },
      { label: '/2', val: '2' },
      { label: '/3', val: '3' },
      { label: '/5', val: '5' },
      { label: '/10', val: '10' },
      { label: '/25', val: '25' },
    ];
    blocks.push(
      heading(`✦ NFT и тираж · ${card.name}`, 2),
      table(
        [
          [cell('✦ NFT'), cell(rtBold(card.isNft ? 'Да' : 'Нет'), { align: 'right' })],
          [cell('💎 Тираж'), cell(typeof card.maxSupply === 'number' ? `/${card.maxSupply}` : 'без лимита', { align: 'right' })],
          [cell('🎴 В паках'), cell(card.isHiddenInGacha ? 'Скрыта' : 'Выпадает', { align: 'right' })],
        ],
        { bordered: true, compact: true }
      ),
      btnRow(
        btn(card.isNft ? '✦ NFT: ВКЛ' : '✦ NFT: ВЫКЛ', {
          cb: `adm:sp:${id}:nf:${card.isNft ? '0' : '1'}`,
          style: card.isNft ? 'success' : undefined,
        }),
        btn(card.isHiddenInGacha ? '🎴 В паках: СКРЫТА' : '🎴 В паках: ДА', {
          cb: `adm:sp:${id}:hd:${card.isHiddenInGacha ? '0' : '1'}`,
          style: card.isHiddenInGacha ? 'danger' : 'success',
        })
      ),
      ...chunkButtons(
        supplies.map((s) => {
          const active = (s.val === '0' && typeof card.maxSupply !== 'number') || String(card.maxSupply ?? '') === s.val;
          return btn(active ? `✅ ${s.label}` : s.label, {
            cb: `adm:sp:${id}:sp:${s.val}`,
            style: active ? 'primary' : undefined,
          });
        }),
        3
      ),
      btnRow(btn('✏️ Свой тираж (1–9999)', { cb: `adm:si:${id}:maxSupply`, style: 'primary' }))
    );
  } else {
    blocks.push(
      heading(`✏️ Название · ${card.name}`, 2),
      table(
        [[cell('Текущее название'), cell(rtCode(card.name), { align: 'right' })]],
        { bordered: true, compact: true }
      ),
      btnRow(btn('✏️ Ввести новое название', { cb: `adm:si:${id}:name`, style: 'primary' }))
    );
  }

  blocks.push(
    btnRow(
      btn('🔙 К карточке', { cb: `adm:sv:${id}` }),
      btn('📋 Очередь', { cb: 'adm:sq:0' })
    )
  );

  return richDoc(blocks);
}

export function buildSuggestionCustomPromptRich(params: {
  entry: CardSuggestion;
  field: CardEditField;
  error?: string;
}): InputRichMessage {
  const { entry, field, error } = params;
  const meta = FIELD_META[field];
  const current = getCardFieldDisplayValue(entry.card, field);

  const blocks: RichBlock[] = [
    heading(`✏️ ${meta.label} · ${entry.card.name}`, 2),
    para(error ? error : `Отправь новое значение следующим сообщением. ${meta.hint}`),
    table(
      [
        [cell('Параметр'), cell(rtBold(meta.label), { align: 'right' })],
        [cell('Текущее значение'), cell(rtCode(current), { align: 'right' })],
        [cell('Пример'), cell(rtCode(meta.example), { align: 'right' })],
      ],
      { bordered: true, compact: true }
    ),
    footer('Для отмены нажми кнопку ниже или напиши «отмена».'),
    btnRow(
      btn('🔙 К карточке', { cb: `adm:sxin:${entry.id}` }),
      btn('📋 Очередь', { cb: 'adm:sq:0' })
    ),
  ];

  return richDoc(blocks);
}

export function buildSuggestionRejectConfirmRich(params: {
  entry: CardSuggestion;
  rev: string;
}): InputRichMessage {
  const { entry, rev } = params;
  return richDoc([
    heading('❌ Подтвердить отказ?', 2),
    para(`Заявка «${entry.card.name}» будет отклонена.`),
    table(
      [
        [cell('ID заявки'), cell(rtCode(entry.id), { align: 'right' })],
        [cell('Название'), cell(rtBold(entry.card.name), { align: 'right' })],
        [cell('Взнос'), cell(entry.fee > 0 ? `${fmtCredits(entry.fee)} (удержится)` : 'без взноса', { align: 'right' })],
      ],
      { bordered: true, compact: true }
    ),
    btnRow(
      btn('❌ Да, отклонить', { cb: `adm:sx:${entry.id}:${rev}`, style: 'danger' }),
      btn('🔙 Вернуться', { cb: `adm:sv:${entry.id}`, style: 'primary' })
    ),
  ]);
}

export function buildSuggestionDecisionRich(params: {
  entry: CardSuggestion;
  approved: boolean;
  isSelfReview?: boolean;
}): InputRichMessage {
  const { entry, approved, isSelfReview = false } = params;
  const rows: RichTableCell[][] = [
    [cell('ID заявки'), cell(rtCode(entry.id), { align: 'right' })],
    [cell('Карта'), cell(rtBold(`${entry.card.name} ${starsStr(entry.card.stars)}`), { align: 'right' })],
    [cell('Статус'), cell(approved ? '✅ Добавлена в каталог' : '❌ Отклонена', { align: 'right' })],
  ];
  if (entry.origin !== 'admin') {
    rows.push([
      cell('Экономика автора'),
      cell(
        approved
          ? `возврат ${fmtCredits(entry.fee)} + ${fmtCredits(SUGGESTION_BONUS)}`
          : `удержано ${fmtCredits(entry.fee)}`,
        { align: 'right' }
      ),
    ]);
  }
  if (isSelfReview) {
    rows.push([cell('Проверка'), cell('Рассмотрена автором-админом', { align: 'right' })]);
  }
  return richDoc([
    heading(approved ? '✅ Карта одобрена!' : '❌ Заявка отклонена', 2),
    table(rows, { bordered: true, compact: true }),
    btnRow(
      btn('📋 Очередь', { cb: 'adm:sq:0', style: 'primary' }),
      btn('🛡 Админка', { cb: 'adm:home' }),
      btn('🏠 Меню', { cb: 'nav:home' })
    ),
  ]);
}

export function buildSuggestionAuthorNoticeRich(params: {
  entry: CardSuggestion;
  approved: boolean;
  photoMedia?: string;
}): InputRichMessage {
  const { entry, approved, photoMedia } = params;
  const blocks: RichBlock[] = [
    heading(approved ? '🎉 Твою карту одобрили!' : '❌ Заявка отклонена', 2),
  ];
  if (approved && photoMedia) {
    blocks.push(photoBlock(photoMedia, `${starsStr(entry.card.stars)} ${entry.card.name}`));
  }
  blocks.push(
    para(
      approved
        ? `Карта «${entry.card.name}» добавлена в каталог с параметрами, которые утвердили администраторы!`
        : `Предложение «${entry.card.name}» отклонено администраторами.`
    ),
    table(
      approved
        ? [
            [cell('Карта'), cell(rtBold(`${entry.card.name} ${starsStr(entry.card.stars)}`), { align: 'right' })],
            [cell('Класс / Коллекция'), cell(`${entry.card.cardClass} · ${entry.card.collection}`, { align: 'right' })],
            [cell('Урон / Защита'), cell(`⚔️ ${entry.card.damage} · 🛡️ ${entry.card.defense}`, { align: 'right' })],
            [cell('Возврат взноса'), cell(fmtCredits(entry.fee), { align: 'right' })],
            [cell('Бонус'), cell(rtBold(`+${fmtCredits(SUGGESTION_BONUS)}`), { align: 'right' })],
          ]
        : [
            [cell('ID заявки'), cell(rtCode(entry.id), { align: 'right' })],
            [cell('Взнос'), cell(`удержано ${fmtCredits(entry.fee)}`, { align: 'right' })],
          ],
      { bordered: true, compact: true }
    ),
    btnRow(
      ...(approved ? [btn('🔍 Открыть карту', { cb: `inspect:${entry.card.id}`, style: 'primary' })] : []),
      btn('🏠 Меню', { cb: 'nav:home' })
    )
  );
  return richDoc(blocks);
}
