import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../test/server';
import { apiError, page } from '../test/handlers';
import { makeEvent } from '../test/fixtures';
import { alice, API, renderApp } from '../test/renderApp';

const rock = makeEvent();

function mockList(events = [rock]) {
  server.use(http.get(`${API}/api/events`, () => HttpResponse.json(page(events))));
}

async function openModal(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('button', { name: /^book/i }));
  return screen.getByRole('dialog', { name: /book rock night/i });
}

describe('Book button on the event card', () => {
  it('is enabled for an upcoming event with seats', async () => {
    mockList();
    renderApp('/', alice);

    expect(await screen.findByRole('button', { name: /^book/i })).toBeEnabled();
  });

  it('is disabled with a visible reason when the event is sold out', async () => {
    mockList([makeEvent({ seatsAvailable: 0 })]);
    renderApp('/', alice);

    const button = await screen.findByRole('button', { name: /^book/i });
    expect(button).toBeDisabled();
    expect(screen.getAllByText('Sold out').length).toBeGreaterThan(0);
  });

  it('is disabled with a visible reason when the event has started', async () => {
    mockList([makeEvent({ startsAt: '2000-01-01T10:00:00.000Z' })]);
    renderApp('/', alice);

    const button = await screen.findByRole('button', { name: /^book/i });
    expect(button).toBeDisabled();
    expect(screen.getByText('Already started')).toBeInTheDocument();
  });
});

