// Who is signed in. The server keeps the session in a secure cookie; the page
// only ever learns the user's name and role.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import type { SessionUser } from '../../shared/types.ts';
import { api } from '../api/client.ts';
import { saveSession } from '../lib/session.ts';

interface AuthApi {
  user: SessionUser | null;
  loading: boolean;
  /** Call after signing in or registering. */
  setUser: (user: SessionUser | null) => void;
  signOut: () => Promise<void>;
  refresh: () => Promise<unknown>;
}

const AuthContext = createContext<AuthApi | null>(null);
export const ME_KEY = ['me'] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ME_KEY,
    queryFn: () => api.get<{ user: SessionUser | null }>('/auth/me'),
    staleTime: 60_000,
  });

  const setUser = useCallback(
    (user: SessionUser | null) => {
      // Never show one person's cached data to the next person on the same device.
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'config' });
      client.setQueryData(ME_KEY, { user });
    },
    [client],
  );

  const signOut = useCallback(async () => {
    await api.post('/auth/logout');
    await saveSession(null);
    setUser(null);
  }, [setUser]);

  const { refetch } = query;
  const value = useMemo<AuthApi>(
    () => ({ user: query.data?.user ?? null, loading: query.isPending, setUser, signOut, refresh: () => refetch() }),
    [query.data, query.isPending, setUser, signOut, refetch],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth needs AuthProvider');
  return value;
}
