/* eslint-disable @typescript-eslint/require-await -- bellek içi depo arayüzü sözü gereği async, G/Ç beklemez. */
import { randomUUID } from 'node:crypto';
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
import { normalizeTurkishSearch } from '@kiracim/shared';
import type { AuditEventType, AuditLogInput } from '../audit/audit.types.js';
import type { ImportDraft } from './csv-import.js';
import { decodeListCursor, encodeListCursor, slicePage } from './list-page.js';
import { PORTFOLIO_MESSAGES } from './portfolio.messages.js';
import type { PortfolioRepository } from './portfolio.repository.js';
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
  ImportBatchRecord,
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

function nowIso(): string {
  return new Date().toISOString();
}

function hasField(input: object, key: string): boolean {
  return (input as Record<string, unknown>)[key] !== undefined;
}

export class InMemoryPortfolioRepository implements PortfolioRepository {
  private properties: PropertyRecord[] = [];
  private units: UnitRecord[] = [];
  private tenants: TenantRecord[] = [];
  private tenancies: TenancyRecord[] = [];
  private participants: ParticipantRecord[] = [];
  private documents: DocumentRecord[] = [];
  private batches: ImportBatchRecord[] = [];
  private audits: AuditLogInput[] = [];

  auditEventsFor(accountId: string): AuditLogInput[] {
    return this.audits.filter((event) => event.accountId === accountId);
  }

  async createProperty(
    actor: Actor,
    input: CreatePropertyInput,
    importBatchId?: string,
  ): Promise<PropertyDto> {
    const now = nowIso();
    const gross = input.grossAreaSqm ?? null;
    const net = input.netAreaSqm ?? null;
    assertAreas(net, gross);
    const row: PropertyRecord = {
      id: randomUUID(),
      accountId: actor.accountId,
      importBatchId: importBatchId ?? null,
      name: input.name,
      addressLine: input.addressLine,
      city: input.city,
      district: input.district,
      propertyType: input.propertyType,
      builtYear: input.builtYear ?? null,
      grossAreaSqm: gross,
      netAreaSqm: net,
      description: input.description ?? null,
      searchNormalized: normalizeTurkishSearch(
        propertySearchText([
          input.name,
          input.addressLine,
          input.city,
          input.district,
          input.description ?? null,
        ]),
      ),
      sortName: normalizeTurkishSearch(input.name),
      sortCity: normalizeTurkishSearch(input.city),
      version: 1,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    this.properties.push(row);
    return toPropertyDto(row);
  }

  async updateProperty(
    actor: Actor,
    propertyId: string,
    input: UpdatePropertyInput,
  ): Promise<PropertyDto> {
    const row = this.requireProperty(actor.accountId, propertyId);
    assertWritable(row.archivedAt);
    assertVersion(row.version, input.version);
    if (
      ![
        'name',
        'addressLine',
        'city',
        'district',
        'propertyType',
        'builtYear',
        'grossAreaSqm',
        'netAreaSqm',
        'description',
      ].some((key) => hasField(input, key))
    ) {
      throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.emptyUpdate);
    }
    if (hasField(input, 'name') && input.name) row.name = input.name;
    if (hasField(input, 'addressLine') && input.addressLine) row.addressLine = input.addressLine;
    if (hasField(input, 'city') && input.city) row.city = input.city;
    if (hasField(input, 'district') && input.district) row.district = input.district;
    if (hasField(input, 'propertyType') && input.propertyType)
      row.propertyType = input.propertyType;
    if (hasField(input, 'builtYear')) row.builtYear = input.builtYear ?? null;
    if (hasField(input, 'grossAreaSqm')) row.grossAreaSqm = input.grossAreaSqm ?? null;
    if (hasField(input, 'netAreaSqm')) row.netAreaSqm = input.netAreaSqm ?? null;
    if (hasField(input, 'description')) row.description = input.description ?? null;
    assertAreas(row.netAreaSqm, row.grossAreaSqm);
    row.searchNormalized = normalizeTurkishSearch(
      propertySearchText([row.name, row.addressLine, row.city, row.district, row.description]),
    );
    row.sortName = normalizeTurkishSearch(row.name);
    row.sortCity = normalizeTurkishSearch(row.city);
    this.touch(row);
    return toPropertyDto(row);
  }

