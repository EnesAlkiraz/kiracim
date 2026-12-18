/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- node-pg satır tipi */
import type { Pool } from 'pg';
import type {
  ApproveIncreaseForecastInput,
  ListInAppNotificationsQuery,
  ListRentPeriodsQuery,
  ReminderPreferencesInput,
  UpdateRentPeriodPaymentInput,
  UpsertIncreaseRuleInput,
} from '@kiracim/shared';
import { todayInTimeZone, type GeneratedRentPeriod } from '@kiracim/shared';
import { withAccountContext } from '../../db/pool.js';
import {
  RENT_SCHEDULE_MESSAGES,
  RentScheduleRuleError,
  type RentScheduleRepository,
} from './rent-schedule.repository.js';
import type { PlannedReminder } from './reminder-planner.js';
import {
  toInAppNotificationDto,
  toIncreaseRuleDto,
  toReminderPreferencesDto,
  toRentIncreaseHistoryDto,
  toRentPeriodDto,
  type Actor,
  type InAppNotificationRecord,
  type IncreaseRuleRecord,
  type ReminderPreferencesRecord,
  type RentIncreaseHistoryRecord,
  type RentPeriodRecord,
} from './rent-schedule.types.js';

function num(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number(value);
  throw new RentScheduleRuleError('validation', 'Sayı alanı okunamadı.');
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  throw new RentScheduleRuleError('validation', 'Metin alanı okunamadı.');
}

function mapPeriod(row: Record<string, unknown>): RentPeriodRecord {
  return {
    id: text(row.id),
    accountId: text(row.account_id),
    contractId: text(row.contract_id),
    naturalKey: text(row.natural_key),
    periodIndex: num(row.period_index),
    dueDate: text(row.due_date),
    amountMinor: num(row.amount_minor),
    currency: text(row.currency) as RentPeriodRecord['currency'],
    paymentStatus: text(row.payment_status) as RentPeriodRecord['paymentStatus'],
    paidAmountMinor: row.paid_amount_minor === null ? null : num(row.paid_amount_minor),
    paidOn: row.paid_on === null ? null : text(row.paid_on),
    note: row.note === null ? null : text(row.note),
    version: num(row.version),
    createdAt: new Date(row.created_at as string | Date).toISOString(),
    updatedAt: new Date(row.updated_at as string | Date).toISOString(),
    archivedAt: row.archived_at ? new Date(row.archived_at as string | Date).toISOString() : null,
  };
}

function mapRule(row: Record<string, unknown>): IncreaseRuleRecord {
  return {
    id: text(row.id),
    accountId: text(row.account_id),
    contractId: text(row.contract_id),
    ruleType: text(row.rule_type) as IncreaseRuleRecord['ruleType'],
    intervalMonths: num(row.interval_months),
    firstEffectiveDate: text(row.first_effective_date),
    sourceType: text(row.source_type) as IncreaseRuleRecord['sourceType'],
    clauseRef: row.clause_ref === null ? null : text(row.clause_ref),
    fixedAmountMinor: row.fixed_amount_minor === null ? null : num(row.fixed_amount_minor),
    percentTimes100: row.percent_times100 === null ? null : num(row.percent_times100),
    tieredSteps: row.tiered_steps as IncreaseRuleRecord['tieredSteps'],
    version: num(row.version),
    createdAt: new Date(row.created_at as string | Date).toISOString(),
    updatedAt: new Date(row.updated_at as string | Date).toISOString(),
    archivedAt: row.archived_at ? new Date(row.archived_at as string | Date).toISOString() : null,
  };
}

const PERIOD_SELECT = `
  id, account_id, contract_id, natural_key, period_index,
  to_char(due_date, 'YYYY-MM-DD') AS due_date,
  amount_minor, currency, payment_status, paid_amount_minor,
  to_char(paid_on, 'YYYY-MM-DD') AS paid_on,
  note, version, created_at, updated_at, archived_at
`;

export class PgRentScheduleRepository implements RentScheduleRepository {
  constructor(private readonly pool: Pool) {}

