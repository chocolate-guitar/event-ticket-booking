import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { formatDateTime } from '../lib/format';
import { server } from '../test/server';
import { apiError, page } from '../test/handlers';
import { makeEvent } from '../test/fixtures';
import { alice, API, renderApp } from '../test/renderApp';

describe('events dashboard', () => {
  it('shows a loading skeleton, then the events as cards', async () => {
    let release: () => void = () => {};
    let requested = false;
    server.use(
      http.get(`${API}/api/events`, async () => {
        requested = true;
        await new Promise<void>((resolve) => (release = resolve));
        return HttpResponse.json(page([makeEvent()]));
      }),
    );
    renderApp('/', alice);

    expect(screen.getByLabelText(/loading events/i)).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => expect(requested).toBe(true));
    release();

    expect(await screen.findByRole('heading', { name: 'Rock Night' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/loading events/i)).not.toBeInTheDocument();
  });

  it('shows name, venue, category, local date and time, formatted price and seats left', async () => {
    server.use(http.get(`${API}/api/events`, () => HttpResponse.json(page([makeEvent()]))));
    renderApp('/', alice);

    const card = (await screen.findByRole('heading', { name: 'Rock Night' })).closest('article')!;
    expect(within(card).getByText('Grand Hall')).toBeInTheDocument();
    expect(within(card).getByText('Music')).toBeInTheDocument();
    expect(within(card).getByText(formatDateTime('2090-06-15T14:30:00.000Z'))).toBeInTheDocument();
    expect(within(card).getByText('$19.99')).toBeInTheDocument();
    expect(within(card).getByText('12 seats left')).toBeInTheDocument();
  });

  it('says "1 seat left" in the singular and shows a free event as $0.00', async () => {
    server.use(
      http.get(`${API}/api/events`, () =>
        HttpResponse.json(page([makeEvent({ seatsAvailable: 1, price: 0 })])),
      ),
    );
    renderApp('/', alice);

    expect(await screen.findByText('1 seat left')).toBeInTheDocument();
    expect(screen.getByText('$0.00')).toBeInTheDocument();
  });

  it('shows an empty state when there are no upcoming events', async () => {
    server.use(http.get(`${API}/api/events`, () => HttpResponse.json(page([]))));
    renderApp('/', alice);

    expect(await screen.findByRole('heading', { name: /no upcoming events/i })).toBeInTheDocument();
  });

  it('shows the error and a Retry button that loads again', async () => {
    let calls = 0;
    server.use(
      http.get(`${API}/api/events`, () => {
        calls += 1;
        return calls === 1
          ? apiError(500, 'INTERNAL_ERROR', 'Something went wrong')
          : HttpResponse.json(page([makeEvent()]));
      }),
    );
    const { user } = renderApp('/', alice);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    await user.click(screen.getByRole('button', { name: /retry/i }));

    expect(await screen.findByRole('heading', { name: 'Rock Night' })).toBeInTheDocument();
  });
});

describe('events pagination', () => {
  function paged() {
    const requested: string[] = [];
    server.use(
      http.get(`${API}/api/events`, ({ request }) => {
        const n = Number(new URL(request.url).searchParams.get('page') ?? '1');
        requested.push(String(n));
        return HttpResponse.json(
          page([makeEvent({ id: `id-${n}`, name: `Event on page ${n}` })], {
            total: 25,
            page: n,
            limit: 10,
          }),
        );
      }),
    );
    return requested;
  }

  it('shows no pager when everything fits on one page', async () => {
    server.use(http.get(`${API}/api/events`, () => HttpResponse.json(page([makeEvent()]))));
    renderApp('/', alice);

    await screen.findByRole('heading', { name: 'Rock Night' });
    expect(screen.queryByRole('navigation', { name: /pagination/i })).not.toBeInTheDocument();
  });

  it('starts on page 1 of 3 with Previous disabled', async () => {
    paged();
    renderApp('/', alice);

    expect(await screen.findByText('Page 1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /next/i })).toBeEnabled();
  });

  it('asks the server for the next page and for the previous one again', async () => {
    const requested = paged();
    const { user } = renderApp('/', alice);
    await screen.findByText('Page 1 of 3');

    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(await screen.findByText('Event on page 2')).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /previous/i }));
    expect(await screen.findByText('Event on page 1')).toBeInTheDocument();
    expect(requested).toEqual(['1', '2', '1']);
  });

  it('disables Next on the last page', async () => {
    paged();
    const { user } = renderApp('/', alice);
    await screen.findByText('Page 1 of 3');
    await user.click(screen.getByRole('button', { name: /next/i }));
    await screen.findByText('Page 2 of 3');
    await user.click(screen.getByRole('button', { name: /next/i }));

    expect(await screen.findByText('Page 3 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /next/i })).toBeDisabled();
  });
});
