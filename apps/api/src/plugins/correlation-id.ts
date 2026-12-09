import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    correlationId: string;
  }
}

const SAFE_CORRELATION_ID = /^[a-zA-Z0-9_-]{8,64}$/;

export function registerCorrelationId(app: FastifyInstance): void {
  app.decorateRequest('correlationId', '');

  app.addHook('onRequest', async (request, reply) => {
    const incoming = request.headers['x-correlation-id'];
    const value =
      typeof incoming === 'string' && SAFE_CORRELATION_ID.test(incoming) ? incoming : randomUUID();
    request.correlationId = value;
    void reply.header('x-correlation-id', value);
  });
}
