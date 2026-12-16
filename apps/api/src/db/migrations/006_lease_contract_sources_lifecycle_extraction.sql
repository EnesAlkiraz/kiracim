-- 006_lease_contract_sources_lifecycle_extraction.sql
-- Faz 05: alan kaynağı, bitir/yenile/erken fesih, metin önerisi önbelleği ve kotası.
-- Çıkarım kapısı uygulama katmanındadır; ADR ve KVKK onayı yoksa satır yazılmaz.

CREATE OR REPLACE FUNCTION lease_field_sources_valid(sources jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_typeof(sources) = 'object'
    AND (SELECT count(*) FROM jsonb_object_keys(sources)) = 10
    AND sources ?& ARRAY[
      'startDate', 'endDate', 'monthlyRentMinor', 'currency', 'paymentDay',
      'depositMinor', 'depositRefundStatus', 'noticePeriodDays',
      'rentIncreaseSummary', 'specialTerms'
    ]
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_each_text(sources) AS entry
      WHERE entry.value NOT IN ('user_entered', 'contract_clause', 'extracted_unverified')
    );
$$;

ALTER TABLE lease_contracts
  ADD COLUMN IF NOT EXISTS field_sources JSONB NOT NULL DEFAULT '{
    "startDate":"user_entered",
    "endDate":"user_entered",
    "monthlyRentMinor":"user_entered",
    "currency":"user_entered",
    "paymentDay":"user_entered",
    "depositMinor":"user_entered",
    "depositRefundStatus":"user_entered",
    "noticePeriodDays":"user_entered",
    "rentIncreaseSummary":"user_entered",
    "specialTerms":"user_entered"
  }'::jsonb,
  ADD COLUMN IF NOT EXISTS lifecycle_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS predecessor_contract_id UUID,
  ADD COLUMN IF NOT EXISTS successor_contract_id UUID,
  ADD COLUMN IF NOT EXISTS completed_on DATE,
  ADD COLUMN IF NOT EXISTS terminated_on DATE,
  ADD COLUMN IF NOT EXISTS termination_reason TEXT;

ALTER TABLE lease_contracts DROP CONSTRAINT IF EXISTS chk_lease_contracts_field_sources;
ALTER TABLE lease_contracts
  ADD CONSTRAINT chk_lease_contracts_field_sources
  CHECK (lease_field_sources_valid(field_sources));

ALTER TABLE lease_contracts DROP CONSTRAINT IF EXISTS chk_lease_contracts_lifecycle_status;
ALTER TABLE lease_contracts
  ADD CONSTRAINT chk_lease_contracts_lifecycle_status
  CHECK (lifecycle_status IN ('active', 'completed', 'renewed', 'early_terminated'));

ALTER TABLE lease_contracts DROP CONSTRAINT IF EXISTS chk_lease_contracts_lifecycle_dates;
ALTER TABLE lease_contracts
  ADD CONSTRAINT chk_lease_contracts_lifecycle_dates
  CHECK (
    (
      lifecycle_status = 'active'
      AND completed_on IS NULL
      AND terminated_on IS NULL
      AND termination_reason IS NULL
      AND successor_contract_id IS NULL
    )
    OR (
      lifecycle_status = 'renewed'
      AND completed_on IS NULL
      AND terminated_on IS NULL
      AND termination_reason IS NULL
    )
    OR (
      lifecycle_status = 'completed'
      AND completed_on IS NOT NULL
      AND terminated_on IS NULL
      AND termination_reason IS NULL
      AND end_date IS NOT NULL
      AND completed_on >= end_date
    )
    OR (
      lifecycle_status = 'early_terminated'
      AND terminated_on IS NOT NULL
      AND completed_on IS NULL
      AND end_date = terminated_on
    )
  );

ALTER TABLE lease_contracts DROP CONSTRAINT IF EXISTS chk_lease_contracts_termination_reason_len;
ALTER TABLE lease_contracts
  ADD CONSTRAINT chk_lease_contracts_termination_reason_len
  CHECK (termination_reason IS NULL OR char_length(termination_reason) <= 1000);

ALTER TABLE lease_contracts DROP CONSTRAINT IF EXISTS fk_lease_contracts_predecessor;
ALTER TABLE lease_contracts
  ADD CONSTRAINT fk_lease_contracts_predecessor
  FOREIGN KEY (predecessor_contract_id, account_id)
  REFERENCES lease_contracts (id, account_id)
  ON DELETE RESTRICT;

ALTER TABLE lease_contracts DROP CONSTRAINT IF EXISTS fk_lease_contracts_successor;
ALTER TABLE lease_contracts
  ADD CONSTRAINT fk_lease_contracts_successor
  FOREIGN KEY (successor_contract_id, account_id)
  REFERENCES lease_contracts (id, account_id)
  ON DELETE RESTRICT;

DROP INDEX IF EXISTS uq_lease_contracts_active_tenancy;
CREATE UNIQUE INDEX IF NOT EXISTS uq_lease_contracts_active_tenancy
  ON lease_contracts (account_id, tenancy_id)
  WHERE lifecycle_status = 'active' AND archived_at IS NULL;

CREATE TABLE IF NOT EXISTS lease_extraction_consents (
  account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  granted_by_user_id UUID,
  policy_version TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lease_extraction_usage (
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  period_month DATE NOT NULL,
  used_count INTEGER NOT NULL CHECK (used_count >= 0),
  PRIMARY KEY (account_id, period_month)
);

CREATE TABLE IF NOT EXISTS lease_term_extraction_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  file_sha256 TEXT NOT NULL CHECK (file_sha256 ~ '^[0-9a-f]{64}$'),
  page_numbers INTEGER[] NOT NULL,
  suggestions JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_lease_term_extraction_cache_sha UNIQUE (account_id, file_sha256),
  CONSTRAINT uq_lease_term_extraction_cache_account UNIQUE (id, account_id)
);

CREATE TABLE IF NOT EXISTS lease_term_suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contract_id UUID NOT NULL,
  cache_id UUID NOT NULL,
  file_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_lease_term_suggestions_account UNIQUE (id, account_id),
  CONSTRAINT fk_lease_term_suggestions_contract
    FOREIGN KEY (contract_id, account_id) REFERENCES lease_contracts (id, account_id) ON DELETE CASCADE,
  CONSTRAINT fk_lease_term_suggestions_cache
    FOREIGN KEY (cache_id, account_id) REFERENCES lease_term_extraction_cache (id, account_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lease_term_suggestions_contract
  ON lease_term_suggestions (account_id, contract_id, created_at DESC);

ALTER TABLE lease_extraction_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE lease_extraction_consents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lease_extraction_consents_isolation_policy ON lease_extraction_consents;
CREATE POLICY lease_extraction_consents_isolation_policy ON lease_extraction_consents
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE lease_extraction_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE lease_extraction_usage FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lease_extraction_usage_isolation_policy ON lease_extraction_usage;
CREATE POLICY lease_extraction_usage_isolation_policy ON lease_extraction_usage
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE lease_term_extraction_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE lease_term_extraction_cache FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lease_term_extraction_cache_isolation_policy ON lease_term_extraction_cache;
CREATE POLICY lease_term_extraction_cache_isolation_policy ON lease_term_extraction_cache
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE lease_term_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE lease_term_suggestions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lease_term_suggestions_isolation_policy ON lease_term_suggestions;
CREATE POLICY lease_term_suggestions_isolation_policy ON lease_term_suggestions
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kiracim_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      lease_extraction_consents,
      lease_extraction_usage,
      lease_term_extraction_cache,
      lease_term_suggestions
    TO kiracim_app;
  END IF;
END
$$;
