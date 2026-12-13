/** The one place the app reads its environment (Vite variables). */
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';
/** Prices are shown for this locale and currency. The API itself only ever carries plain decimals. */
export const LOCALE: string = import.meta.env.VITE_LOCALE ?? 'en-IN';
export const CURRENCY: string = import.meta.env.VITE_CURRENCY ?? 'INR';
/** How long typing must pause before the search runs. Tests set a tiny value in vite.config.ts. */
export const SEARCH_DEBOUNCE_MS: number = Number(import.meta.env.VITE_SEARCH_DEBOUNCE_MS ?? 300);
