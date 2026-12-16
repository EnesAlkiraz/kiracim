import {
  createPropertyDocumentSchema,
  createPropertySchema,
  createTenancySchema,
  createTenantSchema,
  createUnitSchema,
  csvImportSchema,
  endTenancySchema,
  importBatchIdParamsSchema,
  listPropertiesQuerySchema,
  listTenanciesQuerySchema,
  listTenantsQuerySchema,
  listUnitsQuerySchema,
  propertyDocumentParamsSchema,
  propertyIdParamsSchema,
  tenancyIdParamsSchema,
  tenantIdParamsSchema,
  unitIdParamsSchema,
  updatePropertySchema,
  updateTenancySchema,
  updateTenantSchema,
  updateUnitSchema,
  versionedActionSchema,
} from '@kiracim/shared';
import { ERROR_CODES } from '@kiracim/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AppError } from '../../lib/app-error.js';
import { IMPORT_TEMPLATE_CSV } from './csv-import.js';
import type { PortfolioService } from './portfolio.service.js';
import type { Actor } from './portfolio.types.js';

function actorFrom(request: FastifyRequest): Actor {
  const auth = request.auth;
  if (!auth) {
    throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
  }
  return {
    accountId: auth.accountId,
    userId: auth.userId,
    correlationId: request.correlationId,
  };
}

const listLimit = { rateLimit: { max: 60, timeWindow: '1 minute' } };
const importLimit = { rateLimit: { max: 10, timeWindow: '15 minutes' } };
const secured = { security: [{ bearerAuth: [] }] };

