import { endOfLocalDayIso, startOfLocalDayIso } from './format';

export interface SearchFilters {
  name: string;
  venue: string;
  category: string;
  dateFrom: string;
  dateTo: string;
  minPrice: string;
  maxPrice: string;
}

export const NO_FILTERS: SearchFilters = {
  name: '',
  venue: '',
  category: '',
  dateFrom: '',
  dateTo: '',
  minPrice: '',
  maxPrice: '',
};

export function hasActiveFilters(filters: SearchFilters): boolean {
  return Object.values(filters).some((value) => value.trim() !== '');
}

/**
 * The query parameters of GET /api/events/search. Dates must be full instants with a timezone
 * (decision 22): "from" is the start of the chosen local day, "to" its last millisecond, so the
 * whole day is included. Prices go as the decimals typed; the server checks them.
 */
export function toSearchQuery(filters: SearchFilters): Record<string, string> {
  const query: Record<string, string> = {};
  for (const key of ['name', 'venue', 'category', 'minPrice', 'maxPrice'] as const) {
    const value = filters[key].trim();
    if (value) query[key] = value;
  }
  if (filters.dateFrom) query.dateFrom = startOfLocalDayIso(filters.dateFrom);
  if (filters.dateTo) query.dateTo = endOfLocalDayIso(filters.dateTo);
  return query;
}
