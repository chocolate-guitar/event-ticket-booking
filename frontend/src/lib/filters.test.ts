import { hasActiveFilters, NO_FILTERS, toSearchQuery } from './filters';

describe('toSearchQuery', () => {
  it('sends only the filters that have a value', () => {
    expect(toSearchQuery({ ...NO_FILTERS, name: ' rock ', category: 'Music' })).toEqual({
      name: 'rock',
      category: 'Music',
    });
  });

  it('sends dateFrom as the start of the local day and dateTo as its last millisecond, with a timezone', () => {
    const query = toSearchQuery({ ...NO_FILTERS, dateFrom: '2090-06-15', dateTo: '2090-06-20' });

    // The test zone is Asia/Kolkata (UTC+05:30).
    expect(query).toEqual({
      dateFrom: '2090-06-14T18:30:00.000Z',
      dateTo: '2090-06-20T18:29:59.999Z',
    });
  });

  it('sends prices as the decimals the user typed', () => {
    expect(toSearchQuery({ ...NO_FILTERS, minPrice: '10', maxPrice: ' 25.50 ' })).toEqual({
      minPrice: '10',
      maxPrice: '25.50',
    });
  });
});

describe('hasActiveFilters', () => {
  it('is false for empty or blank filters and true when any one has text', () => {
    expect(hasActiveFilters(NO_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...NO_FILTERS, name: '   ' })).toBe(false);
    expect(hasActiveFilters({ ...NO_FILTERS, maxPrice: '0' })).toBe(true);
  });
});
