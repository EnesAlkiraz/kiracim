import {
  CURRENCIES,
  DEPOSIT_REFUND_STATUSES,
  LEASE_SOURCED_FIELDS,
  isValidCalendarDate,
  type AcceptLeaseTermSuggestionsInput,
  type CompleteLeaseContractInput,
  type CurrencyCode,
  type DepositRefundStatus,
  type EarlyTerminateLeaseContractInput,
  type LeaseFieldSource,
  type LeaseFieldSources,
  type LeaseSourcedField,
  type RenewLeaseContractInput,
  type UpdateLeaseContractInput,
} from '@kiracim/shared';
import { LEASE_MESSAGES, LeaseRuleError } from './lease-contract.repository.js';

export interface LeaseTermState {
  startDate: string;
  endDate: string | null;
  monthlyRentMinor: number;
  currency: CurrencyCode;
  paymentDay: number;
  depositMinor: number;
  depositRefundStatus: DepositRefundStatus;
  noticePeriodDays: number;
  rentIncreaseSummary: string | null;
  specialTerms: string | null;
  fieldSources: LeaseFieldSources;
}

export interface LifecycleClose {
  endDate: string | null;
  fieldSources: LeaseFieldSources;
  completedOn: string | null;
  terminatedOn: string | null;
  terminationReason: string | null;
}

const SOURCE_SET = new Set<string>(['user_entered', 'contract_clause', 'extracted_unverified']);

export function defaultFieldSources(): LeaseFieldSources {
  return {
    startDate: 'user_entered',
    endDate: 'user_entered',
    monthlyRentMinor: 'user_entered',
    currency: 'user_entered',
    paymentDay: 'user_entered',
    depositMinor: 'user_entered',
    depositRefundStatus: 'user_entered',
    noticePeriodDays: 'user_entered',
    rentIncreaseSummary: 'user_entered',
    specialTerms: 'user_entered',
  };
}

export function parseFieldSources(value: unknown): LeaseFieldSources {
  const raw = typeof value === 'string' ? JSON.parse(value) as unknown : value;
  if (!raw || typeof raw !== 'object') {
    throw new LeaseRuleError('validation', 'Alan kaynağı okunamadı.');
  }
  const record = raw as Record<string, unknown>;
  const sources = defaultFieldSources();
  for (const field of LEASE_SOURCED_FIELDS) {
    const source = record[field];
    if (typeof source !== 'string' || !SOURCE_SET.has(source)) {
      throw new LeaseRuleError('validation', 'Alan kaynağı okunamadı.');
    }
    sources[field] = source as LeaseFieldSource;
  }
  return sources;
}

export function sourcesForCreate(partial?: Partial<LeaseFieldSources>): LeaseFieldSources {
  const sources = defaultFieldSources();
  if (!partial) return sources;
  for (const field of LEASE_SOURCED_FIELDS) {
    const source = partial[field];
    if (source) sources[field] = source;
  }
  return sources;
}

function sourcesTouched(current: LeaseFieldSources, partial?: Partial<LeaseFieldSources>): boolean {
  if (!partial) return false;
  return LEASE_SOURCED_FIELDS.some((field) => partial[field] !== undefined && partial[field] !== current[field]);
}

export function listChangedTermFields(input: UpdateLeaseContractInput): LeaseSourcedField[] {
  const fields: LeaseSourcedField[] = [];
  if (input.startDate !== undefined) fields.push('startDate');
  if (input.endDate !== undefined) fields.push('endDate');
  if (input.monthlyRentMinor !== undefined) fields.push('monthlyRentMinor');
  if (input.currency !== undefined) fields.push('currency');
  if (input.paymentDay !== undefined) fields.push('paymentDay');
  if (input.depositMinor !== undefined) fields.push('depositMinor');
  if (input.depositRefundStatus !== undefined) fields.push('depositRefundStatus');
  if (input.noticePeriodDays !== undefined) fields.push('noticePeriodDays');
  if (input.rentIncreaseSummary !== undefined) fields.push('rentIncreaseSummary');
  if (input.specialTerms !== undefined) fields.push('specialTerms');
  return fields;
}

function sourcesForUpdate(
  current: LeaseFieldSources,
  partial: Partial<LeaseFieldSources> | undefined,
  changed: readonly LeaseSourcedField[],
): LeaseFieldSources {
  const next: LeaseFieldSources = { ...current };
  for (const field of changed) {
    next[field] = partial?.[field] ?? 'user_entered';
  }
  if (partial) {
    for (const field of LEASE_SOURCED_FIELDS) {
      const source = partial[field];
      if (source && !changed.includes(field)) next[field] = source;
    }
  }
  return next;
}

