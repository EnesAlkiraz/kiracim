/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access -- node-pg satır tipi any; alanlar eşleyicilerde daraltılır. */
import type { Pool, PoolClient } from 'pg';
import { LEASE_EXTRACTION_MONTHLY_QUOTA } from '@kiracim/shared';
import type {
  AcceptLeaseTermSuggestionsInput,
  CompleteLeaseContractInput,
  CreateLeaseAttachmentInput,
  CreateLeaseContractInput,
  CurrencyCode,
  DepositRefundStatus,
  EarlyTerminateLeaseContractInput,
  LeaseAttachmentKind,
  LeaseLifecycleStatus,
  ListLeaseContractsQuery,
  RenewLeaseContractInput,
  RequestLeaseTermSuggestionsInput,
  UpdateLeaseContractInput,
} from '@kiracim/shared';
import { withAccountContext } from '../../db/pool.js';
import {
  LEASE_MESSAGES,
  LeaseRuleError,
  type LeaseContractRepository,
} from './lease-contract.repository.js';
import {
  applyAcceptedSuggestions,
  assertOpenAndVerified,
  parseFieldSources,
  planComplete,
  planEarlyTermination,
  planRenewal,
  planUpdate,
  sourcesForCreate,
} from './lease-contract.terms.js';
import {
  executeTermExtraction,
  noopLeaseTermExtractor,
  readStoredSuggestions,
  type ExtractionCacheRow,
} from './lease-term-extraction.js';
import {
  toLeaseAttachmentDto,
  toLeaseContractDto,
  type Actor,
  type LeaseAttachmentDto,
  type LeaseAttachmentRecord,
  type LeaseContractDto,
  type LeaseContractRecord,
  type LeaseTermSuggestionBatchDto,
} from './lease-contract.types.js';

const CONTRACT_RETURNING = `
  id, unit_id, tenancy_id,
  to_char(start_date, 'YYYY-MM-DD') AS start_date,
  to_char(end_date, 'YYYY-MM-DD') AS end_date,
  monthly_rent_minor, currency, payment_day, deposit_minor, deposit_refund_status,
  notice_period_days, rent_increase_summary, special_terms, field_sources, lifecycle_status,
  predecessor_contract_id, successor_contract_id,
  to_char(completed_on, 'YYYY-MM-DD') AS completed_on,
  to_char(terminated_on, 'YYYY-MM-DD') AS terminated_on,
  termination_reason, version,
  created_at, updated_at, archived_at
`;

const ATTACHMENT_RETURNING = `
  id, contract_id, kind, title, file_name, mime_type, file_size_bytes, notes,
  version, created_at, updated_at, archived_at
`;

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  throw new LeaseRuleError('validation', 'Metin alanı okunamadı.');
}

function textOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return text(value);
}

function num(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  throw new LeaseRuleError('validation', 'Sayı alanı okunamadı.');
}

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  throw new LeaseRuleError('validation', 'Tarih alanı okunamadı.');
}

function isoOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return iso(value);
}

function pgCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  return '';
}

function pgMessage(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return '';
}

function mapExtractionCache(row: Record<string, unknown>): ExtractionCacheRow {
  const pages = row.page_numbers;
  return {
    id: text(row.id),
    fileSha256: text(row.file_sha256),
    pageNumbers: Array.isArray(pages) ? pages.map((page) => num(page)) : [],
    items: readStoredSuggestions(row.suggestions),
  };
}

function mapContract(row: Record<string, unknown>, accountId: string): LeaseContractRecord {
  return {
    id: text(row.id),
    accountId,
    unitId: text(row.unit_id),
    tenancyId: text(row.tenancy_id),
    startDate: text(row.start_date),
    endDate: textOrNull(row.end_date),
    monthlyRentMinor: num(row.monthly_rent_minor),
    currency: text(row.currency) as CurrencyCode,
    paymentDay: num(row.payment_day),
    depositMinor: num(row.deposit_minor),
    depositRefundStatus: text(row.deposit_refund_status) as DepositRefundStatus,
    noticePeriodDays: num(row.notice_period_days),
    rentIncreaseSummary: textOrNull(row.rent_increase_summary),
    specialTerms: textOrNull(row.special_terms),
    fieldSources: parseFieldSources(row.field_sources),
    lifecycleStatus: text(row.lifecycle_status) as LeaseLifecycleStatus,
    predecessorContractId: textOrNull(row.predecessor_contract_id),
    successorContractId: textOrNull(row.successor_contract_id),
    completedOn: textOrNull(row.completed_on),
    terminatedOn: textOrNull(row.terminated_on),
    terminationReason: textOrNull(row.termination_reason),
    version: num(row.version),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    archivedAt: isoOrNull(row.archived_at),
  };
}

