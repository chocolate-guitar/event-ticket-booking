// Stub: the real client arrives in the green commit.
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export function setAuthToken(_token: string | null): void {}
export function setUnauthorizedHandler(_handler: (() => void) | null): void {}
export interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | undefined>;
}
export async function apiRequest<T>(_path: string, _options: RequestOptions = {}): Promise<T> {
  return undefined as T;
}
