import type { PrismaClient } from '../generated/prisma/client.js';
import type { User } from './user.js';

export interface NewUser {
  name: string;
  email: string;
  passwordHash: string;
}

/** All user persistence goes through this interface so services can be tested with fakes. */
export interface UserRepository {
  create(newUser: NewUser): Promise<User>;
}

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(newUser: NewUser): Promise<User> {
    return this.prisma.user.create({ data: newUser });
  }
}
