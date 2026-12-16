import { ERROR_CODES, LEASE_TERM_EXTRACTION_ENABLED } from '@kiracim/shared';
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
import { AppError } from '../../lib/app-error.js';
import { LEASE_MESSAGES, LeaseRuleError, type LeaseContractRepository } from './lease-contract.repository.js';
import type { Actor } from './lease-contract.types.js';

export class LeaseContractService {
  constructor(private readonly repo: LeaseContractRepository) {}

  create(actor: Actor, input: CreateLeaseContractInput) {
    return this.run(() => this.repo.create(actor, input));
  }

  update(actor: Actor, contractId: string, input: UpdateLeaseContractInput) {
    return this.run(() => this.repo.update(actor, contractId, input));
  }

  archive(actor: Actor, contractId: string, version: number) {
    return this.run(() => this.repo.archive(actor, contractId, version));
  }

  complete(actor: Actor, contractId: string, input: CompleteLeaseContractInput) {
    return this.run(() => this.repo.complete(actor, contractId, input));
  }

  renew(actor: Actor, contractId: string, input: RenewLeaseContractInput) {
    return this.run(() => this.repo.renew(actor, contractId, input));
  }

  earlyTerminate(actor: Actor, contractId: string, input: EarlyTerminateLeaseContractInput) {
    return this.run(() => this.repo.earlyTerminate(actor, contractId, input));
  }

  suggestTerms(actor: Actor, contractId: string, input: RequestLeaseTermSuggestionsInput) {
    if (!LEASE_TERM_EXTRACTION_ENABLED) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 403, LEASE_MESSAGES.extractionDisabled);
    }
    return this.run(() => this.repo.suggestTerms(actor, contractId, input));
  }

  acceptTermSuggestions(
    actor: Actor,
    contractId: string,
    suggestionId: string,
    input: AcceptLeaseTermSuggestionsInput,
  ) {
    if (!LEASE_TERM_EXTRACTION_ENABLED) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 403, LEASE_MESSAGES.extractionDisabled);
    }
    return this.run(() => this.repo.acceptTermSuggestions(actor, contractId, suggestionId, input));
  }

  get(actor: Actor, contractId: string) {
    return this.run(() => this.repo.get(actor, contractId));
  }

  list(actor: Actor, query: ListLeaseContractsQuery) {
    return this.run(() => this.repo.list(actor, query));
  }

  addAttachment(actor: Actor, contractId: string, input: CreateLeaseAttachmentInput) {
    return this.run(() => this.repo.addAttachment(actor, contractId, input));
  }

  listAttachments(actor: Actor, contractId: string) {
    return this.run(() => this.repo.listAttachments(actor, contractId));
  }

  archiveAttachment(actor: Actor, contractId: string, attachmentId: string, version: number) {
    return this.run(() => this.repo.archiveAttachment(actor, contractId, attachmentId, version));
  }

  private async run<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (err) {
      if (err instanceof LeaseRuleError) {
        if (err.kind === 'not_found') throw new AppError(ERROR_CODES.NOT_FOUND, 404, err.message);
        if (err.kind === 'conflict') throw new AppError(ERROR_CODES.CONFLICT, 409, err.message);
        if (err.kind === 'forbidden') throw new AppError(ERROR_CODES.FORBIDDEN, 403, err.message);
        if (err.kind === 'rate_limited') throw new AppError(ERROR_CODES.RATE_LIMITED, 429, err.message);
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, err.message);
      }
      throw err;
    }
  }
}