export function registerPortfolioRoutes(
  app: FastifyInstance,
  portfolio: PortfolioService,
  authenticateRequest: (request: FastifyRequest) => Promise<void>,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const auth = { preHandler: [authenticateRequest] };

  typed.post(
    '/api/v1/properties',
    { ...auth, schema: { ...secured, tags: ['Properties'], body: createPropertySchema } },
    async (request, reply) => {
      const created = await portfolio.createProperty(actorFrom(request), request.body);
      return reply.status(201).send(created);
    },
  );

  typed.get(
    '/api/v1/properties',
    {
      ...auth,
      config: listLimit,
      schema: { ...secured, tags: ['Properties'], querystring: listPropertiesQuerySchema },
    },
    async (request) => portfolio.listProperties(actorFrom(request), request.query),
  );

  typed.get(
    '/api/v1/properties/:propertyId',
    { ...auth, schema: { ...secured, tags: ['Properties'], params: propertyIdParamsSchema } },
    async (request) => portfolio.getProperty(actorFrom(request), request.params.propertyId),
  );

  typed.patch(
    '/api/v1/properties/:propertyId',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Properties'],
        params: propertyIdParamsSchema,
        body: updatePropertySchema,
      },
    },
    async (request) =>
      portfolio.updateProperty(actorFrom(request), request.params.propertyId, request.body),
  );

  typed.post(
    '/api/v1/properties/:propertyId/archive',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Properties'],
        params: propertyIdParamsSchema,
        body: versionedActionSchema,
      },
    },
    async (request) =>
      portfolio.archiveProperty(
        actorFrom(request),
        request.params.propertyId,
        request.body.version,
      ),
  );

  typed.post(
    '/api/v1/properties/:propertyId/units',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Units'],
        params: propertyIdParamsSchema,
        body: createUnitSchema,
      },
    },
    async (request, reply) => {
      const created = await portfolio.createUnit(
        actorFrom(request),
        request.params.propertyId,
        request.body,
      );
      return reply.status(201).send(created);
    },
  );

  typed.get(
    '/api/v1/units',
    {
      ...auth,
      config: listLimit,
      schema: { ...secured, tags: ['Units'], querystring: listUnitsQuerySchema },
    },
    async (request) => portfolio.listUnits(actorFrom(request), request.query),
  );

  typed.get(
    '/api/v1/units/:unitId',
    { ...auth, schema: { ...secured, tags: ['Units'], params: unitIdParamsSchema } },
    async (request) => portfolio.getUnit(actorFrom(request), request.params.unitId),
  );

  typed.patch(
    '/api/v1/units/:unitId',
    {
      ...auth,
      schema: { ...secured, tags: ['Units'], params: unitIdParamsSchema, body: updateUnitSchema },
    },
    async (request) =>
      portfolio.updateUnit(actorFrom(request), request.params.unitId, request.body),
  );

  typed.post(
    '/api/v1/units/:unitId/archive',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Units'],
        params: unitIdParamsSchema,
        body: versionedActionSchema,
      },
    },
    async (request) =>
      portfolio.archiveUnit(actorFrom(request), request.params.unitId, request.body.version),
  );

  typed.post(
    '/api/v1/properties/:propertyId/documents',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Documents'],
        params: propertyIdParamsSchema,
        body: createPropertyDocumentSchema,
      },
    },
    async (request, reply) => {
      const created = await portfolio.createDocument(
        actorFrom(request),
        request.params.propertyId,
        request.body,
      );
      return reply.status(201).send(created);
    },
  );

  typed.get(
    '/api/v1/properties/:propertyId/documents',
    { ...auth, schema: { ...secured, tags: ['Documents'], params: propertyIdParamsSchema } },
    async (request) => ({
      items: await portfolio.listDocuments(actorFrom(request), request.params.propertyId),
    }),
  );

  typed.post(
    '/api/v1/properties/:propertyId/documents/:documentId/archive',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Documents'],
        params: propertyDocumentParamsSchema,
        body: versionedActionSchema,
      },
    },
    async (request) =>
      portfolio.archiveDocument(
        actorFrom(request),
        request.params.propertyId,
        request.params.documentId,
        request.body.version,
      ),
  );

  typed.post(
    '/api/v1/tenants',
    { ...auth, schema: { ...secured, tags: ['Tenants'], body: createTenantSchema } },
    async (request, reply) => {
      const created = await portfolio.createTenant(actorFrom(request), request.body);
      return reply.status(201).send(created);
    },
  );

  typed.get(
    '/api/v1/tenants',
    {
      ...auth,
      config: listLimit,
      schema: { ...secured, tags: ['Tenants'], querystring: listTenantsQuerySchema },
    },
    async (request) => portfolio.listTenants(actorFrom(request), request.query),
  );

  typed.get(
    '/api/v1/tenants/:tenantId',
    { ...auth, schema: { ...secured, tags: ['Tenants'], params: tenantIdParamsSchema } },
    async (request) => portfolio.getTenant(actorFrom(request), request.params.tenantId),
  );

  typed.patch(
    '/api/v1/tenants/:tenantId',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Tenants'],
        params: tenantIdParamsSchema,
        body: updateTenantSchema,
      },
    },
    async (request) =>
      portfolio.updateTenant(actorFrom(request), request.params.tenantId, request.body),
  );

  typed.post(
    '/api/v1/tenants/:tenantId/archive',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Tenants'],
        params: tenantIdParamsSchema,
        body: versionedActionSchema,
      },
    },
    async (request) =>
      portfolio.archiveTenant(actorFrom(request), request.params.tenantId, request.body.version),
  );

  typed.post(
    '/api/v1/tenancies',
    { ...auth, schema: { ...secured, tags: ['Tenancies'], body: createTenancySchema } },
    async (request, reply) => {
      const created = await portfolio.createTenancy(actorFrom(request), request.body);
      return reply.status(201).send(created);
    },
  );

  typed.get(
    '/api/v1/tenancies',
    {
      ...auth,
      config: listLimit,
      schema: { ...secured, tags: ['Tenancies'], querystring: listTenanciesQuerySchema },
    },
    async (request) => portfolio.listTenancies(actorFrom(request), request.query),
  );

  typed.get(
    '/api/v1/tenancies/:tenancyId',
    { ...auth, schema: { ...secured, tags: ['Tenancies'], params: tenancyIdParamsSchema } },
    async (request) => portfolio.getTenancy(actorFrom(request), request.params.tenancyId),
  );

  typed.patch(
    '/api/v1/tenancies/:tenancyId',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Tenancies'],
        params: tenancyIdParamsSchema,
        body: updateTenancySchema,
      },
    },
    async (request) =>
      portfolio.updateTenancy(actorFrom(request), request.params.tenancyId, request.body),
  );

  typed.post(
    '/api/v1/tenancies/:tenancyId/end',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Tenancies'],
        params: tenancyIdParamsSchema,
        body: endTenancySchema,
      },
    },
    async (request) =>
      portfolio.endTenancy(actorFrom(request), request.params.tenancyId, request.body),
  );

  typed.post(
    '/api/v1/tenancies/:tenancyId/archive',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['Tenancies'],
        params: tenancyIdParamsSchema,
        body: versionedActionSchema,
      },
    },
    async (request) =>
      portfolio.archiveTenancy(actorFrom(request), request.params.tenancyId, request.body.version),
  );

  typed.get(
    '/api/v1/imports/template',
    { ...auth, schema: { ...secured, tags: ['Imports'] } },
    async (_request, reply) => {
      return reply.header('content-type', 'text/csv; charset=utf-8').send(IMPORT_TEMPLATE_CSV);
    },
  );

  typed.post(
    '/api/v1/imports/preview',
    {
      ...auth,
      config: importLimit,
      schema: { ...secured, tags: ['Imports'], body: csvImportSchema },
    },
    (request) => portfolio.previewImport(request.body.csvContent),
  );

  typed.post(
    '/api/v1/imports',
    {
      ...auth,
      config: importLimit,
      schema: { ...secured, tags: ['Imports'], body: csvImportSchema },
    },
    async (request, reply) => {
      const created = await portfolio.commitImport(actorFrom(request), request.body);
      return reply.status(201).send(created);
    },
  );

  typed.post(
    '/api/v1/imports/:batchId/rollback',
    {
      ...auth,
      config: importLimit,
      schema: { ...secured, tags: ['Imports'], params: importBatchIdParamsSchema },
    },
    async (request) => portfolio.rollbackImport(actorFrom(request), request.params.batchId),
  );
}
