import type { CardDefinition, CardDropOverride, PlayerProgress } from '../types/gacha';

const PROGRESS_KEY = 'droneflames_bruh_progress_v1';
const CUSTOM_CARDS_KEY = 'droneflames_bruh_custom_cards_v1';
const CARD_DROP_OVERRIDES_KEY = 'droneflames_bruh_card_drop_overrides_v1';
const MUTED_KEY = 'droneflames_bruh_muted_v1';
const PLAYER_ID_KEY = 'droneflames_bruh_player_id_v1';
const PLAYER_NAME_KEY = 'droneflames_bruh_player_name_v1';
const RESET_EPOCH_KEY = 'droneflames_bruh_reset_epoch_v1';

export function loadResetEpoch(): number {
  try {
    const raw = Number(localStorage.getItem(RESET_EPOCH_KEY));
    return Number.isFinite(raw) ? raw : 0;
  } catch {
    return 0;
  }
}

export function saveResetEpoch(epoch: number): void {
  try {
    localStorage.setItem(RESET_EPOCH_KEY, String(epoch));
  } catch {
    // Ignore storage errors
  }
}

export const DEFAULT_PROGRESS: PlayerProgress = {
  credits: 600,
  starsCurrency: 0,
  totalPulls: 0,
  pityCounter: 0,
  ownedCounts: {},
  ownedSerials: {},
  bonusClaimed: false,
};

export function loadPlayerProgress(): PlayerProgress {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    return {
      credits: typeof parsed.credits === 'number' ? Math.floor(Math.max(0, parsed.credits)) : DEFAULT_PROGRESS.credits,
      starsCurrency: typeof parsed.starsCurrency === 'number' ? Math.floor(Math.max(0, parsed.starsCurrency)) : 0,
      totalPulls: typeof parsed.totalPulls === 'number' ? Math.max(0, parsed.totalPulls) : 0,
      pityCounter: typeof parsed.pityCounter === 'number' ? Math.max(0, parsed.pityCounter) : 0,
      ownedCounts: parsed.ownedCounts && typeof parsed.ownedCounts === 'object' ? parsed.ownedCounts : {},
      ownedSerials: parsed.ownedSerials && typeof parsed.ownedSerials === 'object' ? parsed.ownedSerials : {},
      bonusClaimed: Boolean(parsed.bonusClaimed),
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function getOrCreateWebPlayerId(): string {
  try {
    const existing = localStorage.getItem(PLAYER_ID_KEY);
    if (existing && /^web:[a-zA-Z0-9_-]{6,40}$/.test(existing)) {
      return existing;
    }
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const next = `web:${rand}`;
    localStorage.setItem(PLAYER_ID_KEY, next);
    return next;
  } catch {
    return `web:${Date.now().toString(36)}`;
  }
}

export function loadWebPlayerName(): string {
  try {
    const raw = localStorage.getItem(PLAYER_NAME_KEY);
    return raw && raw.trim() ? raw.trim().slice(0, 24) : 'Игрок';
  } catch {
    return 'Игрок';
  }
}

export function saveWebPlayerName(name: string): void {
  try {
    const cleaned = name.trim().slice(0, 24) || 'Игрок';
    localStorage.setItem(PLAYER_NAME_KEY, cleaned);
  } catch {
    // Ignore storage errors
  }
}

export function savePlayerProgress(progress: PlayerProgress): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadCustomCards(): CardDefinition[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CARDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CardDefinition[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomCards(cards: CardDefinition[]): boolean {
  try {
    localStorage.setItem(CUSTOM_CARDS_KEY, JSON.stringify(cards));
    return true;
  } catch {
    return false;
  }
}

export function loadCardDropOverrides(): Record<string, CardDropOverride> {
  try {
    const raw = localStorage.getItem(CARD_DROP_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, CardDropOverride>)
      : {};
  } catch {
    return {};
  }
}

export function saveCardDropOverrides(overrides: Record<string, CardDropOverride>): boolean {
  try {
    localStorage.setItem(CARD_DROP_OVERRIDES_KEY, JSON.stringify(overrides));
    return true;
  } catch {
    return false;
  }
}

export function loadMutedPreference(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMutedPreference(muted: boolean): void {
  try {
    localStorage.setItem(MUTED_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export async function resizeImageToDataUrl(file: File, maxWidth = 560): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл изображения.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Файл не является корректным изображением.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
