export type AuditEventType =
  | 'account_registered'
  | 'email_verified'
  | 'login_succeeded'
  | 'login_failed'
  | 'login_locked'
  | 'token_refreshed'
  | 'token_reuse_detected'
  | 'logout'
  | 'session_revoked'
  | 'password_reset_requested'
  | 'password_reset_completed'
  | 'account_recovered'
  | 'mfa_enabled'
  | 'mfa_disabled'
  | 'account_export_requested'
  | 'account_deletion_requested'
  | 'tenant_updated'
  | 'tenant_archived'
  | 'property_archived'
  | 'tenancy_created'
  | 'tenancy_updated'
  | 'tenancy_ended'
  | 'tenancy_archived'
  | 'portfolio_imported'
  | 'portfolio_import_rolled_back';

export interface AuditLogInput {
  accountId: string;
  actorUserId?: string;
  eventType: AuditEventType;
  correlationId?: string;
  metadata?: Record<string, string | number | boolean>;
}
