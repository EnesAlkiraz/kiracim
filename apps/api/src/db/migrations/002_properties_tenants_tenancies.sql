-- 002_properties_tenants_tenancies.sql
-- Kiracım: Mülk, bağımsız bölüm, kiracı, kiracılık, belge ve toplu içe aktarma veri modeli (Faz 04)

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Toplu içe aktarma partileri (geri alınabilir CSV içe aktarma)
CREATE TABLE IF NOT EXISTS import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  source_name TEXT NOT NULL,
  total_rows INTEGER NOT NULL CHECK (total_rows >= 0),
  imported_properties INTEGER NOT NULL DEFAULT 0 CHECK (imported_properties >= 0),
  imported_units INTEGER NOT NULL DEFAULT 0 CHECK (imported_units >= 0),
  imported_tenants INTEGER NOT NULL DEFAULT 0 CHECK (imported_tenants >= 0),
  status TEXT NOT NULL DEFAULT 'committed' CHECK (status IN ('committed', 'rolled_back')),
  rolled_back_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_import_batches_account_created
  ON import_batches(account_id, created_at DESC);

-- 2. Mülkler (Bina / Taşınmaz)
CREATE TABLE IF NOT EXISTS properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  import_batch_id UUID REFERENCES import_batches(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  address_line TEXT NOT NULL,
  city TEXT NOT NULL,
  district TEXT NOT NULL,
  property_type TEXT NOT NULL CHECK (property_type IN ('residential', 'commercial', 'mixed')),
  built_year INTEGER CHECK (built_year IS NULL OR (built_year >= 1850 AND built_year <= 2100)),
  gross_area_sqm NUMERIC(10, 2) CHECK (gross_area_sqm IS NULL OR gross_area_sqm > 0),
  net_area_sqm NUMERIC(10, 2) CHECK (net_area_sqm IS NULL OR net_area_sqm > 0),
  description TEXT,
  search_normalized TEXT NOT NULL,
  sort_name TEXT NOT NULL,
  sort_city TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  CONSTRAINT uq_properties_id_account UNIQUE (id, account_id),
  CONSTRAINT chk_properties_net_lte_gross
    CHECK (net_area_sqm IS NULL OR gross_area_sqm IS NULL OR net_area_sqm <= gross_area_sqm)
);

