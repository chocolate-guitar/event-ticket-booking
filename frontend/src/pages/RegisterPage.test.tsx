import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../test/server';
import { apiError, eventsHandler } from '../test/handlers';
import { alice, API, renderApp } from '../test/renderApp';

async function fill(
  user: ReturnType<typeof renderApp>['user'],
  values: { name?: string; email?: string; password?: string },
) {
  if (values.name) await user.type(screen.getByLabelText('Name'), values.name);
  if (values.email) await user.type(screen.getByLabelText('Email'), values.email);
  if (values.password) await user.type(screen.getByLabelText('Password'), values.password);
  await user.click(screen.getByRole('button', { name: /create account/i }));
}

describe('register form', () => {
  it('has labelled fields and a link to the login page', () => {
    renderApp('/register');

    expect(screen.getByLabelText('Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: /log in/i }),
    ).toBeInTheDocument();
  });

  it('asks for every field when they are empty', async () => {
    const { user } = renderApp('/register');

    await fill(user, {});

    expect(screen.getByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
  });

  it('asks for a password of at least 8 characters, but accepts exactly 8', async () => {
    // Exactly 8 characters passes validation, so the form is sent; the server's answer ends the test.
    server.use(
      http.post(`${API}/api/auth/register`, () =>
        apiError(409, 'EMAIL_ALREADY_REGISTERED', 'Email is already registered'),
      ),
    );
    const { user } = renderApp('/register');

    await fill(user, { name: 'Alice', email: 'alice@example.com', password: 'short77' });
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Password'), '8');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email is already registered');
    expect(screen.queryByText('Password must be at least 8 characters')).not.toBeInTheDocument();
  });

  it('registers, logs in with the same details and goes to the events page', async () => {
    let registerBody: unknown;
    server.use(
      http.post(`${API}/api/auth/register`, async ({ request }) => {
        registerBody = await request.json();
        return HttpResponse.json(alice, { status: 201 });
      }),
      http.post(`${API}/api/auth/login`, () => HttpResponse.json({ token: 't', user: alice })),
      ...eventsHandler(),
    );
    const { user } = renderApp('/register');

    await fill(user, { name: 'Alice', email: 'alice@example.com', password: 'secret-pass-1' });

    expect(await screen.findByRole('heading', { name: /^events$/i })).toBeInTheDocument();
    expect(registerBody).toEqual({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'secret-pass-1',
    });
  });

  it("shows the server's message when the email is already registered", async () => {
    server.use(
      http.post(`${API}/api/auth/register`, () =>
        apiError(409, 'EMAIL_ALREADY_REGISTERED', 'Email is already registered'),
      ),
    );
    const { user } = renderApp('/register');

    await fill(user, { name: 'Alice', email: 'alice@example.com', password: 'secret-pass-1' });

    expect(await screen.findByRole('alert')).toHaveTextContent('Email is already registered');
  });
});
