import { randomUUID } from 'node:crypto';
import { LEASE_EXTRACTION_MONTHLY_QUOTA } from '@kiracim/shared';
import type {
  AcceptLeaseTermSuggestionsInput,
  CompleteLeaseContractInput,
  CreateLeaseAttachmentInput,
  CreateLeaseContractInput,
  EarlyTerminateLeaseContractInput,
  ListLeaseContractsQuery,
  RenewLeaseContractInput,
  RequestLeaseTermSuggestionsInput,
  UpdateLeaseContractInput,
} from '@kiracim/shared';
import {
  LEASE_MESSAGES,
  LeaseRuleError,
  type LeaseContractRepository,
} from './lease-contract.repository.js';
import {
  applyAcceptedSuggestions,
  assertOpenAndVerified,
  planComplete,
  planEarlyTermination,
  planRenewal,
  planUpdate,
  sourcesForCreate,
} from './lease-contract.terms.js';
import {
  executeTermExtraction,
  noopLeaseTermExtractor,
  type ExtractionCacheRow,
} from './lease-term-extraction.js';
import {
  toLeaseAttachmentDto,
  toLeaseContractDto,
  type Actor,
  type LeaseAttachmentRecord,
  type LeaseContractDto,
  type LeaseContractRecord,
  type LeaseTermSuggestionBatchDto,
} from './lease-contract.types.js';

function nowIso(): string {
  return new Date().toISOString();
}

function istanbulPeriodMonth(): string {
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return `${formatted.slice(0, 7)}-01`;
}

function assertWritable(archivedAt: string | null): void {
  if (archivedAt) throw new LeaseRuleError('conflict', LEASE_MESSAGES.archived);
}

function assertVersion(current: number, expected: number): void {
  if (current !== expected) throw new LeaseRuleError('conflict', LEASE_MESSAGES.version);
}

function assertActive(row: LeaseContractRecord): void {
  assertWritable(row.archivedAt);
  if (row.lifecycleStatus !== 'active') {
    throw new LeaseRuleError('conflict', LEASE_MESSAGES.inactiveLifecycle);
  }
}

export class InMemoryLeaseContractRepository implements LeaseContractRepository {
  private readonly contracts: LeaseContractRecord[] = [];
  private readonly attachments: LeaseAttachmentRecord[] = [];
  private readonly consents = new Set<string>();
  private readonly usage = new Map<string, number>();
  private readonly caches: Array<ExtractionCacheRow & { accountId: string }> = [];
  private readonly suggestions: Array<{
    id: string;
    accountId: string;
    contractId: string;
    fileId: string;
    cacheId: string;
  }> = [];

  async create(actor: Actor, input: CreateLeaseContractInput): Promise<LeaseContractDto> {
    if (input.endDate && input.endDate < input.startDate) {
      throw new LeaseRuleError('validation', LEASE_MESSAGES.dateOrder);
    }
    const duplicate = this.contracts.some(
      (row) =>
        row.accountId === actor.accountId &&
        row.tenancyId === input.tenancyId &&
        row.lifecycleStatus === 'active' &&
        row.archivedAt === null,
    );
    if (duplicate) throw new LeaseRuleError('conflict', LEASE_MESSAGES.duplicate);
    const stamp = nowIso();
    const row: LeaseContractRecord = {
      id: randomUUID(),
      accountId: actor.accountId,
      unitId: input.unitId,
      tenancyId: input.tenancyId,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
      monthlyRentMinor: input.monthlyRentMinor,
      currency: input.currency,
      paymentDay: input.paymentDay,
      depositMinor: input.depositMinor,
      depositRefundStatus: input.depositRefundStatus,
      noticePeriodDays: input.noticePeriodDays,
      rentIncreaseSummary: input.rentIncreaseSummary ?? null,
      specialTerms: input.specialTerms ?? null,
      fieldSources: sourcesForCreate(input.fieldSources),
      lifecycleStatus: 'active',
      predecessorContractId: null,
      successorContractId: null,
      completedOn: null,
      terminatedOn: null,
      terminationReason: null,
      version: 1,
      createdAt: stamp,
      updatedAt: stamp,
      archivedAt: null,
    };
    this.contracts.push(row);
    return toLeaseContractDto(row);
  }

