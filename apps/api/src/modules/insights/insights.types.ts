export interface Actor {
  accountId: string;
  userId: string;
  correlationId: string;
}

export interface ExportAuditRecord {
  accountId: string;
  userId: string;
  report: string;
  format: string;
  correlationId: string;
  createdAt: string;
}