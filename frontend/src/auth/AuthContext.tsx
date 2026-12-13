import type { ReactNode } from 'react';
import type { User } from '../api/types';
// Stub: the real provider arrives in the green commit.
export interface AuthValue {
  user: User | null;
  login(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string): Promise<void>;
  logout(): void;
}
export function AuthProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
export function useAuth(): AuthValue {
  return { user: null, login: async () => {}, register: async () => {}, logout: () => {} };
}