  async update(
    actor: Actor,
    contractId: string,
    input: UpdateLeaseContractInput,
  ): Promise<LeaseContractDto> {
    const row = this.require(actor.accountId, contractId);
    assertActive(row);
    assertVersion(row.version, input.version);
    const next = planUpdate(row, input);
    Object.assign(row, next);
    row.version += 1;
    row.updatedAt = nowIso();
    return toLeaseContractDto(row);
  }

  async archive(actor: Actor, contractId: string, version: number): Promise<LeaseContractDto> {
    const row = this.require(actor.accountId, contractId);
    assertWritable(row.archivedAt);
    assertVersion(row.version, version);
    const stamp = nowIso();
    row.archivedAt = stamp;
    row.updatedAt = stamp;
    row.version += 1;
    return toLeaseContractDto(row);
  }

  async complete(actor: Actor, contractId: string, input: CompleteLeaseContractInput) {
    const row = this.require(actor.accountId, contractId);
    assertVersion(row.version, input.version);
    assertOpenAndVerified(row);
    const close = planComplete(row, input);
    row.endDate = close.endDate;
    row.fieldSources = close.fieldSources;
    row.completedOn = close.completedOn;
    row.lifecycleStatus = 'completed';
    row.version += 1;
    row.updatedAt = nowIso();
    return toLeaseContractDto(row);
  }

  async renew(actor: Actor, contractId: string, input: RenewLeaseContractInput) {
    const row = this.require(actor.accountId, contractId);
    assertVersion(row.version, input.version);
    assertOpenAndVerified(row);
    const plan = planRenewal(row, input);
    const stamp = nowIso();
    row.lifecycleStatus = 'renewed';
    row.endDate = plan.previous.endDate;
    row.fieldSources = plan.previous.fieldSources;
    const created: LeaseContractRecord = {
      id: randomUUID(),
      accountId: actor.accountId,
      unitId: row.unitId,
      tenancyId: row.tenancyId,
      ...plan.created,
      lifecycleStatus: 'active',
      predecessorContractId: row.id,
      successorContractId: null,
      completedOn: null,
      terminatedOn: null,
      terminationReason: null,
      version: 1,
      createdAt: stamp,
      updatedAt: stamp,
      archivedAt: null,
    };
    this.contracts.push(created);
    row.successorContractId = created.id;
    row.version += 1;
    row.updatedAt = stamp;
    return toLeaseContractDto(created);
  }

  async earlyTerminate(actor: Actor, contractId: string, input: EarlyTerminateLeaseContractInput) {
    const row = this.require(actor.accountId, contractId);
    assertVersion(row.version, input.version);
    assertOpenAndVerified(row);
    const close = planEarlyTermination(row, input);
    row.endDate = close.endDate;
    row.fieldSources = close.fieldSources;
    row.terminatedOn = close.terminatedOn;
    row.terminationReason = close.terminationReason;
    row.lifecycleStatus = 'early_terminated';
    row.version += 1;
    row.updatedAt = nowIso();
    return toLeaseContractDto(row);
  }

  suggestTerms(
    actor: Actor,
    contractId: string,
    input: RequestLeaseTermSuggestionsInput,
  ): Promise<LeaseTermSuggestionBatchDto> {
    return executeTermExtraction(actor, contractId, input, {
      assertContract: async (current, id) => {
        assertOpenAndVerified(this.require(current.accountId, id));
      },
      recordConsent: async (current) => {
        this.consents.add(current.accountId);
      },
      findReadyFile: async () => null,
      readCache: async (current, fileSha256) =>
        this.caches.find((row) => row.accountId === current.accountId && row.fileSha256 === fileSha256) ?? null,
      consumeQuota: async (current) => {
        const key = `${current.accountId}:${istanbulPeriodMonth()}`;
        const used = this.usage.get(key) ?? 0;
        if (used >= LEASE_EXTRACTION_MONTHLY_QUOTA) return false;
        this.usage.set(key, used + 1);
        return true;
      },
      writeCache: async (current, fileSha256, pageNumbers, items) => {
        if (this.caches.some((row) => row.accountId === current.accountId && row.fileSha256 === fileSha256)) {
          throw new LeaseRuleError('conflict', LEASE_MESSAGES.duplicate);
        }
        const row = { id: randomUUID(), accountId: current.accountId, fileSha256, pageNumbers, items };
        this.caches.push(row);
        return row;
      },
      saveSuggestion: async (current, id, fileId, cache) => {
        const suggestion = {
          id: randomUUID(),
          accountId: current.accountId,
          contractId: id,
          fileId,
          cacheId: cache.id,
        };
        this.suggestions.push(suggestion);
        return { id: suggestion.id };
      },
      extract: (request) => noopLeaseTermExtractor.extract(request),
    });
  }

