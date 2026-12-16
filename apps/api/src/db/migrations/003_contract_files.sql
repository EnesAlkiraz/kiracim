-- 003_contract_files.sql
-- Faz 05: özel nesne depolama meta verisi. Dosya baytı burada tutulmaz; herkese açık URL kolonu yok.

CREATE TABLE IF NOT EXISTS contract_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  object_key TEXT NOT NULL,
  sanitized_object_key TEXT,
  original_sha256 TEXT,
  declared_size_bytes INTEGER NOT NULL CHECK (declared_size_bytes > 0 AND declared_size_bytes <= 20971520),
  stored_size_bytes INTEGER CHECK (stored_size_bytes IS NULL OR (stored_size_bytes > 0 AND stored_size_bytes <= 20971520)),
  content_type TEXT NOT NULL DEFAULT 'application/pdf' CHECK (content_type = 'application/pdf'),
  status TEXT NOT NULL DEFAULT 'pending_upload' CHECK (status IN ('pending_upload', 'pending_scan', 'ready', 'rejected')),
  rejection_code TEXT,
  active_content_neutralized BOOLEAN NOT NULL DEFAULT false,
  upload_expires_at TIMESTAMPTZ NOT NULL,
  scan_completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_contract_files_object_key UNIQUE (object_key),
  CONSTRAINT uq_contract_files_sanitized_key UNIQUE (sanitized_object_key),
  CONSTRAINT chk_contract_files_sha256 CHECK (original_sha256 IS NULL OR original_sha256 ~ '^[0-9a-f]{64}$')
);

CREATE INDEX IF NOT EXISTS idx_contract_files_account_created
  ON contract_files(account_id, created_at DESC, id DESC);

CREATE OR REPLACE FUNCTION contract_files_immutable_original()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.original_sha256 IS NOT NULL AND (
    NEW.object_key IS DISTINCT FROM OLD.object_key OR
    NEW.original_sha256 IS DISTINCT FROM OLD.original_sha256 OR
    NEW.stored_size_bytes IS DISTINCT FROM OLD.stored_size_bytes OR
    NEW.sanitized_object_key IS DISTINCT FROM OLD.sanitized_object_key OR
    NEW.declared_size_bytes IS DISTINCT FROM OLD.declared_size_bytes OR
    NEW.content_type IS DISTINCT FROM OLD.content_type
  ) THEN
    RAISE EXCEPTION 'original contract file is immutable';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_contract_files_immutable_original ON contract_files;
CREATE TRIGGER trg_contract_files_immutable_original
  BEFORE UPDATE ON contract_files
  FOR EACH ROW
  EXECUTE FUNCTION contract_files_immutable_original();

ALTER TABLE contract_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE contract_files FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS contract_files_isolation_policy ON contract_files;
CREATE POLICY contract_files_isolation_policy ON contract_files
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kiracim_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON contract_files TO kiracim_app;
  END IF;
END
$$;
