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
import { bumpInsightsRevision } from '../insights/insights-revision.js';
import { parsePortfolioCsv } from './csv-import.js';
import type { PortfolioRepository } from './portfolio.repository.js';
import { PortfolioRuleError } from './portfolio.rules.js';
import type { Actor } from './portfolio.types.js';

export class PortfolioService {
  constructor(private readonly repo: PortfolioRepository) {}

  createProperty(actor: Actor, input: CreatePropertyInput) {
    return this.run(actor, () => this.repo.createProperty(actor, input), true);
  }

  updateProperty(actor: Actor, propertyId: string, input: UpdatePropertyInput) {
    return this.run(actor, () => this.repo.updateProperty(actor, propertyId, input), true);
  }

  archiveProperty(actor: Actor, propertyId: string, version: number) {
    return this.run(actor, () => this.repo.archiveProperty(actor, propertyId, version), true);
  }

  getProperty(actor: Actor, propertyId: string) {
    return this.run(actor, () => this.repo.getProperty(actor, propertyId));
  }

  listProperties(actor: Actor, query: ListPropertiesQuery) {
    return this.run(actor, () => this.repo.listProperties(actor, query));
  }

  createUnit(actor: Actor, propertyId: string, input: CreateUnitInput) {
    return this.run(actor, () => this.repo.createUnit(actor, propertyId, input), true);
  }

  updateUnit(actor: Actor, unitId: string, input: UpdateUnitInput) {
    return this.run(actor, () => this.repo.updateUnit(actor, unitId, input), true);
  }

  archiveUnit(actor: Actor, unitId: string, version: number) {
    return this.run(actor, () => this.repo.archiveUnit(actor, unitId, version), true);
  }

  getUnit(actor: Actor, unitId: string) {
    return this.run(actor, () => this.repo.getUnit(actor, unitId));
  }

  listUnits(actor: Actor, query: ListUnitsQuery) {
    return this.run(actor, () => this.repo.listUnits(actor, query));
  }

  createDocument(actor: Actor, propertyId: string, input: CreatePropertyDocumentInput) {
    return this.run(actor, () => this.repo.createDocument(actor, propertyId, input), true);
  }

  listDocuments(actor: Actor, propertyId: string) {
    return this.run(actor, () => this.repo.listDocuments(actor, propertyId));
  }

  archiveDocument(actor: Actor, propertyId: string, documentId: string, version: number) {
    return this.run(
      actor,
      () => this.repo.archiveDocument(actor, propertyId, documentId, version),
      true,
    );
  }

  createTenant(actor: Actor, input: CreateTenantInput) {
    return this.run(actor, () => this.repo.createTenant(actor, input), true);
  }

  updateTenant(actor: Actor, tenantId: string, input: UpdateTenantInput) {
    return this.run(actor, () => this.repo.updateTenant(actor, tenantId, input), true);
  }

  archiveTenant(actor: Actor, tenantId: string, version: number) {
    return this.run(actor, () => this.repo.archiveTenant(actor, tenantId, version), true);
  }

  getTenant(actor: Actor, tenantId: string) {
    return this.run(actor, () => this.repo.getTenant(actor, tenantId));
  }

  listTenants(actor: Actor, query: ListTenantsQuery) {
    return this.run(actor, () => this.repo.listTenants(actor, query));
  }

  createTenancy(actor: Actor, input: CreateTenancyInput) {
    return this.run(actor, () => this.repo.createTenancy(actor, input), true);
  }

  updateTenancy(actor: Actor, tenancyId: string, input: UpdateTenancyInput) {
    return this.run(actor, () => this.repo.updateTenancy(actor, tenancyId, input), true);
  }

  endTenancy(actor: Actor, tenancyId: string, input: EndTenancyInput) {
    return this.run(actor, () => this.repo.endTenancy(actor, tenancyId, input), true);
  }

  archiveTenancy(actor: Actor, tenancyId: string, version: number) {
    return this.run(actor, () => this.repo.archiveTenancy(actor, tenancyId, version), true);
  }

  getTenancy(actor: Actor, tenancyId: string) {
    return this.run(actor, () => this.repo.getTenancy(actor, tenancyId));
  }

  listTenancies(actor: Actor, query: ListTenanciesQuery) {
    return this.run(actor, () => this.repo.listTenancies(actor, query));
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
    return this.run(actor, () => this.repo.commitImport(actor, input.sourceName, parsed.drafts), true);
  }

  rollbackImport(actor: Actor, batchId: string) {
    return this.run(actor, () => this.repo.rollbackImport(actor, batchId), true);
  }

  private async run<T>(actor: Actor, work: () => Promise<T>, invalidateInsights = false): Promise<T> {
    try {
      const result = await work();
      if (invalidateInsights) {
        bumpInsightsRevision(actor.accountId);
      }
      return result;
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
