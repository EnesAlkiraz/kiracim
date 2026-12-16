import { ERROR_CODES, type ApiErrorDetail, type CsvImportInput } from '@kiracim/shared';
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
import { AppError } from '../../lib/app-error.js';
import { parsePortfolioCsv } from './csv-import.js';
import type { PortfolioRepository } from './portfolio.repository.js';
import { PortfolioRuleError } from './portfolio.rules.js';
import type { Actor } from './portfolio.types.js';

export class PortfolioService {
  constructor(private readonly repo: PortfolioRepository) {}

  createProperty(actor: Actor, input: CreatePropertyInput) {
    return this.run(() => this.repo.createProperty(actor, input));
  }

  updateProperty(actor: Actor, propertyId: string, input: UpdatePropertyInput) {
    return this.run(() => this.repo.updateProperty(actor, propertyId, input));
  }

  archiveProperty(actor: Actor, propertyId: string, version: number) {
    return this.run(() => this.repo.archiveProperty(actor, propertyId, version));
  }

  getProperty(actor: Actor, propertyId: string) {
    return this.run(() => this.repo.getProperty(actor, propertyId));
  }

  listProperties(actor: Actor, query: ListPropertiesQuery) {
    return this.run(() => this.repo.listProperties(actor, query));
  }

  createUnit(actor: Actor, propertyId: string, input: CreateUnitInput) {
    return this.run(() => this.repo.createUnit(actor, propertyId, input));
  }

  updateUnit(actor: Actor, unitId: string, input: UpdateUnitInput) {
    return this.run(() => this.repo.updateUnit(actor, unitId, input));
  }

  archiveUnit(actor: Actor, unitId: string, version: number) {
    return this.run(() => this.repo.archiveUnit(actor, unitId, version));
  }

  getUnit(actor: Actor, unitId: string) {
    return this.run(() => this.repo.getUnit(actor, unitId));
  }

  listUnits(actor: Actor, query: ListUnitsQuery) {
    return this.run(() => this.repo.listUnits(actor, query));
  }

  createDocument(actor: Actor, propertyId: string, input: CreatePropertyDocumentInput) {
    return this.run(() => this.repo.createDocument(actor, propertyId, input));
  }

  listDocuments(actor: Actor, propertyId: string) {
    return this.run(() => this.repo.listDocuments(actor, propertyId));
  }

  archiveDocument(actor: Actor, propertyId: string, documentId: string, version: number) {
    return this.run(() => this.repo.archiveDocument(actor, propertyId, documentId, version));
  }

  createTenant(actor: Actor, input: CreateTenantInput) {
    return this.run(() => this.repo.createTenant(actor, input));
  }

  updateTenant(actor: Actor, tenantId: string, input: UpdateTenantInput) {
    return this.run(() => this.repo.updateTenant(actor, tenantId, input));
  }

  archiveTenant(actor: Actor, tenantId: string, version: number) {
    return this.run(() => this.repo.archiveTenant(actor, tenantId, version));
  }

  getTenant(actor: Actor, tenantId: string) {
    return this.run(() => this.repo.getTenant(actor, tenantId));
  }

  listTenants(actor: Actor, query: ListTenantsQuery) {
    return this.run(() => this.repo.listTenants(actor, query));
  }

  createTenancy(actor: Actor, input: CreateTenancyInput) {
    return this.run(() => this.repo.createTenancy(actor, input));
  }

  updateTenancy(actor: Actor, tenancyId: string, input: UpdateTenancyInput) {
    return this.run(() => this.repo.updateTenancy(actor, tenancyId, input));
  }

  endTenancy(actor: Actor, tenancyId: string, input: EndTenancyInput) {
    return this.run(() => this.repo.endTenancy(actor, tenancyId, input));
  }

  archiveTenancy(actor: Actor, tenancyId: string, version: number) {
    return this.run(() => this.repo.archiveTenancy(actor, tenancyId, version));
  }

  getTenancy(actor: Actor, tenancyId: string) {
    return this.run(() => this.repo.getTenancy(actor, tenancyId));
  }

  listTenancies(actor: Actor, query: ListTenanciesQuery) {
    return this.run(() => this.repo.listTenancies(actor, query));
  }

  previewImport(csvContent: string) {
    const parsed = parsePortfolioCsv(csvContent);
    return {
      totalRows: parsed.drafts.length + parsed.errors.length,
      validRows: parsed.drafts.length,
      errorCount: parsed.errors.length,
      errors: parsed.errors.slice(0, 100),
      preview: parsed.drafts.slice(0, 20).map((draft) => ({
        line: draft.line,
        name: draft.property.name,
        city: draft.property.city,
        unitNumber: draft.unit?.unitNumber ?? null,
        tenantName: draft.tenant?.fullName ?? null,
      })),
    };
  }

  commitImport(actor: Actor, input: CsvImportInput) {
    const parsed = parsePortfolioCsv(input.csvContent);
    if (parsed.errors.length > 0 || parsed.drafts.length === 0) {
      const details: ApiErrorDetail[] = parsed.errors.map((error) => ({
        field: `satır ${error.line}`,
        message: error.message,
      }));
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        'İçe aktarma satırları doğrulanamadı.',
        details,
      );
    }
    return this.run(() => this.repo.commitImport(actor, input.sourceName, parsed.drafts));
  }

  rollbackImport(actor: Actor, batchId: string) {
    return this.run(() => this.repo.rollbackImport(actor, batchId));
  }

  private async run<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (err) {
      if (err instanceof PortfolioRuleError) {
        if (err.kind === 'not_found') {
          throw new AppError(ERROR_CODES.NOT_FOUND, 404, err.message);
        }
        if (err.kind === 'conflict') {
          throw new AppError(ERROR_CODES.CONFLICT, 409, err.message);
        }
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, err.message);
      }
      throw err;
    }
  }
}
