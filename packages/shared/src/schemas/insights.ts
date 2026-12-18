import { z } from 'zod';
import { TR_VALIDATION_MESSAGES } from '../locales/tr.js';
import { CURRENCIES } from '../money.js';
import { PROPERTY_TYPES, UNIT_OCCUPANCY_STATUSES } from './property.js';
import { LEASE_LIFECYCLE_STATUSES } from './lease-contract.js';
import { isValidCalendarDate } from '../money.js';

const calendarDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, { message: TR_VALIDATION_MESSAGES.INVALID_CALENDAR_DATE });

export const INSIGHTS_SEARCH_TYPES = ['property', 'tenant', 'contract'] as const;
export type InsightsSearchType = (typeof INSIGHTS_SEARCH_TYPES)[number];

export const globalSearchQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(120),
    limit: z.coerce.number().int().min(1).max(50).optional().default(20),
    types: z
      .preprocess(
        (value) => {
          if (value === undefined || value === null || value === '') return undefined;
          if (Array.isArray(value)) return value;
          if (typeof value === 'string') return value.split(',').map((s) => s.trim()).filter(Boolean);
          return value;
        },
        z.array(z.enum(INSIGHTS_SEARCH_TYPES)).optional(),
      )
      .optional(),
  })
  .strict();

export const reportsFilterQuerySchema = z
  .object({
    year: z.coerce.number().int().min(2000).max(2100).optional(),
    propertyType: z.enum(PROPERTY_TYPES).optional(),
    occupancyStatus: z.enum(UNIT_OCCUPANCY_STATUSES).optional(),
    currency: z.enum(CURRENCIES).optional(),
    lifecycleStatus: z.enum(LEASE_LIFECYCLE_STATUSES).optional(),
    propertyId: z.string().uuid().optional(),
    fromDate: calendarDateSchema.optional(),
    toDate: calendarDateSchema.optional(),
  })
  .strict();

export const tenantTimelineParamsSchema = z
  .object({
    tenantId: z.string().uuid(),
  })
  .strict();

export const INSIGHTS_EXPORT_REPORTS = ['rent_yield', 'yearly_summary'] as const;
export type InsightsExportReport = (typeof INSIGHTS_EXPORT_REPORTS)[number];

export const insightsExportSchema = z
  .object({
    report: z.enum(INSIGHTS_EXPORT_REPORTS),
    format: z.enum(['csv', 'json']),
    tenantId: z.string().uuid().optional(),
    year: z.number().int().min(2000).max(2100).optional(),
    propertyType: z.enum(PROPERTY_TYPES).optional(),
    occupancyStatus: z.enum(UNIT_OCCUPANCY_STATUSES).optional(),
    currency: z.enum(CURRENCIES).optional(),
    lifecycleStatus: z.enum(LEASE_LIFECYCLE_STATUSES).optional(),
    propertyId: z.string().uuid().optional(),
  })
  .strict();

export type GlobalSearchQuery = z.infer<typeof globalSearchQuerySchema>;
export type ReportsFilterQuery = z.infer<typeof reportsFilterQuerySchema>;
export type InsightsExportInput = z.infer<typeof insightsExportSchema>;