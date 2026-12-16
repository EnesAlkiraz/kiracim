import type { TenancyStatus } from '@kiracim/shared';
import { PORTFOLIO_MESSAGES } from './portfolio.messages.js';

export type PortfolioErrorKind = 'not_found' | 'conflict' | 'validation';

export class PortfolioRuleError extends Error {
  constructor(
    public readonly kind: PortfolioErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'PortfolioRuleError';
  }
}

const OPEN_ENDED = '9999-12-31';

export function rangesOverlap(
  aStart: string,
  aEnd: string | null,
  bStart: string,
  bEnd: string | null,
): boolean {
  const aUpper = aEnd ?? OPEN_ENDED;
  const bUpper = bEnd ?? OPEN_ENDED;
  return aStart <= bUpper && bStart <= aUpper;
}

export function assertVersion(current: number, expected: number): void {
  if (current !== expected) {
    throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.version);
  }
}

export function assertWritable(archivedAt: string | null): void {
  if (archivedAt) {
    throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.archived);
  }
}

export function assertAreas(net: number | null, gross: number | null): void {
  if (net !== null && gross !== null && net > gross) {
    throw new PortfolioRuleError('validation', PORTFOLIO_MESSAGES.area);
  }
}

export function assertNoActiveOverlap(
  existing: Array<{
    id: string;
    startDate: string;
    endDate: string | null;
    status: TenancyStatus;
    archivedAt: string | null;
  }>,
  startDate: string,
  endDate: string | null,
  ignoreId?: string,
): void {
  const hit = existing.some(
    (row) =>
      row.id !== ignoreId &&
      row.status === 'active' &&
      row.archivedAt === null &&
      rangesOverlap(row.startDate, row.endDate, startDate, endDate),
  );
  if (hit) {
    throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.overlap);
  }
}

export function assertArchiveAllowed(activeCount: number): void {
  if (activeCount > 0) {
    throw new PortfolioRuleError('conflict', PORTFOLIO_MESSAGES.archiveBlocked);
  }
}

export function propertySearchText(parts: Array<string | null>): string {
  return parts
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ');
}
