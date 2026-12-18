import { z } from 'zod';
import { REMINDER_KINDS } from '../rent-schedule.js';
import { queryFlagSchema } from './query-flag.js';

export const REMINDER_DIGEST_MODES = ['none', 'daily', 'weekly'] as const;

export const reminderPreferencesSchema = z
  .object({
    leadDays: z
      .array(z.number().int().min(0).max(365))
      .min(1)
      .max(10)
      .refine((days) => new Set(days).size === days.length, {
        message: 'Hatırlatma günleri tekrar edemez.',
      }),
    quietHoursStart: z.number().int().min(0).max(23).default(22),
    quietHoursEnd: z.number().int().min(0).max(23).default(8),
    notifyHourLocal: z.number().int().min(0).max(23).default(9),
    digestMode: z.enum(REMINDER_DIGEST_MODES).default('none'),
    timeZone: z.string().trim().min(3).max(64).default('Europe/Istanbul'),
  })
  .strict();

export const listInAppNotificationsQuerySchema = z
  .object({
    unreadOnly: queryFlagSchema,
    limit: z.coerce.number().int().min(1).max(100).optional().default(30),
  })
  .strict();

export const notificationIdParamsSchema = z.object({ notificationId: z.string().uuid() }).strict();

export const snoozeNotificationSchema = z
  .object({
    snoozeUntil: z.string().datetime({ offset: true }),
  })
  .strict();

export const REMINDER_KIND_LABELS: Record<(typeof REMINDER_KINDS)[number], string> = {
  rent_due: 'Kira vadesi',
  rent_increase: 'Kira artışı',
  contract_end: 'Sözleşme bitişi',
  notice_deadline: 'Bildirim son günü',
  deposit_refund: 'Depozito iadesi',
  missing_document: 'Eksik belge',
};

export type ReminderPreferencesInput = z.infer<typeof reminderPreferencesSchema>;
export type ListInAppNotificationsQuery = z.infer<typeof listInAppNotificationsQuerySchema>;
export type SnoozeNotificationInput = z.infer<typeof snoozeNotificationSchema>;