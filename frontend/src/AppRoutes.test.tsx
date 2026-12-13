import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { apiRequest } from './api/client';
import { STORAGE_KEY } from './auth/storage';
import { server } from './test/server';
import { alice, API, boss, renderApp } from './test/renderApp';

describe('route guards', () => {
  it('sends a visitor without a token from a protected page to the login page', () => {
    renderApp('/bookings');

    expect(screen.getByRole('heading', { name: /log in/i })).toBeInTheDocument();
  });

  it('sends a visitor without a token from the admin page to the login page', () => {
    renderApp('/admin');

    expect(screen.getByRole('heading', { name: /log in/i })).toBeInTheDocument();
  });

  it('lets a logged-in user open a protected page', () => {
    renderApp('/bookings', alice);

    expect(screen.getByRole('heading', { name: /my bookings/i })).toBeInTheDocument();
  });

  it('keeps a plain user out of the admin page', () => {
    renderApp('/admin', alice);

    expect(screen.queryByRole('heading', { name: /manage events/i })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^events$/i })).toBeInTheDocument();
  });

  it('lets an admin open the admin page', () => {
    renderApp('/admin', boss);

    expect(screen.getByRole('heading', { name: /manage events/i })).toBeInTheDocument();
  });

  it('sends a logged-in user away from the login page', () => {
    renderApp('/login', alice);

    expect(screen.queryByRole('heading', { name: /log in/i })).not.toBeInTheDocument();
  });

  it('shows a 404 page for an unknown address', () => {
    renderApp('/nope', alice);

    expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to events/i })).toBeInTheDocument();
  });
});

describe('navbar (role-based UI)', () => {
  it('shows the user name and no Admin link to a plain user', () => {
    renderApp('/bookings', alice);

    const nav = screen.getByRole('navigation', { name: /main/i });
    expect(nav).toHaveTextContent('Alice');
    expect(screen.getByRole('link', { name: 'My bookings' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('shows the Admin link to an admin', () => {
    renderApp('/bookings', boss);

    expect(screen.getByRole('link', { name: 'Admin' })).toBeInTheDocument();
  });

  it('logs out: clears the stored session and returns to the login page', async () => {
    const { user } = renderApp('/bookings', alice);

    await user.click(screen.getByRole('button', { name: /log out/i }));

    expect(screen.getByRole('heading', { name: /log in/i })).toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});

describe('401 from the API', () => {
  it('logs the user out, says why, and shows the login page', async () => {
    server.use(
      http.get(`${API}/api/events`, () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'Expired' } },
          { status: 401 },
        ),
      ),
    );
    renderApp('/bookings', alice);
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /my bookings/i })).toBeInTheDocument(),
    );

    // The request is made outside the UI, and the 401 it gets changes state: that must happen in act.
    await act(async () => {
      await apiRequest('/api/events').catch(() => {});
    });

    expect(await screen.findByRole('heading', { name: /log in/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/session has expired/i);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});

describe('page titles (a screen reader announces them when the page changes)', () => {
  it.each([
    { route: '/login', who: undefined, title: 'Log in · Box Office' },
    { route: '/register', who: undefined, title: 'Create an account · Box Office' },
    { route: '/bookings', who: alice, title: 'My bookings · Box Office' },
    { route: '/admin', who: boss, title: 'Manage events · Box Office' },
    { route: '/nope', who: alice, title: 'Page not found · Box Office' },
  ])('$route has the title "$title"', async ({ route, who, title }) => {
    renderApp(route, who);

    await waitFor(() => expect(document.title).toBe(title));
  });
});
