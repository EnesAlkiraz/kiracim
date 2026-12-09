import {
  accountRecoverySchema,
  loginSchema,
  logoutSchema,
  refreshTokenSchema,
  registerSchema,
  requestPasswordResetSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  revokeSessionParamsSchema,
  totpDisableSchema,
  totpVerifySchema,
  verifyEmailSchema,
} from '@kiracim/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { AuthService } from './auth.service.js';

export function registerAuthRoutes(
  app: FastifyInstance,
  authService: AuthService,
  authenticateRequest: (request: FastifyRequest) => Promise<void>,
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  const strictAuthRateLimit = {
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 minute',
      },
    },
  };

  typedApp.post(
    '/api/v1/auth/register',
    {
      ...strictAuthRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Yeni mülk sahibi hesabı oluşturur',
        body: registerSchema,
      },
    },
    async (request, reply) => {
      const result = await authService.register(request.body, {
        correlationId: request.correlationId,
        ...(request.ip ? { ip: request.ip } : {}),
        ...(request.headers['user-agent'] ? { userAgent: request.headers['user-agent'] } : {}),
      });
      return reply.status(201).send(result);
    },
  );

  typedApp.post(
    '/api/v1/auth/verify-email',
    {
      ...strictAuthRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'E-posta doğrulama belirtecini onaylar',
        body: verifyEmailSchema,
      },
    },
    async (request, reply) => {
      await authService.verifyEmail(request.body, { correlationId: request.correlationId });
      return reply.status(200).send({ verified: true });
    },
  );

  typedApp.post(
    '/api/v1/auth/resend-verification',
    {
      ...strictAuthRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'E-posta doğrulama bağlantısını yeniden gönderir',
        body: resendVerificationSchema,
      },
    },
    async (request, reply) => {
      await authService.resendVerification(request.body.email, {
        correlationId: request.correlationId,
      });
      return reply.status(200).send({ sent: true });
    },
  );

  typedApp.post(
    '/api/v1/auth/login',
    {
      ...strictAuthRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'E-posta ve parola (+ isteğe bağlı TOTP) ile giriş yapar',
        body: loginSchema,
      },
    },
    async (request, reply) => {
      const tokens = await authService.login(request.body, {
        correlationId: request.correlationId,
        ...(request.ip ? { ip: request.ip } : {}),
        ...(request.headers['user-agent'] ? { userAgent: request.headers['user-agent'] } : {}),
      });
      return reply.status(200).send(tokens);
    },
  );

  typedApp.post(
    '/api/v1/auth/refresh',
    {
      ...strictAuthRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Refresh token döndürerek yeni oturum belirteci üretir',
        body: refreshTokenSchema,
      },
    },
    async (request, reply) => {
      const tokens = await authService.refresh(request.body, {
        correlationId: request.correlationId,
        ...(request.ip ? { ip: request.ip } : {}),
        ...(request.headers['user-agent'] ? { userAgent: request.headers['user-agent'] } : {}),
      });
      return reply.status(200).send(tokens);
    },
  );

  typedApp.post(
    '/api/v1/auth/logout',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Mevcut oturum ailesini sonlandırır',
        body: logoutSchema,
      },
    },
    async (request, reply) => {
      await authService.logout(request.body, { correlationId: request.correlationId });
      return reply.status(200).send({ loggedOut: true });
    },
  );

  typedApp.post(
    '/api/v1/auth/password-reset/request',
    {
      ...strictAuthRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Parola sıfırlama talebi başlatır',
        body: requestPasswordResetSchema,
      },
    },
    async (request, reply) => {
      await authService.requestPasswordReset(request.body, {
        correlationId: request.correlationId,
      });
      return reply.status(200).send({ requested: true });
    },
  );

  typedApp.post(
    '/api/v1/auth/password-reset/confirm',
    {
      ...strictAuthRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Parola sıfırlama belirteci ile parolayı günceller',
        body: resetPasswordSchema,
      },
    },
    async (request, reply) => {
      await authService.resetPassword(request.body, { correlationId: request.correlationId });
      return reply.status(200).send({ passwordUpdated: true });
    },
  );

  typedApp.post(
    '/api/v1/auth/recovery',
    {
      ...strictAuthRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Tek kullanımlık kurtarma kodu ile hesap kurtarır',
        body: accountRecoverySchema,
      },
    },
    async (request, reply) => {
      await authService.recoverAccount(request.body, { correlationId: request.correlationId });
      return reply.status(200).send({ recovered: true });
    },
  );

  typedApp.get(
    '/api/v1/auth/sessions',
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ['Auth'],
        summary: 'Etkin cihaz oturumlarını listeler',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const auth = request.auth!;
      const sessions = await authService.listSessions(auth.accountId, auth.userId, auth.sessionId);
      return reply.status(200).send({ sessions });
    },
  );

  typedApp.delete(
    '/api/v1/auth/sessions/:sessionId',
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ['Auth'],
        summary: 'Belirtilen cihaz oturumunu iptal eder',
        security: [{ bearerAuth: [] }],
        params: revokeSessionParamsSchema,
      },
    },
    async (request, reply) => {
      const auth = request.auth!;
      await authService.revokeSession(auth.accountId, auth.userId, request.params.sessionId, {
        correlationId: request.correlationId,
      });
      return reply.status(200).send({ revoked: true });
    },
  );

  typedApp.post(
    '/api/v1/auth/mfa/totp/setup',
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ['Auth'],
        summary: 'TOTP iki adımlı doğrulama kurulumu başlatır',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const auth = request.auth!;
      const result = await authService.setupTotp(auth.accountId, auth.userId);
      return reply.status(200).send(result);
    },
  );

  typedApp.post(
    '/api/v1/auth/mfa/totp/verify',
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ['Auth'],
        summary: 'TOTP kodunu doğrulayarak MFA özelliğini etkinleştirir',
        security: [{ bearerAuth: [] }],
        body: totpVerifySchema,
      },
    },
    async (request, reply) => {
      const auth = request.auth!;
      await authService.verifyAndEnableTotp(auth.accountId, auth.userId, request.body, {
        correlationId: request.correlationId,
      });
      return reply.status(200).send({ totpEnabled: true });
    },
  );

  typedApp.post(
    '/api/v1/auth/mfa/totp/disable',
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ['Auth'],
        summary: 'TOTP iki adımlı doğrulamayı devre dışı bırakır',
        security: [{ bearerAuth: [] }],
        body: totpDisableSchema,
      },
    },
    async (request, reply) => {
      const auth = request.auth!;
      await authService.disableTotp(auth.accountId, auth.userId, request.body, {
        correlationId: request.correlationId,
      });
      return reply.status(200).send({ totpEnabled: false });
    },
  );
}
