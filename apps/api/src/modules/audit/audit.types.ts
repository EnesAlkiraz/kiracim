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
  | 'account_deletion_requested';

export interface AuditLogInput {
  accountId: string;
  actorUserId?: string;
  eventType: AuditEventType;
  correlationId?: string;
  metadata?: Record<string, string | number | boolean>;
}
