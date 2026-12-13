import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { STORAGE_KEY } from '../auth/storage';
import { server } from '../test/server';
import { apiError, eventsHandler, page } from '../test/handlers';
import { alice, API, renderApp } from '../test/renderApp';

async function fillAndSubmit(
  user: ReturnType<typeof renderApp>['user'],
  email: string,
  password: string,
) {
  if (email) await user.type(screen.getByLabelText('Email'), email);
  if (password) await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: /log in/i }));
}

describe('login form', () => {
  it('has labelled email and password fields and a link to register', () => {
    renderApp('/login');

    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: /register/i }),
    ).toBeInTheDocument();
  });

  it('asks for both fields and sends nothing when they are empty', async () => {
    const called = vi.fn();
    server.use(http.post(`${API}/api/auth/login`, () => (called(), HttpResponse.json({}))));
    const { user } = renderApp('/login');

    await fillAndSubmit(user, '', '');

    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(called).not.toHaveBeenCalled();
  });

  it('rejects an email without an @ before sending', async () => {
    const { user } = renderApp('/login');

    await fillAndSubmit(user, 'not-an-email', 'secret-pass-1');

    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
  });

  it('logs in, keeps the session, and goes to the events page', async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/api/auth/login`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ token: 'tok-1', user: alice });
      }),
      ...eventsHandler(),
    );
    const { user } = renderApp('/login');

    await fillAndSubmit(user, 'alice@example.com', 'secret-pass-1');

    expect(await screen.findByRole('heading', { name: /^events$/i })).toBeInTheDocument();
    expect(body).toEqual({ email: 'alice@example.com', password: 'secret-pass-1' });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')).toMatchObject({ token: 'tok-1' });
    expect(screen.getByRole('navigation', { name: /main/i })).toHaveTextContent('Alice');
  });

  it('returns to the page the visitor first asked for', async () => {
    server.use(
      http.post(`${API}/api/auth/login`, () => HttpResponse.json({ token: 't', user: alice })),
      http.get(`${API}/api/bookings/me`, () => HttpResponse.json(page([]))),
    );
    const { user } = renderApp('/bookings');

    await fillAndSubmit(user, 'alice@example.com', 'secret-pass-1');

    expect(await screen.findByRole('heading', { name: /my bookings/i })).toBeInTheDocument();
  });

  it("shows the server's message when the credentials are wrong", async () => {
    server.use(
      http.post(`${API}/api/auth/login`, () =>
        apiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'),
      ),
    );
    const { user } = renderApp('/login');

    await fillAndSubmit(user, 'alice@example.com', 'wrong-pass-1');

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByRole('heading', { name: /log in/i })).toBeInTheDocument();
  });

  it('disables the button while the request is running', async () => {
    let release: () => void = () => {};
    server.use(
      http.post(`${API}/api/auth/login`, async () => {
        await new Promise<void>((resolve) => (release = resolve));
        return HttpResponse.json({ token: 't', user: alice });
      }),
      ...eventsHandler(),
    );
    const { user } = renderApp('/login');

    await fillAndSubmit(user, 'alice@example.com', 'secret-pass-1');

    expect(await screen.findByRole('button', { name: /logging in/i })).toBeDisabled();
    release();
    expect(await screen.findByRole('heading', { name: /^events$/i })).toBeInTheDocument();
  });
});
