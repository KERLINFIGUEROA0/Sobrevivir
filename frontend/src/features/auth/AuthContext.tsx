import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  apiFetch,
  getStoredTokens,
  setStoredTokens,
} from '../../shared/api/client';
import type { AuthResponse, User } from '../../shared/types/finance';
import { AuthContext } from './auth-context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(getStoredTokens()));

  useEffect(() => {
    const tokens = getStoredTokens();
    if (!tokens) return;

    let cancelled = false;
    apiFetch<User>('/users/me')
      .then((profile) => {
        if (!cancelled) setUser(profile);
      })
      .catch(() => {
        setStoredTokens(null);
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiFetch<AuthResponse>('/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ email, password }),
    });
    setStoredTokens(data.tokens);
    setUser(data.user);
  }, []);

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const data = await apiFetch<AuthResponse>('/auth/register', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ name, email, password }),
      });
      setStoredTokens(data.tokens);
      setUser(data.user);
    },
    [],
  );

  const logout = useCallback(async () => {
    const tokens = getStoredTokens();
    if (tokens?.refreshToken) {
      try {
        await apiFetch('/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refreshToken: tokens.refreshToken }),
        });
      } catch {
        // Session may already be expired; clear local credentials anyway.
      }
    }
    setStoredTokens(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, isLoading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
