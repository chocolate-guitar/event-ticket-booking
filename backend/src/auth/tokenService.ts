import { decodeJwt, SignJWT } from 'jose';
import type { Clock } from '../shared/clock.js';
import type { UserRole } from './user.js';

/** Issues access tokens. Time comes from the injected Clock so expiry is testable. */
export class TokenService {
  private readonly key: Uint8Array;

  constructor(
    secret: string,
    private readonly lifetimeSeconds: number,
    private readonly clock: Clock,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  async issue(user: { id: string; role: UserRole }): Promise<string> {
    const issuedAt = Math.floor(this.clock.now().getTime() / 1000);
    return new SignJWT({ role: user.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + this.lifetimeSeconds)
      .sign(this.key);
  }

  /**
   * Reads the user out of a token.
   * NAIVE ON PURPOSE: this only decodes; the signature is not checked yet. The tampered-token
   * test (next) forces real verification.
   */
  async verify(token: string): Promise<{ id: string; role: UserRole }> {
    const payload = decodeJwt(token);
    return { id: payload.sub as string, role: payload['role'] as UserRole };
  }
}
