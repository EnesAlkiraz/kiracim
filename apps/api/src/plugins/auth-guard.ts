import { ERROR_CODES } from '@kiracim/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { AppConfig } from '../config/env.js';
import { AppError } from '../lib/app-error.js';
import { verifyAccessToken, type AccessTokenClaims } from '../lib/jwt.js';
import type { AuthRepository } from '../modules/auth/auth.repository.js';

declare module 'fastify' {
  interface FastifyRequest {
    auth: AccessTokenClaims | null;
  }
}

export function createAuthGuard(config: AppConfig, authRepo: AuthRepository) {
  return async function authenticateRequest(request: FastifyRequest): Promise<void> {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
    }

    let claims: AccessTokenClaims;
    try {
      claims = await verifyAccessToken(token, config);
    } catch {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
    }

    const active = await authRepo.isSessionActive(claims.accountId, claims.sessionId);
    if (!active) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
    }

    request.auth = claims;
  };
}

export function registerAuthDecorator(app: FastifyInstance): void {
  app.decorateRequest('auth', null);
}
