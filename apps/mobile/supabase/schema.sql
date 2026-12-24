-- Kiracım mobil istemci şeması (Supabase / PostgreSQL)
-- Yerel veri modeliyle birebir uyumludur. Kimlikler TEXT'tir; örnek portföy kimlikleri UUID değildir.
-- Satır düzeyi güvenlik: her kullanıcı yalnızca auth.uid() = user_id olan satırları görür ve yazar.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Profiller (auth.users ile 1-1)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner')),
  email_verified BOOLEAN NOT NULL DEFAULT false,
  totp_enabled BOOLEAN NOT NULL DEFAULT false,
  account_status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Mülkler
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.properties (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  address_line TEXT NOT NULL DEFAULT '',
  age_years INTEGER,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  kind TEXT NOT NULL DEFAULT 'apartment' CHECK (kind IN ('house', 'apartment', 'shop')),
  status TEXT NOT NULL DEFAULT 'vacant' CHECK (status IN ('rented', 'vacant', 'renovation')),
  monthly_rent_minor BIGINT NOT NULL DEFAULT 0 CHECK (monthly_rent_minor >= 0),
  dues_minor BIGINT NOT NULL DEFAULT 0 CHECK (dues_minor >= 0),
  deposit_minor BIGINT NOT NULL DEFAULT 0 CHECK (deposit_minor >= 0),
  payment_day INTEGER NOT NULL DEFAULT 1 CHECK (payment_day BETWEEN 1 AND 28),
  notes TEXT NOT NULL DEFAULT '',
  tenant_id TEXT,
  tenant_name TEXT,
  archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_properties_user_active
  ON public.properties (user_id, name)
  WHERE archived = false;

-- ---------------------------------------------------------------------------
-- Bağımsız bölümler
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.units (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  unit_number TEXT NOT NULL,
  occupancy_status TEXT NOT NULL DEFAULT 'vacant' CHECK (occupancy_status IN ('vacant', 'occupied')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_units_property
    FOREIGN KEY (user_id, property_id) REFERENCES public.properties (user_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_units_user_property
  ON public.units (user_id, property_id)
  WHERE archived = false;

-- ---------------------------------------------------------------------------
-- Kiracılar
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tenants (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  start_date DATE,
  end_date DATE,
  property_id TEXT,
  property_name TEXT,
  monthly_rent_minor BIGINT CHECK (monthly_rent_minor IS NULL OR monthly_rent_minor >= 0),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_tenants_user_active
  ON public.tenants (user_id, full_name)
  WHERE archived = false;

-- ---------------------------------------------------------------------------
-- Sözleşmeler
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contracts (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  tenancy_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE,
  monthly_rent_minor BIGINT NOT NULL DEFAULT 0 CHECK (monthly_rent_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'TRY',
  payment_day INTEGER NOT NULL DEFAULT 1 CHECK (payment_day BETWEEN 1 AND 28),
  lifecycle_status TEXT NOT NULL DEFAULT 'active'
    CHECK (lifecycle_status IN ('active', 'completed', 'renewed', 'early_terminated')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  increase_month INTEGER CHECK (increase_month IS NULL OR increase_month BETWEEN 1 AND 12),
  rent_effective_from TEXT,
  last_increase_year_month TEXT,
  archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_contracts_unit
    FOREIGN KEY (user_id, unit_id) REFERENCES public.units (user_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_contracts_user_unit
  ON public.contracts (user_id, unit_id)
  WHERE archived = false;

-- ---------------------------------------------------------------------------
-- Kira dönemleri
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rent_periods (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  due_date DATE NOT NULL,
  amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'TRY',
  payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid', 'partial', 'cancelled')),
  paid_amount_minor BIGINT CHECK (paid_amount_minor IS NULL OR paid_amount_minor >= 0),
  paid_at DATE,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_rent_periods_contract
    FOREIGN KEY (user_id, contract_id) REFERENCES public.contracts (user_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_rent_periods_user_contract_due
  ON public.rent_periods (user_id, contract_id, due_date);

-- ---------------------------------------------------------------------------
-- Giderler
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expenses (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Diğer'
    CHECK (category IN ('Tadilat', 'Bakım', 'Vergi', 'Sigorta', 'Diğer')),
  title TEXT NOT NULL,
  amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (amount_minor >= 0),
  date DATE NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_expenses_property
    FOREIGN KEY (user_id, property_id) REFERENCES public.properties (user_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_expenses_user_property_date
  ON public.expenses (user_id, property_id, date DESC);

-- ---------------------------------------------------------------------------
-- Tadilat / bakım notları
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.maintenance_notes (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  text TEXT NOT NULL,
  done BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_maintenance_notes_property
    FOREIGN KEY (user_id, property_id) REFERENCES public.properties (user_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_maintenance_notes_user_property
  ON public.maintenance_notes (user_id, property_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Yeni kayıt olunca profil satırı
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, full_name, email_verified)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    NEW.email_confirmed_at IS NOT NULL
  )
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties FORCE ROW LEVEL SECURITY;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants FORCE ROW LEVEL SECURITY;
ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contracts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.rent_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rent_periods FORCE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses FORCE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_notes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_own_select ON public.profiles;
DROP POLICY IF EXISTS profiles_own_insert ON public.profiles;
DROP POLICY IF EXISTS profiles_own_update ON public.profiles;
DROP POLICY IF EXISTS profiles_own_delete ON public.profiles;
CREATE POLICY profiles_own_select ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY profiles_own_insert ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY profiles_own_update ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY profiles_own_delete ON public.profiles
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS properties_own_select ON public.properties;
DROP POLICY IF EXISTS properties_own_insert ON public.properties;
DROP POLICY IF EXISTS properties_own_update ON public.properties;
DROP POLICY IF EXISTS properties_own_delete ON public.properties;
CREATE POLICY properties_own_select ON public.properties
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY properties_own_insert ON public.properties
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY properties_own_update ON public.properties
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY properties_own_delete ON public.properties
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS units_own_select ON public.units;
DROP POLICY IF EXISTS units_own_insert ON public.units;
DROP POLICY IF EXISTS units_own_update ON public.units;
DROP POLICY IF EXISTS units_own_delete ON public.units;
CREATE POLICY units_own_select ON public.units
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY units_own_insert ON public.units
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY units_own_update ON public.units
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY units_own_delete ON public.units
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS tenants_own_select ON public.tenants;
DROP POLICY IF EXISTS tenants_own_insert ON public.tenants;
DROP POLICY IF EXISTS tenants_own_update ON public.tenants;
DROP POLICY IF EXISTS tenants_own_delete ON public.tenants;
CREATE POLICY tenants_own_select ON public.tenants
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY tenants_own_insert ON public.tenants
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY tenants_own_update ON public.tenants
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY tenants_own_delete ON public.tenants
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS contracts_own_select ON public.contracts;
DROP POLICY IF EXISTS contracts_own_insert ON public.contracts;
DROP POLICY IF EXISTS contracts_own_update ON public.contracts;
DROP POLICY IF EXISTS contracts_own_delete ON public.contracts;
CREATE POLICY contracts_own_select ON public.contracts
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY contracts_own_insert ON public.contracts
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY contracts_own_update ON public.contracts
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY contracts_own_delete ON public.contracts
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS rent_periods_own_select ON public.rent_periods;
DROP POLICY IF EXISTS rent_periods_own_insert ON public.rent_periods;
DROP POLICY IF EXISTS rent_periods_own_update ON public.rent_periods;
DROP POLICY IF EXISTS rent_periods_own_delete ON public.rent_periods;
CREATE POLICY rent_periods_own_select ON public.rent_periods
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY rent_periods_own_insert ON public.rent_periods
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY rent_periods_own_update ON public.rent_periods
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY rent_periods_own_delete ON public.rent_periods
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS expenses_own_select ON public.expenses;
DROP POLICY IF EXISTS expenses_own_insert ON public.expenses;
DROP POLICY IF EXISTS expenses_own_update ON public.expenses;
DROP POLICY IF EXISTS expenses_own_delete ON public.expenses;
CREATE POLICY expenses_own_select ON public.expenses
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY expenses_own_insert ON public.expenses
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY expenses_own_update ON public.expenses
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY expenses_own_delete ON public.expenses
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS maintenance_notes_own_select ON public.maintenance_notes;
DROP POLICY IF EXISTS maintenance_notes_own_insert ON public.maintenance_notes;
DROP POLICY IF EXISTS maintenance_notes_own_update ON public.maintenance_notes;
DROP POLICY IF EXISTS maintenance_notes_own_delete ON public.maintenance_notes;
CREATE POLICY maintenance_notes_own_select ON public.maintenance_notes
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY maintenance_notes_own_insert ON public.maintenance_notes
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY maintenance_notes_own_update ON public.maintenance_notes
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY maintenance_notes_own_delete ON public.maintenance_notes
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.profiles FROM anon, authenticated;
REVOKE ALL ON TABLE public.properties FROM anon, authenticated;
REVOKE ALL ON TABLE public.units FROM anon, authenticated;
REVOKE ALL ON TABLE public.tenants FROM anon, authenticated;
REVOKE ALL ON TABLE public.contracts FROM anon, authenticated;
REVOKE ALL ON TABLE public.rent_periods FROM anon, authenticated;
REVOKE ALL ON TABLE public.expenses FROM anon, authenticated;
REVOKE ALL ON TABLE public.maintenance_notes FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.properties TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.units TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tenants TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contracts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rent_periods TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.expenses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.maintenance_notes TO authenticated;
