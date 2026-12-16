-- 005_lease_contracts.sql
-- Faz 05: sözleşme kaydı (bağımsız bölüm + kiracılık) ve isteğe bağlı ek belgeler.
-- Herkese açık URL kolonu yok.

CREATE TABLE IF NOT EXISTS lease_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  unit_id UUID NOT NULL,
  tenancy_id UUID NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE,
  monthly_rent_minor BIGINT NOT NULL CHECK (monthly_rent_minor >= 0),
  currency TEXT NOT NULL CHECK (currency IN ('TRY', 'USD', 'EUR')),
  payment_day INTEGER NOT NULL CHECK (payment_day BETWEEN 1 AND 31),
  deposit_minor BIGINT NOT NULL CHECK (deposit_minor >= 0),
  deposit_refund_status TEXT NOT NULL DEFAULT 'held'
    CHECK (deposit_refund_status IN ('held', 'partially_refunded', 'refunded', 'forfeited')),
  notice_period_days INTEGER NOT NULL CHECK (notice_period_days >= 0 AND notice_period_days <= 3650),
  rent_increase_summary TEXT,
  special_terms TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  CONSTRAINT uq_lease_contracts_id_account UNIQUE (id, account_id),
  CONSTRAINT chk_lease_contracts_date_order CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT fk_lease_contracts_unit_same_account
    FOREIGN KEY (unit_id, account_id) REFERENCES units(id, account_id) ON DELETE RESTRICT,
  CONSTRAINT fk_lease_contracts_tenancy_same_account
    FOREIGN KEY (tenancy_id, account_id) REFERENCES tenancies(id, account_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lease_contracts_active_tenancy
  ON lease_contracts(account_id, tenancy_id)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_lease_contracts_account_unit
  ON lease_contracts(account_id, unit_id, created_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE OR REPLACE FUNCTION lease_contracts_unit_matches_tenancy()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  tenancy_unit uuid;
BEGIN
  SELECT unit_id INTO tenancy_unit
  FROM tenancies
  WHERE id = NEW.tenancy_id AND account_id = NEW.account_id;
  IF tenancy_unit IS NULL OR tenancy_unit <> NEW.unit_id THEN
    RAISE EXCEPTION 'lease contract unit must match tenancy';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lease_contracts_unit_matches_tenancy ON lease_contracts;
CREATE TRIGGER trg_lease_contracts_unit_matches_tenancy
  BEFORE INSERT OR UPDATE OF unit_id, tenancy_id, account_id ON lease_contracts
  FOR EACH ROW
  EXECUTE FUNCTION lease_contracts_unit_matches_tenancy();

CREATE TABLE IF NOT EXISTS lease_contract_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contract_id UUID NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('handover_protocol', 'photo', 'checklist')),
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 20971520),
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  CONSTRAINT fk_lease_contract_attachments_contract
    FOREIGN KEY (contract_id, account_id) REFERENCES lease_contracts(id, account_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lease_contract_attachments_contract
  ON lease_contract_attachments(account_id, contract_id, created_at DESC)
  WHERE archived_at IS NULL;

ALTER TABLE lease_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE lease_contracts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lease_contracts_isolation_policy ON lease_contracts;
CREATE POLICY lease_contracts_isolation_policy ON lease_contracts
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE lease_contract_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE lease_contract_attachments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lease_contract_attachments_isolation_policy ON lease_contract_attachments;
CREATE POLICY lease_contract_attachments_isolation_policy ON lease_contract_attachments
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kiracim_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON lease_contracts, lease_contract_attachments TO kiracim_app;
  END IF;
END
$$;