  async archiveProperty(actor: Actor, propertyId: string, version: number): Promise<PropertyDto> {
    const row = this.requireProperty(actor.accountId, propertyId);
    assertWritable(row.archivedAt);
    assertVersion(row.version, version);
    assertArchiveAllowed(
      this.activeTenancies(actor.accountId).filter(
        (tenancy) => this.unitPropertyId(tenancy.unitId) === row.id,
      ).length,
    );
    const now = nowIso();
    for (const unit of this.units) {
      if (unit.accountId === actor.accountId && unit.propertyId === row.id && !unit.archivedAt) {
        unit.archivedAt = now;
        this.touch(unit);
      }
    }
    row.archivedAt = now;
    this.touch(row);
    this.audit(actor, 'property_archived', { propertyId: row.id });
    return toPropertyDto(row);
  }

  async getProperty(actor: Actor, propertyId: string): Promise<PropertyDto> {
    return toPropertyDto(this.requireProperty(actor.accountId, propertyId));
  }

  async listProperties(actor: Actor, query: ListPropertiesQuery): Promise<Page<PropertyDto>> {
    const sort = `${query.sortBy}:${query.sortDir}`;
    const cursor = decodeListCursor(query.cursor, sort);
    const q = query.q ? normalizeTurkishSearch(query.q) : '';
    const city = query.city ? normalizeTurkishSearch(query.city) : '';
    const rows = this.properties.filter((row) => {
      if (row.accountId !== actor.accountId) return false;
      if (!query.includeArchived && row.archivedAt) return false;
      if (city && row.sortCity !== city) return false;
      if (query.propertyType && row.propertyType !== query.propertyType) return false;
      if (q && !row.searchNormalized.includes(q)) return false;
      return true;
    });
    const sliced = slicePage(rows, query.limit, cursor, sort, query.sortDir, (row) =>
      query.sortBy === 'name'
        ? row.sortName
        : query.sortBy === 'city'
          ? row.sortCity
          : row.createdAt,
    );
    return {
      items: sliced.items.map(toPropertyDto),
      nextCursor: sliced.nextCursor ? encodeListCursor(sliced.nextCursor) : null,
    };
  }

  async createUnit(
    actor: Actor,
    propertyId: string,
    input: CreateUnitInput,
    importBatchId?: string,
  ): Promise<UnitDto> {
    const property = this.requireProperty(actor.accountId, propertyId);
    assertWritable(property.archivedAt);
    this.assertUniqueUnit(actor.accountId, propertyId, input.unitNumber, null);
    const now = nowIso();
    const row: UnitRecord = {
      id: randomUUID(),
      accountId: actor.accountId,
      propertyId,
      importBatchId: importBatchId ?? null,
      unitNumber: input.unitNumber,
      floor: input.floor ?? null,
      roomLayout: input.roomLayout ?? null,
      areaSqm: input.areaSqm ?? null,
      occupancyStatus: input.occupancyStatus,
      notes: input.notes ?? null,
      searchNormalized: normalizeTurkishSearch(
        propertySearchText([
          input.unitNumber,
          input.floor ?? null,
          input.roomLayout ?? null,
          input.notes ?? null,
        ]),
      ),
      sortLabel: normalizeTurkishSearch(input.unitNumber),
      version: 1,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    this.units.push(row);
    return toUnitDto(row);
  }

  async updateUnit(actor: Actor, unitId: string, input: UpdateUnitInput): Promise<UnitDto> {
    const row = this.requireUnit(actor.accountId, unitId);
    assertWritable(row.archivedAt);
    assertVersion(row.version, input.version);
    if (
      !['unitNumber', 'floor', 'roomLayout', 'areaSqm', 'occupancyStatus', 'notes'].some((key) =>
        hasField(input, key),
      )
    ) {
      throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.emptyUpdate);
    }
    if (hasField(input, 'unitNumber') && input.unitNumber) {
      this.assertUniqueUnit(actor.accountId, row.propertyId, input.unitNumber, row.id);
      row.unitNumber = input.unitNumber;
    }
    if (hasField(input, 'floor')) row.floor = input.floor ?? null;
    if (hasField(input, 'roomLayout')) row.roomLayout = input.roomLayout ?? null;
    if (hasField(input, 'areaSqm')) row.areaSqm = input.areaSqm ?? null;
    if (hasField(input, 'occupancyStatus') && input.occupancyStatus)
      row.occupancyStatus = input.occupancyStatus;
    if (hasField(input, 'notes')) row.notes = input.notes ?? null;
    row.searchNormalized = normalizeTurkishSearch(
      propertySearchText([row.unitNumber, row.floor, row.roomLayout, row.notes]),
    );
    row.sortLabel = normalizeTurkishSearch(row.unitNumber);
    this.touch(row);
    return toUnitDto(row);
  }

