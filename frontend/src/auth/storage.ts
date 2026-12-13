import type { User } from '../api/types';
// Stub: the real storage arrives in the green commit.
export const STORAGE_KEY = 'eventbooking.auth';
export interface Session {
  token: string;
  user: User;
}
export function loadSession(): Session | null {
  return null;
}
export function saveSession(_session: Session): void {}
export function clearSession(): void {}
