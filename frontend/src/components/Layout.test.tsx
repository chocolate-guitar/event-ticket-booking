import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../test/server';
import { eventsHandler, page } from '../test/handlers';
import { alice, API, boss, renderApp } from '../test/renderApp';

// jsdom applies no CSS, so these tests cover the menu button's behaviour (its state, keyboard and
// closing on navigation). What a collapsed menu looks like at 375 px was checked in the browser.
beforeEach(() => {
  server.use(
    ...eventsHandler(),
    http.get(`${API}/api/bookings/me`, () => HttpResponse.json(page([]))),
  );
});

const menuButton = () => screen.getByRole('button', { name: /menu/i });
const nav = () => screen.getByRole('navigation', { name: /main/i });

describe('navbar menu button (small screens)', () => {
  it('starts collapsed and names the menu it controls', async () => {
    renderApp('/', alice);

    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
    const controlled = menuButton().getAttribute('aria-controls');
    expect(controlled).toBeTruthy();
    expect(nav().querySelector(`#${CSS.escape(controlled!)}`)).toContainElement(
      screen.getByRole('link', { name: 'My bookings' }),
    );
  });

  it('opens and closes with the button', async () => {
    const { user } = renderApp('/', alice);

    await user.click(menuButton());
    expect(menuButton()).toHaveAttribute('aria-expanded', 'true');

    await user.click(menuButton());
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes when a link is chosen, and the page changes', async () => {
    const { user } = renderApp('/', alice);
    await user.click(menuButton());

    await user.click(within(nav()).getByRole('link', { name: 'My bookings' }));

    expect(await screen.findByRole('heading', { name: 'My bookings' })).toBeInTheDocument();
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes with Escape and puts focus back on the button', async () => {
    const { user } = renderApp('/', alice);
    await user.click(menuButton());
    await user.tab();

    await user.keyboard('{Escape}');

    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
    expect(menuButton()).toHaveFocus();
  });

  it('closes when logging out', async () => {
    const { user } = renderApp('/', alice);
    await user.click(menuButton());

    await user.click(within(nav()).getByRole('button', { name: /log out/i }));

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('is there for visitors too, holding Log in and Register', async () => {
    const { user } = renderApp('/login');

    await user.click(menuButton());

    expect(within(nav()).getByRole('link', { name: 'Log in' })).toBeInTheDocument();
    expect(within(nav()).getByRole('link', { name: 'Register' })).toBeInTheDocument();
  });

  it('holds the Admin link for an admin only', async () => {
    renderApp('/', boss);

    expect(within(nav()).getByRole('link', { name: 'Admin' })).toBeInTheDocument();
  });
});
