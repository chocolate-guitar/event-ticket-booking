import type { RequestHandler } from 'express';
import { UnauthenticatedError } from '../shared/errors.js';
import type { TokenService } from './tokenService.js';

/** Requires a valid bearer token. Later tests grow this into real verification. */
export function authenticate(_tokens: TokenService): RequestHandler {
  return (_req, _res, _next) => {
    throw new UnauthenticatedError();
  };
}

export interface AuthenticatedUser {
  id: string;
  role: 'USER' | 'ADMIN';
}
