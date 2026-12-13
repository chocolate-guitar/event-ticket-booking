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

// Stubs: the real functions arrive in the green commit.
export function hasActiveFilters(_filters: SearchFilters): boolean {
  return false;
}
export function toSearchQuery(_filters: SearchFilters): Record<string, string> {
  return {};
}
