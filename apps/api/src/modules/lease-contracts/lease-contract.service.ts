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
import { bumpInsightsRevision } from '../insights/insights-revision.js';
import { LEASE_MESSAGES, LeaseRuleError, type LeaseContractRepository } from './lease-contract.repository.js';
import type { Actor } from './lease-contract.types.js';

export class LeaseContractService {
  constructor(private readonly repo: LeaseContractRepository) {}

  create(actor: Actor, input: CreateLeaseContractInput) {
    return this.run(actor, () => this.repo.create(actor, input), true);
  }

  update(actor: Actor, contractId: string, input: UpdateLeaseContractInput) {
    return this.run(actor, () => this.repo.update(actor, contractId, input), true);
  }

  archive(actor: Actor, contractId: string, version: number) {
    return this.run(actor, () => this.repo.archive(actor, contractId, version), true);
  }

  complete(actor: Actor, contractId: string, input: CompleteLeaseContractInput) {
    return this.run(actor, () => this.repo.complete(actor, contractId, input), true);
  }

  renew(actor: Actor, contractId: string, input: RenewLeaseContractInput) {
    return this.run(actor, () => this.repo.renew(actor, contractId, input), true);
  }

  earlyTerminate(actor: Actor, contractId: string, input: EarlyTerminateLeaseContractInput) {
    return this.run(actor, () => this.repo.earlyTerminate(actor, contractId, input), true);
  }

  suggestTerms(actor: Actor, contractId: string, input: RequestLeaseTermSuggestionsInput) {
    if (!LEASE_TERM_EXTRACTION_ENABLED) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 403, LEASE_MESSAGES.extractionDisabled);
    }
    return this.run(actor, () => this.repo.suggestTerms(actor, contractId, input));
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
    return this.run(actor, () =>
      this.repo.acceptTermSuggestions(actor, contractId, suggestionId, input),
    );
  }

  get(actor: Actor, contractId: string) {
    return this.run(actor, () => this.repo.get(actor, contractId));
  }

  list(actor: Actor, query: ListLeaseContractsQuery) {
    return this.run(actor, () => this.repo.list(actor, query));
  }

  addAttachment(actor: Actor, contractId: string, input: CreateLeaseAttachmentInput) {
    return this.run(actor, () => this.repo.addAttachment(actor, contractId, input), true);
  }

  listAttachments(actor: Actor, contractId: string) {
    return this.run(actor, () => this.repo.listAttachments(actor, contractId));
  }

  archiveAttachment(actor: Actor, contractId: string, attachmentId: string, version: number) {
    return this.run(
      actor,
      () => this.repo.archiveAttachment(actor, contractId, attachmentId, version),
      true,
    );
  }

  private async run<T>(actor: Actor, work: () => Promise<T>, invalidateInsights = false): Promise<T> {
    try {
      const result = await work();
      if (invalidateInsights) {
        bumpInsightsRevision(actor.accountId);
      }
      return result;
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
