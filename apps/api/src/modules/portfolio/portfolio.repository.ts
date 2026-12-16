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
  UpdatePropertyInput,
  UpdateTenancyInput,
  UpdateTenantInput,
  UpdateUnitInput,
} from '@kiracim/shared';
import type { ImportDraft } from './csv-import.js';
import type {
  Actor,
  DocumentDto,
  ImportCommitDto,
  Page,
  PropertyDto,
  TenancyDto,
  TenantDto,
  UnitDto,
} from './portfolio.types.js';

export interface PortfolioRepository {
  createProperty(
    actor: Actor,
    input: CreatePropertyInput,
    importBatchId?: string,
  ): Promise<PropertyDto>;
  updateProperty(
    actor: Actor,
    propertyId: string,
    input: UpdatePropertyInput,
  ): Promise<PropertyDto>;
  archiveProperty(actor: Actor, propertyId: string, version: number): Promise<PropertyDto>;
  getProperty(actor: Actor, propertyId: string): Promise<PropertyDto>;
  listProperties(actor: Actor, query: ListPropertiesQuery): Promise<Page<PropertyDto>>;

  createUnit(
    actor: Actor,
    propertyId: string,
    input: CreateUnitInput,
    importBatchId?: string,
  ): Promise<UnitDto>;
  updateUnit(actor: Actor, unitId: string, input: UpdateUnitInput): Promise<UnitDto>;
  archiveUnit(actor: Actor, unitId: string, version: number): Promise<UnitDto>;
  getUnit(actor: Actor, unitId: string): Promise<UnitDto>;
  listUnits(actor: Actor, query: ListUnitsQuery): Promise<Page<UnitDto>>;

  createDocument(
    actor: Actor,
    propertyId: string,
    input: CreatePropertyDocumentInput,
  ): Promise<DocumentDto>;
  listDocuments(actor: Actor, propertyId: string): Promise<DocumentDto[]>;
  archiveDocument(
    actor: Actor,
    propertyId: string,
    documentId: string,
    version: number,
  ): Promise<DocumentDto>;

  createTenant(actor: Actor, input: CreateTenantInput, importBatchId?: string): Promise<TenantDto>;
  updateTenant(actor: Actor, tenantId: string, input: UpdateTenantInput): Promise<TenantDto>;
  archiveTenant(actor: Actor, tenantId: string, version: number): Promise<TenantDto>;
  getTenant(actor: Actor, tenantId: string): Promise<TenantDto>;
  listTenants(actor: Actor, query: ListTenantsQuery): Promise<Page<TenantDto>>;

  createTenancy(
    actor: Actor,
    input: CreateTenancyInput,
    importBatchId?: string,
  ): Promise<TenancyDto>;
  updateTenancy(actor: Actor, tenancyId: string, input: UpdateTenancyInput): Promise<TenancyDto>;
  endTenancy(actor: Actor, tenancyId: string, input: EndTenancyInput): Promise<TenancyDto>;
  archiveTenancy(actor: Actor, tenancyId: string, version: number): Promise<TenancyDto>;
  getTenancy(actor: Actor, tenancyId: string): Promise<TenancyDto>;
  listTenancies(actor: Actor, query: ListTenanciesQuery): Promise<Page<TenancyDto>>;

  commitImport(actor: Actor, sourceName: string, drafts: ImportDraft[]): Promise<ImportCommitDto>;
  rollbackImport(actor: Actor, batchId: string): Promise<ImportCommitDto>;
}
