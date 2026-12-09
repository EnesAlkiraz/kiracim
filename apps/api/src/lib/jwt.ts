import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import type { AppConfig } from '../config/env.js';

export interface AccessTokenClaims {
  userId: string;
  accountId: string;
  sessionId: string;
  role: 'owner';
}

export async function signAccessToken(
  claims: AccessTokenClaims,
  config: AppConfig,
): Promise<string> {
  const secretKey = new TextEncoder().encode(config.JWT_ACCESS_SECRET);
  return new SignJWT({
    accountId: claims.accountId,
    sessionId: claims.sessionId,
    role: claims.role,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.userId)
    .setIssuer(config.JWT_ISSUER)
    .setAudience(config.JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${config.JWT_ACCESS_TTL_SECONDS}s`)
    .sign(secretKey);
}

export async function verifyAccessToken(
  token: string,
  config: AppConfig,
): Promise<AccessTokenClaims> {
  const secretKey = new TextEncoder().encode(config.JWT_ACCESS_SECRET);
  const { payload } = await jwtVerify(token, secretKey, {
    issuer: config.JWT_ISSUER,
    audience: config.JWT_AUDIENCE,
    algorithms: ['HS256'],
  });

  return extractClaims(payload);
}

function extractClaims(payload: JWTPayload): AccessTokenClaims {
  const userId = payload.sub;
  const accountId = payload['accountId'];
  const sessionId = payload['sessionId'];
  const role = payload['role'];

  if (
    typeof userId !== 'string' ||
    typeof accountId !== 'string' ||
    typeof sessionId !== 'string' ||
    role !== 'owner'
  ) {
    throw new Error('Geçersiz erişim belirteci içeriği');
  }

  return { userId, accountId, sessionId, role };
}
