/** The one place the app reads its environment (Vite variables). */
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';
export const CURRENCY: string = import.meta.env.VITE_CURRENCY ?? 'USD';
