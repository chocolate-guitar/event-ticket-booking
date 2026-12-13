import { fireEvent, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../test/server';
import { apiError, page } from '../test/handlers';
import { makeEvent } from '../test/fixtures';
import { alice, API, renderApp } from '../test/renderApp';

/** Answers the list with one event and the search with the given response; records search URLs. */
function mockEndpoints(
  search: () => Response = () => HttpResponse.json(page([makeEvent({ name: 'Found It' })])),
) {
  const searches: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/api/events`, () => HttpResponse.json(page([makeEvent()]))),
    http.get(`${API}/api/events/search`, ({ request }) => {
      searches.push(new URL(request.url).searchParams);
      return search();
    }),
  );
  return searches;
}

const last = (list: URLSearchParams[]) => list[list.length - 1];

describe('search and filter bar', () => {
  it('has a labelled field for every filter', async () => {
    mockEndpoints();
    renderApp('/', alice);
    await screen.findByRole('heading', { name: 'Rock Night' });

    for (const label of [
      'Name',
      'Venue',
      'Category',
      'From date',
      'To date',
      'Min price (₹)',
      'Max price (₹)',
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
  });

  it('uses the search endpoint with the typed name and shows the results', async () => {
    const searches = mockEndpoints();
    const { user } = renderApp('/', alice);
    await screen.findByRole('heading', { name: 'Rock Night' });

    await user.type(screen.getByLabelText('Name'), 'rock');

    expect(await screen.findByRole('heading', { name: 'Found It' })).toBeInTheDocument();
    expect(last(searches)?.get('name')).toBe('rock');
    expect(last(searches)?.get('page')).toBe('1');
  });

  it('sends venue and category too', async () => {
    const searches = mockEndpoints();
    const { user } = renderApp('/', alice);
    await screen.findByRole('heading', { name: 'Rock Night' });

    await user.type(screen.getByLabelText('Venue'), 'Hall');
    await user.type(screen.getByLabelText('Category'), 'Music');

    await screen.findByRole('heading', { name: 'Found It' });
    await vi.waitFor(() => {
      expect(last(searches)?.get('venue')).toBe('Hall');
      expect(last(searches)?.get('category')).toBe('Music');
    });
  });

  it('sends the date range as full ISO strings with a timezone, dateTo being the end of that local day', async () => {
    const searches = mockEndpoints();
    renderApp('/', alice);
    await screen.findByRole('heading', { name: 'Rock Night' });

    fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2090-06-15' } });
    fireEvent.change(screen.getByLabelText('To date'), { target: { value: '2090-06-20' } });

    await vi.waitFor(() => {
      expect(last(searches)?.get('dateFrom')).toBe('2090-06-14T18:30:00.000Z');
      expect(last(searches)?.get('dateTo')).toBe('2090-06-20T18:29:59.999Z');
    });
  });

  it('sends the prices as decimals', async () => {
    const searches = mockEndpoints();
    const { user } = renderApp('/', alice);
    await screen.findByRole('heading', { name: 'Rock Night' });

    await user.type(screen.getByLabelText('Min price (₹)'), '10');
    await user.type(screen.getByLabelText('Max price (₹)'), '25.5');

    await vi.waitFor(() => {
      expect(last(searches)?.get('minPrice')).toBe('10');
      expect(last(searches)?.get('maxPrice')).toBe('25.5');
    });
  });

  it('goes back to page 1 when a filter changes', async () => {
    const searches = mockEndpoints();
    server.use(
      http.get(`${API}/api/events`, ({ request }) => {
        const n = Number(new URL(request.url).searchParams.get('page') ?? 1);
        return HttpResponse.json(page([makeEvent()], { total: 25, page: n, limit: 10 }));
      }),
    );
    const { user } = renderApp('/', alice);
    await screen.findByText('Page 1 of 3');
    await user.click(screen.getByRole('button', { name: /next/i }));
    await screen.findByText('Page 2 of 3');

    await user.type(screen.getByLabelText('Name'), 'x');

    await vi.waitFor(() => expect(last(searches)?.get('page')).toBe('1'));
  });

  it('shows the 400 message in plain words, one line per problem', async () => {
    mockEndpoints(() =>
      apiError(400, 'VALIDATION_ERROR', 'minPrice: must not be greater than maxPrice'),
    );
    const { user } = renderApp('/', alice);
    await screen.findByRole('heading', { name: 'Rock Night' });

    await user.type(screen.getByLabelText('Min price (₹)'), '50');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Min price: must not be greater than max price',
    );
  });

  it('shows a helpful empty state with a way to clear the filters', async () => {
    mockEndpoints(() => HttpResponse.json(page([])));
    const { user } = renderApp('/', alice);
    await screen.findByRole('heading', { name: 'Rock Night' });

    await user.type(screen.getByLabelText('Name'), 'zzz');

    expect(await screen.findByRole('heading', { name: /no events match/i })).toBeInTheDocument();
  });

  it('Clear filters empties the fields and returns to the full list', async () => {
    mockEndpoints();
    const { user } = renderApp('/', alice);
    await screen.findByRole('heading', { name: 'Rock Night' });
    await user.type(screen.getByLabelText('Name'), 'rock');
    await screen.findByRole('heading', { name: 'Found It' });

    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    expect(screen.getByLabelText('Name')).toHaveValue('');
    expect(await screen.findByRole('heading', { name: 'Rock Night' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /clear filters/i })).not.toBeInTheDocument();
  });
});
