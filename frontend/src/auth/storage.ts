import type { User } from '../api/types';

export const STORAGE_KEY = 'eventbooking.auth';

export interface Session {
  token: string;
  user: User;
}

/** Reads the saved session. Anything unreadable counts as "not logged in". */
export function loadSession(): Session | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Session | null;
    return parsed?.token && parsed.user ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(STORAGE_KEY);
}
