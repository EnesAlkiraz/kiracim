import { deleteAccountSchema } from '@kiracim/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { AuthService } from '../auth/auth.service.js';

export function registerAccountRoutes(
  app: FastifyInstance,
  authService: AuthService,
  authenticateRequest: (request: FastifyRequest) => Promise<void>,
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/account/me',
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ['Account'],
        summary: 'Oturum açmış hesap sahibinin profilini döner',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const auth = request.auth!;
      const profile = await authService.getProfile(auth.accountId, auth.userId);
      return reply.status(200).send(profile);
    },
  );

  typedApp.get(
    '/api/v1/account/export',
    {
      preHandler: [authenticateRequest],
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
      schema: {
        tags: ['Account'],
        summary: 'KVKK veri taşınabilirliği için hesap verisi dışa aktarım iskeleti',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const auth = request.auth!;
      const data = await authService.exportAccountData(auth.accountId, auth.userId, {
        correlationId: request.correlationId,
      });
      return reply.status(200).send(data);
    },
  );

  typedApp.post(
    '/api/v1/account/delete',
    {
      preHandler: [authenticateRequest],
      config: {
        rateLimit: {
          max: 3,
          timeWindow: '15 minutes',
        },
      },
      schema: {
        tags: ['Account'],
        summary: 'Uygulama içi hesap silme talebi oluşturur ve oturumları sonlandırır',
        security: [{ bearerAuth: [] }],
        body: deleteAccountSchema,
      },
    },
    async (request, reply) => {
      const auth = request.auth!;
      const result = await authService.requestAccountDeletion(
        auth.accountId,
        auth.userId,
        request.body,
        { correlationId: request.correlationId },
      );
      return reply.status(200).send(result);
    },
  );
}