  async acceptTermSuggestions(
    actor: Actor,
    contractId: string,
    suggestionId: string,
    input: AcceptLeaseTermSuggestionsInput,
  ) {
    const suggestion = this.suggestions.find(
      (row) => row.accountId === actor.accountId && row.contractId === contractId && row.id === suggestionId,
    );
    if (!suggestion) throw new LeaseRuleError('not_found', LEASE_MESSAGES.notFound);
    const cache = this.caches.find((row) => row.accountId === actor.accountId && row.id === suggestion.cacheId);
    if (!cache) throw new LeaseRuleError('not_found', LEASE_MESSAGES.notFound);
    const row = this.require(actor.accountId, contractId);
    assertActive(row);
    assertVersion(row.version, input.version);
    const next = applyAcceptedSuggestions(row, cache.items, input);
    Object.assign(row, next);
    row.version += 1;
    row.updatedAt = nowIso();
    return toLeaseContractDto(row);
  }

  async get(actor: Actor, contractId: string): Promise<LeaseContractDto> {
    return toLeaseContractDto(this.require(actor.accountId, contractId));
  }

  async list(actor: Actor, query: ListLeaseContractsQuery): Promise<{ items: LeaseContractDto[] }> {
    const items = this.contracts
      .filter((row) => row.accountId === actor.accountId)
      .filter((row) => query.includeArchived || row.archivedAt === null)
      .filter((row) => !query.unitId || row.unitId === query.unitId)
      .filter((row) => !query.tenancyId || row.tenancyId === query.tenancyId)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id.localeCompare(a.id)))
      .slice(0, query.limit)
      .map(toLeaseContractDto);
    return { items };
  }

  async addAttachment(actor: Actor, contractId: string, input: CreateLeaseAttachmentInput) {
    const contract = this.require(actor.accountId, contractId);
    assertWritable(contract.archivedAt);
    const stamp = nowIso();
    const row: LeaseAttachmentRecord = {
      id: randomUUID(),
      accountId: actor.accountId,
      contractId,
      kind: input.kind,
      title: input.title,
      fileName: input.fileName,
      mimeType: input.mimeType,
      fileSizeBytes: input.fileSizeBytes,
      notes: input.notes ?? null,
      version: 1,
      createdAt: stamp,
      updatedAt: stamp,
      archivedAt: null,
    };
    this.attachments.push(row);
    return toLeaseAttachmentDto(row);
  }

  async listAttachments(actor: Actor, contractId: string) {
    this.require(actor.accountId, contractId);
    const items = this.attachments
      .filter(
        (row) =>
          row.accountId === actor.accountId && row.contractId === contractId && row.archivedAt === null,
      )
      .map(toLeaseAttachmentDto);
    return { items };
  }

  async archiveAttachment(actor: Actor, contractId: string, attachmentId: string, version: number) {
    this.require(actor.accountId, contractId);
    const row = this.attachments.find(
      (item) =>
        item.accountId === actor.accountId && item.contractId === contractId && item.id === attachmentId,
    );
    if (!row) throw new LeaseRuleError('not_found', LEASE_MESSAGES.notFound);
    assertWritable(row.archivedAt);
    assertVersion(row.version, version);
    const stamp = nowIso();
    row.archivedAt = stamp;
    row.updatedAt = stamp;
    row.version += 1;
    return toLeaseAttachmentDto(row);
  }

  private require(accountId: string, contractId: string): LeaseContractRecord {
    const row = this.contracts.find((item) => item.accountId === accountId && item.id === contractId);
    if (!row) throw new LeaseRuleError('not_found', LEASE_MESSAGES.notFound);
    return row;
  }
}
