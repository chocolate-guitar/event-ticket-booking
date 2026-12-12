import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { EmailAlreadyRegisteredError } from './errors.js';
import type { User, UserRole } from './user.js';

export interface NewUser {
  name: string;
  email: string;
  passwordHash: string;
  /** Omitted for normal sign-ups (the database default is USER). Only the seed script sets it. */
  role?: UserRole;
}

/** All user persistence goes through this interface so services can be tested with fakes. */
export interface UserRepository {
  create(newUser: NewUser): Promise<User>;
  findByEmail(email: string): Promise<User | null>;
}

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async create(newUser: NewUser): Promise<User> {
    try {
      return await this.prisma.user.create({ data: newUser });
    } catch (error) {
      // Relying on the unique index (not a read-then-write check) keeps this safe under concurrency.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new EmailAlreadyRegisteredError();
      }
      throw error;
    }
  }
}
