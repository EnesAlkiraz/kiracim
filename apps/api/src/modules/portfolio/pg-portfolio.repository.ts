/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access -- node-pg satır tipi any; alanlar eşleyicilerde daraltılır. */
import { normalizeTurkishSearch } from '@kiracim/shared';
import type { Pool, PoolClient } from 'pg';
import type {
  CreatePropertyDocumentInput,
  CreatePropertyInput,
  CreateTenancyInput,
  CreateTenantInput,
  CreateUnitInput,
  EndTenancyInput,
  ListPropertiesQuery,
  ListTenanciesQuery,
  ListTenantsQuery,
  ListUnitsQuery,
  TenancyParticipantInput,
  UpdatePropertyInput,
  UpdateTenancyInput,
  UpdateTenantInput,
  UpdateUnitInput,
} from '@kiracim/shared';
import { withAccountContext } from '../../db/pool.js';
import type { AuditEventType } from '../audit/audit.types.js';
import type { ImportDraft } from './csv-import.js';
import { decodeListCursor, encodeListCursor } from './list-page.js';
import { PORTFOLIO_MESSAGES } from './portfolio.messages.js';
import type { PortfolioRepository } from './portfolio.repository.js';
import {
  escapeLike,
  propertyListQuery,
  tenantListQuery,
  unitListQuery,
} from './portfolio.list-sql.js';
import {
  assertArchiveAllowed,
  assertAreas,
  assertNoActiveOverlap,
  assertVersion,
  assertWritable,
  PortfolioRuleError,
  propertySearchText,
} from './portfolio.rules.js';
import type {
  Actor,
  DocumentDto,
  DocumentRecord,
  ImportCommitDto,
  Page,
  ParticipantRecord,
  PropertyDto,
  PropertyRecord,
  TenancyDto,
  TenancyRecord,
  TenantDto,
  TenantRecord,
  UnitDto,
  UnitRecord,
} from './portfolio.types.js';
import {
  toDocumentDto,
  toPropertyDto,
  toTenancyDto,
  toTenantDto,
  toUnitDto,
} from './portfolio.types.js';

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  throw new PortfolioRuleError('validation', 'Tarih alanı okunamadı.');
}

function isoOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return iso(value);
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  throw new PortfolioRuleError('validation', 'Metin alanı okunamadı.');
}

function textOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return text(value);
}

function num(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  throw new PortfolioRuleError('validation', 'Sayı alanı okunamadı.');
}

function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return num(value);
}

function pgCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = err.code;
    return typeof code === 'string' ? code : '';
  }
  return '';
}

function mapProperty(row: Record<string, unknown>): PropertyRecord {
  return {
    id: text(row.id),
    accountId: '',
    importBatchId: textOrNull(row.import_batch_id),
    name: text(row.name),
    addressLine: text(row.address_line),
    city: text(row.city),
    district: text(row.district),
    propertyType: text(row.property_type) as PropertyRecord['propertyType'],
    builtYear: numOrNull(row.built_year),
    grossAreaSqm: numOrNull(row.gross_area_sqm),
    netAreaSqm: numOrNull(row.net_area_sqm),
    description: textOrNull(row.description),
    searchNormalized: text(row.search_normalized),
    sortName: text(row.sort_name),
    sortCity: text(row.sort_city),
    version: num(row.version),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    archivedAt: isoOrNull(row.archived_at),
  };
}

export class PgPortfolioRepository implements PortfolioRepository {
  constructor(private readonly pool: Pool) {}

