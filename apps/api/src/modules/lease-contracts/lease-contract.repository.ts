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
import type {
  Actor,
  LeaseAttachmentDto,
  LeaseContractDto,
  LeaseTermSuggestionBatchDto,
} from './lease-contract.types.js';

export type LeaseErrorKind = 'not_found' | 'conflict' | 'validation' | 'forbidden' | 'rate_limited';

export class LeaseRuleError extends Error {
  constructor(
    public readonly kind: LeaseErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'LeaseRuleError';
  }
}

export const LEASE_MESSAGES = {
  notFound: 'Kayıt bulunamadı.',
  version: 'Kayıt başka bir işlemle güncellendi. Yenileyip tekrar deneyin.',
  archived: 'Arşivlenmiş kayıt güncellenemez.',
  unitMismatch: 'Sözleşme, kiracılığın bağımsız bölümü ile eşleşmelidir.',
  inactiveParty: 'Arşivlenmiş bölüm veya kiracılık ile sözleşme açılamaz.',
  duplicate: 'Bu kiracılık için kayıtlı bir sözleşme zaten var.',
  emptyUpdate: 'Güncellenecek bir alan yok.',
  dateOrder: 'Bitiş tarihi başlangıç tarihinden önce olamaz.',
  inactiveLifecycle: 'Yalnızca yürürlükteki sözleşme bu işlemi kabul eder.',
  unverified: 'Doğrulanmamış alan onaysız kesinleşmez.',
  completeEarly: 'Bitiş tarihinden önce sonlandırma erken fesihtir.',
  earlyWindow: 'Erken fesih, kayıtlı bitişten önce olmalıdır.',
  renewStart: 'Yenileme başlangıcı önceki başlangıçtan önce olamaz.',
  renewOverlap: 'Yenileme, önceki sözleşmenin bitişinden önce başlayamaz.',
  kvkkRequired: 'KVKK onayı olmadan metin çıkarımı yapılmaz.',
  fileNotReady: 'Çıkarım için dosya hazır değil.',
  extractionQuota: 'Aylık metin çıkarımı kotası doldu.',
  suggestionField: 'Seçilen alan için doğrulanmamış öneri yok.',
  extractionDisabled: 'Metin çıkarımı ayrı ADR ve KVKK onayı olmadan yapılmaz.',
} as const;

export interface LeaseContractRepository {
  create(actor: Actor, input: CreateLeaseContractInput): Promise<LeaseContractDto>;
  update(actor: Actor, contractId: string, input: UpdateLeaseContractInput): Promise<LeaseContractDto>;
  archive(actor: Actor, contractId: string, version: number): Promise<LeaseContractDto>;
  complete(actor: Actor, contractId: string, input: CompleteLeaseContractInput): Promise<LeaseContractDto>;
  renew(actor: Actor, contractId: string, input: RenewLeaseContractInput): Promise<LeaseContractDto>;
  earlyTerminate(
    actor: Actor,
    contractId: string,
    input: EarlyTerminateLeaseContractInput,
  ): Promise<LeaseContractDto>;
  suggestTerms(
    actor: Actor,
    contractId: string,
    input: RequestLeaseTermSuggestionsInput,
  ): Promise<LeaseTermSuggestionBatchDto>;
  acceptTermSuggestions(
    actor: Actor,
    contractId: string,
    suggestionId: string,
    input: AcceptLeaseTermSuggestionsInput,
  ): Promise<LeaseContractDto>;
  get(actor: Actor, contractId: string): Promise<LeaseContractDto>;
  list(actor: Actor, query: ListLeaseContractsQuery): Promise<{ items: LeaseContractDto[] }>;
  addAttachment(
    actor: Actor,
    contractId: string,
    input: CreateLeaseAttachmentInput,
  ): Promise<LeaseAttachmentDto>;
  listAttachments(actor: Actor, contractId: string): Promise<{ items: LeaseAttachmentDto[] }>;
  archiveAttachment(
    actor: Actor,
    contractId: string,
    attachmentId: string,
    version: number,
  ): Promise<LeaseAttachmentDto>;
}