  async archiveUnit(actor: Actor, unitId: string, version: number): Promise<UnitDto> {
    const row = this.requireUnit(actor.accountId, unitId);
    assertWritable(row.archivedAt);
    assertVersion(row.version, version);
    assertArchiveAllowed(
      this.activeTenancies(actor.accountId).filter((tenancy) => tenancy.unitId === row.id).length,
    );
    row.archivedAt = nowIso();
    this.touch(row);
    return toUnitDto(row);
  }

  async getUnit(actor: Actor, unitId: string): Promise<UnitDto> {
    return toUnitDto(this.requireUnit(actor.accountId, unitId));
  }

  async listUnits(actor: Actor, query: ListUnitsQuery): Promise<Page<UnitDto>> {
    const sort = `${query.sortBy}:${query.sortDir}`;
    const cursor = decodeListCursor(query.cursor, sort);
    const q = query.q ? normalizeTurkishSearch(query.q) : '';
    const rows = this.units.filter((row) => {
      if (row.accountId !== actor.accountId) return false;
      if (!query.includeArchived && row.archivedAt) return false;
      if (query.propertyId && row.propertyId !== query.propertyId) return false;
      if (query.occupancyStatus && row.occupancyStatus !== query.occupancyStatus) return false;
      if (q && !row.searchNormalized.includes(q)) return false;
      return true;
    });
    const sliced = slicePage(rows, query.limit, cursor, sort, query.sortDir, (row) =>
      query.sortBy === 'unitNumber' ? row.sortLabel : row.createdAt,
    );
    return {
      items: sliced.items.map(toUnitDto),
      nextCursor: sliced.nextCursor ? encodeListCursor(sliced.nextCursor) : null,
    };
  }

  async createDocument(
    actor: Actor,
    propertyId: string,
    input: CreatePropertyDocumentInput,
  ): Promise<DocumentDto> {
    const property = this.requireProperty(actor.accountId, propertyId);
    assertWritable(property.archivedAt);
    if (input.unitId) {
      const unit = this.requireUnit(actor.accountId, input.unitId);
      if (unit.propertyId !== propertyId) {
        throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.unitProperty);
      }
      assertWritable(unit.archivedAt);
    }
    const now = nowIso();
    const row: DocumentRecord = {
      id: randomUUID(),
      accountId: actor.accountId,
      propertyId,
      unitId: input.unitId ?? null,
      docType: input.docType,
      title: input.title,
      fileName: input.fileName,
      mimeType: input.mimeType,
      fileSizeBytes: input.fileSizeBytes,
      sha256: input.sha256 ?? null,
      storageStatus: 'pending_storage',
      expiresOn: input.expiresOn ?? null,
      notes: input.notes ?? null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    this.documents.push(row);
    return toDocumentDto(row);
  }