  async createProperty(
    actor: Actor,
    input: CreatePropertyInput,
    importBatchId?: string,
  ): Promise<PropertyDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const row = await this.insertProperty(client, actor, input, importBatchId ?? null);
      return toPropertyDto(row);
    });
  }

  async updateProperty(
    actor: Actor,
    propertyId: string,
    input: UpdatePropertyInput,
  ): Promise<PropertyDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockProperty(client, propertyId);
      assertWritable(current.archivedAt);
      assertVersion(current.version, input.version);
      const next: PropertyRecord = {
        ...current,
        name: input.name ?? current.name,
        addressLine: input.addressLine ?? current.addressLine,
        city: input.city ?? current.city,
        district: input.district ?? current.district,
        propertyType: input.propertyType ?? current.propertyType,
        builtYear: input.builtYear === undefined ? current.builtYear : input.builtYear,
        grossAreaSqm: input.grossAreaSqm === undefined ? current.grossAreaSqm : input.grossAreaSqm,
        netAreaSqm: input.netAreaSqm === undefined ? current.netAreaSqm : input.netAreaSqm,
        description: input.description === undefined ? current.description : input.description,
      };
      if (
        next.name === current.name &&
        next.addressLine === current.addressLine &&
        next.city === current.city &&
        next.district === current.district &&
        next.propertyType === current.propertyType &&
        next.builtYear === current.builtYear &&
        next.grossAreaSqm === current.grossAreaSqm &&
        next.netAreaSqm === current.netAreaSqm &&
        next.description === current.description
      ) {
        throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.emptyUpdate);
      }
      assertAreas(next.netAreaSqm, next.grossAreaSqm);
      const derived = this.propertySearch(next);
      const updated = await client.query(
        `UPDATE properties
         SET name = $3, address_line = $4, city = $5, district = $6, property_type = $7,
             built_year = $8, gross_area_sqm = $9, net_area_sqm = $10, description = $11,
             search_normalized = $12, sort_name = $13, sort_city = $14,
             version = version + 1, updated_at = now()
         WHERE id = $1 AND account_id = $2 AND version = $15
         RETURNING ${this.propertyReturning()}`,
        [
          propertyId,
          actor.accountId,
          next.name,
          next.addressLine,
          next.city,
          next.district,
          next.propertyType,
          next.builtYear,
          next.grossAreaSqm,
          next.netAreaSqm,
          next.description,
          derived.searchNormalized,
          derived.sortName,
          derived.sortCity,
          current.version,
        ],
      );
      const row = updated.rows[0];
      if (!row) throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.version);
      return toPropertyDto(mapProperty(row));
    });
  }

  async archiveProperty(actor: Actor, propertyId: string, version: number): Promise<PropertyDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockProperty(client, propertyId);
      assertWritable(current.archivedAt);
      assertVersion(current.version, version);
      const active = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count
         FROM tenancies t
         JOIN units u ON u.id = t.unit_id AND u.account_id = t.account_id
         WHERE t.account_id = $1 AND u.property_id = $2
           AND t.status = 'active' AND t.archived_at IS NULL`,
        [actor.accountId, propertyId],
      );
      assertArchiveAllowed(Number(active.rows[0]?.count ?? '0'));
      await client.query(
        `UPDATE units
         SET archived_at = now(), updated_at = now(), version = version + 1
         WHERE account_id = $1 AND property_id = $2 AND archived_at IS NULL`,
        [actor.accountId, propertyId],
      );
      const updated = await client.query(
        `UPDATE properties
         SET archived_at = now(), updated_at = now(), version = version + 1
         WHERE id = $1 AND account_id = $2
         RETURNING ${this.propertyReturning()}`,
        [propertyId, actor.accountId],
      );
      const row = updated.rows[0];
      if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
      await this.audit(client, actor, 'property_archived', { propertyId });
      return toPropertyDto(mapProperty(row));
    });
  }

  async getProperty(actor: Actor, propertyId: string): Promise<PropertyDto> {
    return this.inAccount(actor.accountId, async (client) =>
      toPropertyDto(await this.lockProperty(client, propertyId)),
    );
  }

  async listProperties(actor: Actor, query: ListPropertiesQuery): Promise<Page<PropertyDto>> {
    const sort = `${query.sortBy}:${query.sortDir}`;
    const cursor = decodeListCursor(query.cursor, sort);
    const q = query.q ? normalizeTurkishSearch(query.q) : '';
    const built = propertyListQuery({
      accountId: actor.accountId,
      includeArchived: query.includeArchived,
      city: query.city ? normalizeTurkishSearch(query.city) : null,
      propertyType: query.propertyType ?? null,
      like: q ? `%${escapeLike(q)}%` : null,
      cursorValue: cursor?.v ?? null,
      cursorId: cursor?.id ?? null,
      limit: query.limit + 1,
      sortBy: query.sortBy,
      sortDir: query.sortDir,
    });
    return this.inAccount(actor.accountId, async (client) => {
      const result = await client.query(built.text, built.values);
      const rows = result.rows.map((row) => mapProperty(row));
      return this.page(
        rows,
        query.limit,
        sort,
        (row) =>
          query.sortBy === 'name'
            ? row.sortName
            : query.sortBy === 'city'
              ? row.sortCity
              : row.createdAt,
        toPropertyDto,
      );
    });
  }

  async createUnit(
    actor: Actor,
    propertyId: string,
    input: CreateUnitInput,
    importBatchId?: string,
  ): Promise<UnitDto> {
    return this.inAccount(actor.accountId, async (client) =>
      toUnitDto(await this.insertUnit(client, actor, propertyId, input, importBatchId ?? null)),
    );
  }

  async updateUnit(actor: Actor, unitId: string, input: UpdateUnitInput): Promise<UnitDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockUnit(client, unitId);
      assertWritable(current.archivedAt);
      assertVersion(current.version, input.version);
      const next: UnitRecord = {
        ...current,
        unitNumber: input.unitNumber ?? current.unitNumber,
        floor: input.floor === undefined ? current.floor : input.floor,
        roomLayout: input.roomLayout === undefined ? current.roomLayout : input.roomLayout,
        areaSqm: input.areaSqm === undefined ? current.areaSqm : input.areaSqm,
        occupancyStatus: input.occupancyStatus ?? current.occupancyStatus,
        notes: input.notes === undefined ? current.notes : input.notes,
      };
      if (
        next.unitNumber === current.unitNumber &&
        next.floor === current.floor &&
        next.roomLayout === current.roomLayout &&
        next.areaSqm === current.areaSqm &&
        next.occupancyStatus === current.occupancyStatus &&
        next.notes === current.notes
      ) {
        throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.emptyUpdate);
      }
      if (next.unitNumber !== current.unitNumber) {
        await this.assertUniqueUnit(
          client,
          actor.accountId,
          current.propertyId,
          next.unitNumber,
          current.id,
        );
      }
      const updated = await client.query(
        `UPDATE units
         SET unit_number = $3, floor = $4, room_layout = $5, area_sqm = $6, occupancy_status = $7, notes = $8,
             search_normalized = $9, sort_label = $10, version = version + 1, updated_at = now()
         WHERE id = $1 AND account_id = $2 AND version = $11
         RETURNING ${this.unitReturning()}`,
        [
          unitId,
          actor.accountId,
          next.unitNumber,
          next.floor,
          next.roomLayout,
          next.areaSqm,
          next.occupancyStatus,
          next.notes,
          normalizeTurkishSearch(
            propertySearchText([next.unitNumber, next.floor, next.roomLayout, next.notes]),
          ),
          normalizeTurkishSearch(next.unitNumber),
          current.version,
        ],
      );
      const row = updated.rows[0];
      if (!row) throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.version);
      return toUnitDto(this.mapUnit(row));
    });
  }

  async archiveUnit(actor: Actor, unitId: string, version: number): Promise<UnitDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockUnit(client, unitId);
      assertWritable(current.archivedAt);
      assertVersion(current.version, version);
      assertArchiveAllowed(await this.countActiveForUnit(client, actor.accountId, unitId));
      const updated = await client.query(
        `UPDATE units SET archived_at = now(), updated_at = now(), version = version + 1
         WHERE id = $1 AND account_id = $2 RETURNING ${this.unitReturning()}`,
        [unitId, actor.accountId],
      );
      const row = updated.rows[0];
      if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
      return toUnitDto(this.mapUnit(row));
    });
  }

  async getUnit(actor: Actor, unitId: string): Promise<UnitDto> {
    return this.inAccount(actor.accountId, async (client) =>
      toUnitDto(await this.lockUnit(client, unitId)),
    );
  }

  async listUnits(actor: Actor, query: ListUnitsQuery): Promise<Page<UnitDto>> {
    const sort = `${query.sortBy}:${query.sortDir}`;
    const cursor = decodeListCursor(query.cursor, sort);
    const q = query.q ? normalizeTurkishSearch(query.q) : '';
    const built = unitListQuery({
      accountId: actor.accountId,
      includeArchived: query.includeArchived,
      propertyId: query.propertyId ?? null,
      occupancyStatus: query.occupancyStatus ?? null,
      like: q ? `%${escapeLike(q)}%` : null,
      cursorValue: cursor?.v ?? null,
      cursorId: cursor?.id ?? null,
      limit: query.limit + 1,
      sortBy: query.sortBy,
      sortDir: query.sortDir,
    });
    return this.inAccount(actor.accountId, async (client) => {
      const result = await client.query(built.text, built.values);
      const rows = result.rows.map((row) => this.mapUnit(row));
      return this.page(
        rows,
        query.limit,
        sort,
        (row) => (query.sortBy === 'unitNumber' ? row.sortLabel : row.createdAt),
        toUnitDto,
      );
    });
  }

  async createDocument(
    actor: Actor,
    propertyId: string,
    input: CreatePropertyDocumentInput,
  ): Promise<DocumentDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const property = await this.lockProperty(client, propertyId);
      assertWritable(property.archivedAt);
      if (input.unitId) {
        const unit = await this.lockUnit(client, input.unitId);
        if (unit.propertyId !== propertyId)
          throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.unitProperty);
        assertWritable(unit.archivedAt);
      }
      const inserted = await client.query(
        `INSERT INTO property_documents (
           account_id, property_id, unit_id, doc_type, title, file_name, mime_type, file_size_bytes, sha256, expires_on, notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING id::text, property_id::text, unit_id::text, doc_type, title, file_name, mime_type,
                   file_size_bytes, sha256, storage_status, expires_on::text, notes, version, created_at, updated_at, archived_at`,
        [
          actor.accountId,
          propertyId,
          input.unitId ?? null,
          input.docType,
          input.title,
          input.fileName,
          input.mimeType,
          input.fileSizeBytes,
          input.sha256 ?? null,
          input.expiresOn ?? null,
          input.notes ?? null,
        ],
      );
      const row = inserted.rows[0];
      if (!row) throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.importFailed);
      return toDocumentDto(this.mapDocument(row));
    });
  }

  async listDocuments(actor: Actor, propertyId: string): Promise<DocumentDto[]> {
    return this.inAccount(actor.accountId, async (client) => {
      await this.lockProperty(client, propertyId);
      const result = await client.query(
        `SELECT id::text, property_id::text, unit_id::text, doc_type, title, file_name, mime_type,
                file_size_bytes, sha256, storage_status, expires_on::text, notes, version, created_at, updated_at, archived_at
         FROM property_documents
         WHERE account_id = $1 AND property_id = $2 AND archived_at IS NULL
         ORDER BY created_at DESC
         LIMIT 100`,
        [actor.accountId, propertyId],
      );
      return result.rows.map((row) => toDocumentDto(this.mapDocument(row)));
    });
  }

  async archiveDocument(
    actor: Actor,
    propertyId: string,
    documentId: string,
    version: number,
  ): Promise<DocumentDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const found = await client.query(
        `SELECT id::text, property_id::text, unit_id::text, doc_type, title, file_name, mime_type,
                file_size_bytes, sha256, storage_status, expires_on::text, notes, version, created_at, updated_at, archived_at
         FROM property_documents
         WHERE id = $1 AND account_id = $2 AND property_id = $3
         FOR UPDATE`,
        [documentId, actor.accountId, propertyId],
      );
      const currentRow = found.rows[0];
      if (!currentRow) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
      const current = this.mapDocument(currentRow);
      assertWritable(current.archivedAt);
      assertVersion(current.version, version);
      const updated = await client.query(
        `UPDATE property_documents
         SET archived_at = now(), updated_at = now(), version = version + 1
         WHERE id = $1 AND account_id = $2
         RETURNING id::text, property_id::text, unit_id::text, doc_type, title, file_name, mime_type,
                   file_size_bytes, sha256, storage_status, expires_on::text, notes, version, created_at, updated_at, archived_at`,
        [documentId, actor.accountId],
      );
      const row = updated.rows[0];
      if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
      return toDocumentDto(this.mapDocument(row));
    });
  }

  async createTenant(
    actor: Actor,
    input: CreateTenantInput,
    importBatchId?: string,
  ): Promise<TenantDto> {
    return this.inAccount(actor.accountId, async (client) =>
      toTenantDto(await this.insertTenant(client, actor, input, importBatchId ?? null)),
    );
  }

  async updateTenant(actor: Actor, tenantId: string, input: UpdateTenantInput): Promise<TenantDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockTenant(client, tenantId);
      assertWritable(current.archivedAt);
      assertVersion(current.version, input.version);
      const next: TenantRecord = {
        ...current,
        fullName: input.fullName ?? current.fullName,
        phone: input.phone === undefined ? current.phone : input.phone,
        email: input.email === undefined ? current.email : input.email,
        notes: input.notes === undefined ? current.notes : input.notes,
      };
      if (
        next.fullName === current.fullName &&
        next.phone === current.phone &&
        next.email === current.email &&
        next.notes === current.notes
      ) {
        throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.emptyUpdate);
      }
      const updated = await client.query(
        `UPDATE tenants
         SET full_name = $3, phone = $4, email = $5, notes = $6, search_normalized = $7, sort_name = $8,
             version = version + 1, updated_at = now()
         WHERE id = $1 AND account_id = $2 AND version = $9
         RETURNING ${this.tenantReturning()}`,
        [
          tenantId,
          actor.accountId,
          next.fullName,
          next.phone,
          next.email,
          next.notes,
          normalizeTurkishSearch(propertySearchText([next.fullName, next.phone, next.email])),
          normalizeTurkishSearch(next.fullName),
          current.version,
        ],
      );
      const row = updated.rows[0];
      if (!row) throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.version);
      const changed =
        next.fullName !== current.fullName ||
        next.phone !== current.phone ||
        next.email !== current.email;
      await this.audit(client, actor, 'tenant_updated', {
        tenantId,
        changed: changed ? 'profile' : 'notes',
      });
      return toTenantDto(this.mapTenant(row));
    });
  }

  async archiveTenant(actor: Actor, tenantId: string, version: number): Promise<TenantDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockTenant(client, tenantId);
      assertWritable(current.archivedAt);
      assertVersion(current.version, version);
      const active = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count
         FROM tenancies t
         WHERE t.account_id = $1 AND t.status = 'active' AND t.archived_at IS NULL
           AND (
             t.primary_tenant_id = $2
             OR EXISTS (
               SELECT 1 FROM tenancy_participants p
               WHERE p.tenancy_id = t.id AND p.account_id = t.account_id
                 AND p.tenant_id = $2 AND p.archived_at IS NULL
             )
           )`,
        [actor.accountId, tenantId],
      );
      assertArchiveAllowed(Number(active.rows[0]?.count ?? '0'));
      const updated = await client.query(
        `UPDATE tenants SET archived_at = now(), updated_at = now(), version = version + 1
         WHERE id = $1 AND account_id = $2 RETURNING ${this.tenantReturning()}`,
        [tenantId, actor.accountId],
      );
      const row = updated.rows[0];
      if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
      await this.audit(client, actor, 'tenant_archived', { tenantId });
      return toTenantDto(this.mapTenant(row));
    });
  }

  async getTenant(actor: Actor, tenantId: string): Promise<TenantDto> {
    return this.inAccount(actor.accountId, async (client) =>
      toTenantDto(await this.lockTenant(client, tenantId)),
    );
  }

  async listTenants(actor: Actor, query: ListTenantsQuery): Promise<Page<TenantDto>> {
    const sort = `${query.sortBy}:${query.sortDir}`;
    const cursor = decodeListCursor(query.cursor, sort);
    const q = query.q ? normalizeTurkishSearch(query.q) : '';
    const built = tenantListQuery({
      accountId: actor.accountId,
      includeArchived: query.includeArchived,
      like: q ? `%${escapeLike(q)}%` : null,
      cursorValue: cursor?.v ?? null,
      cursorId: cursor?.id ?? null,
      limit: query.limit + 1,
      sortBy: query.sortBy,
      sortDir: query.sortDir,
    });
    return this.inAccount(actor.accountId, async (client) => {
      const result = await client.query(built.text, built.values);
      const rows = result.rows.map((row) => this.mapTenant(row));
      return this.page(
        rows,
        query.limit,
        sort,
        (row) => (query.sortBy === 'fullName' ? row.sortName : row.createdAt),
        toTenantDto,
      );
    });
  }

  async createTenancy(
    actor: Actor,
    input: CreateTenancyInput,
    importBatchId?: string,
  ): Promise<TenancyDto> {
    return this.inAccount(actor.accountId, async (client) =>
      this.insertTenancy(client, actor, input, importBatchId ?? null),
    );
  }

  async updateTenancy(
    actor: Actor,
    tenancyId: string,
    input: UpdateTenancyInput,
  ): Promise<TenancyDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockTenancy(client, tenancyId);
      assertWritable(current.archivedAt);
      assertVersion(current.version, input.version);
      if (current.status !== 'active')
        throw new PortfolioRuleError('conflict', 'Sonlanmış kiracılık güncellenemez.');
      const startDate = input.startDate ?? current.startDate;
      const endDate = input.endDate === undefined ? current.endDate : input.endDate;
      if (endDate && endDate < startDate) {
        throw new PortfolioRuleError(
          'validation',
          'Bitiş tarihi başlangıç tarihinden önce olamaz.',
        );
      }
      assertNoActiveOverlap(
        await this.unitTenancies(client, actor.accountId, current.unitId),
        startDate,
        endDate,
        current.id,
      );
      const updated = await client.query(
        `UPDATE tenancies
         SET start_date = $3, end_date = $4, monthly_rent_minor = $5, deposit_minor = $6, currency = $7, notes = $8,
             version = version + 1, updated_at = now()
         WHERE id = $1 AND account_id = $2 AND version = $9
         RETURNING ${this.tenancyReturning()}`,
        [
          tenancyId,
          actor.accountId,
          startDate,
          endDate,
          input.monthlyRentMinor ?? current.monthlyRentMinor,
          input.depositMinor ?? current.depositMinor,
          input.currency ?? current.currency,
          input.notes === undefined ? current.notes : input.notes,
          current.version,
        ],
      );
      const row = updated.rows[0];
      if (!row) throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.version);
      if (input.participants) {
        await client.query(
          `UPDATE tenancy_participants SET archived_at = now(), updated_at = now()
           WHERE account_id = $1 AND tenancy_id = $2 AND archived_at IS NULL`,
          [actor.accountId, tenancyId],
        );
        await this.insertParticipants(client, actor, tenancyId, input.participants);
      }
      const rentChanged =
        startDate !== current.startDate ||
        endDate !== current.endDate ||
        (input.monthlyRentMinor !== undefined &&
          input.monthlyRentMinor !== current.monthlyRentMinor) ||
        (input.currency !== undefined && input.currency !== current.currency);
      if (rentChanged)
        await this.audit(client, actor, 'tenancy_updated', { tenancyId, critical: true });
      const mapped = this.mapTenancy(row);
      return toTenancyDto(mapped, await this.participantsFor(client, actor.accountId, [mapped.id]));
    });
  }

  async endTenancy(actor: Actor, tenancyId: string, input: EndTenancyInput): Promise<TenancyDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockTenancy(client, tenancyId);
      assertWritable(current.archivedAt);
      assertVersion(current.version, input.version);
      if (current.status !== 'active')
        throw new PortfolioRuleError('conflict', 'Kiracılık zaten sonlanmış.');
      if (input.endDate < current.startDate) {
        throw new PortfolioRuleError(
          'validation',
          'Bitiş tarihi başlangıç tarihinden önce olamaz.',
        );
      }
      const updated = await client.query(
        `UPDATE tenancies
         SET status = $3, end_date = $4, notes = $5, version = version + 1, updated_at = now()
         WHERE id = $1 AND account_id = $2
         RETURNING ${this.tenancyReturning()}`,
        [
          tenancyId,
          actor.accountId,
          input.status,
          input.endDate,
          input.notes === undefined ? current.notes : input.notes,
        ],
      );
      const row = updated.rows[0];
      if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
      await this.refreshOccupancy(client, actor.accountId, current.unitId);
      await this.audit(client, actor, 'tenancy_ended', { tenancyId, status: input.status });
      const mapped = this.mapTenancy(row);
      return toTenancyDto(mapped, await this.participantsFor(client, actor.accountId, [mapped.id]));
    });
  }

  async archiveTenancy(actor: Actor, tenancyId: string, version: number): Promise<TenancyDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const current = await this.lockTenancy(client, tenancyId);
      assertWritable(current.archivedAt);
      assertVersion(current.version, version);
      const updated = await client.query(
        `UPDATE tenancies
         SET status = CASE WHEN status = 'active' THEN 'cancelled' ELSE status END,
             archived_at = now(), updated_at = now(), version = version + 1
         WHERE id = $1 AND account_id = $2
         RETURNING ${this.tenancyReturning()}`,
        [tenancyId, actor.accountId],
      );
      const row = updated.rows[0];
      if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
      await this.refreshOccupancy(client, actor.accountId, current.unitId);
      await this.audit(client, actor, 'tenancy_archived', { tenancyId });
      const mapped = this.mapTenancy(row);
      return toTenancyDto(mapped, await this.participantsFor(client, actor.accountId, [mapped.id]));
    });
  }

  async getTenancy(actor: Actor, tenancyId: string): Promise<TenancyDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const row = await this.lockTenancy(client, tenancyId);
      return toTenancyDto(row, await this.participantsFor(client, actor.accountId, [row.id]));
    });
  }

  async listTenancies(actor: Actor, query: ListTenanciesQuery): Promise<Page<TenancyDto>> {
    const sort = 'startDate:desc';
    const cursor = decodeListCursor(query.cursor, sort);
    return this.inAccount(actor.accountId, async (client) => {
      const result = await client.query(
        `SELECT ${this.tenancyReturning()}
         FROM tenancies t
         WHERE t.account_id = $1
           AND ($2::boolean OR t.archived_at IS NULL)
           AND ($3::uuid IS NULL OR t.unit_id = $3)
           AND ($4::uuid IS NULL OR t.primary_tenant_id = $4)
           AND ($5::uuid IS NULL OR t.unit_id IN (SELECT id FROM units WHERE account_id = $1 AND property_id = $5))
           AND ($6::text IS NULL OR t.status = $6)
           AND ($7::date IS NULL OR (t.start_date, t.id) < ($7::date, $8::uuid))
         ORDER BY t.start_date DESC, t.id DESC
         LIMIT $9`,
        [
          actor.accountId,
          query.includeArchived,
          query.unitId ?? null,
          query.tenantId ?? null,
          query.propertyId ?? null,
          query.status ?? null,
          cursor?.v ?? null,
          cursor?.id ?? null,
          query.limit + 1,
        ],
      );
      const rows = result.rows.map((row) => this.mapTenancy(row));
      const pageRows = rows.slice(0, query.limit);
      const participants = await this.participantsFor(
        client,
        actor.accountId,
        pageRows.map((row) => row.id),
      );
      const last = pageRows[pageRows.length - 1];
      return {
        items: pageRows.map((row) => toTenancyDto(row, participants)),
        nextCursor:
          rows.length > query.limit && last
            ? encodeListCursor({ sort, v: last.startDate, id: last.id })
            : null,
      };
    });
  }

  async commitImport(
    actor: Actor,
    sourceName: string,
    drafts: ImportDraft[],
  ): Promise<ImportCommitDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const batch = await client.query<{ id: string }>(
        `INSERT INTO import_batches (account_id, created_by_user_id, source_name, total_rows)
         VALUES ($1, $2, $3, $4) RETURNING id::text`,
        [actor.accountId, actor.userId, sourceName, drafts.length],
      );
      const batchId = text(batch.rows[0]?.id);
      const properties = new Map<string, string>();
      const units = new Map<string, string>();
      const tenants = new Map<string, string>();
      let importedProperties = 0;
      let importedUnits = 0;
      let importedTenants = 0;
      for (const draft of drafts) {
        let propertyId = properties.get(draft.propertyKey);
        if (!propertyId) {
          const created = await this.insertProperty(
            client,
            actor,
            { ...draft.property, description: null },
            batchId,
          );
          propertyId = created.id;
          properties.set(draft.propertyKey, propertyId);
          importedProperties += 1;
        }
        let unitId: string | null = null;
        if (draft.unit) {
          const unitKey = `${draft.propertyKey}|${normalizeTurkishSearch(draft.unit.unitNumber)}`;
          unitId = units.get(unitKey) ?? null;
          if (!unitId) {
            const created = await this.insertUnit(
              client,
              actor,
              propertyId,
              { ...draft.unit, occupancyStatus: 'vacant', notes: null },
              batchId,
            );
            unitId = created.id;
            units.set(unitKey, unitId);
            importedUnits += 1;
          }
        }
        let tenantId: string | null = null;
        if (draft.tenant && draft.tenantKey) {
          tenantId = tenants.get(draft.tenantKey) ?? null;
          if (!tenantId) {
            const created = await this.insertTenant(
              client,
              actor,
              { ...draft.tenant, notes: null },
              batchId,
            );
            tenantId = created.id;
            tenants.set(draft.tenantKey, tenantId);
            importedTenants += 1;
          }
        }
        if (draft.tenancy && unitId && tenantId) {
          await this.insertTenancy(
            client,
            actor,
            {
              unitId,
              primaryTenantId: tenantId,
              startDate: draft.tenancy.startDate,
              endDate: draft.tenancy.endDate,
              monthlyRentMinor: draft.tenancy.monthlyRentMinor,
              depositMinor: draft.tenancy.depositMinor,
              currency: draft.tenancy.currency,
              participants: [],
            },
            batchId,
          );
        }
      }
      await client.query(
        `UPDATE import_batches
         SET imported_properties = $3, imported_units = $4, imported_tenants = $5
         WHERE id = $1 AND account_id = $2`,
        [batchId, actor.accountId, importedProperties, importedUnits, importedTenants],
      );
      await this.audit(client, actor, 'portfolio_imported', { batchId, rows: drafts.length });
      return {
        batchId,
        sourceName,
        totalRows: drafts.length,
        importedProperties,
        importedUnits,
        importedTenants,
        status: 'committed',
      };
    });
  }

  async rollbackImport(actor: Actor, batchId: string): Promise<ImportCommitDto> {
    return this.inAccount(actor.accountId, async (client) => {
      const found = await client.query<{
        source_name: string;
        total_rows: number;
        imported_properties: number;
        imported_units: number;
        imported_tenants: number;
        status: 'committed' | 'rolled_back';
      }>(
        `SELECT source_name, total_rows, imported_properties, imported_units, imported_tenants, status
         FROM import_batches WHERE id = $1 AND account_id = $2 FOR UPDATE`,
        [batchId, actor.accountId],
      );
      const batch = found.rows[0];
      if (!batch) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
      if (batch.status === 'rolled_back')
        throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.alreadyRolledBack);
      const edited = await client.query<{ blocked: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM properties WHERE import_batch_id = $1 AND account_id = $2 AND (version <> 1 OR archived_at IS NOT NULL)
           UNION ALL
           SELECT 1 FROM units WHERE import_batch_id = $1 AND account_id = $2 AND (version <> 1 OR archived_at IS NOT NULL)
           UNION ALL
           SELECT 1 FROM tenants WHERE import_batch_id = $1 AND account_id = $2 AND (version <> 1 OR archived_at IS NOT NULL)
           UNION ALL
           SELECT 1 FROM tenancies WHERE import_batch_id = $1 AND account_id = $2 AND (version <> 1 OR archived_at IS NOT NULL)
           UNION ALL
           SELECT 1 FROM tenancies t
           JOIN units u ON u.id = t.unit_id AND u.account_id = t.account_id
           WHERE u.import_batch_id = $1 AND u.account_id = $2
             AND t.import_batch_id IS DISTINCT FROM $1 AND t.archived_at IS NULL
         ) AS blocked`,
        [batchId, actor.accountId],
      );
      if (edited.rows[0]?.blocked)
        throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.rollbackEdited);
      await client.query(
        `UPDATE tenancies
         SET status = CASE WHEN status = 'active' THEN 'cancelled' ELSE status END, archived_at = now(), updated_at = now()
         WHERE import_batch_id = $1 AND account_id = $2`,
        [batchId, actor.accountId],
      );
      await client.query(
        `UPDATE tenancy_participants p
         SET archived_at = now(), updated_at = now()
         FROM tenancies t
         WHERE t.id = p.tenancy_id AND t.account_id = p.account_id AND t.import_batch_id = $1 AND p.account_id = $2`,
        [batchId, actor.accountId],
      );
      await client.query(
        `UPDATE units SET archived_at = now(), updated_at = now() WHERE import_batch_id = $1 AND account_id = $2`,
        [batchId, actor.accountId],
      );
      await client.query(
        `UPDATE properties SET archived_at = now(), updated_at = now() WHERE import_batch_id = $1 AND account_id = $2`,
        [batchId, actor.accountId],
      );
      await client.query(
        `UPDATE tenants SET archived_at = now(), updated_at = now() WHERE import_batch_id = $1 AND account_id = $2`,
        [batchId, actor.accountId],
      );
      await client.query(
        `UPDATE import_batches SET status = 'rolled_back', rolled_back_at = now() WHERE id = $1 AND account_id = $2`,
        [batchId, actor.accountId],
      );
      await this.audit(client, actor, 'portfolio_import_rolled_back', { batchId });
      return {
        batchId,
        sourceName: batch.source_name,
        totalRows: batch.total_rows,
        importedProperties: batch.imported_properties,
        importedUnits: batch.imported_units,
        importedTenants: batch.imported_tenants,
        status: 'rolled_back',
      };
    });
  }

  private async inAccount<T>(
    accountId: string,
    fn: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await withAccountContext(this.pool, accountId, fn);
    } catch (err) {
      if (err instanceof PortfolioRuleError) throw err;
      const code = pgCode(err);
      if (code === '23P01') throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.overlap);
      if (code === '23505') throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.unitNumber);
      if (code === '23503') throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
      if (code === '23514')
        throw new PortfolioRuleError('validation', 'Kayıt kısıtları sağlanamadı.');
      throw err;
    }
  }

  private propertyReturning(): string {
    return `id::text, import_batch_id::text, name, address_line, city, district, property_type, built_year,
      gross_area_sqm::float8 AS gross_area_sqm, net_area_sqm::float8 AS net_area_sqm, description,
      search_normalized, sort_name, sort_city, version, created_at, updated_at, archived_at`;
  }

  private unitReturning(): string {
    return `id::text, property_id::text, import_batch_id::text, unit_number, floor, room_layout,
      area_sqm::float8 AS area_sqm, occupancy_status, notes, search_normalized, sort_label, version,
      created_at, updated_at, archived_at`;
  }

  private tenantReturning(): string {
    return `id::text, import_batch_id::text, full_name, phone, email, notes, search_normalized, sort_name,
      version, created_at, updated_at, archived_at`;
  }

  private tenancyReturning(): string {
    return `id::text, import_batch_id::text, unit_id::text, primary_tenant_id::text,
      to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date,
      status, monthly_rent_minor, deposit_minor, currency, notes, version, created_at, updated_at, archived_at`;
  }

  private propertySearch(
    row: Pick<PropertyRecord, 'name' | 'addressLine' | 'city' | 'district' | 'description'>,
  ): {
    searchNormalized: string;
    sortName: string;
    sortCity: string;
  } {
    return {
      searchNormalized: normalizeTurkishSearch(
        propertySearchText([row.name, row.addressLine, row.city, row.district, row.description]),
      ),
      sortName: normalizeTurkishSearch(row.name),
      sortCity: normalizeTurkishSearch(row.city),
    };
  }

  private async insertProperty(
    client: PoolClient,
    actor: Actor,
    input: CreatePropertyInput,
    importBatchId: string | null,
  ): Promise<PropertyRecord> {
    const gross = input.grossAreaSqm ?? null;
    const net = input.netAreaSqm ?? null;
    assertAreas(net, gross);
    const derived = this.propertySearch({
      name: input.name,
      addressLine: input.addressLine,
      city: input.city,
      district: input.district,
      description: input.description ?? null,
    });
    const inserted = await client.query(
      `INSERT INTO properties (
         account_id, import_batch_id, name, address_line, city, district, property_type, built_year,
         gross_area_sqm, net_area_sqm, description, search_normalized, sort_name, sort_city
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING ${this.propertyReturning()}`,
      [
        actor.accountId,
        importBatchId,
        input.name,
        input.addressLine,
        input.city,
        input.district,
        input.propertyType,
        input.builtYear ?? null,
        gross,
        net,
        input.description ?? null,
        derived.searchNormalized,
        derived.sortName,
        derived.sortCity,
      ],
    );
    const row = inserted.rows[0];
    if (!row) throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.importFailed);
    return mapProperty(row);
  }

  private async insertUnit(
    client: PoolClient,
    actor: Actor,
    propertyId: string,
    input: CreateUnitInput,
    importBatchId: string | null,
  ): Promise<UnitRecord> {
    const property = await this.lockProperty(client, propertyId);
    assertWritable(property.archivedAt);
    await this.assertUniqueUnit(client, actor.accountId, propertyId, input.unitNumber, null);
    const inserted = await client.query(
      `INSERT INTO units (
         account_id, property_id, import_batch_id, unit_number, floor, room_layout, area_sqm,
         occupancy_status, notes, search_normalized, sort_label
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING ${this.unitReturning()}`,
      [
        actor.accountId,
        propertyId,
        importBatchId,
        input.unitNumber,
        input.floor ?? null,
        input.roomLayout ?? null,
        input.areaSqm ?? null,
        input.occupancyStatus,
        input.notes ?? null,
        normalizeTurkishSearch(
          propertySearchText([
            input.unitNumber,
            input.floor ?? null,
            input.roomLayout ?? null,
            input.notes ?? null,
          ]),
        ),
        normalizeTurkishSearch(input.unitNumber),
      ],
    );
    const row = inserted.rows[0];
    if (!row) throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.importFailed);
    return this.mapUnit(row);
  }

  private async insertTenant(
    client: PoolClient,
    actor: Actor,
    input: CreateTenantInput,
    importBatchId: string | null,
  ): Promise<TenantRecord> {
    const inserted = await client.query(
      `INSERT INTO tenants (account_id, import_batch_id, full_name, phone, email, notes, search_normalized, sort_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING ${this.tenantReturning()}`,
      [
        actor.accountId,
        importBatchId,
        input.fullName,
        input.phone ?? null,
        input.email ?? null,
        input.notes ?? null,
        normalizeTurkishSearch(
          propertySearchText([input.fullName, input.phone ?? null, input.email ?? null]),
        ),
        normalizeTurkishSearch(input.fullName),
      ],
    );
    const row = inserted.rows[0];
    if (!row) throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.importFailed);
    return this.mapTenant(row);
  }

  private async insertTenancy(
    client: PoolClient,
    actor: Actor,
    input: CreateTenancyInput,
    importBatchId: string | null,
  ): Promise<TenancyDto> {
    const unit = await this.lockUnit(client, input.unitId);
    const property = await this.lockProperty(client, unit.propertyId);
    const tenant = await this.lockTenant(client, input.primaryTenantId);
    if (unit.archivedAt || property.archivedAt || tenant.archivedAt) {
      throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.inactiveParty);
    }
    assertNoActiveOverlap(
      await this.unitTenancies(client, actor.accountId, unit.id),
      input.startDate,
      input.endDate ?? null,
    );
    const inserted = await client.query(
      `INSERT INTO tenancies (
         account_id, import_batch_id, unit_id, primary_tenant_id, start_date, end_date,
         monthly_rent_minor, deposit_minor, currency, notes
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING ${this.tenancyReturning()}`,
      [
        actor.accountId,
        importBatchId,
        unit.id,
        tenant.id,
        input.startDate,
        input.endDate ?? null,
        input.monthlyRentMinor,
        input.depositMinor,
        input.currency,
        input.notes ?? null,
      ],
    );
    const row = inserted.rows[0];
    if (!row) throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.importFailed);
    const mapped = this.mapTenancy(row);
    await this.insertParticipants(client, actor, mapped.id, input.participants);
    await client.query(
      `UPDATE units SET occupancy_status = 'occupied', updated_at = now() WHERE id = $1 AND account_id = $2`,
      [unit.id, actor.accountId],
    );
    await this.audit(client, actor, 'tenancy_created', {
      tenancyId: mapped.id,
      unitId: unit.id,
      tenantId: tenant.id,
    });
    return toTenancyDto(mapped, await this.participantsFor(client, actor.accountId, [mapped.id]));
  }

  private async insertParticipants(
    client: PoolClient,
    actor: Actor,
    tenancyId: string,
    participants: TenancyParticipantInput[],
  ): Promise<void> {
    for (const participant of participants) {
      if (participant.tenantId) {
        const linked = await this.lockTenant(client, participant.tenantId);
        assertWritable(linked.archivedAt);
      }
      await client.query(
        `INSERT INTO tenancy_participants (account_id, tenancy_id, tenant_id, role, full_name, phone, email, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          actor.accountId,
          tenancyId,
          participant.tenantId ?? null,
          participant.role,
          participant.fullName,
          participant.phone ?? null,
          participant.email ?? null,
          participant.notes ?? null,
        ],
      );
    }
  }

  private async unitTenancies(
    client: PoolClient,
    accountId: string,
    unitId: string,
  ): Promise<TenancyRecord[]> {
    const result = await client.query(
      `SELECT ${this.tenancyReturning()} FROM tenancies WHERE account_id = $1 AND unit_id = $2`,
      [accountId, unitId],
    );
    return result.rows.map((row) => this.mapTenancy(row));
  }

  private async countActiveForUnit(
    client: PoolClient,
    accountId: string,
    unitId: string,
  ): Promise<number> {
    const result = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM tenancies
       WHERE account_id = $1 AND unit_id = $2 AND status = 'active' AND archived_at IS NULL`,
      [accountId, unitId],
    );
    return Number(result.rows[0]?.count ?? '0');
  }

  private async refreshOccupancy(
    client: PoolClient,
    accountId: string,
    unitId: string,
  ): Promise<void> {
    await client.query(
      `UPDATE units
       SET occupancy_status = CASE WHEN EXISTS (
         SELECT 1 FROM tenancies
         WHERE unit_id = units.id AND account_id = units.account_id AND status = 'active' AND archived_at IS NULL
       ) THEN 'occupied' ELSE 'vacant' END,
       updated_at = now()
       WHERE id = $1 AND account_id = $2 AND archived_at IS NULL`,
      [unitId, accountId],
    );
  }

  private async assertUniqueUnit(
    client: PoolClient,
    accountId: string,
    propertyId: string,
    unitNumber: string,
    ignoreId: string | null,
  ): Promise<void> {
    const result = await client.query(
      `SELECT id FROM units
       WHERE account_id = $1 AND property_id = $2 AND archived_at IS NULL
         AND sort_label = $3 AND ($4::uuid IS NULL OR id <> $4::uuid)
       LIMIT 1`,
      [accountId, propertyId, normalizeTurkishSearch(unitNumber), ignoreId],
    );
    if (result.rows.length > 0)
      throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.unitNumber);
  }

  private async lockProperty(client: PoolClient, id: string): Promise<PropertyRecord> {
    const result = await client.query(
      `SELECT ${this.propertyReturning()} FROM properties WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const row = result.rows[0];
    if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
    return mapProperty(row);
  }

  private async lockUnit(client: PoolClient, id: string): Promise<UnitRecord> {
    const result = await client.query(
      `SELECT ${this.unitReturning()} FROM units WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const row = result.rows[0];
    if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
    return this.mapUnit(row);
  }

  private async lockTenant(client: PoolClient, id: string): Promise<TenantRecord> {
    const result = await client.query(
      `SELECT ${this.tenantReturning()} FROM tenants WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const row = result.rows[0];
    if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
    return this.mapTenant(row);
  }

  private async lockTenancy(client: PoolClient, id: string): Promise<TenancyRecord> {
    const result = await client.query(
      `SELECT ${this.tenancyReturning()} FROM tenancies WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const row = result.rows[0];
    if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
    return this.mapTenancy(row);
  }

  private async participantsFor(
    client: PoolClient,
    accountId: string,
    tenancyIds: string[],
  ): Promise<ParticipantRecord[]> {
    if (tenancyIds.length === 0) return [];
    const result = await client.query(
      `SELECT id::text, tenancy_id::text, tenant_id::text, role, full_name, phone, email, notes, created_at, updated_at, archived_at
       FROM tenancy_participants
       WHERE account_id = $1 AND tenancy_id = ANY($2::uuid[]) AND archived_at IS NULL`,
      [accountId, tenancyIds],
    );
    return result.rows.map((row) => ({
      id: text(row.id),
      accountId,
      tenancyId: text(row.tenancy_id),
      tenantId: textOrNull(row.tenant_id),
      role: text(row.role) as ParticipantRecord['role'],
      fullName: text(row.full_name),
      phone: textOrNull(row.phone),
      email: textOrNull(row.email),
      notes: textOrNull(row.notes),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      archivedAt: isoOrNull(row.archived_at),
    }));
  }

  private mapUnit(row: Record<string, unknown>): UnitRecord {
    return {
      id: text(row.id),
      accountId: '',
      propertyId: text(row.property_id),
      importBatchId: textOrNull(row.import_batch_id),
      unitNumber: text(row.unit_number),
      floor: textOrNull(row.floor),
      roomLayout: textOrNull(row.room_layout),
      areaSqm: numOrNull(row.area_sqm),
      occupancyStatus: text(row.occupancy_status) as UnitRecord['occupancyStatus'],
      notes: textOrNull(row.notes),
      searchNormalized: text(row.search_normalized),
      sortLabel: text(row.sort_label),
      version: num(row.version),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      archivedAt: isoOrNull(row.archived_at),
    };
  }

  private mapTenant(row: Record<string, unknown>): TenantRecord {
    return {
      id: text(row.id),
      accountId: '',
      importBatchId: textOrNull(row.import_batch_id),
      fullName: text(row.full_name),
      phone: textOrNull(row.phone),
      email: textOrNull(row.email),
      notes: textOrNull(row.notes),
      searchNormalized: text(row.search_normalized),
      sortName: text(row.sort_name),
      version: num(row.version),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      archivedAt: isoOrNull(row.archived_at),
    };
  }

  private mapTenancy(row: Record<string, unknown>): TenancyRecord {
    return {
      id: text(row.id),
      accountId: '',
      importBatchId: textOrNull(row.import_batch_id),
      unitId: text(row.unit_id),
      primaryTenantId: text(row.primary_tenant_id),
      startDate: text(row.start_date),
      endDate: textOrNull(row.end_date),
      status: text(row.status) as TenancyRecord['status'],
      monthlyRentMinor: num(row.monthly_rent_minor),
      depositMinor: num(row.deposit_minor),
      currency: text(row.currency) as TenancyRecord['currency'],
      notes: textOrNull(row.notes),
      version: num(row.version),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      archivedAt: isoOrNull(row.archived_at),
    };
  }

  private mapDocument(row: Record<string, unknown>): DocumentRecord {
    return {
      id: text(row.id),
      accountId: '',
      propertyId: text(row.property_id),
      unitId: textOrNull(row.unit_id),
      docType: text(row.doc_type) as DocumentRecord['docType'],
      title: text(row.title),
      fileName: text(row.file_name),
      mimeType: text(row.mime_type),
      fileSizeBytes: num(row.file_size_bytes),
      sha256: textOrNull(row.sha256),
      storageStatus: text(row.storage_status) as DocumentRecord['storageStatus'],
      expiresOn: textOrNull(row.expires_on),
      notes: textOrNull(row.notes),
      version: num(row.version),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      archivedAt: isoOrNull(row.archived_at),
    };
  }

  private page<T extends { id: string }>(
    rows: T[],
    limit: number,
    sort: string,
    keyOf: (row: T) => string,
    map: (
      row: T,
    ) => T extends PropertyRecord ? PropertyDto : T extends UnitRecord ? UnitDto : TenantDto,
  ): Page<ReturnType<typeof map>> {
    const items = rows.slice(0, limit);
    const last = items[items.length - 1];
    return {
      items: items.map((row) => map(row)),
      nextCursor:
        rows.length > limit && last
          ? encodeListCursor({ sort, v: keyOf(last), id: last.id })
          : null,
    };
  }

  private async audit(
    client: PoolClient,
    actor: Actor,
    eventType: AuditEventType,
    metadata: Record<string, string | number | boolean>,
  ): Promise<void> {
    await client.query(
      `INSERT INTO audit_events (account_id, actor_user_id, event_type, correlation_id, metadata)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [actor.accountId, actor.userId, eventType, actor.correlationId, JSON.stringify(metadata)],
    );
  }
}
