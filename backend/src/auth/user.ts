/** A user as the rest of the app sees it, independent of the database library. */
export type UserRole = 'USER' | 'ADMIN';

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}

/** What may be sent to clients: never the password hash. */
export type PublicUser = Pick<User, 'id' | 'name' | 'email' | 'role'>;

export function toPublicUser(user: User): PublicUser {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
