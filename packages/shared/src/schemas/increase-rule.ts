import { z } from 'zod';
import { TR_VALIDATION_MESSAGES } from '../locales/tr.js';
import { isValidCalendarDate } from '../money.js';
import {
  INCREASE_RULE_SOURCE_TYPES,
  INCREASE_RULE_TYPES,
} from '../rent-schedule.js';

const calendarDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, { message: TR_VALIDATION_MESSAGES.INVALID_CALENDAR_DATE });

const moneyMinor = z.number().int().min(0).max(1_000_000_000_000);
const percentTimes100 = z.number().int().min(0).max(1_000_000);
const intervalMonths = z.number().int().min(1).max(120);

const tieredStepSchema = z
  .object({
    effectiveDate: calendarDateSchema,
    amountMinor: moneyMinor,
  })
  .strict();

const increaseRuleBaseSchema = z
  .object({
    type: z.enum(INCREASE_RULE_TYPES),
    intervalMonths,
    firstEffectiveDate: calendarDateSchema,
    sourceType: z.enum(INCREASE_RULE_SOURCE_TYPES),
    clauseRef: z.string().trim().max(500).nullable().optional(),
    fixedAmountMinor: moneyMinor.optional(),
    percentTimes100: percentTimes100.optional(),
    tieredSteps: z.array(tieredStepSchema).min(1).max(48).optional(),
  })
  .strict();

export const upsertIncreaseRuleSchema = increaseRuleBaseSchema.superRefine((value, ctx) => {
  if (value.type === 'fixed_amount' && value.fixedAmountMinor === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['fixedAmountMinor'],
      message: 'Sabit tutar artışı için tutar gerekir.',
    });
  }
  if (
    (value.type === 'percentage' || value.type === 'user_index') &&
    value.percentTimes100 === undefined
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['percentTimes100'],
      message: 'Yüzde/endeks artışı için oran gerekir.',
    });
  }
  if (value.type === 'tiered' && (!value.tieredSteps || value.tieredSteps.length === 0)) {
    ctx.addIssue({
      code: 'custom',
      path: ['tieredSteps'],
      message: 'Kademeli artış için en az bir adım gerekir.',
    });
  }
});

export const increaseRuleContractParamsSchema = z.object({ contractId: z.string().uuid() }).strict();

export const approveIncreaseForecastSchema = z
  .object({
    version: z.number().int().min(1),
    effectiveDate: calendarDateSchema,
    approvedAmountMinor: moneyMinor,
    note: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export type UpsertIncreaseRuleInput = z.infer<typeof upsertIncreaseRuleSchema>;
export type ApproveIncreaseForecastInput = z.infer<typeof approveIncreaseForecastSchema>;