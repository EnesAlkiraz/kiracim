import {
  approveIncreaseForecastSchema,
  increaseRuleContractParamsSchema,
  listInAppNotificationsQuerySchema,
  listRentPeriodsQuerySchema,
  notificationIdParamsSchema,
  reminderPreferencesSchema,
  rentPeriodIdParamsSchema,
  snoozeNotificationSchema,
  syncRentPeriodsParamsSchema,
  updateRentPeriodPaymentSchema,
  upsertIncreaseRuleSchema,
} from '@kiracim/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AppError } from '../../lib/app-error.js';
import { ERROR_CODES } from '@kiracim/shared';
import type { RentScheduleService } from './rent-schedule.service.js';
import type { Actor } from './rent-schedule.types.js';

function actorFrom(request: FastifyRequest): Actor {
  const auth = request.auth;
  if (!auth) throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
  return { accountId: auth.accountId, userId: auth.userId, correlationId: request.correlationId };
}

const secured = { security: [{ bearerAuth: [] }] };

export function registerRentScheduleRoutes(
  app: FastifyInstance,
  service: RentScheduleService,
  authenticateRequest: (request: FastifyRequest) => Promise<void>,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const auth = { preHandler: [authenticateRequest] };

  typed.post(
    '/api/v1/lease-contracts/:contractId/rent-periods/sync',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['RentSchedule'],
        params: syncRentPeriodsParamsSchema,
      },
    },
    async (request, reply) => {
      const items = await service.syncRentPeriods(actorFrom(request), request.params.contractId);
      return reply.status(200).send({ items });
    },
  );

  typed.get(
    '/api/v1/rent-periods',
    {
      ...auth,
      schema: { ...secured, tags: ['RentSchedule'], querystring: listRentPeriodsQuerySchema },
    },
    async (request) => service.listRentPeriods(actorFrom(request), request.query),
  );

  typed.patch(
    '/api/v1/lease-contracts/:contractId/rent-periods/:periodId/payment',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['RentSchedule'],
        params: rentPeriodIdParamsSchema,
        body: updateRentPeriodPaymentSchema,
      },
    },
    async (request) =>
      service.updateRentPeriodPayment(
        actorFrom(request),
        request.params.contractId,
        request.params.periodId,
        request.body,
      ),
  );

  typed.put(
    '/api/v1/lease-contracts/:contractId/increase-rule',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['RentSchedule'],
        params: increaseRuleContractParamsSchema,
        body: upsertIncreaseRuleSchema,
      },
    },
    async (request) =>
      service.upsertIncreaseRule(actorFrom(request), request.params.contractId, request.body),
  );

  typed.get(
    '/api/v1/lease-contracts/:contractId/increase-rule/forecast',
    {
      ...auth,
      schema: { ...secured, tags: ['RentSchedule'], params: increaseRuleContractParamsSchema },
    },
    async (request) => service.getIncreaseForecast(actorFrom(request), request.params.contractId),
  );

  typed.get(
    '/api/v1/lease-contracts/:contractId/increase-history',
    {
      ...auth,
      schema: { ...secured, tags: ['RentSchedule'], params: increaseRuleContractParamsSchema },
    },
    async (request) => service.listIncreaseHistory(actorFrom(request), request.params.contractId),
  );

  typed.post(
    '/api/v1/lease-contracts/:contractId/increase-rule/approve',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['RentSchedule'],
        params: increaseRuleContractParamsSchema,
        body: approveIncreaseForecastSchema,
      },
    },
    async (request, reply) => {
      const result = await service.approveIncreaseForecast(
        actorFrom(request),
        request.params.contractId,
        request.body,
      );
      return reply.status(201).send(result);
    },
  );

  typed.get(
    '/api/v1/reminder-preferences',
    { ...auth, schema: { ...secured, tags: ['RentSchedule'] } },
    async (request) => service.getReminderPreferences(actorFrom(request)),
  );

  typed.put(
    '/api/v1/reminder-preferences',
    {
      ...auth,
      schema: { ...secured, tags: ['RentSchedule'], body: reminderPreferencesSchema },
    },
    async (request) => service.updateReminderPreferences(actorFrom(request), request.body),
  );

  typed.post(
    '/api/v1/reminders/process',
    { ...auth, schema: { ...secured, tags: ['RentSchedule'] } },
    async (request) => service.processReminders(actorFrom(request)),
  );

  typed.get(
    '/api/v1/notifications',
    {
      ...auth,
      schema: { ...secured, tags: ['RentSchedule'], querystring: listInAppNotificationsQuerySchema },
    },
    async (request) => service.listNotifications(actorFrom(request), request.query),
  );

  typed.post(
    '/api/v1/notifications/:notificationId/read',
    {
      ...auth,
      schema: { ...secured, tags: ['RentSchedule'], params: notificationIdParamsSchema },
    },
    async (request) => service.markNotificationRead(actorFrom(request), request.params.notificationId),
  );

  typed.post(
    '/api/v1/notifications/:notificationId/snooze',
    {
      ...auth,
      schema: {
        ...secured,
        tags: ['RentSchedule'],
        params: notificationIdParamsSchema,
        body: snoozeNotificationSchema,
      },
    },
    async (request) =>
      service.snoozeNotification(
        actorFrom(request),
        request.params.notificationId,
        request.body.snoozeUntil,
      ),
  );

  typed.post(
    '/api/v1/notifications/:notificationId/complete',
    {
      ...auth,
      schema: { ...secured, tags: ['RentSchedule'], params: notificationIdParamsSchema },
    },
    async (request) =>
      service.completeNotification(actorFrom(request), request.params.notificationId),
  );
}