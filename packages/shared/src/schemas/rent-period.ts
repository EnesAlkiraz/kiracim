import { z } from 'zod';
import { TR_VALIDATION_MESSAGES } from '../locales/tr.js';
import { isValidCalendarDate } from '../money.js';
import { RENT_PERIOD_STORED_PAYMENT_STATUSES } from '../rent-schedule.js';
import { queryFlagSchema } from './query-flag.js';

const calendarDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, { message: TR_VALIDATION_MESSAGES.INVALID_CALENDAR_DATE });

const moneyMinor = z.number().int().min(0).max(1_000_000_000_000);

export const rentPeriodIdParamsSchema = z
  .object({
    contractId: z.string().uuid(),
    periodId: z.string().uuid(),
  })
  .strict();

export const listRentPeriodsQuerySchema = z
  .object({
    contractId: z.string().uuid().optional(),
    fromDueDate: calendarDateSchema.optional(),
    toDueDate: calendarDateSchema.optional(),
    includeCancelled: queryFlagSchema,
    limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  })
  .strict();

export const syncRentPeriodsParamsSchema = z
  .object({
    contractId: z.string().uuid(),
  })
  .strict();

export const updateRentPeriodPaymentSchema = z
  .object({
    version: z.number().int().min(1),
    paymentStatus: z.enum(RENT_PERIOD_STORED_PAYMENT_STATUSES),
    paidAmountMinor: moneyMinor.optional(),
    paidOn: calendarDateSchema.nullable().optional(),
    note: z.string().trim().max(2000).nullable().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.paymentStatus === 'paid' && value.paidAmountMinor === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['paidAmountMinor'],
        message: 'Ödendi durumunda ödenen tutar gerekir.',
      });
    }
    if (value.paymentStatus === 'partial' && value.paidAmountMinor === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['paidAmountMinor'],
        message: 'Kısmi ödeme için ödenen tutar gerekir.',
      });
    }
  });

export type ListRentPeriodsQuery = z.infer<typeof listRentPeriodsQuerySchema>;
export type UpdateRentPeriodPaymentInput = z.infer<typeof updateRentPeriodPaymentSchema>;