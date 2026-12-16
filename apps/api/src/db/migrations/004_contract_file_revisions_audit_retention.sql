-- 004_contract_file_revisions_audit_retention.sql
-- Faz 05: revizyon, belge türü, denetim kaydı, saklama ve imha.
-- Yedek döngüsü 30 gündür (CONTRACT_FILE_BACKUP_RETENTION_DAYS).

ALTER TABLE contract_files
  ADD COLUMN document_kind TEXT NOT NULL DEFAULT 'contract',
  ADD COLUMN capture_source TEXT NOT NULL DEFAULT 'direct_upload',
  ADD COLUMN version_group_id UUID,
  ADD COLUMN version_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN supersedes_file_id UUID,
  ADD COLUMN parent_file_id UUID;

UPDATE contract_files SET version_group_id = id WHERE version_group_id IS NULL;

ALTER TABLE contract_files
  ALTER COLUMN version_group_id SET NOT NULL;

ALTER TABLE contract_files
  ADD CONSTRAINT chk_contract_files_document_kind
    CHECK (document_kind IN ('contract', 'amendment', 'supplementary_protocol')),
  ADD CONSTRAINT chk_contract_files_capture_source
    CHECK (capture_source IN ('direct_upload', 'camera_scan')),
  ADD CONSTRAINT chk_contract_files_version_number
    CHECK (version_number >= 1),
  ADD CONSTRAINT chk_contract_files_contract_has_no_parent
    CHECK (document_kind <> 'contract' OR parent_file_id IS NULL),
  ADD CONSTRAINT fk_contract_files_supersedes
    FOREIGN KEY (supersedes_file_id) REFERENCES contract_files(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_contract_files_parent
    FOREIGN KEY (parent_file_id) REFERENCES contract_files(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX uq_contract_files_version
  ON contract_files(version_group_id, version_number);

CREATE INDEX idx_contract_files_parent
  ON contract_files(account_id, parent_file_id);

CREATE OR REPLACE FUNCTION contract_files_before_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  parent_kind text;
  prev_group uuid;
  prev_kind text;
  prev_version integer;
  prev_parent uuid;
BEGIN
  IF NEW.version_group_id IS NULL THEN
    NEW.version_group_id := NEW.id;
  END IF;

  IF NEW.parent_file_id IS NOT NULL THEN
    SELECT document_kind INTO parent_kind
    FROM contract_files
    WHERE id = NEW.parent_file_id AND account_id = NEW.account_id;
    IF parent_kind IS NULL OR parent_kind <> 'contract' OR NEW.document_kind = 'contract' THEN
      RAISE EXCEPTION 'amendment must reference a contract';
    END IF;
  END IF;

  IF NEW.supersedes_file_id IS NOT NULL THEN
    SELECT version_group_id, document_kind, version_number, parent_file_id
      INTO prev_group, prev_kind, prev_version, prev_parent
    FROM contract_files
    WHERE id = NEW.supersedes_file_id AND account_id = NEW.account_id;
    IF prev_group IS NULL
      OR prev_group <> NEW.version_group_id
      OR prev_kind <> NEW.document_kind
      OR prev_version <> NEW.version_number - 1
      OR prev_parent IS DISTINCT FROM NEW.parent_file_id THEN
      RAISE EXCEPTION 'revision chain broken';
    END IF;
  ELSIF NEW.version_number <> 1 THEN
    RAISE EXCEPTION 'first version must be 1';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_contract_files_before_insert ON contract_files;
CREATE TRIGGER trg_contract_files_before_insert
  BEFORE INSERT ON contract_files
  FOR EACH ROW
  EXECUTE FUNCTION contract_files_before_insert();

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
    NEW.content_type IS DISTINCT FROM OLD.content_type OR
    NEW.document_kind IS DISTINCT FROM OLD.document_kind OR
    NEW.capture_source IS DISTINCT FROM OLD.capture_source OR
    NEW.version_group_id IS DISTINCT FROM OLD.version_group_id OR
    NEW.version_number IS DISTINCT FROM OLD.version_number
  ) THEN
    RAISE EXCEPTION 'original contract file is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TABLE contract_file_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  file_id UUID NOT NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('view', 'download', 'update', 'delete')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_contract_file_audit_file
  ON contract_file_audit_events(account_id, file_id, created_at, id);

CREATE OR REPLACE FUNCTION contract_file_audit_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'contract file audit is append-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_contract_file_audit_no_update ON contract_file_audit_events;
CREATE TRIGGER trg_contract_file_audit_no_update
  BEFORE UPDATE ON contract_file_audit_events
  FOR EACH ROW
  EXECUTE FUNCTION contract_file_audit_append_only();

ALTER TABLE contract_file_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE contract_file_audit_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS contract_file_audit_isolation_policy ON contract_file_audit_events;
CREATE POLICY contract_file_audit_isolation_policy ON contract_file_audit_events
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

-- Hesap silindikten sonra da imha kuyruğu okunabilsin diye bu tabloda RLS yok.
-- İçinde dosya baytı yoktur; yalnızca opak nesne anahtarları tutulur.
CREATE TABLE contract_file_destructions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL,
  file_id UUID NOT NULL,
  object_key TEXT NOT NULL,
  sanitized_object_key TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('file_deleted', 'account_deleted')),
  live_purged_at TIMESTAMPTZ,
  backup_purge_after TIMESTAMPTZ NOT NULL,
  backup_purged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_contract_file_destructions_backup_after
    CHECK (backup_purge_after >= created_at)
);

