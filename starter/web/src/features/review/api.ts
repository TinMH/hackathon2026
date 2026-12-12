import i18n from '@/i18n';

const STORAGE_KEY = 'bark_ui_token';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Parse `#t=<token>` (supports `#t=...` or `#...&t=...`) from a URL hash string. */
export function extractTokenFromHash(hash: string): string | null {
  if (!hash || !hash.startsWith('#')) return null;
  const raw = hash.slice(1);
  const params = new URLSearchParams(raw);
  const t = params.get('t')?.trim();
  return t && t.length > 0 ? t : null;
}

/**
 * Read UI token from `#t=` on first load, store in sessionStorage, and strip the hash
 * from the browser address bar. Falls back to previously stored sessionStorage token.
 */
export function initReviewToken(): string | null {
  if (typeof window === 'undefined') return null;
  const fromHash = extractTokenFromHash(window.location.hash);
  if (fromHash) {
    window.sessionStorage.setItem(STORAGE_KEY, fromHash);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    return fromHash;
  }
  const stored = window.sessionStorage.getItem(STORAGE_KEY)?.trim();
  return stored && stored.length > 0 ? stored : null;
}

/** Call Bark Control API with `Authorization: Bearer <ui-token>`. */
export async function reviewApi<T>(
  path: string,
  token: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`/api${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });

  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    if (res.status === 401) {
      throw new ApiError(401, i18n.t('review:errors.unauthorized'));
    }
    throw new ApiError(res.status, payload?.error ?? i18n.t('review:errors.connection', { status: res.status }));
  }

  return res.status === 204 ? (undefined as T) : (res.json() as Promise<T>);
}
