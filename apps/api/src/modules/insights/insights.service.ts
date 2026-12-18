import {
  ERROR_CODES,
  buildPanelSummary,
  buildRentYieldReport,
  buildTenantTimeline,
  buildYearlyRentSummary,
  globalSearch,
  type AccountInsightsSnapshot,
  type GlobalSearchQuery,
  type InsightsExportInput,
  type ReportsFilterQuery,
} from '@kiracim/shared';
import { AppError } from '../../lib/app-error.js';
import type { LeaseContractRepository } from '../lease-contracts/lease-contract.repository.js';
import type { PortfolioRepository } from '../portfolio/portfolio.repository.js';
import type { RentScheduleRepository } from '../rent-schedule/rent-schedule.repository.js';
import { rentYieldToCsv, yearlySummaryToCsv } from './insights-export.js';
import { bumpInsightsRevision, getInsightsRevision } from './insights-revision.js';
import { loadAccountInsightsSnapshot } from './insights-snapshot-loader.js';
import type { Actor, ExportAuditRecord } from './insights.types.js';

interface PanelCacheEntry {
  revision: number;
  snapshot: AccountInsightsSnapshot;
  panel: ReturnType<typeof buildPanelSummary>;
}

export class InsightsService {
  private readonly panelCache = new Map<string, PanelCacheEntry>();
  readonly exportAudits: ExportAuditRecord[] = [];

  constructor(
    private readonly portfolioRepo: PortfolioRepository,
    private readonly leaseRepo: LeaseContractRepository,
    private readonly rentRepo: RentScheduleRepository,
  ) {}

  async getPanel(actor: Actor) {
    const revision = getInsightsRevision(actor.accountId);
    const cached = this.panelCache.get(actor.accountId);
    if (cached && cached.revision === revision) {
      return cached.panel;
    }
    const snapshot = await loadAccountInsightsSnapshot(
      this.portfolioRepo,
      this.leaseRepo,
      this.rentRepo,
      actor,
    );
    const panel = buildPanelSummary(snapshot);
    this.panelCache.set(actor.accountId, { revision, snapshot, panel });
    return panel;
  }

  private async snapshotFor(actor: Actor): Promise<AccountInsightsSnapshot> {
    const revision = getInsightsRevision(actor.accountId);
    const cached = this.panelCache.get(actor.accountId);
    if (cached && cached.revision === revision) {
      return cached.snapshot;
    }
    await this.getPanel(actor);
    return this.panelCache.get(actor.accountId)!.snapshot;
  }

  async search(actor: Actor, query: GlobalSearchQuery) {
    const snapshot = await this.snapshotFor(actor);
    const items = globalSearch(snapshot, query.q, query.types, query.limit);
    return { items };
  }

  async rentYieldReport(actor: Actor, filters: ReportsFilterQuery) {
    const snapshot = await this.snapshotFor(actor);
    return { items: buildRentYieldReport(snapshot, filters) };
  }

  async yearlySummary(actor: Actor, filters: ReportsFilterQuery) {
    const snapshot = await this.snapshotFor(actor);
    const summary = buildYearlyRentSummary(snapshot, filters);
    if (!summary) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, 'Özet oluşturulamadı.');
    }
    return summary;
  }

  async tenantTimeline(actor: Actor, tenantId: string) {
    const snapshot = await this.snapshotFor(actor);
    const timeline = buildTenantTimeline(snapshot, tenantId);
    if (!timeline) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, 'Kiracı bulunamadı.');
    }
    return timeline;
  }

  async exportReport(actor: Actor, input: InsightsExportInput) {
    const snapshot = await this.snapshotFor(actor);
    const filters: ReportsFilterQuery = {
      year: input.year,
      propertyType: input.propertyType,
      occupancyStatus: input.occupancyStatus,
      currency: input.currency,
      lifecycleStatus: input.lifecycleStatus,
      propertyId: input.propertyId,
    };

    let payload: unknown;
    let filename: string;
    let csvBody: string | null = null;

    if (input.report === 'rent_yield') {
      const items = buildRentYieldReport(snapshot, filters);
      payload = { items };
      filename = `kira-getirisi-${new Date().toISOString().slice(0, 10)}`;
      csvBody = rentYieldToCsv(items);
    } else {
      const summary = buildYearlyRentSummary(snapshot, filters);
      if (!summary) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 404, 'Özet oluşturulamadı.');
      }
      payload = summary;
      filename = `yillik-ozet-${summary.year}`;
      csvBody = yearlySummaryToCsv(summary);
    }

    this.exportAudits.push({
      accountId: actor.accountId,
      userId: actor.userId,
      report: input.report,
      format: input.format,
      correlationId: actor.correlationId,
      createdAt: new Date().toISOString(),
    });

    if (input.format === 'csv') {
      return {
        contentType: 'text/csv; charset=utf-8',
        filename: `${filename}.csv`,
        body: `\uFEFF${csvBody ?? ''}`,
      };
    }

    return {
      contentType: 'application/json; charset=utf-8',
      filename: `${filename}.json`,
      body: JSON.stringify(payload),
    };
  }

  /** Test ve entegrasyon: yazma sonrası panel önbelleğini geçersiz kılar. */
  invalidateAccount(accountId: string): void {
    bumpInsightsRevision(accountId);
    this.panelCache.delete(accountId);
  }
}