function mapAttachment(row: Record<string, unknown>, accountId: string): LeaseAttachmentRecord {
  return {
    id: text(row.id),
    accountId,
    contractId: text(row.contract_id),
    kind: text(row.kind) as LeaseAttachmentKind,
    title: text(row.title),
    fileName: text(row.file_name),
    mimeType: text(row.mime_type),
    fileSizeBytes: num(row.file_size_bytes),
    notes: textOrNull(row.notes),
    version: num(row.version),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    archivedAt: isoOrNull(row.archived_at),
  };
}

export class PgLeaseContractRepository implements LeaseContractRepository {
  constructor(private readonly pool: Pool) {}

  async create(actor: Actor, input: CreateLeaseContractInput): Promise<LeaseContractDto> {
    return this.inAccount(actor.accountId, async (client) => {
      await this.assertParties(client, actor.accountId, input.unitId, input.tenancyId);
      try {
        const inserted = await client.query(
          `INSERT INTO lease_contracts (
             account_id, unit_id, tenancy_id, start_date, end_date, monthly_rent_minor, currency,
             payment_day, deposit_minor, deposit_refund_status, notice_period_days,
             rent_increase_summary, special_terms, field_sources
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)
           RETURNING ${CONTRACT_RETURNING}`,
          [
            actor.accountId,
            input.unitId,
            input.tenancyId,
            input.startDate,
            input.endDate ?? null,
            input.monthlyRentMinor,
            input.currency,
            input.paymentDay,
            input.depositMinor,
            input.depositRefundStatus,
            input.noticePeriodDays,
            input.rentIncreaseSummary ?? null,
            input.specialTerms ?? null,
            JSON.stringify(sourcesForCreate(input.fieldSources)),
          ],
        );
        const row = inserted.rows[0] as Record<string, unknown> | undefined;
        if (!row) throw new LeaseRuleError('validation', LEASE_MESSAGES.notFound);
        return toLeaseContractDto(mapContract(row, actor.accountId));
      } catch (err) {
        this.rethrowWrite(err);
      }
    });
  }

