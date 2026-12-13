import { setupServer } from 'msw/node';

/** The MSW server shared by every test. Tests add their own handlers with server.use(...). */
export const server = setupServer();
