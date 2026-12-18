-- 007_rent_periods_increase_reminders.sql
-- Faz 06: kira dönemleri, artış kuralları, uygulama içi bildirimler

CREATE TABLE IF NOT EXISTS rent_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contract_id UUID NOT NULL,
  natural_key TEXT NOT NULL,
  period_index INTEGER NOT NULL CHECK (period_index >= 0),
  due_date DATE NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL CHECK (currency IN ('TRY', 'USD', 'EUR')),
  payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid', 'partial', 'cancelled')),
  paid_amount_minor BIGINT CHECK (paid_amount_minor IS NULL OR paid_amount_minor >= 0),
  paid_on DATE,
  note TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  CONSTRAINT fk_rent_periods_contract
    FOREIGN KEY (contract_id, account_id) REFERENCES lease_contracts(id, account_id) ON DELETE CASCADE,
  CONSTRAINT uq_rent_periods_natural UNIQUE (account_id, natural_key)
);

CREATE INDEX IF NOT EXISTS idx_rent_periods_contract_due
  ON rent_periods(account_id, contract_id, due_date)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_rent_periods_due_status
  ON rent_periods(account_id, due_date, payment_status)
  WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS increase_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contract_id UUID NOT NULL,
  rule_type TEXT NOT NULL
    CHECK (rule_type IN ('fixed_amount', 'percentage', 'user_index', 'tiered')),
  interval_months INTEGER NOT NULL CHECK (interval_months BETWEEN 1 AND 120),
  first_effective_date DATE NOT NULL,
  source_type TEXT NOT NULL
    CHECK (source_type IN ('user_entered', 'contract_clause', 'extracted_unverified')),
  clause_ref TEXT,
  fixed_amount_minor BIGINT CHECK (fixed_amount_minor IS NULL OR fixed_amount_minor >= 0),
  percent_times100 INTEGER CHECK (percent_times100 IS NULL OR percent_times100 >= 0),
  tiered_steps JSONB,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  CONSTRAINT fk_increase_rules_contract
    FOREIGN KEY (contract_id, account_id) REFERENCES lease_contracts(id, account_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_increase_rules_active_contract
  ON increase_rules(account_id, contract_id)
  WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS rent_increase_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contract_id UUID NOT NULL,
  increase_rule_id UUID,
  effective_date DATE NOT NULL,
  previous_amount_minor BIGINT NOT NULL CHECK (previous_amount_minor >= 0),
  new_amount_minor BIGINT NOT NULL CHECK (new_amount_minor >= 0),
  currency TEXT NOT NULL CHECK (currency IN ('TRY', 'USD', 'EUR')),
  source_type TEXT NOT NULL
    CHECK (source_type IN ('user_entered', 'contract_clause', 'extracted_unverified')),
  clause_ref TEXT,
  approved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  note TEXT,
  CONSTRAINT fk_rent_increase_history_contract
    FOREIGN KEY (contract_id, account_id) REFERENCES lease_contracts(id, account_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_rent_increase_history_contract_date
  ON rent_increase_history(account_id, contract_id, effective_date DESC);

CREATE TABLE IF NOT EXISTS reminder_preferences (
  account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  lead_days INTEGER[] NOT NULL DEFAULT ARRAY[30, 7, 1],
  quiet_hours_start SMALLINT NOT NULL DEFAULT 22 CHECK (quiet_hours_start BETWEEN 0 AND 23),
  quiet_hours_end SMALLINT NOT NULL DEFAULT 8 CHECK (quiet_hours_end BETWEEN 0 AND 23),
  notify_hour_local SMALLINT NOT NULL DEFAULT 9 CHECK (notify_hour_local BETWEEN 0 AND 23),
  digest_mode TEXT NOT NULL DEFAULT 'none' CHECK (digest_mode IN ('none', 'daily', 'weekly')),
  time_zone TEXT NOT NULL DEFAULT 'Europe/Istanbul',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS in_app_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL
    CHECK (kind IN (
      'rent_due', 'rent_increase', 'contract_end', 'notice_deadline',
      'deposit_refund', 'missing_document'
    )),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  contract_id UUID,
  rent_period_id UUID,
  event_date DATE,
  idempotency_key TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  snoozed_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_in_app_notifications_idempotency UNIQUE (account_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_in_app_notifications_account_created
  ON in_app_notifications(account_id, created_at DESC)
  WHERE read_at IS NULL;

ALTER TABLE rent_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE increase_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE rent_increase_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE in_app_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rent_periods_tenant_isolation ON rent_periods;
CREATE POLICY rent_periods_tenant_isolation ON rent_periods
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

DROP POLICY IF EXISTS increase_rules_tenant_isolation ON increase_rules;
CREATE POLICY increase_rules_tenant_isolation ON increase_rules
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

DROP POLICY IF EXISTS rent_increase_history_tenant_isolation ON rent_increase_history;
CREATE POLICY rent_increase_history_tenant_isolation ON rent_increase_history
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

DROP POLICY IF EXISTS reminder_preferences_tenant_isolation ON reminder_preferences;
CREATE POLICY reminder_preferences_tenant_isolation ON reminder_preferences
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

DROP POLICY IF EXISTS in_app_notifications_tenant_isolation ON in_app_notifications;
CREATE POLICY in_app_notifications_tenant_isolation ON in_app_notifications
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);