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

/** The admin's list: every event, started or not (admin only, decision 28). */
export function fetchAllEvents(page: number): Promise<Page<EventDto>> {
  return apiRequest('/api/events', { query: { includePast: 'true', page, limit: PAGE_SIZE } });
}

/** The body of POST /api/events. */
export interface CreateEventPayload {
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  price: number;
  seatsAvailable: number;
}

/** PUT is a partial update (decision 16): only the fields sent change. */
export type UpdateEventPayload = Partial<Omit<CreateEventPayload, 'seatsAvailable'>>;

export function createEvent(payload: CreateEventPayload): Promise<EventDto> {
  return apiRequest('/api/events', { method: 'POST', body: payload });
}

export function updateEvent(id: string, payload: UpdateEventPayload): Promise<EventDto> {
  return apiRequest(`/api/events/${id}`, { method: 'PUT', body: payload });
}

export function addSeats(id: string, seats: number): Promise<EventDto> {
  return apiRequest(`/api/events/${id}/add-seats`, { method: 'POST', body: { seats } });
}

export function deleteEvent(id: string): Promise<void> {
  return apiRequest(`/api/events/${id}`, { method: 'DELETE' });
}
