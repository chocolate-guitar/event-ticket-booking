import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { formatDateTime } from '../lib/format';
import { server } from '../test/server';
import { apiError, page } from '../test/handlers';
import { makeBooking } from '../test/fixtures';
import { alice, API, renderApp } from '../test/renderApp';

function mockMine(bookings = [makeBooking()]) {
  server.use(http.get(`${API}/api/bookings/me`, () => HttpResponse.json(page(bookings))));
}

describe('my bookings page', () => {
  it('shows a loading skeleton first', async () => {
    let release: () => void = () => {};
    let requested = false;
    server.use(
      http.get(`${API}/api/bookings/me`, async () => {
        requested = true;
        await new Promise<void>((resolve) => (release = resolve));
        return HttpResponse.json(page([makeBooking()]));
      }),
    );
    renderApp('/bookings', alice);

    expect(screen.getByLabelText(/loading bookings/i)).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => expect(requested).toBe(true));
    release();
    expect(await screen.findByRole('heading', { name: 'Rock Night' })).toBeInTheDocument();
  });

  it('shows the event, tickets, prices, status and dates of each booking', async () => {
    mockMine();
    renderApp('/bookings', alice);

    const card = (await screen.findByRole('heading', { name: 'Rock Night' })).closest('article')!;
    expect(within(card).getByText('Grand Hall')).toBeInTheDocument();
    expect(within(card).getByText(formatDateTime('2090-06-15T14:30:00.000Z'))).toBeInTheDocument();
    expect(within(card).getByText('2 tickets')).toBeInTheDocument();
    expect(within(card).getByText('₹19.99 each')).toBeInTheDocument();
    expect(within(card).getByText('Total ₹39.98')).toBeInTheDocument();
    expect(within(card).getByText('Confirmed')).toBeInTheDocument();
    expect(
      within(card).getByText(`Booked ${formatDateTime('2090-01-02T09:15:00.000Z')}`),
    ).toBeInTheDocument();
  });

  it('shows a Cancel button only on bookings that can be cancelled', async () => {
    mockMine([
      makeBooking({ id: 'b-open', event: { ...makeBooking().event, name: 'Open One' } }),
      makeBooking({
        id: 'b-cancelled',
        status: 'CANCELLED',
        canCancel: false,
        event: { ...makeBooking().event, name: 'Cancelled One' },
      }),
      makeBooking({
        id: 'b-past',
        canCancel: false,
        event: { ...makeBooking().event, name: 'Past One' },
      }),
    ]);
    renderApp('/bookings', alice);

    await screen.findByRole('heading', { name: 'Open One' });
    expect(screen.getAllByRole('button', { name: /cancel booking/i })).toHaveLength(1);
    const cancelled = screen.getByRole('heading', { name: 'Cancelled One' }).closest('article')!;
    expect(within(cancelled).getByText('Cancelled')).toBeInTheDocument();
    expect(within(cancelled).queryByRole('button')).not.toBeInTheDocument();
  });

  it('asks for confirmation, and "Keep booking" sends nothing', async () => {
    mockMine();
    const cancelled = vi.fn();
    server.use(
      http.post(
        `${API}/api/bookings/${makeBooking().id}/cancel`,
        () => (cancelled(), HttpResponse.json({})),
      ),
    );
    const { user } = renderApp('/bookings', alice);

    await user.click(await screen.findByRole('button', { name: /cancel booking/i }));
    const dialog = screen.getByRole('dialog', { name: /cancel this booking/i });
    expect(dialog).toHaveTextContent('Rock Night');
    await user.click(within(dialog).getByRole('button', { name: /keep booking/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(cancelled).not.toHaveBeenCalled();
  });

  it('cancels after confirmation, shows a message and refreshes the list', async () => {
    let status: 'CONFIRMED' | 'CANCELLED' = 'CONFIRMED';
    server.use(
      http.get(`${API}/api/bookings/me`, () =>
        HttpResponse.json(page([makeBooking({ status, canCancel: status === 'CONFIRMED' })])),
      ),
      http.post(`${API}/api/bookings/${makeBooking().id}/cancel`, () => {
        status = 'CANCELLED';
        return HttpResponse.json({ id: makeBooking().id, status });
      }),
    );
    const { user } = renderApp('/bookings', alice);

    await user.click(await screen.findByRole('button', { name: /cancel booking/i }));
    await user.click(screen.getByRole('button', { name: /yes, cancel booking/i }));

    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/booking cancelled/i);
  });

  it.each([
    [409, 'BOOKING_ALREADY_CANCELLED', 'Booking is already cancelled'],
    [422, 'CANCELLATION_CLOSED', 'The event has already started'],
    [403, 'FORBIDDEN', 'You can only cancel your own bookings'],
  ])("shows the server's %s message in the dialog", async (status, code, message) => {
    mockMine();
    server.use(
      http.post(`${API}/api/bookings/${makeBooking().id}/cancel`, () =>
        apiError(status, code, message),
      ),
    );
    const { user } = renderApp('/bookings', alice);

    await user.click(await screen.findByRole('button', { name: /cancel booking/i }));
    await user.click(screen.getByRole('button', { name: /yes, cancel booking/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('shows an empty state with a link to the events', async () => {
    mockMine([]);
    renderApp('/bookings', alice);

    expect(await screen.findByRole('heading', { name: /no bookings yet/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /browse events/i })).toBeInTheDocument();
  });

  it('shows a load error with Retry', async () => {
    let calls = 0;
    server.use(
      http.get(`${API}/api/bookings/me`, () => {
        calls += 1;
        return calls === 1
          ? apiError(500, 'INTERNAL_ERROR', 'Boom')
          : HttpResponse.json(page([makeBooking()]));
      }),
    );
    const { user } = renderApp('/bookings', alice);

    expect(await screen.findByRole('alert')).toHaveTextContent('Boom');
    await user.click(screen.getByRole('button', { name: /retry/i }));

    expect(await screen.findByRole('heading', { name: 'Rock Night' })).toBeInTheDocument();
  });

  it('pages through the bookings', async () => {
    const asked: string[] = [];
    server.use(
      http.get(`${API}/api/bookings/me`, ({ request }) => {
        const n = Number(new URL(request.url).searchParams.get('page') ?? 1);
        asked.push(String(n));
        return HttpResponse.json(
          page([makeBooking({ id: `b-${n}` })], { total: 25, page: n, limit: 10 }),
        );
      }),
    );
    const { user } = renderApp('/bookings', alice);

    await screen.findByText('Page 1 of 3');
    await user.click(screen.getByRole('button', { name: /next/i }));

    expect(await screen.findByText('Page 2 of 3')).toBeInTheDocument();
    expect(asked).toEqual(['1', '2']);
  });
});
