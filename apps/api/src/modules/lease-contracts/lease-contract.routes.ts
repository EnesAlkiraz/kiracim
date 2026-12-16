import {
  acceptLeaseTermSuggestionsSchema,
  completeLeaseContractSchema,
  createLeaseAttachmentSchema,
  createLeaseContractSchema,
  earlyTerminateLeaseContractSchema,
  ERROR_CODES,
  leaseAttachmentParamsSchema,
  leaseContractIdParamsSchema,
  leaseTermSuggestionParamsSchema,
  listLeaseContractsQuerySchema,
  renewLeaseContractSchema,
  requestLeaseTermSuggestionsSchema,
  updateLeaseContractSchema,
  versionedActionSchema,
} from '@kiracim/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AppError } from '../../lib/app-error.js';
import type { LeaseContractService } from './lease-contract.service.js';
import type { Actor } from './lease-contract.types.js';

function actorFrom(request: FastifyRequest): Actor {
  const auth = request.auth;
  if (!auth) throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
  return { accountId: auth.accountId, userId: auth.userId, correlationId: request.correlationId };
}

const listLimit = { rateLimit: { max: 60, timeWindow: '1 minute' } };
const extractionLimit = { rateLimit: { max: 10, timeWindow: '1 minute' } };
const secured = { security: [{ bearerAuth: [] }] };

export function registerLeaseContractRoutes(
  app: FastifyInstance,
  contracts: LeaseContractService,
  authenticateRequest: (request: FastifyRequest) => Promise<void>,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const auth = { preHandler: [authenticateRequest] };

  typed.post(
    '/api/v1/lease-contracts',
    { ...auth, schema: { ...secured, tags: ['LeaseContracts'], body: createLeaseContractSchema } },
    async (request, reply) => {
      const created = await contracts.create(actorFrom(request), request.body);
      return reply.status(201).send(created);
    },
  );

  typed.get(
    '/api/v1/lease-contracts',
    {
      ...auth,
      config: listLimit,
      schema: { ...secured, tags: ['LeaseContracts'], querystring: listLeaseContractsQuerySchema },
    },
    async (request) => contracts.list(actorFrom(request), request.query),
  );

  typed.get(
    '/api/v1/lease-contracts/:contractId',
    {
      ...auth,
      schema: { ...secured, tags: ['LeaseContracts'], params: leaseContractIdParamsSchema },
    },
    async (request) => contracts.get(actorFrom(request), request.params.contractId),
  );

  typed.patch(
    '/api/v1/lease-contracts/:contractId',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['LeaseContracts'],
        params: leaseContractIdParamsSchema,
        body: updateLeaseContractSchema,
      },
    },
    async (request) =>
      contracts.update(actorFrom(request), request.params.contractId, request.body),
  );

  typed.post(
    '/api/v1/lease-contracts/:contractId/archive',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['LeaseContracts'],
        params: leaseContractIdParamsSchema,
        body: versionedActionSchema,
      },
    },
    async (request) =>
      contracts.archive(actorFrom(request), request.params.contractId, request.body.version),
  );

  typed.post(
    '/api/v1/lease-contracts/:contractId/complete',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['LeaseContracts'],
        params: leaseContractIdParamsSchema,
        body: completeLeaseContractSchema,
      },
    },
    async (request) =>
      contracts.complete(actorFrom(request), request.params.contractId, request.body),
  );

  typed.post(
    '/api/v1/lease-contracts/:contractId/renew',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['LeaseContracts'],
        params: leaseContractIdParamsSchema,
        body: renewLeaseContractSchema,
      },
    },
    async (request, reply) => {
      const created = await contracts.renew(actorFrom(request), request.params.contractId, request.body);
      return reply.status(201).send(created);
    },
  );

  typed.post(
    '/api/v1/lease-contracts/:contractId/early-termination',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['LeaseContracts'],
        params: leaseContractIdParamsSchema,
        body: earlyTerminateLeaseContractSchema,
      },
    },
    async (request) =>
      contracts.earlyTerminate(actorFrom(request), request.params.contractId, request.body),
  );

  typed.post(
    '/api/v1/lease-contracts/:contractId/term-suggestions',
    {
      ...auth,
      config: extractionLimit,
      schema: {
        ...secured,
        tags: ['LeaseContracts'],
        params: leaseContractIdParamsSchema,
        body: requestLeaseTermSuggestionsSchema,
      },
    },
    async (request) =>
      contracts.suggestTerms(actorFrom(request), request.params.contractId, request.body),
  );

  typed.post(
    '/api/v1/lease-contracts/:contractId/term-suggestions/:suggestionId/accept',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['LeaseContracts'],
        params: leaseTermSuggestionParamsSchema,
        body: acceptLeaseTermSuggestionsSchema,
      },
    },
    async (request) =>
      contracts.acceptTermSuggestions(
        actorFrom(request),
        request.params.contractId,
        request.params.suggestionId,
        request.body,
      ),
  );

  typed.post(
    '/api/v1/lease-contracts/:contractId/attachments',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['LeaseContracts'],
        params: leaseContractIdParamsSchema,
        body: createLeaseAttachmentSchema,
      },
    },
    async (request, reply) => {
      const created = await contracts.addAttachment(
        actorFrom(request),
        request.params.contractId,
        request.body,
      );
      return reply.status(201).send(created);
    },
  );

  typed.get(
    '/api/v1/lease-contracts/:contractId/attachments',
    {
      ...auth,
      schema: { ...secured, tags: ['LeaseContracts'], params: leaseContractIdParamsSchema },
    },
    async (request) => contracts.listAttachments(actorFrom(request), request.params.contractId),
  );

  typed.post(
    '/api/v1/lease-contracts/:contractId/attachments/:attachmentId/archive',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['LeaseContracts'],
        params: leaseAttachmentParamsSchema,
        body: versionedActionSchema,
      },
    },
    async (request) =>
      contracts.archiveAttachment(
        actorFrom(request),
        request.params.contractId,
        request.params.attachmentId,
        request.body.version,
      ),
  );
}
