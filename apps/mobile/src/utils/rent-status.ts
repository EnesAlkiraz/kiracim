import { todayInTimeZone } from '@kiracim/shared';
import { tr } from '../locales/tr';
import type { PropertyRentStatus } from '../services/api-client';

export type RentBadgeKind = 'paid' | 'pending' | 'overdue' | 'partial' | 'none';

export function rentBadgeKind(
  status: Pick<PropertyRentStatus, 'paymentStatus' | 'dueDate'>,
  today = todayInTimeZone('Europe/Istanbul'),
): RentBadgeKind {
  if (status.paymentStatus === 'none') return 'none';
  if (status.paymentStatus === 'paid') return 'paid';
  if (status.paymentStatus === 'partial') return 'partial';
  if (status.dueDate && status.dueDate < today) return 'overdue';
  return 'pending';
}

export function rentBadgeLabel(kind: RentBadgeKind, shortPartial = false): string {
  if (kind === 'paid') return tr.portfolio.paid;
  if (kind === 'partial') return shortPartial ? tr.portfolio.partialShort : tr.portfolio.partialPaid;
  if (kind === 'overdue') return tr.portfolio.overdue;
  if (kind === 'pending') return tr.portfolio.pending;
  return '';
}

export function hasOpenMaintenance(notes: { done: boolean }[] | undefined): boolean {
  return Boolean(notes?.some((note) => !note.done));
}
