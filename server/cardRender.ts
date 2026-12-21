import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { CardDefinition } from '../src/types/gacha.ts';
import { RARITY_LABELS } from '../src/logic/gachaEngine.ts';
import { legacyArtworkCrops } from './cardArtworkCrops.ts';

export const CARD_WIDTH = 520;
export const CARD_HEIGHT = 740;
const finishes = {
  gold: ['#be842b', '#ffdd8a', '#634119'],
  olive: ['#889252', '#dfedaa', '#42482a'],
  steel: ['#9aa9ae', '#e3eff4', '#4b5960'],
};
const containArtworkBackgrounds: Record<string, string> = {
  'starter-reklama': '#0e1621',
};
const styleDir = () => path.resolve(process.env.CARDSDF_STYLE_DIR || path.join(
  path.dirname(path.resolve(process.env.BOT_STORE_PATH || 'data/bot-store.json')), 'card-style',
));

function escapeXml(text: string) {
  return text.replace(/[<>&"']/g, (c) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!
  ).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

function clip(text: string, limit: number) {
  const chars = Array.from(text);
  return escapeXml(chars.length <= limit ? text : chars.slice(0, limit - 1).join('') + '…');
}

function abilityLines(ability: string) {
  const text = ability.replace(/\s+/g, ' ').trim();
  if (text.length <= 42) return [escapeXml(text)];
  const breakAt = text.lastIndexOf(' ', 42);
  const split = breakAt > 18 ? breakAt : 42;
  return [escapeXml(text.slice(0, split)), clip(text.slice(split).trim(), 42)];
}

async function gameSprite(name: string) {
  try {
    return `data:image/png;base64,${(await fs.readFile(path.join(styleDir(), name + '.png'))).toString('base64')}`;
  } catch {
    return null;
  }
}

function outline(inset: number, colour: string) {
  const r = CARD_WIDTH - 1 - inset;
  const b = CARD_HEIGHT - 1 - inset;
  const k = Math.max(7, 22 - Math.floor(inset / 2));
  return `<path fill="none" stroke="${colour}" stroke-width="2" d="M${inset+k} ${inset}H${r-k}l${k} ${k}V${b-k}l-${k} ${k}H${inset+k}l-${k} -${k}V${inset+k}z"/>`;
}

export async function renderCard(card: CardDefinition, artwork: Buffer): Promise<Buffer> {
  const [trim, light, dark] = finishes[card.frameFinish ?? 'gold'];
  const source = sharp(artwork, { limitInputPixels: 25_000_000 }).rotate();
  const crop = legacyArtworkCrops[card.id];
  if (crop) {
    const { width, height } = await source.metadata();
    if (width && height) {
      const [l, t, r, b] = crop;
      const left = Math.max(0, Math.min(width - 1, Math.floor(width * l)));
      const top = Math.max(0, Math.min(height - 1, Math.floor(height * t)));
      const extractWidth = Math.max(1, Math.min(width - left, Math.floor(width * (r - l))));
      const extractHeight = Math.max(1, Math.min(height - top, Math.floor(height * (b - t))));
      source.extract({ left, top, width: extractWidth, height: extractHeight });
    }
  }
  const containBg = containArtworkBackgrounds[card.id];
  const illustration = await source.resize(466, 438, {
    fit: containBg || (card.frameMode === 'raw-card' && !crop) ? 'contain' : 'cover',
    background: containBg || '#1b1912',
  }).flatten({ background: containBg || '#1b1912' }).png().toBuffer();
  const [star, strike, shield, armor, panel] = await Promise.all(['star','strike','shield','armor','panel'].map(gameSprite));
  const icon = (uri: string | null, x: number, y: number, size: number, fallback: string) =>
    uri ? `<image x="${x}" y="${y}" width="${size}" height="${size}" href="${uri}"/>`
      : `<text x="${x+size/2}" y="${y+size/2+7}" text-anchor="middle" fill="${light}" font-size="21">${fallback}</text>`;
  const panelArt = (x: number) => panel
    ? `<image x="${x}" y="492" width="222" height="70" preserveAspectRatio="none" href="${panel}" opacity=".71"/>`
    : '';
  const stars = Array.from({ length: card.stars }, (_, i) => icon(star, 35 + 31*i, 40, 30, '★')).join('');
  const badge = card.isNft ? `NFT${card.maxSupply ? ' · /'+card.maxSupply : ''}`
    : card.maxSupply ? 'ТИРАЖ /'+card.maxSupply : RARITY_LABELS[card.stars].toUpperCase();
  const nameSize = Array.from(card.name).length > 24 ? 23 : 32;
  const lines = abilityLines(card.ability || '');
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="520" height="740" viewBox="0 0 520 740">
    <defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="#000" stop-opacity=".55"/><stop offset=".23" stop-opacity="0"/><stop offset=".78" stop-opacity="0"/><stop offset="1" stop-opacity=".9"/></linearGradient></defs>
    ${outline(3,dark)}${outline(6,light)}${outline(9,trim)}${outline(13,dark)}${outline(17,trim)}
    <rect x="27" y="29" width="466" height="438" fill="url(#shade)" stroke="${trim}" stroke-width="2"/>
    <path d="M46 426H474L486 438V472L474 484H46L34 472V438Z" fill="#14130d" stroke="${trim}" stroke-width="2"/>
    <path d="M48 431H471" fill="none" stroke="${dark}"/>
    <rect x="33" y="492" width="222" height="70" rx="3" fill="#39462c" stroke="#828764"/>
    <rect x="265" y="492" width="222" height="70" rx="3" fill="#39462c" stroke="#828764"/>
    ${panelArt(33)}${panelArt(265)}
    <rect x="33" y="574" width="454" height="78" rx="5" fill="#27271b" stroke="#695e44"/>
    <rect x="33" y="665" width="454" height="40" rx="4" fill="#171a12" stroke="#695e44"/>
    <g font-family="DejaVu Sans, Arial, sans-serif">
      ${stars}
      <rect x="310" y="40" width="169" height="30" rx="4" fill="#242016" stroke="${trim}"/>
      <text x="468" y="61" fill="${light}" text-anchor="end" font-size="16">${escapeXml(badge)}</text>
      <text x="260" y="466" text-anchor="middle" fill="${light}" font-weight="700" font-size="${nameSize}">${clip(card.name,34)}</text>
      ${icon(strike,44,509,37,'✦')}${icon(shield,276,509,37,'◆')}${icon(armor,44,674,25,'▪')}
      <text x="91" y="529" fill="#e1ddc2" font-size="17">УРОН</text>
      <text x="322" y="529" fill="#e1ddc2" font-size="17">ЗАЩИТА</text>
      <g text-anchor="end" font-weight="700" font-size="31" fill="#fff4d5">
        <text x="238" y="541">${card.damage}</text><text x="471" y="541">${card.defense}</text>
      </g>
      <text x="48" y="596" font-weight="700" fill="${light}" font-size="14">СПОСОБНОСТЬ</text>
      <text x="48" y="621" fill="#efead4" font-size="17">${lines[0] || '—'}</text>
      <text x="48" y="642" fill="#efead4" font-size="17">${lines[1] || ''}</text>
      <text x="80" y="691" fill="#e7d5a5" font-size="17">${clip(card.cardClass, 22)}</text>
      <text x="473" y="691" text-anchor="end" fill="#d0c59e" font-size="17">${clip(card.collection, 22)}</text>
    </g>
  </svg>`);
  return sharp({ create: { width: CARD_WIDTH, height: CARD_HEIGHT, channels: 3, background: '#1c1910' } })
    .composite([{ input: illustration, left: 27, top: 29 }, { input: svg }])
    .jpeg({ quality: 87, mozjpeg: true }).toBuffer();
}