  async listDocuments(actor: Actor, propertyId: string): Promise<DocumentDto[]> {
    this.requireProperty(actor.accountId, propertyId);
    return this.documents
      .filter(
        (row) =>
          row.accountId === actor.accountId && row.propertyId === propertyId && !row.archivedAt,
      )
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 100)
      .map(toDocumentDto);
  }

  async archiveDocument(
    actor: Actor,
    propertyId: string,
    documentId: string,
    version: number,
  ): Promise<DocumentDto> {
    const row = this.documents.find(
      (item) =>
        item.id === documentId &&
        item.accountId === actor.accountId &&
        item.propertyId === propertyId,
    );
    if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
    assertWritable(row.archivedAt);
    assertVersion(row.version, version);
    row.archivedAt = nowIso();
    this.touch(row);
    return toDocumentDto(row);
  }

  async createTenant(
    actor: Actor,
    input: CreateTenantInput,
    importBatchId?: string,
  ): Promise<TenantDto> {
    const now = nowIso();
    const row: TenantRecord = {
      id: randomUUID(),
      accountId: actor.accountId,
      importBatchId: importBatchId ?? null,
      fullName: input.fullName,
      phone: input.phone ?? null,
      email: input.email ?? null,
      notes: input.notes ?? null,
      searchNormalized: normalizeTurkishSearch(
        propertySearchText([input.fullName, input.phone ?? null, input.email ?? null]),
      ),
      sortName: normalizeTurkishSearch(input.fullName),
      version: 1,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    this.tenants.push(row);
    return toTenantDto(row);
  }

  async updateTenant(actor: Actor, tenantId: string, input: UpdateTenantInput): Promise<TenantDto> {
    const row = this.requireTenant(actor.accountId, tenantId);
    assertWritable(row.archivedAt);
    assertVersion(row.version, input.version);
    const before = `${row.fullName}|${row.phone ?? ''}|${row.email ?? ''}`;
    if (!['fullName', 'phone', 'email', 'notes'].some((key) => hasField(input, key))) {
      throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.emptyUpdate);
    }
    if (hasField(input, 'fullName') && input.fullName) row.fullName = input.fullName;
    if (hasField(input, 'phone')) row.phone = input.phone ?? null;
    if (hasField(input, 'email')) row.email = input.email ?? null;
    if (hasField(input, 'notes')) row.notes = input.notes ?? null;
    row.searchNormalized = normalizeTurkishSearch(
      propertySearchText([row.fullName, row.phone, row.email]),
    );
    row.sortName = normalizeTurkishSearch(row.fullName);
    this.touch(row);
    const after = `${row.fullName}|${row.phone ?? ''}|${row.email ?? ''}`;
    this.audit(actor, 'tenant_updated', {
      tenantId: row.id,
      changed: before === after ? 'notes' : 'profile',
    });
    return toTenantDto(row);
  }

  async archiveTenant(actor: Actor, tenantId: string, version: number): Promise<TenantDto> {
    const row = this.requireTenant(actor.accountId, tenantId);
    assertWritable(row.archivedAt);
    assertVersion(row.version, version);
    const active = this.activeTenancies(actor.accountId).filter((tenancy) => {
      if (tenancy.primaryTenantId === row.id) return true;
      return this.participants.some(
        (item) => item.tenancyId === tenancy.id && item.tenantId === row.id && !item.archivedAt,
      );
    }).length;
    assertArchiveAllowed(active);
    row.archivedAt = nowIso();
    this.touch(row);
    this.audit(actor, 'tenant_archived', { tenantId: row.id });
    return toTenantDto(row);
  }

  async getTenant(actor: Actor, tenantId: string): Promise<TenantDto> {
    return toTenantDto(this.requireTenant(actor.accountId, tenantId));
  }

  async listTenants(actor: Actor, query: ListTenantsQuery): Promise<Page<TenantDto>> {
    const sort = `${query.sortBy}:${query.sortDir}`;
    const cursor = decodeListCursor(query.cursor, sort);
    const q = query.q ? normalizeTurkishSearch(query.q) : '';
    const rows = this.tenants.filter((row) => {
      if (row.accountId !== actor.accountId) return false;
      if (!query.includeArchived && row.archivedAt) return false;
      if (q && !row.searchNormalized.includes(q)) return false;
      return true;
    });
    const sliced = slicePage(rows, query.limit, cursor, sort, query.sortDir, (row) =>
      query.sortBy === 'fullName' ? row.sortName : row.createdAt,
    );
    return {
      items: sliced.items.map(toTenantDto),
      nextCursor: sliced.nextCursor ? encodeListCursor(sliced.nextCursor) : null,
    };
  }

  async createTenancy(
    actor: Actor,
    input: CreateTenancyInput,
    importBatchId?: string,
  ): Promise<TenancyDto> {
    const unit = this.requireUnit(actor.accountId, input.unitId);
    const property = this.requireProperty(actor.accountId, unit.propertyId);
    const tenant = this.requireTenant(actor.accountId, input.primaryTenantId);
    if (unit.archivedAt || property.archivedAt || tenant.archivedAt) {
      throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.inactiveParty);
    }
    assertNoActiveOverlap(
      this.tenancies.filter(
        (item) => item.accountId === actor.accountId && item.unitId === unit.id,
      ),
      input.startDate,
      input.endDate ?? null,
    );
    const now = nowIso();
    const row: TenancyRecord = {
      id: randomUUID(),
      accountId: actor.accountId,
      importBatchId: importBatchId ?? null,
      unitId: unit.id,
      primaryTenantId: tenant.id,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
      status: 'active',
      monthlyRentMinor: input.monthlyRentMinor,
      depositMinor: input.depositMinor,
      currency: input.currency,
      notes: input.notes ?? null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    this.tenancies.push(row);
    this.addParticipants(actor, row.id, input.participants);
    unit.occupancyStatus = 'occupied';
    unit.updatedAt = nowIso();
    this.audit(actor, 'tenancy_created', {
      tenancyId: row.id,
      unitId: unit.id,
      tenantId: tenant.id,
    });
    return toTenancyDto(row, this.participants);
  }

  async updateTenancy(
    actor: Actor,
    tenancyId: string,
    input: UpdateTenancyInput,
  ): Promise<TenancyDto> {
    const row = this.requireTenancy(actor.accountId, tenancyId);
    assertWritable(row.archivedAt);
    assertVersion(row.version, input.version);
    if (row.status !== 'active') {
      throw new PortfolioRuleError('conflict', 'Sonlanmış kiracılık güncellenemez.');
    }
    const startDate = input.startDate ?? row.startDate;
    const endDate = hasField(input, 'endDate') ? (input.endDate ?? null) : row.endDate;
    if (endDate && endDate < startDate) {
      throw new PortfolioRuleError('validation', 'Bitiş tarihi başlangıç tarihinden önce olamaz.');
    }
    assertNoActiveOverlap(
      this.tenancies.filter(
        (item) => item.accountId === actor.accountId && item.unitId === row.unitId,
      ),
      startDate,
      endDate,
      row.id,
    );
    const rentChanged =
      (input.monthlyRentMinor !== undefined && input.monthlyRentMinor !== row.monthlyRentMinor) ||
      (input.currency !== undefined && input.currency !== row.currency) ||
      startDate !== row.startDate ||
      endDate !== row.endDate;
    row.startDate = startDate;
    row.endDate = endDate;
    if (input.monthlyRentMinor !== undefined) row.monthlyRentMinor = input.monthlyRentMinor;
    if (input.depositMinor !== undefined) row.depositMinor = input.depositMinor;
    if (input.currency !== undefined) row.currency = input.currency;
    if (hasField(input, 'notes')) row.notes = input.notes ?? null;
    if (input.participants) {
      this.replaceParticipants(actor, row.id, input.participants);
    }
    this.touch(row);
    if (rentChanged) {
      this.audit(actor, 'tenancy_updated', { tenancyId: row.id, critical: true });
    }
    return toTenancyDto(row, this.participants);
  }

  async endTenancy(actor: Actor, tenancyId: string, input: EndTenancyInput): Promise<TenancyDto> {
    const row = this.requireTenancy(actor.accountId, tenancyId);
    assertWritable(row.archivedAt);
    assertVersion(row.version, input.version);
    if (row.status !== 'active') {
      throw new PortfolioRuleError('conflict', 'Kiracılık zaten sonlanmış.');
    }
    if (input.endDate < row.startDate) {
      throw new PortfolioRuleError('validation', 'Bitiş tarihi başlangıç tarihinden önce olamaz.');
    }
    row.status = input.status;
    row.endDate = input.endDate;
    if (hasField(input, 'notes')) row.notes = input.notes ?? row.notes;
    this.touch(row);
    this.refreshOccupancy(actor.accountId, row.unitId);
    this.audit(actor, 'tenancy_ended', { tenancyId: row.id, status: row.status });
    return toTenancyDto(row, this.participants);
  }

  async archiveTenancy(actor: Actor, tenancyId: string, version: number): Promise<TenancyDto> {
    const row = this.requireTenancy(actor.accountId, tenancyId);
    assertWritable(row.archivedAt);
    assertVersion(row.version, version);
    if (row.status === 'active') row.status = 'cancelled';
    row.archivedAt = nowIso();
    this.touch(row);
    this.refreshOccupancy(actor.accountId, row.unitId);
    this.audit(actor, 'tenancy_archived', { tenancyId: row.id });
    return toTenancyDto(row, this.participants);
  }

  async getTenancy(actor: Actor, tenancyId: string): Promise<TenancyDto> {
    return toTenancyDto(this.requireTenancy(actor.accountId, tenancyId), this.participants);
  }

  async listTenancies(actor: Actor, query: ListTenanciesQuery): Promise<Page<TenancyDto>> {
    const sort = 'startDate:desc';
    const cursor = decodeListCursor(query.cursor, sort);
    const unitIds = query.propertyId
      ? new Set(
          this.units
            .filter(
              (unit) => unit.accountId === actor.accountId && unit.propertyId === query.propertyId,
            )
            .map((unit) => unit.id),
        )
      : null;
    const rows = this.tenancies.filter((row) => {
      if (row.accountId !== actor.accountId) return false;
      if (!query.includeArchived && row.archivedAt) return false;
      if (query.unitId && row.unitId !== query.unitId) return false;
      if (query.tenantId && row.primaryTenantId !== query.tenantId) return false;
      if (query.status && row.status !== query.status) return false;
      if (unitIds && !unitIds.has(row.unitId)) return false;
      return true;
    });
    const sliced = slicePage(rows, query.limit, cursor, sort, 'desc', (row) => row.startDate);
    return {
      items: sliced.items.map((row) => toTenancyDto(row, this.participants)),
      nextCursor: sliced.nextCursor ? encodeListCursor(sliced.nextCursor) : null,
    };
  }

  async commitImport(
    actor: Actor,
    sourceName: string,
    drafts: ImportDraft[],
  ): Promise<ImportCommitDto> {
    const snapshot = this.snapshot();
    try {
      const batch: ImportBatchRecord = {
        id: randomUUID(),
        accountId: actor.accountId,
        createdByUserId: actor.userId,
        sourceName,
        totalRows: drafts.length,
        importedProperties: 0,
        importedUnits: 0,
        importedTenants: 0,
        status: 'committed',
        rolledBackAt: null,
        createdAt: nowIso(),
      };
      this.batches.push(batch);
      const properties = new Map<string, string>();
      const units = new Map<string, string>();
      const tenants = new Map<string, string>();
      for (const draft of drafts) {
        let propertyId = properties.get(draft.propertyKey);
        if (!propertyId) {
          const created = await this.createProperty(
            actor,
            { ...draft.property, description: null },
            batch.id,
          );
          propertyId = created.id;
          properties.set(draft.propertyKey, propertyId);
          batch.importedProperties += 1;
        }
        let unitId: string | null = null;
        if (draft.unit) {
          const unitKey = `${draft.propertyKey}|${normalizeTurkishSearch(draft.unit.unitNumber)}`;
          unitId = units.get(unitKey) ?? null;
          if (!unitId) {
            const created = await this.createUnit(
              actor,
              propertyId,
              { ...draft.unit, occupancyStatus: 'vacant', notes: null },
              batch.id,
            );
            unitId = created.id;
            units.set(unitKey, unitId);
            batch.importedUnits += 1;
          }
        }
        let tenantId: string | null = null;
        if (draft.tenant && draft.tenantKey) {
          tenantId = tenants.get(draft.tenantKey) ?? null;
          if (!tenantId) {
            const created = await this.createTenant(
              actor,
              { ...draft.tenant, notes: null },
              batch.id,
            );
            tenantId = created.id;
            tenants.set(draft.tenantKey, tenantId);
            batch.importedTenants += 1;
          }
        }
        if (draft.tenancy && unitId && tenantId) {
          await this.createTenancy(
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
            batch.id,
          );
        }
      }
      this.audit(actor, 'portfolio_imported', { batchId: batch.id, rows: batch.totalRows });
      return this.toBatchDto(batch);
    } catch (err) {
      this.restore(snapshot);
      throw err instanceof PortfolioRuleError
        ? err
        : new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.importFailed);
    }
  }

  async rollbackImport(actor: Actor, batchId: string): Promise<ImportCommitDto> {
    const batch = this.batches.find(
      (item) => item.id === batchId && item.accountId === actor.accountId,
    );
    if (!batch) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
    if (batch.status === 'rolled_back') {
      throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.alreadyRolledBack);
    }
    const props = this.properties.filter((row) => row.importBatchId === batch.id);
    const units = this.units.filter((row) => row.importBatchId === batch.id);
    const tenants = this.tenants.filter((row) => row.importBatchId === batch.id);
    const tenancies = this.tenancies.filter((row) => row.importBatchId === batch.id);
    const edited = [...props, ...units, ...tenants, ...tenancies].some(
      (row) => row.version !== 1 || row.archivedAt,
    );
    const unitIds = new Set(units.map((unit) => unit.id));
    const external = this.tenancies.some(
      (row) => unitIds.has(row.unitId) && row.importBatchId !== batch.id && !row.archivedAt,
    );
    if (edited || external) {
      throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.rollbackEdited);
    }
    const now = nowIso();
    for (const row of tenancies) {
      if (row.status === 'active') row.status = 'cancelled';
      row.archivedAt = now;
      row.updatedAt = now;
    }
    for (const row of this.participants) {
      if (tenancies.some((tenancy) => tenancy.id === row.tenancyId)) {
        row.archivedAt = now;
        row.updatedAt = now;
      }
    }
    for (const row of [...units, ...props, ...tenants]) {
      row.archivedAt = now;
      row.updatedAt = now;
    }
    batch.status = 'rolled_back';
    batch.rolledBackAt = now;
    this.audit(actor, 'portfolio_import_rolled_back', { batchId: batch.id });
    return this.toBatchDto(batch);
  }

  private toBatchDto(batch: ImportBatchRecord): ImportCommitDto {
    return {
      batchId: batch.id,
      sourceName: batch.sourceName,
      totalRows: batch.totalRows,
      importedProperties: batch.importedProperties,
      importedUnits: batch.importedUnits,
      importedTenants: batch.importedTenants,
      status: batch.status,
    };
  }

  private addParticipants(
    actor: Actor,
    tenancyId: string,
    participants: TenancyParticipantInput[],
  ): void {
    const now = nowIso();
    for (const participant of participants) {
      if (participant.tenantId) {
        const linked = this.requireTenant(actor.accountId, participant.tenantId);
        assertWritable(linked.archivedAt);
      }
      this.participants.push({
        id: randomUUID(),
        accountId: actor.accountId,
        tenancyId,
        tenantId: participant.tenantId ?? null,
        role: participant.role,
        fullName: participant.fullName,
        phone: participant.phone ?? null,
        email: participant.email ?? null,
        notes: participant.notes ?? null,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
      });
    }
  }

  private replaceParticipants(
    actor: Actor,
    tenancyId: string,
    participants: TenancyParticipantInput[],
  ): void {
    const now = nowIso();
    for (const row of this.participants) {
      if (row.tenancyId === tenancyId && !row.archivedAt) {
        row.archivedAt = now;
        row.updatedAt = now;
      }
    }
    this.addParticipants(actor, tenancyId, participants);
  }

  private refreshOccupancy(accountId: string, unitId: string): void {
    const unit = this.units.find((row) => row.id === unitId && row.accountId === accountId);
    if (!unit || unit.archivedAt) return;
    const occupied = this.activeTenancies(accountId).some((tenancy) => tenancy.unitId === unitId);
    unit.occupancyStatus = occupied ? 'occupied' : 'vacant';
    unit.updatedAt = nowIso();
  }

  private activeTenancies(accountId: string): TenancyRecord[] {
    return this.tenancies.filter(
      (row) => row.accountId === accountId && row.status === 'active' && !row.archivedAt,
    );
  }

  private unitPropertyId(unitId: string): string | null {
    return this.units.find((unit) => unit.id === unitId)?.propertyId ?? null;
  }

  private assertUniqueUnit(
    accountId: string,
    propertyId: string,
    unitNumber: string,
    ignoreId: string | null,
  ): void {
    const key = normalizeTurkishSearch(unitNumber);
    const exists = this.units.some(
      (unit) =>
        unit.accountId === accountId &&
        unit.propertyId === propertyId &&
        !unit.archivedAt &&
        unit.id !== ignoreId &&
        unit.sortLabel === key,
    );
    if (exists) throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.unitNumber);
  }

  private requireProperty(accountId: string, id: string): PropertyRecord {
    const row = this.properties.find((item) => item.id === id && item.accountId === accountId);
    if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
    return row;
  }

  private requireUnit(accountId: string, id: string): UnitRecord {
    const row = this.units.find((item) => item.id === id && item.accountId === accountId);
    if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
    return row;
  }

  private requireTenant(accountId: string, id: string): TenantRecord {
    const row = this.tenants.find((item) => item.id === id && item.accountId === accountId);
    if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
    return row;
  }

  private requireTenancy(accountId: string, id: string): TenancyRecord {
    const row = this.tenancies.find((item) => item.id === id && item.accountId === accountId);
    if (!row) throw new PortfolioRuleError('not_found', PORTFOLIO_MESSAGES.notFound);
    return row;
  }

  private touch(row: { version: number; updatedAt: string }): void {
    row.version += 1;
    row.updatedAt = nowIso();
  }

  private audit(
    actor: Actor,
    eventType: AuditEventType,
    metadata: Record<string, string | number | boolean>,
  ): void {
    this.audits.push({
      accountId: actor.accountId,
      actorUserId: actor.userId,
      eventType,
      correlationId: actor.correlationId,
      metadata,
    });
  }

  private snapshot(): {
    properties: PropertyRecord[];
    units: UnitRecord[];
    tenants: TenantRecord[];
    tenancies: TenancyRecord[];
    participants: ParticipantRecord[];
    documents: DocumentRecord[];
    batches: ImportBatchRecord[];
    audits: AuditLogInput[];
  } {
    return {
      properties: this.properties.map((row) => ({ ...row })),
      units: this.units.map((row) => ({ ...row })),
      tenants: this.tenants.map((row) => ({ ...row })),
      tenancies: this.tenancies.map((row) => ({ ...row })),
      participants: this.participants.map((row) => ({ ...row })),
      documents: this.documents.map((row) => ({ ...row })),
      batches: this.batches.map((row) => ({ ...row })),
      audits: this.audits.map((row) => ({ ...row })),
    };
  }

  private restore(state: ReturnType<InMemoryPortfolioRepository['snapshot']>): void {
    this.properties = state.properties;
    this.units = state.units;
    this.tenants = state.tenants;
    this.tenancies = state.tenancies;
    this.participants = state.participants;
    this.documents = state.documents;
    this.batches = state.batches;
    this.audits = state.audits;
  }
}
