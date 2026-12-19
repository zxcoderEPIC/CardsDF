let inMemoryAdminToken = '';

interface TelegramWebAppInstance {
  initData?: string;
  initDataUnsafe?: {
    user?: {
      id?: number;
      username?: string;
      first_name?: string;
      last_name?: string;
    };
  };
  ready?: () => void;
  expand?: () => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export function initTelegramWebApp(): void {
  try {
    const wa = window.Telegram?.WebApp;
    wa?.ready?.();
    wa?.expand?.();
  } catch {
    // Ignore when opened outside Telegram
  }
}

export function getTelegramInitData(): string {
  try {
    return window.Telegram?.WebApp?.initData?.trim() || '';
  } catch {
    return '';
  }
}

export function getStoredAdminToken(): string {
  return inMemoryAdminToken;
}

export function saveAdminToken(token: string): void {
  inMemoryAdminToken = token.trim();
}

export function clearAdminToken(): void {
  inMemoryAdminToken = '';
}

export function buildAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const initData = getTelegramInitData();
  if (initData) {
    headers['x-telegram-init-data'] = initData;
  }
  if (inMemoryAdminToken) {
    headers['Authorization'] = `Bearer ${inMemoryAdminToken}`;
  }
  return headers;
}
