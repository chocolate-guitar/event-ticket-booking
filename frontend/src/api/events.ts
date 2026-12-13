import type { EventDto, Page } from './types';
import { apiRequest } from './client';
import { hasActiveFilters, toSearchQuery, type SearchFilters } from '../lib/filters';

export const PAGE_SIZE = 9;

/** The plain list when nothing is filtered, the search endpoint (same shape) when something is. */
export function fetchEvents(filters: SearchFilters, page: number): Promise<Page<EventDto>> {
  const paging = { page, limit: PAGE_SIZE };
  if (!hasActiveFilters(filters)) return apiRequest('/api/events', { query: paging });
  return apiRequest('/api/events/search', { query: { ...toSearchQuery(filters), ...paging } });
}
