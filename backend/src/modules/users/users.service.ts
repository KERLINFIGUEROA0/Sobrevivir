import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  createdAt: Date;
}

const publicUserSelect = {
  id: true,
  email: true,
  name: true,
  createdAt: true,
} as const;

/**
 * Handles user persistence and safe public profile lookups.
 */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findByEmailForAuth(email: string) {
    return this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
  }

  findById(id: string): Promise<PublicUser | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: publicUserSelect,
    });
  }

  create(data: {
    email: string;
    name: string;
    passwordHash: string;
  }): Promise<PublicUser> {
    return this.prisma.user.create({
      data: {
        email: data.email.trim().toLowerCase(),
        name: data.name.trim(),
        passwordHash: data.passwordHash,
      },
      select: publicUserSelect,
    });
  }
}