export function planUpdate(current: LeaseTermState, input: UpdateLeaseContractInput): LeaseTermState {
  const changed = listChangedTermFields(input);
  if (changed.length === 0 && !sourcesTouched(current.fieldSources, input.fieldSources)) {
    throw new LeaseRuleError('validation', LEASE_MESSAGES.emptyUpdate);
  }
  const startDate = input.startDate ?? current.startDate;
  const endDate = input.endDate === undefined ? current.endDate : input.endDate;
  if (endDate && endDate < startDate) throw new LeaseRuleError('validation', LEASE_MESSAGES.dateOrder);
  return {
    startDate,
    endDate,
    monthlyRentMinor: input.monthlyRentMinor ?? current.monthlyRentMinor,
    currency: input.currency ?? current.currency,
    paymentDay: input.paymentDay ?? current.paymentDay,
    depositMinor: input.depositMinor ?? current.depositMinor,
    depositRefundStatus: input.depositRefundStatus ?? current.depositRefundStatus,
    noticePeriodDays: input.noticePeriodDays ?? current.noticePeriodDays,
    rentIncreaseSummary:
      input.rentIncreaseSummary === undefined ? current.rentIncreaseSummary : input.rentIncreaseSummary,
    specialTerms: input.specialTerms === undefined ? current.specialTerms : input.specialTerms,
    fieldSources: sourcesForUpdate(current.fieldSources, input.fieldSources, changed),
  };
}

export function assertOpenAndVerified(current: {
  archivedAt: string | null;
  lifecycleStatus: string;
  fieldSources: LeaseFieldSources;
}): void {
  if (current.archivedAt) throw new LeaseRuleError('conflict', LEASE_MESSAGES.archived);
  if (current.lifecycleStatus !== 'active') {
    throw new LeaseRuleError('conflict', LEASE_MESSAGES.inactiveLifecycle);
  }
  if (LEASE_SOURCED_FIELDS.some((field) => current.fieldSources[field] === 'extracted_unverified')) {
    throw new LeaseRuleError('validation', LEASE_MESSAGES.unverified);
  }
}

export function planComplete(current: LeaseTermState, input: CompleteLeaseContractInput): LifecycleClose {
  if (input.completedOn < current.startDate) {
    throw new LeaseRuleError('validation', LEASE_MESSAGES.dateOrder);
  }
  if (current.endDate && input.completedOn < current.endDate) {
    throw new LeaseRuleError('validation', LEASE_MESSAGES.completeEarly);
  }
  const endDate = current.endDate ?? input.completedOn;
  const fieldSources = { ...current.fieldSources };
  if (!current.endDate) fieldSources.endDate = 'user_entered';
  return {
    endDate,
    fieldSources,
    completedOn: input.completedOn,
    terminatedOn: null,
    terminationReason: null,
  };
}

export function planEarlyTermination(
  current: LeaseTermState,
  input: EarlyTerminateLeaseContractInput,
): LifecycleClose {
  if (input.terminatedOn < current.startDate) {
    throw new LeaseRuleError('validation', LEASE_MESSAGES.dateOrder);
  }
  if (current.endDate && input.terminatedOn >= current.endDate) {
    throw new LeaseRuleError('validation', LEASE_MESSAGES.earlyWindow);
  }
  return {
    endDate: input.terminatedOn,
    fieldSources: { ...current.fieldSources, endDate: 'user_entered' },
    completedOn: null,
    terminatedOn: input.terminatedOn,
    terminationReason: input.reason ?? null,
  };
}

export interface RenewalPlan {
  previous: LifecycleClose;
  created: LeaseTermState;
}

