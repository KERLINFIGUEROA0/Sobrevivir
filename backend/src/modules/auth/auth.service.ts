import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { PublicUser, UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import type { AccessTokenPayload } from './strategies/jwt.strategy';

interface RefreshTokenPayload extends AccessTokenPayload {
  jti: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthResponse {
  user: PublicUser;
  tokens: AuthTokens;
}

/**
 * Handles user registration, password verification with Argon2id, and JWT token lifecycle.
 */
@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessExpiresSeconds: number;
  private readonly refreshExpiresSeconds: number;

  constructor(
    private readonly usersService: UsersService,
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    configService: ConfigService,
  ) {
    this.accessSecret = configService.getOrThrow<string>('JWT_SECRET');
    this.refreshSecret = configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    this.accessExpiresSeconds = configService.get<number>(
      'JWT_ACCESS_EXPIRES_SECONDS',
      900,
    );
    this.refreshExpiresSeconds = configService.get<number>(
      'JWT_REFRESH_EXPIRES_SECONDS',
      604800,
    );
  }

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const existing = await this.usersService.findByEmailForAuth(dto.email);
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    const user = await this.usersService.create({
      email: dto.email,
      name: dto.name,
      passwordHash,
    });

    const tokens = await this.issueTokenPair(user);
    return { user, tokens };
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const userRecord = await this.usersService.findByEmailForAuth(dto.email);
    if (!userRecord) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await argon2.verify(
      userRecord.passwordHash,
      dto.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const user: PublicUser = {
      id: userRecord.id,
      email: userRecord.email,
      name: userRecord.name,
      createdAt: userRecord.createdAt,
    };

    const tokens = await this.issueTokenPair(user);
    return { user, tokens };
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    const payload = await this.verifyRefreshToken(refreshToken);

    const tokenRecord = await this.prisma.refreshToken.findUnique({
      where: { id: payload.jti },
      include: { user: true },
    });

    if (!tokenRecord || tokenRecord.userId !== payload.sub) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Revoke all active sessions if a previously rotated refresh token is replayed.
    if (tokenRecord.revokedAt !== null) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: tokenRecord.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token has been revoked');
    }

    if (tokenRecord.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh token expired');
    }

    const matchesHash = await argon2.verify(
      tokenRecord.tokenHash,
      refreshToken,
    );
    if (!matchesHash) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user: PublicUser = {
      id: tokenRecord.user.id,
      email: tokenRecord.user.email,
      name: tokenRecord.user.name,
      createdAt: tokenRecord.user.createdAt,
    };

    return this.issueTokenPair(user, tokenRecord.id);
  }

  async logout(userId: string, refreshToken: string): Promise<void> {
    const payload = await this.verifyRefreshToken(refreshToken);
    if (payload.sub !== userId) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    await this.prisma.refreshToken.updateMany({
      where: {
        id: payload.jti,
        userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  async logoutAll(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async verifyRefreshToken(
    refreshToken: string,
  ): Promise<RefreshTokenPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
        refreshToken,
        { secret: this.refreshSecret },
      );

      if (!payload?.sub || !payload?.jti || !payload?.email) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      return payload;
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  private async issueTokenPair(
    user: PublicUser,
    revokeTokenId?: string,
  ): Promise<AuthTokens> {
    const newTokenId = randomUUID();
    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
    };
    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      email: user.email,
      jti: newTokenId,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: this.accessSecret,
        expiresIn: this.accessExpiresSeconds,
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: this.refreshSecret,
        expiresIn: this.refreshExpiresSeconds,
      }),
    ]);

    const tokenHash = await argon2.hash(refreshToken, {
      type: argon2.argon2id,
    });
    const expiresAt = new Date(Date.now() + this.refreshExpiresSeconds * 1000);

    await this.prisma.$transaction(async (tx) => {
      if (revokeTokenId) {
        await tx.refreshToken.updateMany({
          where: { id: revokeTokenId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await tx.refreshToken.create({
        data: {
          id: newTokenId,
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: this.accessExpiresSeconds,
    };
  }
}
