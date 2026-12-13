import { usePageTitle } from '../lib/usePageTitle';
import { useCallback, useState } from 'react';
import { fetchEvents } from '../api/events';
import type { EventDto } from '../api/types';
import { BookModal } from '../components/BookModal';
import { EventCard } from '../components/EventCard';
import { Pagination } from '../components/Pagination';
import { SearchBar } from '../components/SearchBar';
import { useToast } from '../components/Toast';
import { EmptyState, Skeleton } from '../components/ui';
import { SEARCH_DEBOUNCE_MS } from '../config';
import { describeApiError } from '../lib/errors';
import { hasActiveFilters, NO_FILTERS, type SearchFilters } from '../lib/filters';
import { useApiData } from '../lib/useApiData';
import { useDebouncedValue } from '../lib/useDebouncedValue';

export function EventsPage() {
  usePageTitle('Events');
  const toast = useToast();
  const [bookingFor, setBookingFor] = useState<EventDto | null>(null);
  // What is in the boxes now, and what the search uses once typing has paused.
  const [draft, setDraft] = useState<SearchFilters>(NO_FILTERS);
  const filters = useDebouncedValue(draft, SEARCH_DEBOUNCE_MS);
  // The page number belongs to one set of filters: other filters start again at page 1.
  const [pageState, setPageState] = useState({ filters, page: 1 });
  const pageNumber = pageState.filters === filters ? pageState.page : 1;

  const load = useCallback(() => fetchEvents(filters, pageNumber), [filters, pageNumber]);
  const { data, error, loading, refresh } = useApiData(load);
  const filtered = hasActiveFilters(filters);
  // After a refused booking the list reloads: the open modal gets the fresh seat count.
  const liveEvent = bookingFor && (data?.data.find((e) => e.id === bookingFor.id) ?? bookingFor);

  return (
    <>
      <h1 className="page-title">Events</h1>
      <SearchBar filters={draft} onChange={setDraft} onClear={() => setDraft(NO_FILTERS)} />
      {loading && (
        <div
          aria-label="Loading events"
          aria-busy="true"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-48" />
          ))}
        </div>
      )}
      {error && (
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="alert"
            className="card flex-1 border-accent bg-accent/10 font-semibold text-accent-dark"
          >
            {describeApiError(error).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <button type="button" className="btn btn-secondary" onClick={refresh}>
            Retry
          </button>
        </div>
      )}
      {data &&
        (data.data.length === 0 ? (
          <EmptyState title={filtered ? 'No events match your filters' : 'No upcoming events'}>
            {filtered ? 'Try fewer or wider filters.' : 'Check back soon.'}
          </EmptyState>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.data.map((event) => (
                <EventCard key={event.id} event={event} onBook={setBookingFor} />
              ))}
            </div>
            <Pagination
              page={data.page}
              total={data.total}
              limit={data.limit}
              onChange={(page) => setPageState({ filters, page })}
            />
          </>
        ))}
      {bookingFor && liveEvent && (
        <BookModal
          event={liveEvent}
          onClose={() => setBookingFor(null)}
          onStale={refresh}
          onBooked={(tickets) => {
            toast.push(
              `Booked ${tickets} ${tickets === 1 ? 'ticket' : 'tickets'} for ${bookingFor.name}`,
            );
            setBookingFor(null);
            refresh();
          }}
        />
      )}
    </>
  );
}