  async update(
    actor: Actor,
    contractId: string,
    input: UpdateLeaseContractInput,
  ): Promise<LeaseContractDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockContract(client, actor.accountId, contractId);
      if (current.archivedAt) throw new LeaseRuleError('conflict', LEASE_MESSAGES.archived);
      if (current.lifecycleStatus !== 'active') {
        throw new LeaseRuleError('conflict', LEASE_MESSAGES.inactiveLifecycle);
      }
      if (current.version !== input.version) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
      const next = planUpdate(current, input);
      const updated = await client.query(
        `UPDATE lease_contracts
         SET start_date = $3, end_date = $4, monthly_rent_minor = $5, currency = $6, payment_day = $7,
             deposit_minor = $8, deposit_refund_status = $9, notice_period_days = $10,
             rent_increase_summary = $11, special_terms = $12, field_sources = $13::jsonb,
             version = version + 1, updated_at = now()
         WHERE id = $1 AND account_id = $2 AND version = $14
           AND lifecycle_status = 'active' AND archived_at IS NULL
         RETURNING ${CONTRACT_RETURNING}`,
        [
          contractId,
          actor.accountId,
          next.startDate,
          next.endDate,
          next.monthlyRentMinor,
          next.currency,
          next.paymentDay,
          next.depositMinor,
          next.depositRefundStatus,
          next.noticePeriodDays,
          next.rentIncreaseSummary,
          next.specialTerms,
          JSON.stringify(next.fieldSources),
          current.version,
        ],
      );
      const row = updated.rows[0] as Record<string, unknown> | undefined;
      if (!row) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
      return toLeaseContractDto(mapContract(row, actor.accountId));
    });
  }

  async archive(actor: Actor, contractId: string, version: number): Promise<LeaseContractDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockContract(client, actor.accountId, contractId);
      if (current.archivedAt) throw new LeaseRuleError('conflict', LEASE_MESSAGES.archived);
      if (current.version !== version) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
      const updated = await client.query(
        `UPDATE lease_contracts
         SET archived_at = now(), updated_at = now(), version = version + 1
         WHERE id = $1 AND account_id = $2 AND version = $3 AND archived_at IS NULL
         RETURNING ${CONTRACT_RETURNING}`,
        [contractId, actor.accountId, version],
      );
      const row = updated.rows[0] as Record<string, unknown> | undefined;
      if (!row) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
      return toLeaseContractDto(mapContract(row, actor.accountId));
    });
  }

  async complete(
    actor: Actor,
    contractId: string,
    input: CompleteLeaseContractInput,
  ): Promise<LeaseContractDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockContract(client, actor.accountId, contractId);
      if (current.version !== input.version) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
      assertOpenAndVerified(current);
      const close = planComplete(current, input);
      return this.applyClose(client, actor.accountId, contractId, current.version, 'completed', close);
    });
  }

  async renew(actor: Actor, contractId: string, input: RenewLeaseContractInput): Promise<LeaseContractDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockContract(client, actor.accountId, contractId);
      if (current.version !== input.version) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
      assertOpenAndVerified(current);
      const plan = planRenewal(current, input);
      const closed = await client.query(
        `UPDATE lease_contracts
         SET end_date = $3, field_sources = $4::jsonb, lifecycle_status = 'renewed',
             version = version + 1, updated_at = now()
         WHERE id = $1 AND account_id = $2 AND version = $5
           AND lifecycle_status = 'active' AND archived_at IS NULL
         RETURNING id`,
        [
          contractId,
          actor.accountId,
          plan.previous.endDate,
          JSON.stringify(plan.previous.fieldSources),
          current.version,
        ],
      );
      if (!closed.rows[0]) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
      try {
        const inserted = await client.query(
          `INSERT INTO lease_contracts (
             account_id, unit_id, tenancy_id, start_date, end_date, monthly_rent_minor, currency,
             payment_day, deposit_minor, deposit_refund_status, notice_period_days,
             rent_increase_summary, special_terms, field_sources, predecessor_contract_id
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15)
           RETURNING ${CONTRACT_RETURNING}`,
          [
            actor.accountId,
            current.unitId,
            current.tenancyId,
            plan.created.startDate,
            plan.created.endDate,
            plan.created.monthlyRentMinor,
            plan.created.currency,
            plan.created.paymentDay,
            plan.created.depositMinor,
            plan.created.depositRefundStatus,
            plan.created.noticePeriodDays,
            plan.created.rentIncreaseSummary,
            plan.created.specialTerms,
            JSON.stringify(plan.created.fieldSources),
            contractId,
          ],
        );
        const row = inserted.rows[0] as Record<string, unknown> | undefined;
        if (!row) throw new LeaseRuleError('validation', LEASE_MESSAGES.notFound);
        const created = mapContract(row, actor.accountId);
        await client.query(
          `UPDATE lease_contracts
           SET successor_contract_id = $3, updated_at = now()
           WHERE id = $1 AND account_id = $2`,
          [contractId, actor.accountId, created.id],
        );
        return toLeaseContractDto(created);
      } catch (err) {
        this.rethrowWrite(err);
      }
    });
  }

  async earlyTerminate(
    actor: Actor,
    contractId: string,
    input: EarlyTerminateLeaseContractInput,
  ): Promise<LeaseContractDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockContract(client, actor.accountId, contractId);
      if (current.version !== input.version) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
      assertOpenAndVerified(current);
      const close = planEarlyTermination(current, input);
      return this.applyClose(client, actor.accountId, contractId, current.version, 'early_terminated', close);
    });
  }

  suggestTerms(
    actor: Actor,
    contractId: string,
    input: RequestLeaseTermSuggestionsInput,
  ): Promise<LeaseTermSuggestionBatchDto> {
    return this.inAccount(actor.accountId, (client) =>
      executeTermExtraction(actor, contractId, input, {
        assertContract: async () => {
          const current = await this.lockContract(client, actor.accountId, contractId);
          assertOpenAndVerified(current);
        },
        recordConsent: async (current, policyVersion) => {
          await client.query(
            `INSERT INTO lease_extraction_consents (account_id, granted_by_user_id, policy_version)
             VALUES ($1, $2, $3)
             ON CONFLICT (account_id) DO NOTHING`,
            [current.accountId, current.userId, policyVersion],
          );
        },
        findReadyFile: async (current, fileId) => {
          const found = await client.query(
            `SELECT original_sha256, status FROM contract_files WHERE id = $1 AND account_id = $2`,
            [fileId, current.accountId],
          );
          const row = found.rows[0] as { original_sha256: string | null; status: string } | undefined;
          if (!row) return null;
          if (row.status !== 'ready' || !row.original_sha256) {
            throw new LeaseRuleError('validation', LEASE_MESSAGES.fileNotReady);
          }
          return { sha256: row.original_sha256 };
        },
        readCache: async (current, fileSha256) => this.readExtractionCache(client, current.accountId, fileSha256),
        consumeQuota: async (current) => {
          const spent = await client.query(
            `INSERT INTO lease_extraction_usage (account_id, period_month, used_count)
             VALUES ($1, (date_trunc('month', now() AT TIME ZONE 'Europe/Istanbul'))::date, 1)
             ON CONFLICT (account_id, period_month)
             DO UPDATE SET used_count = lease_extraction_usage.used_count + 1
             WHERE lease_extraction_usage.used_count < $2
             RETURNING used_count`,
            [current.accountId, LEASE_EXTRACTION_MONTHLY_QUOTA],
          );
          return Boolean(spent.rows[0]);
        },
        writeCache: async (current, fileSha256, pageNumbers, items) => {
          const inserted = await client.query(
            `INSERT INTO lease_term_extraction_cache (account_id, file_sha256, page_numbers, suggestions)
             VALUES ($1, $2, $3, $4::jsonb)
             ON CONFLICT (account_id, file_sha256) DO NOTHING
             RETURNING id, file_sha256, page_numbers, suggestions`,
            [current.accountId, fileSha256, pageNumbers, JSON.stringify(items)],
          );
          const row = inserted.rows[0] as Record<string, unknown> | undefined;
          if (row) return mapExtractionCache(row);
          const existing = await this.readExtractionCache(client, current.accountId, fileSha256);
          if (!existing) throw new LeaseRuleError('conflict', LEASE_MESSAGES.duplicate);
          return existing;
        },
        saveSuggestion: async (current, id, fileId, cache) => {
          const inserted = await client.query(
            `INSERT INTO lease_term_suggestions (account_id, contract_id, cache_id, file_id)
             VALUES ($1, $2, $3, $4)
             RETURNING id`,
            [current.accountId, id, cache.id, fileId],
          );
          const row = inserted.rows[0] as { id: string } | undefined;
          if (!row) throw new LeaseRuleError('validation', LEASE_MESSAGES.notFound);
          return { id: row.id };
        },
        extract: (request) => noopLeaseTermExtractor.extract(request),
      }),
    );
  }

  async acceptTermSuggestions(
    actor: Actor,
    contractId: string,
    suggestionId: string,
    input: AcceptLeaseTermSuggestionsInput,
  ): Promise<LeaseContractDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const found = await client.query(
        `SELECT c.suggestions
         FROM lease_term_suggestions s
         JOIN lease_term_extraction_cache c
           ON c.id = s.cache_id AND c.account_id = s.account_id
         WHERE s.id = $1 AND s.contract_id = $2 AND s.account_id = $3`,
        [suggestionId, contractId, actor.accountId],
      );
      const suggestion = found.rows[0] as { suggestions: unknown } | undefined;
      if (!suggestion) throw new LeaseRuleError('not_found', LEASE_MESSAGES.notFound);
      const current = await this.lockContract(client, actor.accountId, contractId);
      if (current.archivedAt) throw new LeaseRuleError('conflict', LEASE_MESSAGES.archived);
      if (current.lifecycleStatus !== 'active') {
        throw new LeaseRuleError('conflict', LEASE_MESSAGES.inactiveLifecycle);
      }
      if (current.version !== input.version) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
      const next = applyAcceptedSuggestions(current, readStoredSuggestions(suggestion.suggestions), input);
      const updated = await client.query(
        `UPDATE lease_contracts
         SET start_date = $3, end_date = $4, monthly_rent_minor = $5, currency = $6, payment_day = $7,
             deposit_minor = $8, deposit_refund_status = $9, notice_period_days = $10,
             rent_increase_summary = $11, special_terms = $12, field_sources = $13::jsonb,
             version = version + 1, updated_at = now()
         WHERE id = $1 AND account_id = $2 AND version = $14
           AND lifecycle_status = 'active' AND archived_at IS NULL
         RETURNING ${CONTRACT_RETURNING}`,
        [
          contractId,
          actor.accountId,
          next.startDate,
          next.endDate,
          next.monthlyRentMinor,
          next.currency,
          next.paymentDay,
          next.depositMinor,
          next.depositRefundStatus,
          next.noticePeriodDays,
          next.rentIncreaseSummary,
          next.specialTerms,
          JSON.stringify(next.fieldSources),
          current.version,
        ],
      );
      const row = updated.rows[0] as Record<string, unknown> | undefined;
      if (!row) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
      return toLeaseContractDto(mapContract(row, actor.accountId));
    });
  }

  async get(actor: Actor, contractId: string): Promise<LeaseContractDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const found = await client.query(
        `SELECT ${CONTRACT_RETURNING} FROM lease_contracts WHERE id = $1 AND account_id = $2`,
        [contractId, actor.accountId],
      );
      const row = found.rows[0] as Record<string, unknown> | undefined;
      if (!row) throw new LeaseRuleError('not_found', LEASE_MESSAGES.notFound);
      return toLeaseContractDto(mapContract(row, actor.accountId));
    });
  }

  async list(
    actor: Actor,
    query: ListLeaseContractsQuery,
  ): Promise<{ items: LeaseContractDto[] }> {
    return this.inAccount(actor.accountId, async (client) => {
      const found = await client.query(
        `SELECT ${CONTRACT_RETURNING}
         FROM lease_contracts
         WHERE account_id = $1
           AND ($2::boolean OR archived_at IS NULL)
           AND ($3::uuid IS NULL OR unit_id = $3)
           AND ($4::uuid IS NULL OR tenancy_id = $4)
         ORDER BY created_at DESC, id DESC
         LIMIT $5`,
        [
          actor.accountId,
          query.includeArchived ?? false,
          query.unitId ?? null,
          query.tenancyId ?? null,
          query.limit,
        ],
      );
      return {
        items: (found.rows as Record<string, unknown>[]).map((row) =>
          toLeaseContractDto(mapContract(row, actor.accountId)),
        ),
      };
    });
  }

  async addAttachment(
    actor: Actor,
    contractId: string,
    input: CreateLeaseAttachmentInput,
  ): Promise<LeaseAttachmentDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockContract(client, actor.accountId, contractId);
      if (current.archivedAt) throw new LeaseRuleError('conflict', LEASE_MESSAGES.archived);
      const inserted = await client.query(
        `INSERT INTO lease_contract_attachments (
           account_id, contract_id, kind, title, file_name, mime_type, file_size_bytes, notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING ${ATTACHMENT_RETURNING}`,
        [
          actor.accountId,
          contractId,
          input.kind,
          input.title,
          input.fileName,
          input.mimeType,
          input.fileSizeBytes,
          input.notes ?? null,
        ],
      );
      const row = inserted.rows[0] as Record<string, unknown> | undefined;
      if (!row) throw new LeaseRuleError('validation', LEASE_MESSAGES.notFound);
      return toLeaseAttachmentDto(mapAttachment(row, actor.accountId));
    });
  }

  async listAttachments(actor: Actor, contractId: string): Promise<{ items: LeaseAttachmentDto[] }> {
    return this.inAccount(actor.accountId, async (client) => {
      const contract = await client.query(
        `SELECT id FROM lease_contracts WHERE id = $1 AND account_id = $2`,
        [contractId, actor.accountId],
      );
      if (!contract.rows[0]) throw new LeaseRuleError('not_found', LEASE_MESSAGES.notFound);
      const found = await client.query(
        `SELECT ${ATTACHMENT_RETURNING}
         FROM lease_contract_attachments
         WHERE account_id = $1 AND contract_id = $2 AND archived_at IS NULL
         ORDER BY created_at DESC, id DESC`,
        [actor.accountId, contractId],
      );
      return {
        items: (found.rows as Record<string, unknown>[]).map((row) =>
          toLeaseAttachmentDto(mapAttachment(row, actor.accountId)),
        ),
      };
    });
  }

  async archiveAttachment(
    actor: Actor,
    contractId: string,
    attachmentId: string,
    version: number,
  ): Promise<LeaseAttachmentDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const found = await client.query(
        `SELECT ${ATTACHMENT_RETURNING}
         FROM lease_contract_attachments
         WHERE id = $1 AND contract_id = $2 AND account_id = $3
         FOR UPDATE`,
        [attachmentId, contractId, actor.accountId],
      );
      const currentRow = found.rows[0] as Record<string, unknown> | undefined;
      if (!currentRow) throw new LeaseRuleError('not_found', LEASE_MESSAGES.notFound);
      const current = mapAttachment(currentRow, actor.accountId);
      if (current.archivedAt) throw new LeaseRuleError('conflict', LEASE_MESSAGES.archived);
      if (current.version !== version) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
      const updated = await client.query(
        `UPDATE lease_contract_attachments
         SET archived_at = now(), updated_at = now(), version = version + 1
         WHERE id = $1 AND account_id = $2 AND version = $3 AND archived_at IS NULL
         RETURNING ${ATTACHMENT_RETURNING}`,
        [attachmentId, actor.accountId, version],
      );
      const row = updated.rows[0] as Record<string, unknown> | undefined;
      if (!row) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
      return toLeaseAttachmentDto(mapAttachment(row, actor.accountId));
    });
  }

  private async applyClose(
    client: PoolClient,
    accountId: string,
    contractId: string,
    version: number,
    status: 'completed' | 'early_terminated',
    close: {
      endDate: string | null;
      fieldSources: LeaseContractRecord['fieldSources'];
      completedOn: string | null;
      terminatedOn: string | null;
      terminationReason: string | null;
    },
  ): Promise<LeaseContractDto> {
    const updated = await client.query(
      `UPDATE lease_contracts
       SET end_date = $3, field_sources = $4::jsonb, lifecycle_status = $5,
           completed_on = $6, terminated_on = $7, termination_reason = $8,
           version = version + 1, updated_at = now()
       WHERE id = $1 AND account_id = $2 AND version = $9
         AND lifecycle_status = 'active' AND archived_at IS NULL
       RETURNING ${CONTRACT_RETURNING}`,
      [
        contractId,
        accountId,
        close.endDate,
        JSON.stringify(close.fieldSources),
        status,
        close.completedOn,
        close.terminatedOn,
        close.terminationReason,
        version,
      ],
    );
    const row = updated.rows[0] as Record<string, unknown> | undefined;
    if (!row) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
    return toLeaseContractDto(mapContract(row, accountId));
  }

  private async readExtractionCache(
    client: PoolClient,
    accountId: string,
    fileSha256: string,
  ): Promise<ExtractionCacheRow | null> {
    const found = await client.query(
      `SELECT id, file_sha256, page_numbers, suggestions
       FROM lease_term_extraction_cache
       WHERE account_id = $1 AND file_sha256 = $2`,
      [accountId, fileSha256],
    );
    const row = found.rows[0] as Record<string, unknown> | undefined;
    return row ? mapExtractionCache(row) : null;
  }

  private async assertParties(
    client: PoolClient,
    accountId: string,
    unitId: string,
    tenancyId: string,
  ): Promise<void> {
    const found = await client.query(
      `SELECT t.unit_id, t.archived_at AS tenancy_archived, u.archived_at AS unit_archived
       FROM tenancies t
       JOIN units u ON u.id = $3 AND u.account_id = t.account_id
       WHERE t.id = $1 AND t.account_id = $2`,
      [tenancyId, accountId, unitId],
    );
    const row = found.rows[0] as
      | { unit_id: string; tenancy_archived: Date | null; unit_archived: Date | null }
      | undefined;
    if (!row) throw new LeaseRuleError('not_found', LEASE_MESSAGES.notFound);
    if (row.unit_id !== unitId) throw new LeaseRuleError('validation', LEASE_MESSAGES.unitMismatch);
    if (row.tenancy_archived || row.unit_archived) {
      throw new LeaseRuleError('conflict', LEASE_MESSAGES.inactiveParty);
    }
  }

  private async lockContract(
    client: PoolClient,
    accountId: string,
    contractId: string,
  ): Promise<LeaseContractRecord> {
    const found = await client.query(
      `SELECT ${CONTRACT_RETURNING} FROM lease_contracts WHERE id = $1 AND account_id = $2 FOR UPDATE`,
      [contractId, accountId],
    );
    const row = found.rows[0] as Record<string, unknown> | undefined;
    if (!row) throw new LeaseRuleError('not_found', LEASE_MESSAGES.notFound);
    return mapContract(row, accountId);
  }

  private rethrowWrite(err: unknown): never {
    const code = pgCode(err);
    const message = pgMessage(err);
    if (code === '23505') throw new LeaseRuleError('conflict', LEASE_MESSAGES.duplicate);
    if (code === '23503') throw new LeaseRuleError('not_found', LEASE_MESSAGES.notFound);
    if (message.includes('lease contract unit must match tenancy')) {
      throw new LeaseRuleError('validation', LEASE_MESSAGES.unitMismatch);
    }
    if (code === '23514') throw new LeaseRuleError('validation', LEASE_MESSAGES.dateOrder);
    throw err;
  }

  private inAccount<T>(accountId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
    return withAccountContext(this.pool, accountId, fn);
  }
}
