import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { PrismaService } from '../../database/prisma.service';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let authService: AuthService;

  const mockUsersService = {
    findByEmailForAuth: jest.fn(),
    create: jest.fn(),
  };

  const mockTx = {
    refreshToken: {
      updateMany: jest.fn(),
      create: jest.fn(),
    },
  };

  const mockPrisma = {
    refreshToken: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn((callback: (tx: typeof mockTx) => Promise<unknown>) =>
      callback(mockTx),
    ),
  };

  const mockJwtService = {
    signAsync: jest.fn(),
    verifyAsync: jest.fn(),
  };

  const mockConfigService = {
    getOrThrow: jest.fn((key: string) => `${key}-test-secret-value`),
    get: jest.fn((_key: string, fallback: number) => fallback),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: mockUsersService },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
  });

  it('registers a user with an Argon2id hash and returns tokens', async () => {
    mockUsersService.findByEmailForAuth.mockResolvedValue(null);
    mockUsersService.create.mockImplementation(
      (data: { email: string; name: string; passwordHash: string }) =>
        Promise.resolve({
          id: 'user-1',
          email: data.email,
          name: data.name,
          createdAt: new Date('2026-12-04T00:00:00Z'),
        }),
    );
    mockJwtService.signAsync
      .mockResolvedValueOnce('access-jwt')
      .mockResolvedValueOnce('refresh-jwt');

    const result = await authService.register({
      email: 'Test@Example.com',
      name: 'Kerlin',
      password: 'Password123!',
    });

    expect(result.user.email).toBe('Test@Example.com');
    expect(result.tokens).toEqual({
      accessToken: 'access-jwt',
      refreshToken: 'refresh-jwt',
      expiresIn: 900,
    });
    expect(mockUsersService.create).toHaveBeenCalledTimes(1);
    const createdCall = mockUsersService.create.mock.calls[0] as [
      { passwordHash: string },
    ];
    expect(createdCall[0].passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('throws ConflictException when registering an existing email', async () => {
    mockUsersService.findByEmailForAuth.mockResolvedValue({ id: 'user-1' });

    await expect(
      authService.register({
        email: 'taken@example.com',
        name: 'User',
        password: 'Password123!',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('throws UnauthorizedException when login password is invalid', async () => {
    const hash = await argon2.hash('CorrectPass123!', {
      type: argon2.argon2id,
    });
    mockUsersService.findByEmailForAuth.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      name: 'User',
      passwordHash: hash,
      createdAt: new Date(),
    });

    await expect(
      authService.login({
        email: 'user@example.com',
        password: 'WrongPassword',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('revokes all sessions if a rotated refresh token is replayed', async () => {
    mockJwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'user@example.com',
      jti: 'token-1',
    });
    mockPrisma.refreshToken.findUnique.mockResolvedValue({
      id: 'token-1',
      userId: 'user-1',
      revokedAt: new Date('2026-12-04T00:00:00Z'),
      expiresAt: new Date(Date.now() + 60_000),
      tokenHash: 'hash',
      user: {
        id: 'user-1',
        email: 'user@example.com',
        name: 'User',
        createdAt: new Date(),
      },
    });

    await expect(authService.refresh('replayed-token')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) as Date },
    });
  });
});
