import { usePageTitle } from '../lib/usePageTitle';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { listMyBookings } from '../api/bookings';
import type { MyBookingDto } from '../api/types';
import { BookingCard } from '../components/BookingCard';
import { CancelDialog } from '../components/CancelDialog';
import { Pagination } from '../components/Pagination';
import { useToast } from '../components/Toast';
import { EmptyState, ErrorMessage, Skeleton } from '../components/ui';
import { useApiData } from '../lib/useApiData';

export function BookingsPage() {
  usePageTitle('My bookings');
  const toast = useToast();
  const [pageNumber, setPageNumber] = useState(1);
  const [cancelling, setCancelling] = useState<MyBookingDto | null>(null);
  const load = useCallback(() => listMyBookings(pageNumber), [pageNumber]);
  const { data, error, loading, refresh } = useApiData(load);

  return (
    <>
      <h1 className="page-title">My bookings</h1>
      {loading && (
        <div
          aria-label="Loading bookings"
          aria-busy="true"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 3 }, (_, i) => (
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
          <EmptyState title="No bookings yet">
            <Link to="/" className="font-bold text-accent-dark underline">
              Browse events
            </Link>{' '}
            and book your first ticket.
          </EmptyState>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.data.map((booking) => (
                <BookingCard key={booking.id} booking={booking} onCancel={setCancelling} />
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
      {cancelling && (
        <CancelDialog
          booking={cancelling}
          onClose={() => setCancelling(null)}
          onCancelled={() => {
            toast.push(`Booking cancelled for ${cancelling.event.name}`);
            setCancelling(null);
            refresh();
          }}
        />
      )}
    </>
  );
}