export function planRenewal(current: LeaseTermState, input: RenewLeaseContractInput): RenewalPlan {
  if (input.startDate < current.startDate) {
    throw new LeaseRuleError('validation', LEASE_MESSAGES.renewStart);
  }
  if (current.endDate && input.startDate < current.endDate) {
    throw new LeaseRuleError('validation', LEASE_MESSAGES.renewOverlap);
  }
  const endDate = input.endDate === undefined ? null : input.endDate;
  if (endDate && endDate < input.startDate) {
    throw new LeaseRuleError('validation', LEASE_MESSAGES.dateOrder);
  }
  const created: LeaseTermState = {
    startDate: input.startDate,
    endDate,
    monthlyRentMinor: input.monthlyRentMinor ?? current.monthlyRentMinor,
    currency: input.currency ?? current.currency,
    paymentDay: input.paymentDay ?? current.paymentDay,
    depositMinor: input.depositMinor ?? current.depositMinor,
    depositRefundStatus: input.depositRefundStatus ?? current.depositRefundStatus,
    noticePeriodDays: input.noticePeriodDays ?? current.noticePeriodDays,
    rentIncreaseSummary:
      input.rentIncreaseSummary === undefined ? current.rentIncreaseSummary : input.rentIncreaseSummary,
    specialTerms: input.specialTerms === undefined ? current.specialTerms : input.specialTerms,
    fieldSources: { ...current.fieldSources },
  };
  const changed: LeaseSourcedField[] = ['startDate', 'endDate'];
  if (input.monthlyRentMinor !== undefined) changed.push('monthlyRentMinor');
  if (input.currency !== undefined) changed.push('currency');
  if (input.paymentDay !== undefined) changed.push('paymentDay');
  if (input.depositMinor !== undefined) changed.push('depositMinor');
  if (input.depositRefundStatus !== undefined) changed.push('depositRefundStatus');
  if (input.noticePeriodDays !== undefined) changed.push('noticePeriodDays');
  if (input.rentIncreaseSummary !== undefined) changed.push('rentIncreaseSummary');
  if (input.specialTerms !== undefined) changed.push('specialTerms');
  created.fieldSources = sourcesForUpdate(created.fieldSources, input.fieldSources, changed);

  const previousSources = { ...current.fieldSources };
  const previousEnd = current.endDate ?? input.startDate;
  if (current.endDate !== previousEnd) previousSources.endDate = 'user_entered';
  return {
    previous: {
      endDate: previousEnd,
      fieldSources: previousSources,
      completedOn: null,
      terminatedOn: null,
      terminationReason: null,
    },
    created,
  };
}

function asMoney(value: string | number | null): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 1_000_000_000_000) {
    throw new LeaseRuleError('validation', LEASE_MESSAGES.suggestionField);
  }
  return value;
}

export function applyAcceptedSuggestions(
  state: LeaseTermState,
  items: ReadonlyArray<{ field: LeaseSourcedField; value: string | number | null }>,
  input: AcceptLeaseTermSuggestionsInput,
): LeaseTermState {
  const next: LeaseTermState = { ...state, fieldSources: { ...state.fieldSources } };
  for (const field of input.fields) {
    const item = items.find((entry) => entry.field === field);
    if (!item) throw new LeaseRuleError('validation', LEASE_MESSAGES.suggestionField);
    const value = item.value;
    switch (field) {
      case 'startDate':
        if (typeof value !== 'string' || !isValidCalendarDate(value)) {
          throw new LeaseRuleError('validation', LEASE_MESSAGES.suggestionField);
        }
        next.startDate = value;
        break;
      case 'endDate':
        if (value !== null && (typeof value !== 'string' || !isValidCalendarDate(value))) {
          throw new LeaseRuleError('validation', LEASE_MESSAGES.suggestionField);
        }
        next.endDate = typeof value === 'string' ? value : null;
        break;
      case 'monthlyRentMinor':
        next.monthlyRentMinor = asMoney(value);
        break;
      case 'depositMinor':
        next.depositMinor = asMoney(value);
        break;
      case 'currency':
        if (typeof value !== 'string' || !CURRENCIES.includes(value as CurrencyCode)) {
          throw new LeaseRuleError('validation', LEASE_MESSAGES.suggestionField);
        }
        next.currency = value as CurrencyCode;
        break;
      case 'paymentDay': {
        const day = asMoney(value);
        if (day < 1 || day > 31) throw new LeaseRuleError('validation', LEASE_MESSAGES.suggestionField);
        next.paymentDay = day;
        break;
      }
      case 'noticePeriodDays': {
        const days = asMoney(value);
        if (days > 3650) throw new LeaseRuleError('validation', LEASE_MESSAGES.suggestionField);
        next.noticePeriodDays = days;
        break;
      }
      case 'depositRefundStatus':
        if (typeof value !== 'string' || !DEPOSIT_REFUND_STATUSES.includes(value as DepositRefundStatus)) {
          throw new LeaseRuleError('validation', LEASE_MESSAGES.suggestionField);
        }
        next.depositRefundStatus = value as DepositRefundStatus;
        break;
      case 'rentIncreaseSummary':
      case 'specialTerms': {
        if (value !== null && typeof value !== 'string') {
          throw new LeaseRuleError('validation', LEASE_MESSAGES.suggestionField);
        }
        const limit = field === 'rentIncreaseSummary' ? 2000 : 4000;
        const text = typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
        if (text && text.length > limit) throw new LeaseRuleError('validation', LEASE_MESSAGES.suggestionField);
        if (field === 'rentIncreaseSummary') next.rentIncreaseSummary = text;
        else next.specialTerms = text;
        break;
      }
      default:
        throw new LeaseRuleError('validation', LEASE_MESSAGES.suggestionField);
    }
    next.fieldSources[field] = 'user_entered';
  }
  if (next.endDate && next.endDate < next.startDate) {
    throw new LeaseRuleError('validation', LEASE_MESSAGES.dateOrder);
  }
  return next;
}
