import { hasActiveFilters, type SearchFilters } from '../lib/filters';
import { currencySymbol } from '../lib/format';
import { FormField } from './FormField';

interface Props {
  filters: SearchFilters;
  onChange(filters: SearchFilters): void;
  onClear(): void;
}

export function SearchBar({ filters, onChange, onClear }: Props) {
  const field = (key: keyof SearchFilters) => ({
    value: filters[key],
    onChange: (e: { target: { value: string } }) => onChange({ ...filters, [key]: e.target.value }),
  });
  return (
    <form
      role="search"
      aria-label="Search events"
      onSubmit={(e) => e.preventDefault()}
      className="card mb-6"
    >
      <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormField label="Name" {...field('name')} />
        <FormField label="Venue" {...field('venue')} />
        <FormField label="Category" {...field('category')} />
        <div className="hidden lg:block" />
        <FormField label="From date" type="date" {...field('dateFrom')} />
        <FormField label="To date" type="date" {...field('dateTo')} />
        <FormField
          label={`Min price (${currencySymbol()})`}
          inputMode="decimal"
          placeholder="0.00"
          {...field('minPrice')}
        />
        <FormField
          label={`Max price (${currencySymbol()})`}
          inputMode="decimal"
          placeholder="0.00"
          {...field('maxPrice')}
        />
      </div>
      {hasActiveFilters(filters) && (
        <button type="button" className="btn btn-secondary" onClick={onClear}>
          Clear filters
        </button>
      )}
    </form>
  );
}