CREATE INDEX IF NOT EXISTS idx_properties_account_active_created
  ON properties(account_id, created_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_properties_account_city_type
  ON properties(account_id, city, property_type)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_properties_search_trgm
  ON properties USING gin (search_normalized gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_properties_account_sort_name
  ON properties(account_id, sort_name, id)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_properties_account_sort_city
  ON properties(account_id, sort_city, id)
  WHERE archived_at IS NULL;

-- 3. Bağımsız Bölümler (Daire / Dükkan)
CREATE TABLE IF NOT EXISTS units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  property_id UUID NOT NULL,
  import_batch_id UUID REFERENCES import_batches(id) ON DELETE SET NULL,
  unit_number TEXT NOT NULL,
  floor TEXT,
  room_layout TEXT,
  area_sqm NUMERIC(10, 2) CHECK (area_sqm IS NULL OR area_sqm > 0),
  occupancy_status TEXT NOT NULL DEFAULT 'vacant' CHECK (occupancy_status IN ('vacant', 'occupied')),
  notes TEXT,
  search_normalized TEXT NOT NULL,
  sort_label TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  CONSTRAINT uq_units_id_account UNIQUE (id, account_id),
  CONSTRAINT fk_units_property_same_account
    FOREIGN KEY (property_id, account_id) REFERENCES properties(id, account_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_units_unique_active_number
  ON units(account_id, property_id, lower(unit_number))
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_units_account_property_created
  ON units(account_id, property_id, created_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_units_account_active_created
  ON units(account_id, created_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_units_account_occupancy
  ON units(account_id, occupancy_status)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_units_search_trgm
  ON units USING gin (search_normalized gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_units_account_sort_label
  ON units(account_id, sort_label, id)
  WHERE archived_at IS NULL;

-- 4. Kiracılar (Yalnızca gerekli minimum kişisel veri: TCKN/IBAN yok)
CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  import_batch_id UUID REFERENCES import_batches(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  notes TEXT,
  search_normalized TEXT NOT NULL,
  sort_name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  CONSTRAINT uq_tenants_id_account UNIQUE (id, account_id)
);

CREATE INDEX IF NOT EXISTS idx_tenants_account_active_created
  ON tenants(account_id, created_at DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tenants_account_name
  ON tenants(account_id, search_normalized, id)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tenants_search_trgm
  ON tenants USING gin (search_normalized gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_tenants_account_sort_name
  ON tenants(account_id, sort_name, id)
  WHERE archived_at IS NULL;

-- 5. Kiracılık Kayıtları (Tenancy) — Tarih aralığı çakışma kısıtlı
CREATE TABLE IF NOT EXISTS tenancies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  import_batch_id UUID REFERENCES import_batches(id) ON DELETE SET NULL,
  unit_id UUID NOT NULL,
  primary_tenant_id UUID NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'cancelled')),
  monthly_rent_minor BIGINT NOT NULL DEFAULT 0 CHECK (monthly_rent_minor >= 0),
  deposit_minor BIGINT NOT NULL DEFAULT 0 CHECK (deposit_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'TRY' CHECK (currency IN ('TRY', 'USD', 'EUR')),
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  CONSTRAINT uq_tenancies_id_account UNIQUE (id, account_id),
  CONSTRAINT chk_tenancies_date_order CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT fk_tenancies_unit_same_account
    FOREIGN KEY (unit_id, account_id) REFERENCES units(id, account_id) ON DELETE RESTRICT,
  CONSTRAINT fk_tenancies_tenant_same_account
    FOREIGN KEY (primary_tenant_id, account_id) REFERENCES tenants(id, account_id) ON DELETE RESTRICT,
  CONSTRAINT excl_tenancies_no_overlapping_active
    EXCLUDE USING gist (
      account_id WITH =,
      unit_id WITH =,
      daterange(start_date, COALESCE(end_date, 'infinity'::date), '[]') WITH &&
    )
    WHERE (status = 'active' AND archived_at IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_tenancies_account_start
  ON tenancies(account_id, start_date DESC, id DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tenancies_account_unit_status
  ON tenancies(account_id, unit_id, status, start_date DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tenancies_account_tenant_status
  ON tenancies(account_id, primary_tenant_id, status, start_date DESC)
  WHERE archived_at IS NULL;

-- 6. Çoklu Kiracı (Birlikte Oturanlar) ve Kefil Minimum Alan Modeli
CREATE TABLE IF NOT EXISTS tenancy_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  tenancy_id UUID NOT NULL,
  tenant_id UUID,
  role TEXT NOT NULL CHECK (role IN ('co_tenant', 'guarantor')),
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  CONSTRAINT fk_tp_tenancy_same_account
    FOREIGN KEY (tenancy_id, account_id) REFERENCES tenancies(id, account_id) ON DELETE CASCADE,
  CONSTRAINT fk_tp_tenant_same_account
    FOREIGN KEY (tenant_id, account_id) REFERENCES tenants(id, account_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_tenancy_participants_account_tenancy
  ON tenancy_participants(account_id, tenancy_id)
  WHERE archived_at IS NULL;

-- 7. Mülk Belgeleri (Tapu, DASK, Aidat vb.) — Faz 05 nesne depolama ile entegre edilir
CREATE TABLE IF NOT EXISTS property_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  property_id UUID NOT NULL,
  unit_id UUID,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('deed', 'dask', 'dues', 'other')),
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 26214400),
  sha256 TEXT,
  storage_status TEXT NOT NULL DEFAULT 'pending_storage' CHECK (storage_status IN ('pending_storage', 'stored')),
  storage_key TEXT,
  expires_on DATE,
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  CONSTRAINT fk_pdoc_property_same_account
    FOREIGN KEY (property_id, account_id) REFERENCES properties(id, account_id) ON DELETE CASCADE,
  CONSTRAINT fk_pdoc_unit_same_account
    FOREIGN KEY (unit_id, account_id) REFERENCES units(id, account_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_property_documents_account_property
  ON property_documents(account_id, property_id, created_at DESC)
  WHERE archived_at IS NULL;

-- 8. Zorunlu Row Level Security (ADR-002)
ALTER TABLE import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_batches FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS import_batches_isolation_policy ON import_batches;
CREATE POLICY import_batches_isolation_policy ON import_batches
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE properties FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS properties_isolation_policy ON properties;
CREATE POLICY properties_isolation_policy ON properties
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE units ENABLE ROW LEVEL SECURITY;
ALTER TABLE units FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS units_isolation_policy ON units;
CREATE POLICY units_isolation_policy ON units
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenants_isolation_policy ON tenants;
CREATE POLICY tenants_isolation_policy ON tenants
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE tenancies ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenancies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenancies_isolation_policy ON tenancies;
CREATE POLICY tenancies_isolation_policy ON tenancies
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE tenancy_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenancy_participants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenancy_participants_isolation_policy ON tenancy_participants;
CREATE POLICY tenancy_participants_isolation_policy ON tenancy_participants
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

ALTER TABLE property_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_documents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS property_documents_isolation_policy ON property_documents;
CREATE POLICY property_documents_isolation_policy ON property_documents
  USING (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid)
  WITH CHECK (account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kiracim_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      import_batches,
      properties,
      units,
      tenants,
      tenancies,
      tenancy_participants,
      property_documents
    TO kiracim_app;
  END IF;
END
$$;
