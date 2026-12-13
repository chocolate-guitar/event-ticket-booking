import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../test/server';
import { apiError, page } from '../test/handlers';
import { makeEvent } from '../test/fixtures';
import { API, boss, renderApp } from '../test/renderApp';

const rock = makeEvent();

function mockList(events = [rock]) {
  server.use(http.get(`${API}/api/events`, () => HttpResponse.json(page(events))));
}

async function openCreate(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('button', { name: /create event/i }));
  return screen.getByRole('dialog', { name: /create event/i });
}

async function fillCreate(user: ReturnType<typeof renderApp>['user'], dialog: HTMLElement) {
  await user.type(within(dialog).getByLabelText('Code'), 'JAZZ-1');
  await user.type(within(dialog).getByLabelText('Name'), 'Jazz Evening');
  await user.type(within(dialog).getByLabelText('Venue'), 'Blue Room');
  await user.type(within(dialog).getByLabelText('Category'), 'Music');
  fireEvent.change(within(dialog).getByLabelText('Starts at'), {
    target: { value: '2090-06-15T19:00' },
  });
  await user.type(within(dialog).getByLabelText('Price (₹)'), '19.99');
  await user.type(within(dialog).getByLabelText('Seats'), '50');
}

describe('admin page: list', () => {
  it('lists the events with Edit, Add seats and Delete for each', async () => {
    mockList();
    renderApp('/admin', boss);

    expect(await screen.findByRole('heading', { name: 'Rock Night' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Rock Night' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add seats to Rock Night' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Rock Night' })).toBeInTheDocument();
  });
});

describe('admin page: started events', () => {
  const started = makeEvent({
    id: '22222222-2222-4222-8222-222222222222',
    code: 'OLD-1',
    name: 'Old Gig',
    startsAt: '2000-01-01T10:00:00.000Z',
  });
  const cardOf = (name: string) => screen.getByRole('heading', { name }).closest('article')!;

  it('asks for every event, started or not, with includePast=true', async () => {
    let query: URLSearchParams | undefined;
    server.use(
      http.get(`${API}/api/events`, ({ request }) => {
        query = new URL(request.url).searchParams;
        return HttpResponse.json(page([rock]));
      }),
    );
    renderApp('/admin', boss);

    await screen.findByRole('heading', { name: 'Rock Night' });
    expect(query?.get('includePast')).toBe('true');
    expect(query?.get('page')).toBe('1');
  });

  it('labels a started event "Started", labels an upcoming one nothing, and keeps the actions', async () => {
    mockList([rock, started]);
    renderApp('/admin', boss);

    await screen.findByRole('heading', { name: 'Old Gig' });
    expect(within(cardOf('Old Gig')).getByText('Started')).toBeInTheDocument();
    expect(within(cardOf('Rock Night')).queryByText('Started')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Old Gig' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Add seats to Old Gig' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Delete Old Gig' })).toBeEnabled();
  });

  it('says "No events yet" when there are none at all', async () => {
    mockList([]);
    renderApp('/admin', boss);

    expect(await screen.findByText('No events yet')).toBeInTheDocument();
  });
});

describe('public events page', () => {
  it('does not ask for past events', async () => {
    let query: URLSearchParams | undefined;
    server.use(
      http.get(`${API}/api/events`, ({ request }) => {
        query = new URL(request.url).searchParams;
        return HttpResponse.json(page([rock]));
      }),
    );
    renderApp('/', boss);

    await screen.findByRole('heading', { name: 'Rock Night' });
    expect(query?.has('includePast')).toBe(false);
    expect(screen.queryByText('Started')).not.toBeInTheDocument();
  });
});

describe('admin page: create event', () => {
  it('asks for every field and sends nothing when the form is empty', async () => {
    mockList();
    const posted = vi.fn();
    server.use(http.post(`${API}/api/events`, () => (posted(), HttpResponse.json({}))));
    const { user } = renderApp('/admin', boss);
    const dialog = await openCreate(user);

    await user.click(within(dialog).getByRole('button', { name: /^create event$/i }));

    for (const text of [
      'Code is required',
      'Name is required',
      'Venue is required',
      'Category is required',
      'Start time is required',
      'Price is required',
      'Seats is required',
    ]) {
      expect(within(dialog).getByText(text)).toBeInTheDocument();
    }
    expect(posted).not.toHaveBeenCalled();
  });

  it.each([
    ['19.999', 'Price must have at most 2 decimal places'],
    ['-5', 'Price must be a number like 19.99'],
    ['abc', 'Price must be a number like 19.99'],
  ])('rejects the price "%s" before sending', async (price, message) => {
    mockList();
    const { user } = renderApp('/admin', boss);
    const dialog = await openCreate(user);
    await fillCreate(user, dialog);
    await user.clear(within(dialog).getByLabelText('Price (₹)'));
    await user.type(within(dialog).getByLabelText('Price (₹)'), price);

    await user.click(within(dialog).getByRole('button', { name: /^create event$/i }));

    expect(within(dialog).getByText(message)).toBeInTheDocument();
  });

  it('rejects seats that are not a whole number', async () => {
    mockList();
    const { user } = renderApp('/admin', boss);
    const dialog = await openCreate(user);
    await fillCreate(user, dialog);
    await user.clear(within(dialog).getByLabelText('Seats'));
    await user.type(within(dialog).getByLabelText('Seats'), '2.5');

    await user.click(within(dialog).getByRole('button', { name: /^create event$/i }));

    expect(
      within(dialog).getByText('Seats must be a whole number from 0 to 1,000,000'),
    ).toBeInTheDocument();
  });

  it('sends the event with a full ISO start time and a numeric price, then closes and refreshes', async () => {
    let body: unknown;
    let created = false;
    server.use(
      http.get(`${API}/api/events`, () =>
        HttpResponse.json(
          page(created ? [rock, makeEvent({ id: 'x', name: 'Jazz Evening' })] : [rock]),
        ),
      ),
      http.post(`${API}/api/events`, async ({ request }) => {
        body = await request.json();
        created = true;
        return HttpResponse.json(makeEvent({ id: 'x' }), { status: 201 });
      }),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openCreate(user);
    await fillCreate(user, dialog);

    await user.click(within(dialog).getByRole('button', { name: /^create event$/i }));

    expect(await screen.findByRole('heading', { name: 'Jazz Evening' })).toBeInTheDocument();
    // 19:00 local in the test zone (Asia/Kolkata, UTC+05:30) is 13:30 UTC.
    expect(body).toEqual({
      code: 'JAZZ-1',
      name: 'Jazz Evening',
      venue: 'Blue Room',
      category: 'Music',
      startsAt: '2090-06-15T13:30:00.000Z',
      price: 19.99,
      seatsAvailable: 50,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/event created/i);
  });

  it('shows the 409 message when the code already exists, and keeps the form', async () => {
    mockList();
    server.use(
      http.post(`${API}/api/events`, () =>
        apiError(409, 'EVENT_CODE_ALREADY_EXISTS', 'An event with code JAZZ-1 already exists'),
      ),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openCreate(user);
    await fillCreate(user, dialog);

    await user.click(within(dialog).getByRole('button', { name: /^create event$/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'An event with code JAZZ-1 already exists',
    );
    expect(within(dialog).getByLabelText('Code')).toHaveValue('JAZZ-1');
  });

  it('shows a 400 message from the server', async () => {
    mockList();
    server.use(
      http.post(`${API}/api/events`, () =>
        apiError(400, 'EVENT_IN_THE_PAST', 'Start time must be in the future'),
      ),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openCreate(user);
    await fillCreate(user, dialog);

    await user.click(within(dialog).getByRole('button', { name: /^create event$/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Start time must be in the future',
    );
  });
});

describe('admin page: start time picker', () => {
  // Only Date is faked, so MSW and user-event keep their real timers. Asia/Kolkata is UTC+05:30.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2030-03-10T13:30:45.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('greys out the past in the create form: min is the current local time', async () => {
    mockList();
    const { user } = renderApp('/admin', boss);
    const dialog = await openCreate(user);

    expect(within(dialog).getByLabelText('Starts at')).toHaveAttribute('min', '2030-03-10T19:00');
  });

  it('does the same in the edit form', async () => {
    mockList();
    const { user } = renderApp('/admin', boss);
    await user.click(await screen.findByRole('button', { name: 'Edit Rock Night' }));
    const dialog = screen.getByRole('dialog', { name: /edit rock night/i });

    expect(within(dialog).getByLabelText('Starts at')).toHaveAttribute('min', '2030-03-10T19:00');
  });

  it('caps the picker 730 days ahead in the create form: max is now plus 730 days, local time', async () => {
    mockList();
    const { user } = renderApp('/admin', boss);
    const dialog = await openCreate(user);

    // 2030-03-10 + 730 days is 2032-03-09: 2032 is a leap year.
    expect(within(dialog).getByLabelText('Starts at')).toHaveAttribute('max', '2032-03-09T19:00');
  });

  it('does the same in the edit form', async () => {
    mockList();
    const { user } = renderApp('/admin', boss);
    await user.click(await screen.findByRole('button', { name: 'Edit Rock Night' }));
    const dialog = screen.getByRole('dialog', { name: /edit rock night/i });

    expect(within(dialog).getByLabelText('Starts at')).toHaveAttribute('max', '2032-03-09T19:00');
  });

  it('still sends a start beyond the limit to the server, which owns the rule', async () => {
    mockList();
    let body: { startsAt?: string } = {};
    server.use(
      http.post(`${API}/api/events`, async ({ request }) => {
        body = (await request.json()) as { startsAt?: string };
        return apiError(400, 'EVENT_TOO_FAR_AHEAD', 'An event can start at most 730 days from now');
      }),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openCreate(user);
    await fillCreate(user, dialog);
    fireEvent.change(within(dialog).getByLabelText('Starts at'), {
      target: { value: '2040-01-01T10:00' },
    });

    await user.click(within(dialog).getByRole('button', { name: /^create event$/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('at most 730 days');
    expect(body.startsAt).toBe('2040-01-01T04:30:00.000Z');
  });

  it('still sends a past time to the server, which owns the rule', async () => {
    mockList();
    let body: { startsAt?: string } = {};
    server.use(
      http.post(`${API}/api/events`, async ({ request }) => {
        body = (await request.json()) as { startsAt?: string };
        return apiError(400, 'EVENT_IN_THE_PAST', 'startsAt: must be in the future');
      }),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openCreate(user);
    await fillCreate(user, dialog);
    fireEvent.change(within(dialog).getByLabelText('Starts at'), {
      target: { value: '2020-01-01T10:00' },
    });

    await user.click(within(dialog).getByRole('button', { name: /^create event$/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('must be in the future');
    expect(body.startsAt).toBe('2020-01-01T04:30:00.000Z');
  });
});

describe('admin page: edit event', () => {
  async function openEdit(user: ReturnType<typeof renderApp>['user']) {
    await user.click(await screen.findByRole('button', { name: 'Edit Rock Night' }));
    return screen.getByRole('dialog', { name: /edit rock night/i });
  }

  it('is filled with the current values, the start time in local time, and has no seats field', async () => {
    mockList();
    const { user } = renderApp('/admin', boss);
    const dialog = await openEdit(user);

    expect(within(dialog).getByLabelText('Code')).toHaveValue('ROCK-1');
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Rock Night');
    expect(within(dialog).getByLabelText('Starts at')).toHaveValue('2090-06-15T20:00');
    expect(within(dialog).getByLabelText('Price (₹)')).toHaveValue('19.99');
    expect(within(dialog).queryByLabelText('Seats')).not.toBeInTheDocument();
  });

  it('sends only the fields that changed', async () => {
    mockList();
    let body: unknown;
    server.use(
      http.put(`${API}/api/events/${rock.id}`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(rock);
      }),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openEdit(user);
    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), 'Rock Night II');

    await user.click(within(dialog).getByRole('button', { name: /save changes/i }));

    await waitFor(() => expect(body).toEqual({ name: 'Rock Night II' }));
    expect(screen.getByRole('status')).toHaveTextContent(/event updated/i);
  });

  it('sends a changed start time as a full ISO string with a timezone', async () => {
    mockList();
    let body: unknown;
    server.use(
      http.put(`${API}/api/events/${rock.id}`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(rock);
      }),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openEdit(user);
    fireEvent.change(within(dialog).getByLabelText('Starts at'), {
      target: { value: '2090-07-01T10:15' },
    });

    await user.click(within(dialog).getByRole('button', { name: /save changes/i }));

    await waitFor(() => expect(body).toEqual({ startsAt: '2090-07-01T04:45:00.000Z' }));
  });

  it('says so, and sends nothing, when nothing was changed', async () => {
    mockList();
    const put = vi.fn();
    server.use(http.put(`${API}/api/events/${rock.id}`, () => (put(), HttpResponse.json(rock))));
    const { user } = renderApp('/admin', boss);
    const dialog = await openEdit(user);

    await user.click(within(dialog).getByRole('button', { name: /save changes/i }));

    expect(within(dialog).getByRole('alert')).toHaveTextContent(/change at least one field/i);
    expect(put).not.toHaveBeenCalled();
  });

  it('shows the 409 message when the new code is taken', async () => {
    mockList();
    server.use(
      http.put(`${API}/api/events/${rock.id}`, () =>
        apiError(409, 'EVENT_CODE_ALREADY_EXISTS', 'An event with code JAZZ-1 already exists'),
      ),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openEdit(user);
    await user.clear(within(dialog).getByLabelText('Code'));
    await user.type(within(dialog).getByLabelText('Code'), 'JAZZ-1');

    await user.click(within(dialog).getByRole('button', { name: /save changes/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('already exists');
  });
});

describe('admin page: add seats', () => {
  async function openAddSeats(user: ReturnType<typeof renderApp>['user']) {
    await user.click(await screen.findByRole('button', { name: 'Add seats to Rock Night' }));
    return screen.getByRole('dialog', { name: /add seats to rock night/i });
  }

  it('sends the number of seats and shows the new count', async () => {
    let seats = 12;
    let body: unknown;
    server.use(
      http.get(`${API}/api/events`, () =>
        HttpResponse.json(page([makeEvent({ seatsAvailable: seats })])),
      ),
      http.post(`${API}/api/events/${rock.id}/add-seats`, async ({ request }) => {
        body = await request.json();
        seats = 32;
        return HttpResponse.json(makeEvent({ seatsAvailable: seats }));
      }),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openAddSeats(user);

    await user.type(within(dialog).getByLabelText('Seats to add'), '20');
    await user.click(within(dialog).getByRole('button', { name: /^add seats$/i }));

    expect(await screen.findByText('32 seats left')).toBeInTheDocument();
    expect(body).toEqual({ seats: 20 });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([['0'], ['1.5'], ['1000001'], ['']])(
    'rejects "%s" seats before sending',
    async (typed) => {
      mockList();
      const { user } = renderApp('/admin', boss);
      const dialog = await openAddSeats(user);
      if (typed) await user.type(within(dialog).getByLabelText('Seats to add'), typed);

      await user.click(within(dialog).getByRole('button', { name: /^add seats$/i }));

      expect(
        within(dialog).getByText('Seats to add must be a whole number from 1 to 1,000,000'),
      ).toBeInTheDocument();
    },
  );

  it("shows the server's 400 message when the ceiling would be passed", async () => {
    mockList();
    server.use(
      http.post(`${API}/api/events/${rock.id}/add-seats`, () =>
        apiError(400, 'SEATS_LIMIT_EXCEEDED', 'An event can have at most 1,000,000 seats'),
      ),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openAddSeats(user);
    await user.type(within(dialog).getByLabelText('Seats to add'), '999999');

    await user.click(within(dialog).getByRole('button', { name: /^add seats$/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('at most 1,000,000 seats');
  });
});

describe('admin page: delete event', () => {
  async function openDelete(user: ReturnType<typeof renderApp>['user']) {
    await user.click(await screen.findByRole('button', { name: 'Delete Rock Night' }));
    return screen.getByRole('dialog', { name: /delete rock night/i });
  }

  it('asks first, and Keep event sends nothing', async () => {
    mockList();
    const deleted = vi.fn();
    server.use(
      http.delete(
        `${API}/api/events/${rock.id}`,
        () => (deleted(), new HttpResponse(null, { status: 204 })),
      ),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openDelete(user);

    await user.click(within(dialog).getByRole('button', { name: /keep event/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleted).not.toHaveBeenCalled();
  });

  it('deletes after confirmation (204), shows a message and refreshes the list', async () => {
    let gone = false;
    server.use(
      http.get(`${API}/api/events`, () => HttpResponse.json(page(gone ? [] : [rock]))),
      http.delete(`${API}/api/events/${rock.id}`, () => {
        gone = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openDelete(user);

    await user.click(within(dialog).getByRole('button', { name: /yes, delete event/i }));

    expect(await screen.findByRole('heading', { name: /no events yet/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/event deleted/i);
  });

  it('shows the 409 message when the event has bookings, and keeps the event', async () => {
    mockList();
    server.use(
      http.delete(`${API}/api/events/${rock.id}`, () =>
        apiError(409, 'EVENT_HAS_BOOKINGS', 'This event has bookings and cannot be deleted'),
      ),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openDelete(user);

    await user.click(within(dialog).getByRole('button', { name: /yes, delete event/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "This event has bookings, including cancelled ones, so it can't be deleted. Its history is kept.",
    );
    expect(screen.getByRole('heading', { name: 'Rock Night' })).toBeInTheDocument();
  });

  it("shows the server's own message for any other failure", async () => {
    mockList();
    server.use(
      http.delete(`${API}/api/events/${rock.id}`, () =>
        apiError(404, 'EVENT_NOT_FOUND', 'Event not found'),
      ),
    );
    const { user } = renderApp('/admin', boss);
    const dialog = await openDelete(user);

    await user.click(within(dialog).getByRole('button', { name: /yes, delete event/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Event not found');
  });
});
