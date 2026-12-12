import type { AuthenticatedUser } from '../auth/authMiddleware.js';

declare global {
  namespace Express {
    interface Request {
      /** Set by the authenticate middleware once a valid token has been checked. */
      user?: AuthenticatedUser;
    }
  }
}
