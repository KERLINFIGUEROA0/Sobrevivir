import type { AuthTokens } from '../types/finance';

const API_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ??
  'http://localhost:3000';

const STORAGE_KEY = 'sisobrevivire_tokens';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function getStoredTokens(): AuthTokens | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthTokens;
  } catch {
    return null;
  }
}

export function setStoredTokens(tokens: AuthTokens | null): void {
  if (!tokens) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
}

let refreshPromise: Promise<AuthTokens | null> | null = null;

async function refreshSession(): Promise<AuthTokens | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  const current = getStoredTokens();
  if (!current?.refreshToken) {
    return null;
  }

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });

      if (!response.ok) {
        setStoredTokens(null);
        return null;
      }

      const nextTokens = (await response.json()) as AuthTokens;
      setStoredTokens(nextTokens);
      return nextTokens;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as {
      message?: string | string[];
    };
    if (Array.isArray(data.message)) {
      return data.message.join(', ');
    }
    return data.message ?? `Error ${response.status}`;
  } catch {
    return `Error ${response.status}`;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {},
): Promise<T> {
  const { skipAuth, headers, ...rest } = options;
  const tokens = getStoredTokens();

  const buildHeaders = (accessToken?: string) => {
    const merged = new Headers(headers);
    if (!merged.has('Content-Type') && rest.body !== undefined) {
      merged.set('Content-Type', 'application/json');
    }
    if (!skipAuth && accessToken) {
      merged.set('Authorization', `Bearer ${accessToken}`);
    }
    return merged;
  };

  let response = await fetch(`${API_URL}${path}`, {
    ...rest,
    headers: buildHeaders(tokens?.accessToken),
  });

  if (response.status === 401 && !skipAuth && tokens?.refreshToken) {
    const nextTokens = await refreshSession();
    if (nextTokens) {
      response = await fetch(`${API_URL}${path}`, {
        ...rest,
        headers: buildHeaders(nextTokens.accessToken),
      });
    }
  }

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
