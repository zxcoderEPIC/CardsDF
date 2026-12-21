import test from 'node:test';
import assert from 'node:assert/strict';
import { STARTER_CARDS } from '../catalog/starterCards';
import {
  PULL_COST_FIVE,
  PULL_COST_SINGLE,
  PULL_COST_TWENTYFIVE,
  PITY_THRESHOLD,
  applyCardDropOverrides,
  calculateDismantleCredits,
  calculateTotalIncomePerSecond,
  filterPoolByCollection,
  getCardIncomePerSecond,
  getCardEffectiveWeight,
  performGachaPull,
  validateNewCardInput,
} from './gachaEngine';
import type { CardDefinition } from '../types/gacha';

test('performGachaPull deducts credits and marks first copy as new', () => {
  const result = performGachaPull({
    pool: STARTER_CARDS,
    count: 1,
    currentCredits: 500,
    ownedCounts: {},
    pityCounter: 0,
    rng: () => 0.1,
  });

  assert.equal(result.spentCredits, PULL_COST_SINGLE);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].isNew, true);
  assert.equal(result.items[0].duplicateRefund, 0);
});

test('performGachaPull grants duplicate refund on repeated pull in same x5 batch', () => {
  const result = performGachaPull({
    pool: [STARTER_CARDS[0]],
    count: 5,
    currentCredits: 600,
    ownedCounts: {},
    pityCounter: 0,
    rng: () => 0.2,
  });

  assert.equal(result.spentCredits, PULL_COST_FIVE);
  assert.equal(result.items[0].isNew, true);
  assert.equal(result.items[1].isNew, false);
  assert.equal(result.refundedCredits, 4 * 15);
});

test('pity threshold guarantees highest rarity tier in pool', () => {
  const customPool: CardDefinition[] = [
    ...STARTER_CARDS,
    {
      id: 'epic-drone',
      name: 'Эпик Дрон',
      stars: 4,
      damage: 8,
      defense: 4,
      cardClass: 'тактические',
      collection: 'стандарт',
      imageUrl: '/test.jpg',
      frameMode: 'tactical-frame',
      createdAt: 1,
    },
  ];

  const result = performGachaPull({
    pool: customPool,
    count: 1,
    currentCredits: 500,
    ownedCounts: {},
    pityCounter: PITY_THRESHOLD - 1,
    rng: () => 0.0,
  });

  assert.ok(result.items[0].card.stars >= 3);
  assert.equal(result.newPityCounter, 0);
});

test('filterPoolByCollection returns matching collection cards', () => {
  const femboyCards = filterPoolByCollection(STARTER_CARDS, 'фембой стиль');
  assert.equal(femboyCards.length, 2);
  assert.ok(femboyCards.every((c) => c.collection === 'фембой стиль'));
});

test('calculateDismantleCredits keeps 1 copy and refunds extras', () => {
  assert.equal(calculateDismantleCredits(STARTER_CARDS[1], 1), 0);
  assert.equal(calculateDismantleCredits(STARTER_CARDS[1], 4), 3 * 2 * 25);
});

