import { ERROR_CODES, TR_ERROR_MESSAGES, type ApiErrorResponse } from '@kiracim/shared';
import type { FastifyError, FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { ZodError } from 'zod';
import { AppError } from '../lib/app-error.js';
import { redactSensitive } from '../lib/crypto.js';

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError | Error, request, reply) => {
    const correlationId = request.correlationId || 'unknown';

    if (error instanceof AppError) {
      const body: ApiErrorResponse = {
        error: {
          code: error.code,
          message: error.message,
          correlationId,
          ...(error.details ? { details: error.details } : {}),
        },
      };
      return reply.status(error.statusCode).send(body);
    }

    if (hasZodFastifySchemaValidationErrors(error)) {
      const details = error.validation.map((issue) => {
        const field = issue.instancePath.replace(/^\//, '').replace(/\//g, '.');
        return {
          ...(field ? { field } : {}),
          message: issue.message ?? TR_ERROR_MESSAGES[ERROR_CODES.VALIDATION_ERROR],
        };
      });
      const body: ApiErrorResponse = {
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: TR_ERROR_MESSAGES[ERROR_CODES.VALIDATION_ERROR],
          correlationId,
          details,
        },
      };
      return reply.status(400).send(body);
    }

    if (error instanceof ZodError) {
      const details = error.issues.map((issue) => {
        const field = issue.path.join('.');
        return {
          ...(field ? { field } : {}),
          message: issue.message,
        };
      });
      const body: ApiErrorResponse = {
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: TR_ERROR_MESSAGES[ERROR_CODES.VALIDATION_ERROR],
          correlationId,
          details,
        },
      };
      return reply.status(400).send(body);
    }

    if ('statusCode' in error && error.statusCode === 429) {
      const body: ApiErrorResponse = {
        error: {
          code: ERROR_CODES.RATE_LIMITED,
          message: TR_ERROR_MESSAGES[ERROR_CODES.RATE_LIMITED],
          correlationId,
        },
      };
      return reply.status(429).send(body);
    }

    request.log.error(
      {
        correlationId,
        errName: error.name,
        errMessage: error.message,
        params: redactSensitive(request.params),
      },
      'Beklenmeyen istek hatası',
    );

    const body: ApiErrorResponse = {
      error: {
        code: ERROR_CODES.INTERNAL_ERROR,
        message: TR_ERROR_MESSAGES[ERROR_CODES.INTERNAL_ERROR],
        correlationId,
      },
    };
    return reply.status(500).send(body);
  });
}
