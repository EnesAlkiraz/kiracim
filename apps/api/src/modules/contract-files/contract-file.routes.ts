import {
  contractFileAccessQuerySchema,
  contractFileIdParamsSchema,
  createContractFileUploadSchema,
  ERROR_CODES,
} from '@kiracim/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AppError } from '../../lib/app-error.js';
import type { ContractFileService } from './contract-file.service.js';

function actorFrom(request: FastifyRequest) {
  const auth = request.auth;
  if (!auth) throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
  return { accountId: auth.accountId, userId: auth.userId };
}

const secured = { security: [{ bearerAuth: [] }] };
const uploadLimit = { rateLimit: { max: 20, timeWindow: '1 minute' } };

export function registerContractFileRoutes(
  app: FastifyInstance,
  files: ContractFileService,
  authenticateRequest: (request: FastifyRequest) => Promise<void>,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const auth = { preHandler: [authenticateRequest] };

  typed.post(
    '/api/v1/contract-files/uploads',
    {
      ...auth,
      config: uploadLimit,
      schema: { ...secured, tags: ['ContractFiles'], body: createContractFileUploadSchema },
    },
    async (request, reply) => {
      const created = await files.createUpload(actorFrom(request), request.body);
      return reply.status(201).send(created);
    },
  );

  typed.post(
    '/api/v1/contract-files/:fileId/complete',
    {
      ...auth,
      schema: { ...secured, tags: ['ContractFiles'], params: contractFileIdParamsSchema },
    },
    async (request) => files.completeUpload(actorFrom(request), request.params.fileId),
  );

  typed.get(
    '/api/v1/contract-files/:fileId/access',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['ContractFiles'],
        params: contractFileIdParamsSchema,
        querystring: contractFileAccessQuerySchema,
      },
    },
    async (request) => files.createAccess(actorFrom(request), request.params.fileId, request.query.action),
  );

  typed.get(
    '/api/v1/contract-files/:fileId/revisions',
    {
      ...auth,
      schema: { ...secured, tags: ['ContractFiles'], params: contractFileIdParamsSchema },
    },
    async (request) => files.listRevisions(actorFrom(request), request.params.fileId),
  );

  typed.get(
    '/api/v1/contract-files/:fileId/audit',
    {
      ...auth,
      schema: { ...secured, tags: ['ContractFiles'], params: contractFileIdParamsSchema },
    },
    async (request) => files.listAudit(actorFrom(request), request.params.fileId),
  );

  typed.delete(
    '/api/v1/contract-files/:fileId',
    {
      ...auth,
      schema: { ...secured, tags: ['ContractFiles'], params: contractFileIdParamsSchema },
    },
    async (request) => files.deleteFile(actorFrom(request), request.params.fileId),
  );
}