test('validateNewCardInput catches missing name and out-of-bounds damage', () => {
  const bad = validateNewCardInput({
    name: '   ',
    damage: 120,
    defense: -1,
    stars: 3,
    cardClass: '',
    collection: 'стандарт',
    imageUrl: '',
    frameMode: 'raw-card',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 4);

  const ok = validateNewCardInput({
    name: 'БПЛА Тест',
    damage: 5,
    defense: 3,
    stars: 3,
    cardClass: 'редкие',
    collection: 'стандарт',
    imageUrl: 'data:image/jpeg;base64,abc',
    frameMode: 'tactical-frame',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.errors.length, 0);
});

test('getCardIncomePerSecond and calculateTotalIncomePerSecond compute balanced unique card farming', () => {
  assert.equal(PULL_COST_SINGLE, 150);
  assert.equal(PULL_COST_FIVE, 600);
  assert.equal(getCardIncomePerSecond(STARTER_CARDS[0]), 0.0855);
  assert.equal(getCardIncomePerSecond(STARTER_CARDS[1]), 0.171);

  const epicNft = STARTER_CARDS.find((c) => c.id === 'starter-epic-nft')!;
  assert.equal(getCardIncomePerSecond(epicNft), 1.14);

  // Duplicates do not stack passive income exponentially
  const total = calculateTotalIncomePerSecond(STARTER_CARDS, {
    [STARTER_CARDS[0].id]: 2, // 0.0855
    [STARTER_CARDS[1].id]: 3, // 0.171
  });
  assert.equal(total, 0.2565);
});

test('STARTER_CARDS includes all 55 verified cards with correct IDs and properties', () => {
  assert.equal(STARTER_CARDS.length, 55);
  const ids = STARTER_CARDS.map((c) => c.id);
  assert.ok(ids.includes('starter-epic'));
  assert.ok(ids.includes('starter-epik-ss'));
  assert.ok(ids.includes('starter-pig-napoleon'));
  assert.ok(ids.includes('starter-glavkoverh-bak'));
  assert.ok(ids.includes('starter-nogi-masimy'));
  assert.ok(ids.includes('starter-zhukshtein'));
  assert.ok(ids.includes('starter-maksim'));
  assert.ok(ids.includes('starter-ncat'));
  assert.ok(ids.includes('starter-clalm-1star'));
  assert.ok(ids.includes('starter-shishka-tiran'));
  assert.ok(ids.includes('starter-zloy-bak'));
  assert.ok(ids.includes('starter-a-komu-shchas-legko'));
  assert.ok(ids.includes('starter-luv'));
  assert.ok(ids.includes('starter-sistemnyy-blok'));
  assert.ok(ids.includes('starter-tun-tun-sahury'));
  assert.ok(!ids.includes('starter-new-1'));

  const svyatoy = STARTER_CARDS.find((c) => c.id === 'starter-svyatoy-chelovek');
  assert.ok(svyatoy);
  assert.equal(svyatoy.imageUrl, '/assets/aistudio/IMG_20261218_220106_431_e2a5e3de.jpg');
  assert.equal(svyatoy.stars, 2);
  assert.equal(svyatoy.damage, 2);
  assert.equal(svyatoy.defense, 3);
  assert.equal(svyatoy.collection, 'ФСБ');

  const epicNormal = STARTER_CARDS.find((c) => c.id === 'starter-epic');
  assert.ok(epicNormal);
  assert.equal(epicNormal.name, 'Epic');
  assert.equal(epicNormal.stars, 3);
  assert.equal(epicNormal.damage, 2);
  assert.equal(epicNormal.defense, 3);
  assert.ok(!epicNormal.isHiddenInGacha);

  const epikShopOnly = STARTER_CARDS.find((c) => c.id === 'starter-epik-ss');
  assert.ok(epikShopOnly);
  assert.equal(epikShopOnly.name, 'Епик');
  assert.equal(epikShopOnly.stars, 5);
  assert.equal(epikShopOnly.damage, 3);
  assert.equal(epikShopOnly.defense, 5);
  assert.equal(epikShopOnly.cardClass, 'SS+');
  assert.equal(epikShopOnly.collection, 'Epic');
  assert.equal(epikShopOnly.ability, 'снижает броню на 1');
  assert.equal(epikShopOnly.isHiddenInGacha, true);

  const masima = STARTER_CARDS.find((c) => c.id === 'starter-nogi-masimy');
  assert.ok(masima);
  assert.equal(masima.name, 'Ноги масимы');
  assert.equal(masima.stars, 2);
  assert.equal(masima.damage, 2);
  assert.equal(masima.defense, 2);
  assert.equal(masima.collection, 'ноги');

  const zhukshtein = STARTER_CARDS.find((c) => c.id === 'starter-zhukshtein');
  assert.ok(zhukshtein);
  assert.equal(zhukshtein.name, 'Жукштейн');
  assert.equal(zhukshtein.stars, 2);
  assert.equal(zhukshtein.damage, 2);
  assert.equal(zhukshtein.defense, 1);
  assert.equal(zhukshtein.collection, 'жук');

  const pigCard = STARTER_CARDS.find((c) => c.id === 'starter-pig-napoleon');
  assert.ok(pigCard);
  assert.equal(pigCard.name, 'Наполесвин');
  assert.equal(pigCard.stars, 4);
  assert.equal(pigCard.damage, 4);
  assert.equal(pigCard.defense, 4);
  assert.equal(pigCard.collection, 'Свин');

  const maksimCard = STARTER_CARDS.find((c) => c.id === 'starter-maksim');
  assert.ok(maksimCard);
  assert.equal(maksimCard.name, 'Максим');
  assert.equal(maksimCard.stars, 2);
  assert.equal(maksimCard.damage, 2);
  assert.equal(maksimCard.defense, 2);
  assert.equal(maksimCard.cardClass, 'обычный');
  assert.equal(maksimCard.collection, 'Максим');

  const ncatCard = STARTER_CARDS.find((c) => c.id === 'starter-ncat');
  assert.ok(ncatCard);
  assert.equal(ncatCard.name, 'Ncat');
  assert.equal(ncatCard.stars, 3);
  assert.equal(ncatCard.damage, 1);
  assert.equal(ncatCard.defense, 3);
  assert.equal(ncatCard.cardClass, 'обычный');
  assert.equal(ncatCard.collection, 'ncat');

  const clalmOneStar = STARTER_CARDS.find((c) => c.id === 'starter-clalm-1star');
  assert.ok(clalmOneStar);
  assert.equal(clalmOneStar.name, 'Clalm');
  assert.equal(clalmOneStar.stars, 1);
  assert.equal(clalmOneStar.damage, 1);
  assert.equal(clalmOneStar.defense, 2);
  assert.equal(clalmOneStar.cardClass, 'обычный');
  assert.equal(clalmOneStar.collection, 'Clalm');

  const shishkaTiran = STARTER_CARDS.find((c) => c.id === 'starter-shishka-tiran');
  assert.ok(shishkaTiran);
  assert.equal(shishkaTiran.name, 'Шишка Тиран');
  assert.equal(shishkaTiran.stars, 4);
  assert.equal(shishkaTiran.damage, 4);
  assert.equal(shishkaTiran.defense, 4);
  assert.equal(shishkaTiran.cardClass, 'нихуевый');
  assert.equal(shishkaTiran.collection, 'шишка');
  assert.equal(shishkaTiran.imageUrl, '/assets/aistudio/IMG_20261218_220106_734_ece89b72.jpg');
  assert.equal(
    shishkaTiran.ability,
    'После смерти наносит всем картам противника 2 урона.'
  );

  const zloyBak = STARTER_CARDS.find((c) => c.id === 'starter-zloy-bak');
  assert.ok(zloyBak);
  assert.equal(zloyBak.name, 'Злой бак');
  assert.equal(zloyBak.stars, 5);
  assert.equal(zloyBak.damage, 4);
  assert.equal(zloyBak.defense, 4);
  assert.equal(zloyBak.cardClass, 'легендарный');
  assert.equal(zloyBak.collection, 'бак');
  assert.equal(zloyBak.ability, 'Мутит рандомного персонажа противника на 2 хода');
  assert.equal(zloyBak.imageUrl, '/assets/aistudio/IMG_20261219_233636_492_fcbec998.jpg');

  const legko = STARTER_CARDS.find((c) => c.id === 'starter-a-komu-shchas-legko');
  assert.ok(legko);
  assert.equal(legko.name, 'а кому щас легко');
  assert.equal(legko.stars, 2);
  assert.equal(legko.damage, 0);
  assert.equal(legko.defense, 3);
  assert.equal(legko.cardClass, 'редкий');
  assert.equal(legko.collection, 'мемы');

  const luv = STARTER_CARDS.find((c) => c.id === 'starter-luv');
  assert.ok(luv);
  assert.equal(luv.name, 'luv');
  assert.equal(luv.stars, 4);
  assert.equal(luv.damage, 3);
  assert.equal(luv.defense, 3);
  assert.equal(luv.cardClass, 'обычный');
  assert.equal(luv.collection, 'luv');
  assert.equal(luv.ability, 'запрещает ходить одной карте на 1 раунд');

  const sysBlock = STARTER_CARDS.find((c) => c.id === 'starter-sistemnyy-blok');
  assert.ok(sysBlock);
  assert.equal(sysBlock.name, 'Системный блок');
  assert.equal(sysBlock.stars, 1);
  assert.equal(sysBlock.damage, 1);
  assert.equal(sysBlock.defense, 2);
  assert.equal(sysBlock.cardClass, 'редкий');
  assert.equal(sysBlock.collection, 'Clalm');
  assert.equal(
    sysBlock.ability,
    'Укол от атаки: Когда вас атакуют, вы наносите в ответ 1 урона атакующему.'
  );

  const sahury = STARTER_CARDS.find((c) => c.id === 'starter-tun-tun-sahury');
  assert.ok(sahury);
  assert.equal(sahury.name, 'Тун Тун Сахуры');
  assert.equal(sahury.stars, 1);
  assert.equal(sahury.damage, 2);
  assert.equal(sahury.defense, 1);
  assert.equal(sahury.cardClass, 'обычный');
  assert.equal(sahury.collection, 'Clalm');

  const goldLegs = STARTER_CARDS.find((c) => c.id === 'starter-zolotye-nogi-o5');
  assert.ok(goldLegs);
  assert.equal(goldLegs.name, 'золотые ноги о5');
  assert.equal(goldLegs.stars, 5);
  assert.equal(goldLegs.damage, 4);
  assert.equal(goldLegs.defense, 1);
  assert.equal(goldLegs.cardClass, 'лимитка');
  assert.equal(goldLegs.collection, 'лимитная');
  assert.equal(goldLegs.maxSupply, 10);
  assert.equal(goldLegs.dropWeightOverride, 0.01);

  const svin = STARTER_CARDS.find((c) => c.id === 'starter-svin');
  assert.ok(svin);
  assert.equal(svin.name, 'Свин');
  assert.equal(svin.stars, 2);
  assert.equal(svin.damage, 1);
  assert.equal(svin.defense, 2);
  assert.equal(svin.cardClass, 'Обычная');
  assert.equal(svin.collection, 'Свин');
  assert.equal(svin.ability, '10% шанс на двойную атаку.');

  const svinomashina = STARTER_CARDS.find((c) => c.id === 'starter-svinomashina');
  assert.ok(svinomashina);
  assert.equal(svinomashina.name, 'Свиномашина');
  assert.equal(svinomashina.stars, 3);
  assert.equal(svinomashina.damage, 2);
  assert.equal(svinomashina.defense, 3);
  assert.equal(svinomashina.cardClass, 'Редкая');
  assert.equal(svinomashina.collection, 'Свин');

  const kotMaffin = STARTER_CARDS.find((c) => c.id === 'starter-kot-maffin');
  assert.ok(kotMaffin);
  assert.equal(kotMaffin.name, 'Кот-Маффин');
  assert.equal(kotMaffin.stars, 3);
  assert.equal(kotMaffin.damage, 2);
  assert.equal(kotMaffin.defense, 1);
  assert.equal(kotMaffin.cardClass, 'Редкая');
  assert.equal(kotMaffin.collection, 'Маффинов');

  const simpson = STARTER_CARDS.find((c) => c.id === 'starter-simpson');
  assert.ok(simpson);
  assert.equal(simpson.name, 'Симпсон');
  assert.equal(simpson.stars, 2);
  assert.equal(simpson.damage, 2);
  assert.equal(simpson.defense, 1);
  assert.equal(simpson.cardClass, 'Обычная');
  assert.equal(simpson.collection, 'Маффинов');
  assert.equal(simpson.ability, 'Игнорирует взрыв моджахеда');
  assert.equal(simpson.imageUrl, '/assets/aistudio/IMG_20261219_001629_207_55085ec2.jpg');

  const modzhahed = STARTER_CARDS.find((c) => c.id === 'starter-modzhahed');
  assert.ok(modzhahed);
  assert.equal(modzhahed.name, 'Моджахед');
  assert.equal(modzhahed.stars, 3);
  assert.equal(modzhahed.damage, 3);
  assert.equal(modzhahed.defense, 1);
  assert.equal(modzhahed.cardClass, 'Редкая');
  assert.equal(modzhahed.collection, 'Маффинов');
  assert.equal(modzhahed.imageUrl, '/assets/aistudio/IMG_20261219_001632_009_59d1ae96.jpg');
  assert.match(modzhahed.ability ?? '', /55%/);

  const gomir = STARTER_CARDS.find((c) => c.id === 'starter-gomir-simpotm');
  assert.ok(gomir);
  assert.equal(gomir.name, 'Гомир симпотм');
  assert.equal(gomir.stars, 3);
  assert.equal(gomir.damage, 3);
  assert.equal(gomir.defense, 1);
  assert.equal(gomir.cardClass, 'эпик');
  assert.equal(gomir.collection, 'Clalm');
  assert.equal(gomir.imageUrl, '/assets/aistudio/IMG_20261219_001626_162_1749e70c.jpg');
  assert.equal(gomir.ability, 'Убивает своей красивой (1-5% шанс убийства)');

  const aleksandr = STARTER_CARDS.find((c) => c.id === 'starter-aleksandr');
  assert.ok(aleksandr);
  assert.equal(aleksandr.name, 'Александр');
  assert.equal(aleksandr.stars, 3);
  assert.equal(aleksandr.damage, 2);
  assert.equal(aleksandr.defense, 3);
  assert.equal(aleksandr.cardClass, 'Поддержка');
  assert.equal(aleksandr.collection, 'Александр');
  assert.equal(aleksandr.imageUrl, '/assets/aistudio/IMG_20261219_115841_800_8321150c.jpg');
  assert.match(aleksandr.ability ?? '', /Ангел хранитель/);

  const kosmoSvin = STARTER_CARDS.find((c) => c.id === 'starter-kristalnyy-kosmo-svin');
  assert.ok(kosmoSvin);
  assert.equal(kosmoSvin.stars, 5);
  assert.equal(kosmoSvin.damage, 5);
  assert.equal(kosmoSvin.defense, 5);
  assert.equal(kosmoSvin.maxSupply, 10);
  assert.equal(kosmoSvin.imageUrl, '/assets/aistudio/IMG_20261219_205416_824_fdb04706.jpg');

  const reklama = STARTER_CARDS.find((c) => c.id === 'starter-reklama');
  assert.ok(reklama);
  assert.equal(reklama.stars, 1);
  assert.equal(reklama.damage, 0);
  assert.equal(reklama.defense, 1);
  assert.equal(reklama.collection, 'реклама');

  const pamladshe = STARTER_CARDS.find((c) => c.id === 'starter-eto-ti-no-pamladshe');
  assert.ok(pamladshe);
  assert.equal(pamladshe.stars, 3);
  assert.equal(pamladshe.damage, 1);
  assert.equal(pamladshe.defense, 1);
  assert.equal(pamladshe.collection, 'жук');

  const etaTi = STARTER_CARDS.find((c) => c.id === 'starter-eta-ti-no-pizdec');
  assert.ok(etaTi);
  assert.equal(etaTi.stars, 5);
  assert.equal(etaTi.damage, 2);
  assert.equal(etaTi.defense, 5);
  assert.equal(etaTi.collection, 'жук');
  assert.equal(etaTi.isHiddenInGacha, true);

  const matriks = STARTER_CARDS.find((c) => c.id === 'starter-matriks');
  assert.ok(matriks);
  assert.equal(matriks.stars, 3);
  assert.equal(matriks.damage, 1);
  assert.equal(matriks.defense, 2);
  assert.equal(matriks.collection, 'реклама');

  const teleCrystal = STARTER_CARDS.find((c) => c.id === 'starter-telecrystal');
  assert.ok(teleCrystal);
  assert.equal(teleCrystal.name, 'TeleCrystal');
  assert.equal(teleCrystal.stars, 5);
  assert.equal(teleCrystal.damage, 4);
  assert.equal(teleCrystal.defense, 4);
  assert.equal(teleCrystal.cardClass, 'обычный');
  assert.equal(teleCrystal.collection, 'TeleCrystal');
  assert.equal(teleCrystal.ability, 'понижает атаку врагов на 1');
  assert.equal(teleCrystal.isHiddenInGacha, true);

  const japanZee = STARTER_CARDS.find((c) => c.id === 'starter-japan-zee');
  assert.ok(japanZee);
  assert.equal(japanZee.name, 'Japan_zee');
  assert.equal(japanZee.stars, 4);
  assert.equal(japanZee.damage, 3);
  assert.equal(japanZee.defense, 1);
  assert.equal(japanZee.cardClass, 'обычный');
  assert.equal(japanZee.collection, 'Japan_zee');
  assert.equal(japanZee.ability, 'повышает атаку всех карт на 1');
  assert.ok(!japanZee.isHiddenInGacha);

  const kavkazec = STARTER_CARDS.find((c) => c.id === 'starter-kavkazec-absolut');
  assert.ok(kavkazec);
  assert.equal(kavkazec.name, 'Кавказец Absolut');
  assert.equal(kavkazec.stars, 2);
  assert.equal(kavkazec.damage, 1);
  assert.equal(kavkazec.defense, 2);
  assert.equal(kavkazec.cardClass, 'Обычный');
  assert.equal(kavkazec.collection, 'Absolut');

  const absolutTen = STARTER_CARDS.find((c) => c.id === 'starter-absolut-ten');
  assert.ok(absolutTen);
  assert.equal(absolutTen.name, 'Absolut Тень.');
  assert.equal(absolutTen.stars, 3);
  assert.equal(absolutTen.damage, 2);
  assert.equal(absolutTen.defense, 4);
  assert.equal(absolutTen.cardClass, 'Защита');
  assert.equal(absolutTen.collection, 'Absolut');

  const gavrek = STARTER_CARDS.find((c) => c.id === 'starter-gavrek');
  assert.ok(gavrek);
  assert.equal(gavrek.name, 'Gavrek');
  assert.equal(gavrek.stars, 4);
  assert.equal(gavrek.damage, 2);
  assert.equal(gavrek.defense, 3);
  assert.equal(gavrek.cardClass, 'Элитный');
  assert.equal(gavrek.collection, 'Gavrek');

  const sladkiy = STARTER_CARDS.find((c) => c.id === 'starter-sladkiy-absolut');
  assert.ok(sladkiy);
  assert.equal(sladkiy.name, 'Сладкий Absolut');
  assert.equal(sladkiy.stars, 1);
  assert.equal(sladkiy.damage, 0);
  assert.equal(sladkiy.defense, 2);
  assert.equal(sladkiy.cardClass, 'Обычный');
  assert.equal(sladkiy.collection, 'Absolut');

  const sepGavrek = STARTER_CARDS.find((c) => c.id === 'starter-separatist-gavrek');
  assert.ok(sepGavrek);
  assert.equal(sepGavrek.stars, 5);
  assert.equal(sepGavrek.damage, 3);
  assert.equal(sepGavrek.defense, 3);
  assert.equal(sepGavrek.cardClass, 'Легендарный');
  assert.equal(sepGavrek.collection, 'Gavrek');

  const bessmertnyy = STARTER_CARDS.find((c) => c.id === 'starter-bessmertnyy-chelovek');
  assert.ok(bessmertnyy);
  assert.equal(bessmertnyy.stars, 3);
  assert.equal(bessmertnyy.damage, 1);
  assert.equal(bessmertnyy.defense, 3);
  assert.equal(bessmertnyy.collection, 'Бессмертный');

  const bogAbsolut = STARTER_CARDS.find((c) => c.id === 'starter-bog-absolut');
  assert.ok(bogAbsolut);
  assert.equal(bogAbsolut.name, 'Бог Absolut');
  assert.equal(bogAbsolut.stars, 5);
  assert.equal(bogAbsolut.damage, 4);
  assert.equal(bogAbsolut.defense, 3);
  assert.equal(bogAbsolut.cardClass, 'Божественный');
  assert.equal(bogAbsolut.collection, 'Absolut');
  assert.equal(bogAbsolut.maxSupply, 3);
  assert.equal(bogAbsolut.dropWeightOverride, 0.01);

  const tapochki = STARTER_CARDS.find((c) => c.id === 'starter-tapochki-vasap');
  assert.ok(tapochki);
  assert.equal(tapochki.stars, 2);
  assert.equal(tapochki.damage, 2);
  assert.equal(tapochki.defense, 1);
  assert.equal(tapochki.cardClass, 'Васап');
  assert.equal(tapochki.collection, 'Васап');

  const dobryyGavrek = STARTER_CARDS.find((c) => c.id === 'starter-dobryy-gavrek');
  assert.ok(dobryyGavrek);
  assert.equal(dobryyGavrek.stars, 3);
  assert.equal(dobryyGavrek.damage, 1);
  assert.equal(dobryyGavrek.defense, 3);
  assert.equal(dobryyGavrek.cardClass, 'Редкий');
  assert.equal(dobryyGavrek.collection, 'Gavrek');

  const epicNft = STARTER_CARDS.find((c) => c.id === 'starter-epic-nft');
  assert.ok(epicNft);
  assert.equal(epicNft.name, 'Epic NFT');
  assert.equal(epicNft.stars, 6);
  assert.equal(epicNft.damage, 5);
  assert.equal(epicNft.defense, 6);
  assert.equal(epicNft.cardClass, 'божественный');
  assert.equal(epicNft.collection, 'Epic');
  assert.equal(epicNft.ability, '40% шанс увернуться от атаки');
  assert.equal(epicNft.isNft, true);
  assert.equal(epicNft.maxSupply, 2);
  assert.equal(epicNft.dropWeightOverride, 0.002);
  assert.equal(epicNft.imageUrl, '/assets/aistudio/581cab57-dd9e-406d-a4d6-25014d407792_b34d95eb.webp');

  // Epic NFT is strictly the rarest pullable card in the starter pool
  const otherWeights = STARTER_CARDS.filter(
    (c) => c.id !== epicNft.id && !c.isHiddenInGacha
  ).map((c) => getCardEffectiveWeight(c));
  assert.ok(getCardEffectiveWeight(epicNft) < Math.min(...otherWeights));

  const ncatVoennyy = STARTER_CARDS.find((c) => c.id === 'starter-ncat-voennyy');
  assert.ok(ncatVoennyy);
  assert.equal(ncatVoennyy.name, 'Ncat Военный');
  assert.equal(ncatVoennyy.stars, 4);
  assert.equal(ncatVoennyy.damage, 4);
  assert.equal(ncatVoennyy.defense, 3);
  assert.equal(ncatVoennyy.cardClass, 'Атакующий');
  assert.equal(ncatVoennyy.collection, 'ncat');
  assert.equal(ncatVoennyy.ability, 'При нанесении урона восстанавливает щит.');
  assert.equal(ncatVoennyy.imageUrl, '/assets/aistudio/IMG_20261220_192132_461_1986a3a1.jpg');

  const kamenNft = STARTER_CARDS.find((c) => c.id === 'starter-kamen-nft');
  assert.ok(kamenNft);
  assert.equal(kamenNft.name, 'Камень');
  assert.equal(kamenNft.stars, 4);
  assert.equal(kamenNft.damage, 3);
  assert.equal(kamenNft.defense, 4);
  assert.equal(kamenNft.cardClass, 'обычный');
  assert.equal(kamenNft.collection, 'Камень');
  assert.equal(kamenNft.isNft, true);
  assert.equal(kamenNft.isHiddenInGacha, true);
  assert.equal(kamenNft.maxSupply, undefined);
  assert.equal(kamenNft.dropWeightOverride, undefined);
  assert.equal(
    kamenNft.imageUrl,
    '/assets/aistudio/655f5ece-30b3-431a-b7f6-3382b9f09d58_607b49dd.webp'
  );

  const bogatyyBak = STARTER_CARDS.find((c) => c.id === 'starter-bogatyy-bak');
  assert.ok(bogatyyBak);
  assert.equal(bogatyyBak.name, 'Богатый бак');
  assert.equal(bogatyyBak.stars, 5);
  assert.equal(bogatyyBak.damage, 4);
  assert.equal(bogatyyBak.defense, 4);
  assert.equal(bogatyyBak.cardClass, 'ЕБЕНЬ');
  assert.equal(bogatyyBak.collection, 'бак');
  assert.match(bogatyyBak.ability ?? '', /500 кредитов/);
  assert.ok(!bogatyyBak.isNft);
  assert.equal(bogatyyBak.imageUrl, '/assets/aistudio/IMG_20261220_211515_288_9cd41712.jpg');

  const bogatyyBakNft = STARTER_CARDS.find((c) => c.id === 'starter-bogatyy-bak-nft');
  assert.ok(bogatyyBakNft);
  assert.equal(bogatyyBakNft.name, 'Богатый бак NFT');
  assert.equal(bogatyyBakNft.stars, 5);
  assert.equal(bogatyyBakNft.damage, 4);
  assert.equal(bogatyyBakNft.defense, 4);
  assert.equal(bogatyyBakNft.cardClass, 'ЕБЕНЬ');
  assert.equal(bogatyyBakNft.collection, 'бак');
  assert.equal(bogatyyBakNft.ability, bogatyyBak.ability);
  assert.equal(bogatyyBakNft.isNft, true);
  assert.equal(bogatyyBakNft.maxSupply, undefined);
  assert.equal(bogatyyBakNft.dropWeightOverride, undefined);
  assert.equal(
    bogatyyBakNft.imageUrl,
    '/assets/aistudio/80f6dcc1-cf80-41f8-9032-c63d397372f3_157d9055.webp'
  );
});

test('performGachaPull never drops isHiddenInGacha cards even on pity or sole matching roll', () => {
  const rolls = [0, 0.25, 0.5, 0.75, 0.999999];
  for (const r of rolls) {
    const result = performGachaPull({
      pool: STARTER_CARDS,
      count: 5,
      currentCredits: 1000,
      ownedCounts: {},
      pityCounter: PITY_THRESHOLD - 1,
      rng: () => r,
    });
    assert.ok(result.items.every((item) => item.card.id !== 'starter-epik-ss'));
    assert.ok(result.items.every((item) => item.card.id !== 'starter-telecrystal'));
    assert.ok(result.items.every((item) => item.card.id !== 'starter-eta-ti-no-pizdec'));
    assert.ok(result.items.every((item) => item.card.id !== 'starter-kamen-nft'));
    assert.ok(result.items.every((item) => !item.card.isHiddenInGacha));
  }

  assert.throws(() => {
    performGachaPull({
      pool: STARTER_CARDS.filter((c) => c.isHiddenInGacha),
      count: 1,
      currentCredits: 500,
      ownedCounts: {},
      pityCounter: 0,
    });
  });
});

test('limited card assigns sequential serial numbers and stops dropping at 10/10', () => {
  const goldLegs = STARTER_CARDS.find((c) => c.id === 'starter-zolotye-nogi-o5')!;
  const fallback = STARTER_CARDS[0];

  // At 9/10 minted, pulling returns #10/10
  const tenth = performGachaPull({
    pool: [goldLegs],
    count: 1,
    currentCredits: 500,
    ownedCounts: {},
    pityCounter: 0,
    limitedMinted: { [goldLegs.id]: 9 },
    rng: () => 0.1,
  });
  assert.equal(tenth.items[0].card.id, goldLegs.id);
  assert.equal(tenth.items[0].serialNumber, 10);

  // At 10/10 minted, card is excluded completely from pulls
  const afterSoldOut = performGachaPull({
    pool: [goldLegs, fallback],
    count: 5,
    currentCredits: 1000,
    ownedCounts: {},
    pityCounter: PITY_THRESHOLD - 1,
    limitedMinted: { [goldLegs.id]: 10 },
    rng: () => 0.0,
  });
  assert.ok(afterSoldOut.items.every((item) => item.card.id === fallback.id));

  // If limited card was the only card in pool and is sold out, pull throws
  assert.throws(() => {
    performGachaPull({
      pool: [goldLegs],
      count: 1,
      currentCredits: 500,
      ownedCounts: {},
      pityCounter: 0,
      limitedMinted: { [goldLegs.id]: 10 },
    });
  });
});

test('performGachaPull increments pity steadily across x5 pulls and reports mid-batch resets', () => {
  // Three consecutive x5 pulls hitting only 1★ cards strictly increment 0 -> 5 -> 10 -> 15
  let pity = 0;
  for (const expected of [5, 10, 15]) {
    const batch = performGachaPull({
      pool: STARTER_CARDS,
      count: 5,
      currentCredits: 1000,
      ownedCounts: {},
      pityCounter: pity,
      rng: () => 0.01,
    });
    assert.ok(batch.items.every((i) => i.card.stars < 3));
    assert.equal(batch.newPityCounter, expected);
    assert.equal(batch.pityResetByStars, undefined);
    pity = batch.newPityCounter;
  }

  // Rolling a 3★ card on slot #2 of a x5 pull resets at slot #2, leaving 3 toward next pity
  const oneStar = STARTER_CARDS.find((c) => c.stars === 1 && !c.isHiddenInGacha)!;
  const threeStar = STARTER_CARDS.find((c) => c.stars === 3 && !c.isHiddenInGacha)!;
  const rolls = [0.01, 0.99, 0.01, 0.01, 0.01];
  let idx = 0;
  const resetBatch = performGachaPull({
    pool: [oneStar, threeStar],
    count: 5,
    currentCredits: 1000,
    ownedCounts: {},
    pityCounter: 40,
    rng: () => rolls[idx++],
  });
  assert.ok(resetBatch.items[1].card.stars >= 3);
  assert.equal(resetBatch.pityResetByStars, resetBatch.items[1].card.stars);
  assert.equal(resetBatch.newPityCounter, 3);
  assert.equal(resetBatch.pityPullsAfterReset, 3);
});

test('isNft flag assigns sequential serials without forcing rarity, supply cap, or reduced drop weight', () => {
  const commonNft: CardDefinition = {
    id: 'test-common-nft',
    name: 'Обычная NFT',
    stars: 2,
    damage: 2,
    defense: 2,
    cardClass: 'обычный',
    collection: 'Тест',
    imageUrl: '/test.jpg',
    frameMode: 'raw-card',
    createdAt: 1,
    isNft: true,
  };
  assert.equal(getCardEffectiveWeight(commonNft), 10.3);
  const res = performGachaPull({
    pool: [commonNft],
    count: 1,
    currentCredits: 500,
    ownedCounts: {},
    pityCounter: 0,
    rng: () => 0.1,
  });
  assert.equal(res.items[0].card.id, commonNft.id);
  assert.equal(res.items[0].serialNumber, 1);

  const resSecond = performGachaPull({
    pool: [commonNft],
    count: 1,
    currentCredits: 500,
    ownedCounts: { [commonNft.id]: 1 },
    pityCounter: 0,
    limitedMinted: { [commonNft.id]: 1 },
    rng: () => 0.1,
  });
  assert.equal(resSecond.items[0].serialNumber, 2);
});

test('performGachaPull supports 25x bulk opening at 3000 credits', () => {
  assert.equal(PULL_COST_TWENTYFIVE, 3000);
  const res25 = performGachaPull({
    pool: STARTER_CARDS,
    count: 25,
    currentCredits: 3000,
    ownedCounts: {},
    pityCounter: 0,
    rng: () => 0.2,
  });
  assert.equal(res25.spentCredits, 3000);
  assert.equal(res25.items.length, 25);
});

test('applyCardDropOverrides enforces admin drop ban, maxSupply limit, and custom weight', () => {
  const firstCard = STARTER_CARDS[0];
  const goldLegs = STARTER_CARDS.find((c) => c.id === 'starter-zolotye-nogi-o5')!;
  const kamenNft = STARTER_CARDS.find((c) => c.id === 'starter-kamen-nft')!;

  const overridden = applyCardDropOverrides([firstCard, goldLegs, kamenNft], {
    [firstCard.id]: { isHiddenInGacha: true },
    [goldLegs.id]: { maxSupply: null, dropWeightOverride: 25 },
    [kamenNft.id]: { isHiddenInGacha: false, maxSupply: 5 },
  });

  const oFirst = overridden.find((c) => c.id === firstCard.id)!;
  const oGold = overridden.find((c) => c.id === goldLegs.id)!;
  const oKamen = overridden.find((c) => c.id === kamenNft.id)!;

  assert.equal(oFirst.isHiddenInGacha, true);
  assert.equal(oGold.maxSupply, undefined);
  assert.equal(getCardEffectiveWeight(oGold), 25);
  assert.equal(oKamen.isHiddenInGacha, false);
  assert.equal(oKamen.maxSupply, 5);

  const pull = performGachaPull({
    pool: [oFirst, oKamen],
    count: 1,
    currentCredits: 500,
    ownedCounts: {},
    pityCounter: 0,
    limitedMinted: { [oKamen.id]: 4 },
    rng: () => 0.1,
  });
  assert.equal(pull.items[0].card.id, oKamen.id);
  assert.equal(pull.items[0].serialNumber, 5);
});
