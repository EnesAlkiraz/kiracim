import { addCalendarDays, normalizeTurkishSearch, propertySearchText } from '@kiracim/shared';
import type { AccountInsightsSnapshot } from '@kiracim/shared';
import type { LeaseContractRepository } from '../lease-contracts/lease-contract.repository.js';
import type { PortfolioRepository } from '../portfolio/portfolio.repository.js';
import type { RentScheduleRepository } from '../rent-schedule/rent-schedule.repository.js';
import type { Actor } from './insights.types.js';

async function listAllPages<T>(
  fetch: (cursor?: string) => Promise<{ items: T[]; nextCursor: string | null }>,
): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  do {
    const page = await fetch(cursor);
    out.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return out;
}

async function listAllRentPeriods(rentRepo: RentScheduleRepository, actor: Actor) {
  const all = [];
  let fromDueDate = '2000-01-01';
  for (let guard = 0; guard < 50; guard += 1) {
    const { items } = await rentRepo.listRentPeriods(actor, {
      fromDueDate,
      limit: 200,
      includeCancelled: true,
    });
    if (items.length === 0) break;
    all.push(...items);
    const last = items[items.length - 1]?.dueDate;
    if (!last || items.length < 200) break;
    fromDueDate = addCalendarDays(last, 1);
  }
  return all;
}

export async function loadAccountInsightsSnapshot(
  portfolioRepo: PortfolioRepository,
  leaseRepo: LeaseContractRepository,
  rentRepo: RentScheduleRepository,
  actor: Actor,
): Promise<AccountInsightsSnapshot> {
  const [properties, units, tenants, tenancies, contractsResult, rentPeriods] = await Promise.all([
    listAllPages((cursor) =>
      portfolioRepo.listProperties(actor, {
        includeArchived: false,
        sortBy: 'name',
        sortDir: 'asc',
        limit: 100,
        cursor,
      }),
    ),
    listAllPages((cursor) =>
      portfolioRepo.listUnits(actor, {
        includeArchived: false,
        sortBy: 'createdAt',
        sortDir: 'asc',
        limit: 100,
        cursor,
      }),
    ),
    listAllPages((cursor) =>
      portfolioRepo.listTenants(actor, {
        includeArchived: false,
        sortBy: 'fullName',
        sortDir: 'asc',
        limit: 100,
        cursor,
      }),
    ),
    listAllPages((cursor) =>
      portfolioRepo.listTenancies(actor, {
        includeArchived: false,
        limit: 100,
        cursor,
      }),
    ),
    leaseRepo.list(actor, { includeArchived: false, limit: 100 }),
    listAllRentPeriods(rentRepo, actor),
  ]);

  const contracts = contractsResult.items;
  const increaseRules = [];
  const increaseHistory = [];
  const attachmentCountByContractId = new Map<string, number>();

  for (const contract of contracts) {
    const rule = await rentRepo.getIncreaseRule(actor, contract.id);
    if (rule) {
      increaseRules.push({
        contractId: contract.id,
        ruleType: rule.ruleType,
        intervalMonths: rule.intervalMonths,
        firstEffectiveDate: rule.firstEffectiveDate,
        fixedAmountMinor: rule.fixedAmountMinor,
        percentTimes100: rule.percentTimes100,
      });
    }
    const history = await rentRepo.listIncreaseHistory(actor, contract.id);
    for (const row of history.items) {
      increaseHistory.push({
        contractId: row.contractId,
        effectiveDate: row.effectiveDate,
        previousAmountMinor: row.previousAmountMinor,
        newAmountMinor: row.newAmountMinor,
        currency: row.currency,
      });
    }
    const attachments = await leaseRepo.listAttachments(actor, contract.id);
    attachmentCountByContractId.set(
      contract.id,
      attachments.items.filter((a) => !a.archivedAt).length,
    );
  }

  return {
    properties: properties.map((p) => ({
      id: p.id,
      name: p.name,
      city: p.city,
      district: p.district,
      propertyType: p.propertyType,
      searchNormalized: normalizeTurkishSearch(
        propertySearchText([p.name, p.addressLine, p.city, p.district, p.description]),
      ),
    })),
    units: units.map((u) => ({
      id: u.id,
      propertyId: u.propertyId,
      unitNumber: u.unitNumber,
      occupancyStatus: u.occupancyStatus,
      searchNormalized: normalizeTurkishSearch(propertySearchText([u.unitNumber, u.floor, u.notes])),
    })),
    tenants: tenants.map((t) => ({
      id: t.id,
      fullName: t.fullName,
      searchNormalized: normalizeTurkishSearch(propertySearchText([t.fullName, t.phone, t.email])),
    })),
    tenancies: tenancies.map((t) => ({
      id: t.id,
      unitId: t.unitId,
      primaryTenantId: t.primaryTenantId,
      status: t.status,
      startDate: t.startDate,
      endDate: t.endDate,
    })),
    contracts: contracts.map((c) => ({
      id: c.id,
      unitId: c.unitId,
      tenancyId: c.tenancyId,
      lifecycleStatus: c.lifecycleStatus,
      startDate: c.startDate,
      endDate: c.endDate,
      monthlyRentMinor: c.monthlyRentMinor,
      currency: c.currency,
    })),
    rentPeriods: rentPeriods.map((p) => ({
      id: p.id,
      contractId: p.contractId,
      dueDate: p.dueDate,
      amountMinor: p.amountMinor,
      currency: p.currency,
      displayPaymentStatus: p.displayPaymentStatus,
    })),
    increaseRules,
    increaseHistory,
    attachmentCountByContractId,
  };
}