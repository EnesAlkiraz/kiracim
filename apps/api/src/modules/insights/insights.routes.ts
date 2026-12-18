import {
  ERROR_CODES,
  globalSearchQuerySchema,
  insightsExportSchema,
  reportsFilterQuerySchema,
  tenantTimelineParamsSchema,
} from '@kiracim/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AppError } from '../../lib/app-error.js';
import type { InsightsService } from './insights.service.js';
import type { Actor } from './insights.types.js';

function actorFrom(request: FastifyRequest): Actor {
  const auth = request.auth;
  if (!auth) throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
  return { accountId: auth.accountId, userId: auth.userId, correlationId: request.correlationId };
}

const secured = { security: [{ bearerAuth: [] }] };

export function registerInsightsRoutes(
  app: FastifyInstance,
  insights: InsightsService,
  authenticateRequest: (request: FastifyRequest) => Promise<void>,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const auth = { preHandler: [authenticateRequest] };

  typed.get(
    '/api/v1/insights/panel',
    {
      ...auth,
      schema: { ...secured, tags: ['Insights'], summary: 'Ana panel özeti ve öncelik kartları' },
    },
    async (request) => insights.getPanel(actorFrom(request)),
  );

  typed.get(
    '/api/v1/insights/search',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Insights'],
        querystring: globalSearchQuerySchema,
      },
    },
    async (request) => insights.search(actorFrom(request), request.query),
  );

  typed.get(
    '/api/v1/insights/reports/rent-yield',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Insights'],
        querystring: reportsFilterQuerySchema,
      },
    },
    async (request) => insights.rentYieldReport(actorFrom(request), request.query),
  );

  typed.get(
    '/api/v1/insights/reports/yearly-summary',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Insights'],
        querystring: reportsFilterQuerySchema,
      },
    },
    async (request) => insights.yearlySummary(actorFrom(request), request.query),
  );

  typed.get(
    '/api/v1/insights/tenants/:tenantId/timeline',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Insights'],
        params: tenantTimelineParamsSchema,
      },
    },
    async (request) => insights.tenantTimeline(actorFrom(request), request.params.tenantId),
  );

  typed.post(
    '/api/v1/insights/export',
    {
      ...auth,
      config: {
        rateLimit: {
          max: 15,
          timeWindow: '1 minute',
        },
      },
      schema: {
        ...secured,
        tags: ['Insights'],
        body: insightsExportSchema,
      },
    },
    async (request, reply) => {
      const file = await insights.exportReport(actorFrom(request), request.body);
      return reply
        .header('Content-Type', file.contentType)
        .header('Content-Disposition', `attachment; filename="${file.filename}"`)
        .send(file.body);
    },
  );
}