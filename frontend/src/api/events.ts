import type { EventDto, Page } from './types';
import { apiRequest } from './client';

export const PAGE_SIZE = 9;

export function listEvents(page: number): Promise<Page<EventDto>> {
  return apiRequest('/api/events', { query: { page, limit: PAGE_SIZE } });
}