describe('booking modal', () => {
  it('opens with one ticket and the total for it', async () => {
    mockList();
    const { user } = renderApp('/', alice);

    const dialog = await openModal(user);

    expect(within(dialog).getByLabelText('Tickets')).toHaveValue(1);
    expect(within(dialog).getByText('Total: ₹19.99')).toBeInTheDocument();
  });

  it('steps the ticket count up and down and updates the total', async () => {
    mockList();
    const { user } = renderApp('/', alice);
    const dialog = await openModal(user);

    await user.click(within(dialog).getByRole('button', { name: /increase tickets/i }));
    await user.click(within(dialog).getByRole('button', { name: /increase tickets/i }));

    expect(within(dialog).getByLabelText('Tickets')).toHaveValue(3);
    expect(within(dialog).getByText('Total: ₹59.97')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /decrease tickets/i }));
    expect(within(dialog).getByText('Total: ₹39.98')).toBeInTheDocument();
  });

  it('cannot step below 1 or above the seats left', async () => {
    mockList([makeEvent({ seatsAvailable: 2 })]);
    const { user } = renderApp('/', alice);
    const dialog = await openModal(user);

    expect(within(dialog).getByRole('button', { name: /decrease tickets/i })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: /increase tickets/i }));

    expect(within(dialog).getByLabelText('Tickets')).toHaveValue(2);
    expect(within(dialog).getByRole('button', { name: /increase tickets/i })).toBeDisabled();
  });

  it.each([
    ['1.5', 'whole number'],
    ['0', 'between 1 and 12'],
    ['13', 'between 1 and 12'],
    ['', 'between 1 and 12'],
  ])('rejects "%s" tickets and disables the confirm button', async (typed, hint) => {
    mockList();
    const { user } = renderApp('/', alice);
    const dialog = await openModal(user);
    const input = within(dialog).getByLabelText('Tickets');

    await user.clear(input);
    if (typed) await user.type(input, typed);

    expect(within(dialog).getByText(new RegExp(hint))).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /confirm booking/i })).toBeDisabled();
  });

  it('accepts exactly the seats left', async () => {
    mockList();
    const { user } = renderApp('/', alice);
    const dialog = await openModal(user);
    const input = within(dialog).getByLabelText('Tickets');

    await user.clear(input);
    await user.type(input, '12');

    expect(within(dialog).getByRole('button', { name: /confirm booking/i })).toBeEnabled();
  });

  it('books, shows a message, closes, and refreshes the seats on the card', async () => {
    let seats = 12;
    let body: unknown;
    server.use(
      http.get(`${API}/api/events`, () =>
        HttpResponse.json(page([makeEvent({ seatsAvailable: seats })])),
      ),
      http.post(`${API}/api/events/${rock.id}/book`, async ({ request }) => {
        body = await request.json();
        seats = 10;
        return HttpResponse.json({ id: 'b1' }, { status: 201 });
      }),
    );
    const { user } = renderApp('/', alice);
    const dialog = await openModal(user);
    await user.click(within(dialog).getByRole('button', { name: /increase tickets/i }));

    await user.click(within(dialog).getByRole('button', { name: /confirm booking/i }));

    expect(await screen.findByText('10 seats left')).toBeInTheDocument();
    expect(body).toEqual({ tickets: 2 });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/booked 2 tickets for rock night/i);
  });

  it("shows the server's 422 message in the dialog and keeps it open", async () => {
    mockList();
    server.use(
      http.post(`${API}/api/events/${rock.id}/book`, () =>
        apiError(422, 'NOT_ENOUGH_SEATS', 'Only 1 seat left'),
      ),
    );
    const { user } = renderApp('/', alice);
    const dialog = await openModal(user);

    await user.click(within(dialog).getByRole('button', { name: /confirm booking/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Only 1 seat left');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /confirm booking/i })).toBeEnabled();
  });

  describe('when the seats left change while the modal is open', () => {
    /** The list answers with `seats` seats until the booking is refused, then with `after`. */
    function refuseBookingThenListSeats(before: number, after: number) {
      let seats = before;
      server.use(
        http.get(`${API}/api/events`, () =>
          HttpResponse.json(page([makeEvent({ seatsAvailable: seats })])),
        ),
        http.post(`${API}/api/events/${rock.id}/book`, () => {
          seats = after;
          return apiError(422, 'NOT_ENOUGH_SEATS', `Only ${after} seats left`);
        }),
      );
    }

    it('clamps the ticket count and the maximum to the new seat count after a 422', async () => {
      refuseBookingThenListSeats(5, 2);
      const { user } = renderApp('/', alice);
      const dialog = await openModal(user);
      for (let i = 0; i < 4; i++) {
        await user.click(within(dialog).getByRole('button', { name: /increase tickets/i }));
      }
      expect(within(dialog).getByLabelText('Tickets')).toHaveValue(5);

      await user.click(within(dialog).getByRole('button', { name: /confirm booking/i }));

      await waitFor(() => expect(within(dialog).getByLabelText('Tickets')).toHaveValue(2));
      expect(within(dialog).getByLabelText('Tickets')).toHaveAttribute('max', '2');
      expect(within(dialog).getByRole('button', { name: /increase tickets/i })).toBeDisabled();
      expect(within(dialog).getByText('2 seats left')).toBeInTheDocument();
      expect(within(dialog).getByText('Total: ₹39.98')).toBeInTheDocument();
      expect(within(dialog).getByRole('alert')).toHaveTextContent('Only 2 seats left');
    });

    it('keeps a count that still fits', async () => {
      refuseBookingThenListSeats(5, 4);
      const { user } = renderApp('/', alice);
      const dialog = await openModal(user);
      await user.click(within(dialog).getByRole('button', { name: /increase tickets/i }));

      await user.click(within(dialog).getByRole('button', { name: /confirm booking/i }));

      expect(await within(dialog).findByText('4 seats left')).toBeInTheDocument();
      expect(within(dialog).getByLabelText('Tickets')).toHaveValue(2);
    });

    it('says sold out and cannot be confirmed when no seats are left', async () => {
      refuseBookingThenListSeats(3, 0);
      const { user } = renderApp('/', alice);
      const dialog = await openModal(user);

      await user.click(within(dialog).getByRole('button', { name: /confirm booking/i }));

      expect(await within(dialog).findByText('Sold out')).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: /confirm booking/i })).toBeDisabled();
      expect(within(dialog).getByRole('button', { name: /increase tickets/i })).toBeDisabled();
    });
  });

  it("shows the server's 400 message in the dialog", async () => {
    mockList();
    server.use(
      http.post(`${API}/api/events/${rock.id}/book`, () =>
        apiError(400, 'VALIDATION_ERROR', 'tickets: Tickets must be a whole number'),
      ),
    );
    const { user } = renderApp('/', alice);
    const dialog = await openModal(user);

    await user.click(within(dialog).getByRole('button', { name: /confirm booking/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Tickets: Tickets must be a whole number',
    );
  });

  it('disables the confirm button while the booking is being sent', async () => {
    mockList();
    let release: () => void = () => {};
    server.use(
      http.post(`${API}/api/events/${rock.id}/book`, async () => {
        await new Promise<void>((resolve) => (release = resolve));
        return HttpResponse.json({ id: 'b1' }, { status: 201 });
      }),
    );
    const { user } = renderApp('/', alice);
    const dialog = await openModal(user);

    await user.click(within(dialog).getByRole('button', { name: /confirm booking/i }));

    expect(await within(dialog).findByRole('button', { name: /booking…/i })).toBeDisabled();
    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('closes with Cancel and with Escape, and focus returns to the Book button', async () => {
    mockList();
    const { user } = renderApp('/', alice);
    const dialog = await openModal(user);

    await user.click(within(dialog).getByRole('button', { name: /^cancel$/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await openModal(user);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^book/i })).toHaveFocus();
  });
});
