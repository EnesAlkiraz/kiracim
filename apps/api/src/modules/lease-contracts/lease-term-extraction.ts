import {
  LEASE_EXTRACTION_KVKK_POLICY_VERSION,
  LEASE_SOURCED_FIELDS,
  LEASE_SUGGESTION_UNVERIFIED_LABEL,
  type LeaseSourcedField,
  type RequestLeaseTermSuggestionsInput,
} from '@kiracim/shared';
import { LEASE_MESSAGES, LeaseRuleError } from './lease-contract.repository.js';
import type { Actor, LeaseTermSuggestionBatchDto, LeaseTermSuggestionItem } from './lease-contract.types.js';

/** Çıkarıcıya dosya baytı verilmez; yalnız özet ve istenen sayfa numaraları gider. */
export interface LeaseTermExtractionRequest {
  fileSha256: string;
  pageNumbers: number[];
}

export interface LeaseTermExtractor {
  extract(
    request: LeaseTermExtractionRequest,
  ): Promise<Array<{ field: string; value: string | number | null }>>;
}

export const noopLeaseTermExtractor: LeaseTermExtractor = {
  async extract() {
    return [];
  },
};

export interface ExtractionCacheRow {
  id: string;
  fileSha256: string;
  pageNumbers: number[];
  items: LeaseTermSuggestionItem[];
}

interface ExtractionDeps {
  assertContract(actor: Actor, contractId: string): Promise<void>;
  recordConsent(actor: Actor, policyVersion: string): Promise<void>;
  findReadyFile(actor: Actor, fileId: string): Promise<{ sha256: string } | null>;
  readCache(actor: Actor, fileSha256: string): Promise<ExtractionCacheRow | null>;
  consumeQuota(actor: Actor): Promise<boolean>;
  writeCache(
    actor: Actor,
    fileSha256: string,
    pageNumbers: number[],
    items: LeaseTermSuggestionItem[],
  ): Promise<ExtractionCacheRow>;
  saveSuggestion(
    actor: Actor,
    contractId: string,
    fileId: string,
    cache: ExtractionCacheRow,
  ): Promise<{ id: string }>;
  extract: LeaseTermExtractor['extract'];
}

function isSourcedField(value: string): value is LeaseSourcedField {
  return (LEASE_SOURCED_FIELDS as readonly string[]).includes(value);
}

export function readStoredSuggestions(value: unknown): LeaseTermSuggestionItem[] {
  const raw = typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
  if (!Array.isArray(raw)) return [];
  const entries: Array<{ field: string; value: string | number | null }> = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as { field?: unknown; value?: unknown };
    if (typeof record.field !== 'string') continue;
    if (record.value === null || record.value === undefined) {
      entries.push({ field: record.field, value: null });
      continue;
    }
    if (typeof record.value !== 'string' && typeof record.value !== 'number') continue;
    entries.push({ field: record.field, value: record.value });
  }
  return normalizeSuggestionItems(entries);
}

export function normalizeSuggestionItems(
  raw: ReadonlyArray<{ field: string; value: string | number | null }>,
): LeaseTermSuggestionItem[] {
  const seen = new Set<LeaseSourcedField>();
  const items: LeaseTermSuggestionItem[] = [];
  for (const entry of raw) {
    if (!isSourcedField(entry.field) || seen.has(entry.field)) continue;
    if (entry.value !== null && typeof entry.value !== 'string' && typeof entry.value !== 'number') continue;
    seen.add(entry.field);
    items.push({
      field: entry.field,
      value: entry.value,
      source: 'extracted_unverified',
      verified: false,
      verificationLabel: LEASE_SUGGESTION_UNVERIFIED_LABEL,
    });
  }
  return items;
}

function present(
  suggestionId: string,
  contractId: string,
  fileId: string,
  cache: ExtractionCacheRow,
  cached: boolean,
): LeaseTermSuggestionBatchDto {
  return {
    id: suggestionId,
    contractId,
    fileId,
    fileSha256: cache.fileSha256,
    pageNumbers: cache.pageNumbers,
    cached,
    items: cache.items.map((item) => ({
      ...item,
      source: 'extracted_unverified',
      verified: false,
      verificationLabel: LEASE_SUGGESTION_UNVERIFIED_LABEL,
    })),
  };
}

export async function executeTermExtraction(
  actor: Actor,
  contractId: string,
  input: RequestLeaseTermSuggestionsInput,
  deps: ExtractionDeps,
): Promise<LeaseTermSuggestionBatchDto> {
  if (input.kvkkConsent !== true) {
    throw new LeaseRuleError('forbidden', LEASE_MESSAGES.kvkkRequired);
  }
  await deps.assertContract(actor, contractId);
  await deps.recordConsent(actor, LEASE_EXTRACTION_KVKK_POLICY_VERSION);
  const file = await deps.findReadyFile(actor, input.fileId);
  if (!file) throw new LeaseRuleError('not_found', LEASE_MESSAGES.notFound);
  if (!file.sha256) throw new LeaseRuleError('validation', LEASE_MESSAGES.fileNotReady);

  const pages = [...input.pageNumbers].sort((left, right) => left - right);
  const existing = await deps.readCache(actor, file.sha256);
  if (existing) {
    const suggestion = await deps.saveSuggestion(actor, contractId, input.fileId, existing);
    return present(suggestion.id, contractId, input.fileId, existing, true);
  }

  const allowed = await deps.consumeQuota(actor);
  if (!allowed) throw new LeaseRuleError('rate_limited', LEASE_MESSAGES.extractionQuota);

  const extracted = await deps.extract({ fileSha256: file.sha256, pageNumbers: pages });
  const items = normalizeSuggestionItems(extracted);
  let cache: ExtractionCacheRow;
  try {
    cache = await deps.writeCache(actor, file.sha256, pages, items);
  } catch (err) {
    if (err instanceof LeaseRuleError && err.kind === 'conflict') {
      const winner = await deps.readCache(actor, file.sha256);
      if (!winner) throw err;
      cache = winner;
    } else {
      throw err;
    }
  }
  const suggestion = await deps.saveSuggestion(actor, contractId, input.fileId, cache);
  return present(suggestion.id, contractId, input.fileId, cache, false);
}