  syncRentPeriods(actor: Actor, contractId: string, generated: GeneratedRentPeriod[]) {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      for (const gen of generated) {
        await client.query(
          `INSERT INTO rent_periods (
            account_id, contract_id, natural_key, period_index, due_date, amount_minor, currency
          ) VALUES ($1, $2, $3, $4, $5::date, $6, $7)
          ON CONFLICT (account_id, natural_key) DO NOTHING`,
          [
            actor.accountId,
            contractId,
            gen.naturalKey,
            gen.periodIndex,
            gen.dueDate,
            gen.amountMinor,
            gen.currency,
          ],
        );
      }
      const res = await client.query(
        `SELECT ${PERIOD_SELECT}
         FROM rent_periods
         WHERE contract_id = $1 AND archived_at IS NULL
         ORDER BY due_date ASC`,
        [contractId],
      );
      const asOf = todayInTimeZone();
      return res.rows.map((row) => toRentPeriodDto(mapPeriod(row as Record<string, unknown>), asOf));
    });
  }

  listRentPeriods(actor: Actor, query: ListRentPeriodsQuery) {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const clauses = ['archived_at IS NULL'];
      const params: unknown[] = [];
      if (query.contractId) {
        params.push(query.contractId);
        clauses.push(`contract_id = $${params.length}`);
      }
      if (!query.includeCancelled) clauses.push(`payment_status <> 'cancelled'`);
      if (query.fromDueDate) {
        params.push(query.fromDueDate);
        clauses.push(`due_date >= $${params.length}::date`);
      }
      if (query.toDueDate) {
        params.push(query.toDueDate);
        clauses.push(`due_date <= $${params.length}::date`);
      }
      params.push(query.limit);
      const res = await client.query(
        `SELECT ${PERIOD_SELECT}
         FROM rent_periods
         WHERE ${clauses.join(' AND ')}
         ORDER BY due_date ASC
         LIMIT $${params.length}`,
        params,
      );
      const asOf = todayInTimeZone();
      return {
        items: res.rows.map((row) =>
          toRentPeriodDto(mapPeriod(row as Record<string, unknown>), asOf),
        ),
      };
    });
  }

  updateRentPeriodPayment(
    actor: Actor,
    contractId: string,
    periodId: string,
    input: UpdateRentPeriodPaymentInput,
  ) {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const res = await client.query(
        `UPDATE rent_periods
         SET payment_status = $4,
             paid_amount_minor = $5,
             paid_on = $6::date,
             note = $7,
             version = version + 1,
             updated_at = now()
         WHERE id = $1 AND contract_id = $2 AND version = $3 AND archived_at IS NULL
         RETURNING ${PERIOD_SELECT}`,
        [
          periodId,
          contractId,
          input.version,
          input.paymentStatus,
          input.paidAmountMinor ?? null,
          input.paidOn ?? null,
          input.note ?? null,
        ],
      );
      if (res.rowCount === 0) {
        const exists = await client.query(
          `SELECT version FROM rent_periods WHERE id = $1 AND contract_id = $2`,
          [periodId, contractId],
        );
        if (exists.rowCount === 0) {
          throw new RentScheduleRuleError('not_found', RENT_SCHEDULE_MESSAGES.notFound);
        }
        throw new RentScheduleRuleError('conflict', RENT_SCHEDULE_MESSAGES.version);
      }
      return toRentPeriodDto(
        mapPeriod(res.rows[0] as Record<string, unknown>),
        todayInTimeZone(),
      );
    });
  }

  upsertIncreaseRule(actor: Actor, contractId: string, input: UpsertIncreaseRuleInput) {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const existing = await client.query(
        `SELECT id FROM increase_rules WHERE contract_id = $1 AND archived_at IS NULL LIMIT 1`,
        [contractId],
      );
      if (existing.rowCount && existing.rowCount > 0) {
        const ruleId = text((existing.rows[0] as Record<string, unknown>).id);
        const res = await client.query(
          `UPDATE increase_rules
           SET rule_type = $2, interval_months = $3, first_effective_date = $4::date,
               source_type = $5, clause_ref = $6, fixed_amount_minor = $7,
               percent_times100 = $8, tiered_steps = $9::jsonb, version = version + 1, updated_at = now()
           WHERE id = $1
           RETURNING id, account_id, contract_id, rule_type, interval_months,
             to_char(first_effective_date, 'YYYY-MM-DD') AS first_effective_date,
             source_type, clause_ref, fixed_amount_minor, percent_times100, tiered_steps,
             version, created_at, updated_at, archived_at`,
          [
            ruleId,
            input.type,
            input.intervalMonths,
            input.firstEffectiveDate,
            input.sourceType,
            input.clauseRef ?? null,
            input.fixedAmountMinor ?? null,
            input.percentTimes100 ?? null,
            input.tieredSteps ? JSON.stringify(input.tieredSteps) : null,
          ],
        );
        return toIncreaseRuleDto(mapRule(res.rows[0] as Record<string, unknown>));
      }

      const res = await client.query(
        `INSERT INTO increase_rules (
          account_id, contract_id, rule_type, interval_months, first_effective_date,
          source_type, clause_ref, fixed_amount_minor, percent_times100, tiered_steps
        ) VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10::jsonb)
        RETURNING id, account_id, contract_id, rule_type, interval_months,
          to_char(first_effective_date, 'YYYY-MM-DD') AS first_effective_date,
          source_type, clause_ref, fixed_amount_minor, percent_times100, tiered_steps,
          version, created_at, updated_at, archived_at`,
        [
          actor.accountId,
          contractId,
          input.type,
          input.intervalMonths,
          input.firstEffectiveDate,
          input.sourceType,
          input.clauseRef ?? null,
          input.fixedAmountMinor ?? null,
          input.percentTimes100 ?? null,
          input.tieredSteps ? JSON.stringify(input.tieredSteps) : null,
        ],
      );
      return toIncreaseRuleDto(mapRule(res.rows[0] as Record<string, unknown>));
    });
  }

  getIncreaseRule(actor: Actor, contractId: string) {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const res = await client.query(
        `SELECT id, account_id, contract_id, rule_type, interval_months,
          to_char(first_effective_date, 'YYYY-MM-DD') AS first_effective_date,
          source_type, clause_ref, fixed_amount_minor, percent_times100, tiered_steps,
          version, created_at, updated_at, archived_at
         FROM increase_rules
         WHERE contract_id = $1 AND archived_at IS NULL
         LIMIT 1`,
        [contractId],
      );
      if (res.rowCount === 0) return null;
      return toIncreaseRuleDto(mapRule(res.rows[0] as Record<string, unknown>));
    });
  }

  listIncreaseHistory(actor: Actor, contractId: string) {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const res = await client.query(
        `SELECT id, account_id, contract_id, increase_rule_id,
          to_char(effective_date, 'YYYY-MM-DD') AS effective_date,
          previous_amount_minor, new_amount_minor, currency, source_type, clause_ref,
          approved_by_user_id, approved_at, note
         FROM rent_increase_history
         WHERE contract_id = $1
         ORDER BY effective_date DESC`,
        [contractId],
      );
      return {
        items: res.rows.map((row) => {
          const r = row as Record<string, unknown>;
          return toRentIncreaseHistoryDto({
            id: text(r.id),
            accountId: text(r.account_id),
            contractId: text(r.contract_id),
            increaseRuleId: r.increase_rule_id === null ? null : text(r.increase_rule_id),
            effectiveDate: text(r.effective_date),
            previousAmountMinor: num(r.previous_amount_minor),
            newAmountMinor: num(r.new_amount_minor),
            currency: text(r.currency) as RentIncreaseHistoryRecord['currency'],
            sourceType: text(r.source_type) as RentIncreaseHistoryRecord['sourceType'],
            clauseRef: r.clause_ref === null ? null : text(r.clause_ref),
            approvedByUserId:
              r.approved_by_user_id === null ? null : text(r.approved_by_user_id),
            approvedAt: new Date(r.approved_at as string | Date).toISOString(),
            note: r.note === null ? null : text(r.note),
          });
        }),
      };
    });
  }

  approveIncreaseForecast(
    actor: Actor,
    contractId: string,
    input: ApproveIncreaseForecastInput,
    approvedAmountMinor: number,
    previousAmountMinor: number,
    currency: string,
    sourceType: string,
    clauseRef: string | null,
    increaseRuleId: string | null,
  ) {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      if (increaseRuleId) {
        const vr = await client.query(`SELECT version FROM increase_rules WHERE id = $1`, [
          increaseRuleId,
        ]);
        if (vr.rowCount === 0) {
          throw new RentScheduleRuleError('not_found', RENT_SCHEDULE_MESSAGES.noRule);
        }
        const currentVersion = num((vr.rows[0] as Record<string, unknown>).version);
        if (currentVersion !== input.version) {
          throw new RentScheduleRuleError('conflict', RENT_SCHEDULE_MESSAGES.version);
        }
      }

      const hres = await client.query(
        `INSERT INTO rent_increase_history (
          account_id, contract_id, increase_rule_id, effective_date,
          previous_amount_minor, new_amount_minor, currency, source_type, clause_ref,
          approved_by_user_id, note
        ) VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9,$10,$11)
        RETURNING id, account_id, contract_id, increase_rule_id,
          to_char(effective_date, 'YYYY-MM-DD') AS effective_date,
          previous_amount_minor, new_amount_minor, currency, source_type, clause_ref,
          approved_by_user_id, approved_at, note`,
        [
          actor.accountId,
          contractId,
          increaseRuleId,
          input.effectiveDate,
          previousAmountMinor,
          approvedAmountMinor,
          currency,
          sourceType,
          clauseRef,
          actor.userId,
          input.note ?? null,
        ],
      );

      const ures = await client.query(
        `UPDATE rent_periods
         SET amount_minor = $3, version = version + 1, updated_at = now()
         WHERE contract_id = $1 AND due_date >= $2::date
           AND payment_status IN ('pending', 'partial')
           AND archived_at IS NULL`,
        [contractId, input.effectiveDate, approvedAmountMinor],
      );

      const r = hres.rows[0] as Record<string, unknown>;
      return {
        history: toRentIncreaseHistoryDto({
          id: text(r.id),
          accountId: text(r.account_id),
          contractId: text(r.contract_id),
          increaseRuleId: r.increase_rule_id === null ? null : text(r.increase_rule_id),
          effectiveDate: text(r.effective_date),
          previousAmountMinor: num(r.previous_amount_minor),
          newAmountMinor: num(r.new_amount_minor),
          currency: text(r.currency) as RentIncreaseHistoryRecord['currency'],
          sourceType: text(r.source_type) as RentIncreaseHistoryRecord['sourceType'],
          clauseRef: r.clause_ref === null ? null : text(r.clause_ref),
          approvedByUserId:
            r.approved_by_user_id === null ? null : text(r.approved_by_user_id),
          approvedAt: new Date(r.approved_at as string | Date).toISOString(),
          note: r.note === null ? null : text(r.note),
        }),
        updatedPeriods: ures.rowCount ?? 0,
      };
    });
  }

  getReminderPreferences(actor: Actor) {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const res = await client.query(`SELECT * FROM reminder_preferences WHERE account_id = $1`, [
        actor.accountId,
      ]);
      if (res.rowCount === 0) {
        await client.query(
          `INSERT INTO reminder_preferences (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
          [actor.accountId],
        );
        const seeded = await client.query(`SELECT * FROM reminder_preferences WHERE account_id = $1`, [
          actor.accountId,
        ]);
        return toReminderPreferencesDto(this.mapPrefs(seeded.rows[0] as Record<string, unknown>));
      }
      return toReminderPreferencesDto(this.mapPrefs(res.rows[0] as Record<string, unknown>));
    });
  }

  private mapPrefs(row: Record<string, unknown>): ReminderPreferencesRecord {
    return {
      accountId: text(row.account_id),
      leadDays: (row.lead_days as number[]) ?? [30, 7, 1],
      quietHoursStart: num(row.quiet_hours_start),
      quietHoursEnd: num(row.quiet_hours_end),
      notifyHourLocal: num(row.notify_hour_local),
      digestMode: text(row.digest_mode) as ReminderPreferencesRecord['digestMode'],
      timeZone: text(row.time_zone),
      updatedAt: new Date(row.updated_at as string | Date).toISOString(),
    };
  }

  updateReminderPreferences(actor: Actor, input: ReminderPreferencesInput) {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const res = await client.query(
        `INSERT INTO reminder_preferences (
          account_id, lead_days, quiet_hours_start, quiet_hours_end,
          notify_hour_local, digest_mode, time_zone, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7, now())
        ON CONFLICT (account_id) DO UPDATE SET
          lead_days = EXCLUDED.lead_days,
          quiet_hours_start = EXCLUDED.quiet_hours_start,
          quiet_hours_end = EXCLUDED.quiet_hours_end,
          notify_hour_local = EXCLUDED.notify_hour_local,
          digest_mode = EXCLUDED.digest_mode,
          time_zone = EXCLUDED.time_zone,
          updated_at = now()
        RETURNING *`,
        [
          actor.accountId,
          input.leadDays,
          input.quietHoursStart,
          input.quietHoursEnd,
          input.notifyHourLocal,
          input.digestMode,
          input.timeZone,
        ],
      );
      return toReminderPreferencesDto(this.mapPrefs(res.rows[0] as Record<string, unknown>));
    });
  }

  dispatchPlannedReminders(actor: Actor, planned: PlannedReminder[]) {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      let created = 0;
      for (const item of planned) {
        const res = await client.query(
          `INSERT INTO in_app_notifications (
            account_id, kind, title, body, contract_id, rent_period_id, event_date, idempotency_key
          ) VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8)
          ON CONFLICT (account_id, idempotency_key) DO NOTHING
          RETURNING id`,
          [
            actor.accountId,
            item.kind,
            item.title,
            item.body,
            item.contractId,
            item.rentPeriodId,
            item.eventDate,
            item.idempotencyKey,
          ],
        );
        if (res.rowCount && res.rowCount > 0) created += 1;
      }
      return { created };
    });
  }

  listNotifications(actor: Actor, query: ListInAppNotificationsQuery) {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const clauses = ['1=1'];
      if (query.unreadOnly) clauses.push('read_at IS NULL AND completed_at IS NULL');
      const res = await client.query(
        `SELECT id, account_id, kind, title, body, contract_id, rent_period_id,
          to_char(event_date, 'YYYY-MM-DD') AS event_date, idempotency_key,
          read_at, completed_at, snoozed_until, created_at
         FROM in_app_notifications
         WHERE ${clauses.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT $1`,
        [query.limit],
      );
      return {
        items: res.rows.map((row) => this.mapNotification(row as Record<string, unknown>)),
      };
    });
  }

  private mapNotification(row: Record<string, unknown>): ReturnType<typeof toInAppNotificationDto> {
    const record: InAppNotificationRecord = {
      id: text(row.id),
      accountId: text(row.account_id),
      kind: text(row.kind) as InAppNotificationRecord['kind'],
      title: text(row.title),
      body: text(row.body),
      contractId: row.contract_id === null ? null : text(row.contract_id),
      rentPeriodId: row.rent_period_id === null ? null : text(row.rent_period_id),
      eventDate: row.event_date === null ? null : text(row.event_date),
      idempotencyKey: text(row.idempotency_key),
      readAt: row.read_at ? new Date(row.read_at as string | Date).toISOString() : null,
      completedAt: row.completed_at
        ? new Date(row.completed_at as string | Date).toISOString()
        : null,
      snoozedUntil: row.snoozed_until
        ? new Date(row.snoozed_until as string | Date).toISOString()
        : null,
      createdAt: new Date(row.created_at as string | Date).toISOString(),
    };
    return toInAppNotificationDto(record);
  }

  markNotificationRead(actor: Actor, notificationId: string) {
    return this.patchNotification(actor, notificationId, { read: true });
  }

  snoozeNotification(actor: Actor, notificationId: string, snoozeUntil: string) {
    return this.patchNotification(actor, notificationId, { snoozeUntil });
  }

  completeNotification(actor: Actor, notificationId: string) {
    return this.patchNotification(actor, notificationId, { complete: true });
  }

  private patchNotification(
    actor: Actor,
    notificationId: string,
    patch: { read?: boolean; snoozeUntil?: string; complete?: boolean },
  ) {
    return withAccountContext(this.pool, actor.accountId, async (client) => {
      const sets: string[] = [];
      const params: unknown[] = [notificationId];
      if (patch.read) {
        sets.push(`read_at = COALESCE(read_at, now())`);
      }
      if (patch.snoozeUntil) {
        params.push(patch.snoozeUntil);
        sets.push(`snoozed_until = $${params.length}::timestamptz`);
        sets.push(`read_at = COALESCE(read_at, now())`);
      }
      if (patch.complete) {
        sets.push(`completed_at = now()`);
        sets.push(`read_at = COALESCE(read_at, now())`);
      }
      const res = await client.query(
        `UPDATE in_app_notifications SET ${sets.join(', ')}
         WHERE id = $1
         RETURNING id, account_id, kind, title, body, contract_id, rent_period_id,
          to_char(event_date, 'YYYY-MM-DD') AS event_date, idempotency_key,
          read_at, completed_at, snoozed_until, created_at`,
        params,
      );
      if (res.rowCount === 0) {
        throw new RentScheduleRuleError('not_found', RENT_SCHEDULE_MESSAGES.notFound);
      }
      return this.mapNotification(res.rows[0] as Record<string, unknown>);
    });
  }
}