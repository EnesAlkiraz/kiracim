import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import type { AppConfig } from './config/env.js';
import type { Mailer } from './lib/mailer.js';
import { registerAccountRoutes } from './modules/account/account.routes.js';
import type { AuthRepository } from './modules/auth/auth.repository.js';
import { registerAuthRoutes } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { registerContractFileRoutes } from './modules/contract-files/contract-file.routes.js';
import { InMemoryLeaseContractRepository } from './modules/lease-contracts/in-memory-lease-contract.repository.js';
import type { LeaseContractRepository } from './modules/lease-contracts/lease-contract.repository.js';
import { registerLeaseContractRoutes } from './modules/lease-contracts/lease-contract.routes.js';
import { LeaseContractService } from './modules/lease-contracts/lease-contract.service.js';
import { InMemoryRentScheduleRepository } from './modules/rent-schedule/in-memory-rent-schedule.repository.js';
import type { RentScheduleRepository } from './modules/rent-schedule/rent-schedule.repository.js';
import { registerRentScheduleRoutes } from './modules/rent-schedule/rent-schedule.routes.js';
import { RentScheduleService } from './modules/rent-schedule/rent-schedule.service.js';
import type { ContractFileRepository } from './modules/contract-files/contract-file.repository.js';
import { ContractFileService } from './modules/contract-files/contract-file.service.js';
import { InMemoryContractFileRepository } from './modules/contract-files/in-memory-contract-file.repository.js';
import { MemoryObjectStorage, type ObjectStorage } from './modules/contract-files/object-storage.js';
import { InMemoryPortfolioRepository } from './modules/portfolio/in-memory-portfolio.repository.js';
import type { PortfolioRepository } from './modules/portfolio/portfolio.repository.js';
import { registerInsightsRoutes } from './modules/insights/insights.routes.js';
import { InsightsService } from './modules/insights/insights.service.js';
import { registerPortfolioRoutes } from './modules/portfolio/portfolio.routes.js';
import { PortfolioService } from './modules/portfolio/portfolio.service.js';
import { createAuthGuard, registerAuthDecorator } from './plugins/auth-guard.js';
import { registerCorrelationId } from './plugins/correlation-id.js';
import { registerErrorHandler } from './plugins/error-handler.js';

export interface BuildAppDeps {
  config: AppConfig;
  authRepo: AuthRepository;
  mailer: Mailer;
  portfolioRepo?: PortfolioRepository;
  contractFileRepo?: ContractFileRepository;
  leaseContractRepo?: LeaseContractRepository;
  rentScheduleRepo?: RentScheduleRepository;
  objectStorage?: ObjectStorage;
  checkReadiness?: () => Promise<boolean>;
}

export async function buildApp(deps: BuildAppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      deps.config.APP_ENV === 'test'
        ? false
        : {
            level: deps.config.LOG_LEVEL,
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'req.body.password',
                'req.body.newPassword',
                'req.body.refreshToken',
                'req.body.totpCode',
                'req.body.recoveryCode',
                'req.body.csvContent',
                'req.body.phone',
                'req.body.email',
                'req.body.notes',
              ],
              censor: '[REDACTED]',
            },
          },
    requestTimeout: 15_000,
    bodyLimit: 1_048_576,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  registerCorrelationId(app);
  registerAuthDecorator(app);
  registerErrorHandler(app);

  await app.register(helmet, {
    contentSecurityPolicy: true,
    crossOriginResourcePolicy: { policy: 'same-site' },
  });

  const allowedOrigins = deps.config.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(new Error('CORS politikası bu kaynağa izin vermiyor'), false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-Id'],
    credentials: false,
  });

  await app.register(rateLimit, {
    global: true,
    max: 120,
    timeWindow: '1 minute',
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Kiracım API',
        version: '0.1.0',
        description: 'Mülk ve kira yönetimi modüler monolit API',
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  app.get(
    '/health',
    {
      schema: {
        tags: ['System'],
        summary: 'Servis canlılık kontrolü',
      },
    },
    () => ({
      status: 'ok',
      env: deps.config.APP_ENV,
      timestamp: new Date().toISOString(),
    }),
  );

  app.get(
    '/ready',
    {
      schema: {
        tags: ['System'],
        summary: 'Veritabanı ve bağımlılık hazırlık kontrolü',
      },
    },
    async (_request, reply) => {
      const ready = deps.checkReadiness ? await deps.checkReadiness() : true;
      if (!ready) {
        return reply.status(503).send({ status: 'not_ready' });
      }
      return { status: 'ready' };
    },
  );

  if (deps.config.APP_ENV === 'local' || deps.config.APP_ENV === 'test') {
    app.get('/api/v1/openapi.json', () => app.swagger());
  }

  const authService = new AuthService(deps.authRepo, deps.mailer, deps.config);
  const authenticateRequest = createAuthGuard(deps.config, deps.authRepo);

  const portfolioRepo =
    deps.portfolioRepo ??
    (deps.config.APP_ENV === 'test' ? new InMemoryPortfolioRepository() : undefined);
  if (!portfolioRepo) {
    throw new Error('Portföy deposu tanımlı değil.');
  }
  const portfolioService = new PortfolioService(portfolioRepo);

  const objectStorage = deps.objectStorage ?? new MemoryObjectStorage(deps.config);
  const contractFileRepo =
    deps.contractFileRepo ??
    (deps.config.APP_ENV === 'test' ? new InMemoryContractFileRepository() : undefined);
  if (!contractFileRepo) {
    throw new Error('Sözleşme dosya deposu tanımlı değil.');
  }
  const contractFiles = new ContractFileService(contractFileRepo, objectStorage, deps.config);

  const leaseContractRepo =
    deps.leaseContractRepo ??
    (deps.config.APP_ENV === 'test' ? new InMemoryLeaseContractRepository() : undefined);
  if (!leaseContractRepo) {
    throw new Error('Sözleşme deposu tanımlı değil.');
  }
  const leaseContracts = new LeaseContractService(leaseContractRepo);

  const rentScheduleRepo =
    deps.rentScheduleRepo ??
    (deps.config.APP_ENV === 'test' ? new InMemoryRentScheduleRepository() : undefined);
  if (!rentScheduleRepo) {
    throw new Error('Kira takvimi deposu tanımlı değil.');
  }
  const rentSchedule = new RentScheduleService(rentScheduleRepo, leaseContractRepo);
  const insights = new InsightsService(portfolioRepo, leaseContractRepo, rentScheduleRepo);

  registerAuthRoutes(app, authService, authenticateRequest);
  registerAccountRoutes(app, authService, authenticateRequest);
  registerPortfolioRoutes(app, portfolioService, authenticateRequest);
  registerContractFileRoutes(app, contractFiles, authenticateRequest);
  registerLeaseContractRoutes(app, leaseContracts, authenticateRequest);
  registerRentScheduleRoutes(app, rentSchedule, authenticateRequest);
  registerInsightsRoutes(app, insights, authenticateRequest);

  return app;
}
