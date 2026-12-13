import { useCallback, useState } from 'react';
import { listEvents } from '../api/events';
import { EventCard } from '../components/EventCard';
import { Pagination } from '../components/Pagination';
import { EmptyState, ErrorMessage, Skeleton } from '../components/ui';
import { useApiData } from '../lib/useApiData';

export function EventsPage() {
  const [pageNumber, setPageNumber] = useState(1);
  const load = useCallback(() => listEvents(pageNumber), [pageNumber]);
  const { data, error, loading, refresh } = useApiData(load);

  return (
    <>
      <h1 className="page-title">Events</h1>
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
          <ErrorMessage>{error.message}</ErrorMessage>
          <button type="button" className="btn btn-secondary" onClick={refresh}>
            Retry
          </button>
        </div>
      )}
      {data &&
        (data.data.length === 0 ? (
          <EmptyState title="No upcoming events">Check back soon.</EmptyState>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.data.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
            <Pagination
              page={data.page}
              total={data.total}
              limit={data.limit}
              onChange={setPageNumber}
            />
          </>
        ))}
    </>
  );
}