CREATE INDEX idx_contract_file_destructions_due
  ON contract_file_destructions(created_at)
  WHERE live_purged_at IS NULL OR backup_purged_at IS NULL;

CREATE OR REPLACE FUNCTION contract_files_enqueue_destruction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  delete_reason text;
BEGIN
  delete_reason := NULLIF(current_setting('app.contract_file_delete_reason', true), '');
  IF delete_reason IS NULL OR delete_reason NOT IN ('file_deleted', 'account_deleted') THEN
    delete_reason := 'account_deleted';
  END IF;
  INSERT INTO contract_file_destructions (
    account_id, file_id, object_key, sanitized_object_key, reason, backup_purge_after
  ) VALUES (
    OLD.account_id,
    OLD.id,
    OLD.object_key,
    OLD.sanitized_object_key,
    delete_reason,
    now() + make_interval(days => 30)
  );
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_contract_files_enqueue_destruction ON contract_files;
CREATE TRIGGER trg_contract_files_enqueue_destruction
  BEFORE DELETE ON contract_files
  FOR EACH ROW
  EXECUTE FUNCTION contract_files_enqueue_destruction();

CREATE OR REPLACE FUNCTION contract_file_destructions_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.account_id IS DISTINCT FROM OLD.account_id
    OR NEW.file_id IS DISTINCT FROM OLD.file_id
    OR NEW.object_key IS DISTINCT FROM OLD.object_key
    OR NEW.sanitized_object_key IS DISTINCT FROM OLD.sanitized_object_key
    OR NEW.reason IS DISTINCT FROM OLD.reason
    OR NEW.backup_purge_after IS DISTINCT FROM OLD.backup_purge_after
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR (OLD.live_purged_at IS NOT NULL AND NEW.live_purged_at IS DISTINCT FROM OLD.live_purged_at)
    OR (OLD.backup_purged_at IS NOT NULL AND NEW.backup_purged_at IS DISTINCT FROM OLD.backup_purged_at)
  THEN
    RAISE EXCEPTION 'destruction queue only accepts purge timestamps';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_contract_file_destructions_guard ON contract_file_destructions;
CREATE TRIGGER trg_contract_file_destructions_guard
  BEFORE UPDATE ON contract_file_destructions
  FOR EACH ROW
  EXECUTE FUNCTION contract_file_destructions_guard();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kiracim_app') THEN
    GRANT SELECT, INSERT ON contract_file_audit_events TO kiracim_app;
    GRANT SELECT, UPDATE ON contract_file_destructions TO kiracim_app;
  END IF;
END
$$;
