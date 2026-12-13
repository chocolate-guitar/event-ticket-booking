import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiRequest, setAuthToken, setUnauthorizedHandler } from '../api/client';
import type { User } from '../api/types';
import { useToast } from '../components/Toast';
import { clearSession, loadSession, saveSession, type Session } from './storage';

export interface AuthValue {
  user: User | null;
  login(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string): Promise<void>;
  logout(): void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [session, setSession] = useState<Session | null>(() => {
    const saved = loadSession();
    setAuthToken(saved?.token ?? null);
    return saved;
  });

  const logout = useCallback(() => {
    setAuthToken(null);
    clearSession();
    setSession(null);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const result = await apiRequest<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setAuthToken(result.token);
    saveSession(result);
    setSession(result);
  }, []);

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      await apiRequest('/api/auth/register', { method: 'POST', body: { name, email, password } });
      // The API returns no token on register, so log in with the same details.
      await login(email, password);
    },
    [login],
  );

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout();
      toast.push('Your session has expired. Please log in again.', 'error');
    });
    return () => setUnauthorizedHandler(null);
  }, [logout, toast]);

  const value = useMemo<AuthValue>(
    () => ({ user: session?.user ?? null, login, register, logout }),
    [session, login, register, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
