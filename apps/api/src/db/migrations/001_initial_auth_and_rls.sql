-- 001_initial_auth_and_rls.sql
-- Kiracım: Temel kimlik doğrulama, oturum, denetim ve RLS şeması (ADR-002)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_deletion', 'deleted')),
  deletion_requested_at TIMESTAMPTZ,
  deletion_scheduled_for TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner')),
  email_verified_at TIMESTAMPTZ,
  totp_secret_encrypted TEXT,
  totp_enabled BOOLEAN NOT NULL DEFAULT false,
  recovery_codes_hash JSONB NOT NULL DEFAULT '[]'::jsonb,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_account_id ON users(account_id);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  device_name TEXT NOT NULL DEFAULT 'Bilinmeyen Cihaz',
  ip_masked TEXT,
  user_agent TEXT,
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  rotated_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoke_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sessions_account_user ON sessions(account_id, user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_family_id ON sessions(family_id);

CREATE TABLE IF NOT EXISTS verification_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('email_verify', 'password_reset')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_verification_tokens_account ON verification_tokens(account_id, user_id, purpose);

CREATE TABLE IF NOT EXISTS audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  correlation_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_events_account_created ON audit_events(account_id, created_at DESC);

-- Append-only kuralı: audit_events satırları güncellenemez
CREATE OR REPLACE FUNCTION fn_prevent_audit_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_events tablosu eklemeli (append-only) yapıdadır; güncelleme yasaktır.';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_events_no_update ON audit_events;
CREATE TRIGGER trg_audit_events_no_update
  BEFORE UPDATE ON audit_events
  FOR EACH ROW
  EXECUTE FUNCTION fn_prevent_audit_update();

-- Zorunlu Row Level Security (ADR-002)
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS accounts_isolation_policy ON accounts;
CREATE POLICY accounts_isolation_policy ON accounts
  USING (id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS users_isolation_policy ON users;
CREATE POLICY users_isolation_policy ON users
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sessions_isolation_policy ON sessions;
CREATE POLICY sessions_isolation_policy ON sessions
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE verification_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE verification_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS verification_tokens_isolation_policy ON verification_tokens;
CREATE POLICY verification_tokens_isolation_policy ON verification_tokens
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_events_isolation_policy ON audit_events;
CREATE POLICY audit_events_isolation_policy ON audit_events
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

-- Ön-kimlik doğrulama işlemleri için kapsamı daraltılmış SECURITY DEFINER fonksiyonlar
-- Böylece kiracim_app rolü tablolarda RLS politikalarını asla atlayamaz.

CREATE OR REPLACE FUNCTION fn_auth_register_account(
  p_email TEXT,
  p_full_name TEXT,
  p_phone TEXT,
  p_password_hash TEXT,
  p_recovery_codes_hash JSONB
)
RETURNS TABLE(account_id UUID, user_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account_id UUID;
  v_user_id UUID;
BEGIN
  INSERT INTO accounts (name)
  VALUES (p_full_name)
  RETURNING id INTO v_account_id;

  INSERT INTO users (account_id, email, full_name, phone, password_hash, role, recovery_codes_hash)
  VALUES (v_account_id, lower(trim(p_email)), p_full_name, p_phone, p_password_hash, 'owner', p_recovery_codes_hash)
  RETURNING id INTO v_user_id;

  RETURN QUERY SELECT v_account_id, v_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION fn_auth_lookup_by_email(p_email TEXT)
RETURNS TABLE(
  user_id UUID,
  account_id UUID,
  email TEXT,
  full_name TEXT,
  password_hash TEXT,
  role TEXT,
  email_verified_at TIMESTAMPTZ,
  totp_enabled BOOLEAN,
  totp_secret_encrypted TEXT,
  recovery_codes_hash JSONB,
  failed_login_attempts INTEGER,
  locked_until TIMESTAMPTZ,
  account_status TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u.id,
    u.account_id,
    u.email,
    u.full_name,
    u.password_hash,
    u.role,
    u.email_verified_at,
    u.totp_enabled,
    u.totp_secret_encrypted,
    u.recovery_codes_hash,
    u.failed_login_attempts,
    u.locked_until,
    a.status
  FROM users u
  JOIN accounts a ON a.id = u.account_id
  WHERE u.email = lower(trim(p_email))
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION fn_auth_lookup_session_by_hash(p_token_hash TEXT)
RETURNS TABLE(
  session_id UUID,
  account_id UUID,
  user_id UUID,
  family_id UUID,
  expires_at TIMESTAMPTZ,
  rotated_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  email TEXT,
  role TEXT,
  account_status TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    s.id,
    s.account_id,
    s.user_id,
    s.family_id,
    s.expires_at,
    s.rotated_at,
    s.revoked_at,
    u.email,
    u.role,
    a.status
  FROM sessions s
  JOIN users u ON u.id = s.user_id
  JOIN accounts a ON a.id = s.account_id
  WHERE s.refresh_token_hash = p_token_hash
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION fn_auth_lookup_verification_token(p_token_hash TEXT, p_purpose TEXT)
RETURNS TABLE(
  token_id UUID,
  account_id UUID,
  user_id UUID,
  expires_at TIMESTAMPTZ,
  used_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, account_id, user_id, expires_at, used_at
  FROM verification_tokens
  WHERE token_hash = p_token_hash AND purpose = p_purpose
  LIMIT 1;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kiracim_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON accounts, users, sessions, verification_tokens, audit_events TO kiracim_app;
    GRANT EXECUTE ON FUNCTION fn_auth_register_account(TEXT, TEXT, TEXT, TEXT, JSONB) TO kiracim_app;
    GRANT EXECUTE ON FUNCTION fn_auth_lookup_by_email(TEXT) TO kiracim_app;
    GRANT EXECUTE ON FUNCTION fn_auth_lookup_session_by_hash(TEXT) TO kiracim_app;
    GRANT EXECUTE ON FUNCTION fn_auth_lookup_verification_token(TEXT, TEXT) TO kiracim_app;
  END IF;
END
$$;
