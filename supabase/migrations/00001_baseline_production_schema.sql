-- =============================================================================
-- Kora POS — Migración 00001: Baseline fiel del esquema de producción
-- =============================================================================
-- Fuente de verdad: Auditoría de catálogos PostgreSQL 17.12 de producción
--   Proyecto de referencia (solo lectura): fbcbdbsmvufgucptdmna
--   Informe de auditoría: docs/audits/production-schema-audit.md
--   Plan de reconstrucción: docs/audits/staging-reconstruction-plan.md
--
-- Alcance estricto de este archivo:
--   Reproduce fielmente la estructura base auditada de producción:
--     - 5 extensiones (pg_stat_statements, pgcrypto, plpgsql, supabase_vault, uuid-ossp)
--     - 21 tablas (223 columnas, 4 comentarios de columna)
--     - 155 restricciones (21 PK, 8 UNIQUE, 80 CHECK, 46 FK con nombres exactos)
--     - 73 índices totales (29 automáticos de PK/UNIQUE + 44 índices explícitos)
--     - 49 funciones (8 auxiliares, 7 de trigger, 34 RPCs)
--     - 8 triggers (7 en public + 1 en auth.users)
--     - 6 vistas normales (todas con security_invoker = true)
--     - 21 tablas con RLS activo + 22 políticas RLS originales
--     - Grants/revokes exactos auditados en producción
--
-- NO incluye en este archivo las migraciones independientes posteriores:
--   00002_harden_default_privileges
--   00003_cleanup_residual_grants_and_rates_view
--   00004_normalize_rls_policies_to_authenticated
--   00005_revoke_unused_register_customer_payment
--   00006_harden_void_refund_and_cash_close_rpcs
--   00008_selective_fk_indexes
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. EXTENSIONES (5 extensiones auditadas en pg_extension)
-- -----------------------------------------------------------------------------
-- Nota Supabase: plpgsql (pg_catalog), pg_stat_statements (extensions),
-- pgcrypto (extensions), uuid-ossp (extensions) y supabase_vault (vault)
-- forman parte del entorno base de Supabase PostgreSQL 17.
CREATE EXTENSION IF NOT EXISTS "plpgsql" WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA vault;

-- -----------------------------------------------------------------------------
-- 2. TABLAS, COLUMNAS, DEFAULTS, PK, UNIQUE, CHECK Y COMENTARIOS (21 tablas)
-- -----------------------------------------------------------------------------
-- Orden topológico por niveles FK (Nivel 0 -> Nivel 3).
-- Las 46 llaves foráneas se declaran en la Sección 3 preservando sus nombres
-- literales (incluidos los 7 hints de PostgREST usados por packages/db).

-- === Nivel 0 ===

CREATE TABLE public.plans (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  description text,
  max_users integer NOT NULL,
  features jsonb DEFAULT '{}'::jsonb NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT plans_pkey PRIMARY KEY (id),
  CONSTRAINT plans_code_check CHECK (code = lower(btrim(code)) AND code ~ '^[a-z0-9][a-z0-9_-]*$'::text),
  CONSTRAINT plans_features_check CHECK (jsonb_typeof(features) = 'object'::text),
  CONSTRAINT plans_max_users_check CHECK (max_users > 0),
  CONSTRAINT plans_name_check CHECK (length(btrim(name)) > 0)
);

CREATE TABLE public.tenants (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  rif text,
  default_iva numeric(5,2) DEFAULT 0.00 NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT tenants_pkey PRIMARY KEY (id),
  CONSTRAINT tenants_default_iva_check CHECK (default_iva >= 0::numeric AND default_iva <= 100::numeric)
);

CREATE TABLE public.profiles (
  id uuid NOT NULL,
  full_name text,
  email text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT profiles_pkey PRIMARY KEY (id)
);

CREATE TABLE public.platform_admins (
  user_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT platform_admins_pkey PRIMARY KEY (user_id)
);

CREATE TABLE public.platform_audit_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  admin_user_id uuid,
  tenant_id uuid,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT platform_audit_logs_pkey PRIMARY KEY (id),
  CONSTRAINT platform_audit_action_check CHECK (length(btrim(action)) > 0),
  CONSTRAINT platform_audit_entity_check CHECK (length(btrim(entity_type)) > 0),
  CONSTRAINT platform_audit_metadata_check CHECK (jsonb_typeof(metadata) = 'object'::text)
);

-- === Nivel 1 ===

CREATE TABLE public.plan_billing_options (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  plan_id uuid NOT NULL,
  billing_period text NOT NULL,
  duration_months smallint NOT NULL,
  price_amount numeric(18,2) NOT NULL,
  currency_code text NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT plan_billing_options_pkey PRIMARY KEY (id),
  CONSTRAINT plan_billing_plan_period_unique UNIQUE (plan_id, billing_period),
  CONSTRAINT plan_billing_currency_check CHECK (currency_code = upper(btrim(currency_code)) AND currency_code ~ '^[A-Z0-9]{3,10}$'::text),
  CONSTRAINT plan_billing_duration_check CHECK (billing_period = 'monthly'::text AND duration_months = 1 OR billing_period = 'quarterly'::text AND duration_months = 3 OR billing_period = 'semiannual'::text AND duration_months = 6 OR billing_period = 'annual'::text AND duration_months = 12),
  CONSTRAINT plan_billing_period_check CHECK (billing_period = ANY (ARRAY['monthly'::text, 'quarterly'::text, 'semiannual'::text, 'annual'::text])),
  CONSTRAINT plan_billing_price_check CHECK (price_amount >= 0::numeric AND (price_amount::text <> ALL (ARRAY['NaN'::text, 'Infinity'::text, '-Infinity'::text])))
);

CREATE TABLE public.tenant_memberships (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text DEFAULT 'cajero'::text NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT tenant_memberships_pkey PRIMARY KEY (id),
  CONSTRAINT tenant_memberships_tenant_id_user_id_key UNIQUE (tenant_id, user_id),
  CONSTRAINT tenant_memberships_role_check CHECK (role = ANY (ARRAY['owner'::text, 'admin'::text, 'cajero'::text, 'almacen'::text]))
);

CREATE TABLE public.tenant_sequences (
  tenant_id uuid NOT NULL,
  last_delivery_note_number bigint DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT tenant_sequences_pkey PRIMARY KEY (tenant_id)
);

CREATE TABLE public.audit_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  actor_id uuid,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT audit_logs_pkey PRIMARY KEY (id)
);

CREATE TABLE public.exchange_rates (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  currency_code text NOT NULL,
  rate_value numeric(18,6) NOT NULL,
  source_note text,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT exchange_rates_pkey PRIMARY KEY (id),
  CONSTRAINT exchange_rates_currency_code_check CHECK (currency_code = ANY (ARRAY['bcv_usd'::text, 'euro'::text, 'usdt'::text])),
  CONSTRAINT exchange_rates_rate_value_check CHECK (rate_value > 0::numeric),
  CONSTRAINT exchange_rates_rate_value_finite_check CHECK (rate_value::text <> ALL (ARRAY['NaN'::text, 'Infinity'::text, '-Infinity'::text]))
);

CREATE TABLE public.suppliers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  name text NOT NULL,
  rif_or_id text,
  phone text,
  notes text,
  is_active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT suppliers_pkey PRIMARY KEY (id),
  CONSTRAINT suppliers_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT suppliers_name_not_blank_check CHECK (btrim(name) <> ''::text)
);

CREATE TABLE public.customers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  name text NOT NULL,
  document_id text,
  phone text,
  email text,
  address text,
  credit_limit_usd numeric(14,2) DEFAULT 0 NOT NULL,
  credit_balance_usd numeric(14,2) DEFAULT 0 NOT NULL,
  overpayment_balance_usd numeric(14,2) DEFAULT 0 NOT NULL,
  notes text,
  is_active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT customers_pkey PRIMARY KEY (id),
  CONSTRAINT customers_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT customers_credit_balance_usd_check CHECK (credit_balance_usd >= 0::numeric),
  CONSTRAINT customers_credit_limit_usd_check CHECK (credit_limit_usd >= 0::numeric),
  CONSTRAINT customers_name_not_blank_check CHECK (btrim(name) <> ''::text),
  CONSTRAINT customers_overpayment_balance_usd_check CHECK (overpayment_balance_usd >= 0::numeric)
);

CREATE TABLE public.products (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  sku text,
  name text NOT NULL,
  unit text DEFAULT 'und'::text NOT NULL,
  cost_usd numeric(14,4) DEFAULT 0 NOT NULL,
  price_usd numeric(14,4) DEFAULT 0 NOT NULL,
  stock_qty numeric(14,4) DEFAULT 0 NOT NULL,
  min_stock_alert numeric(14,4) DEFAULT 0 NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  quantity_decimals smallint DEFAULT 0 NOT NULL,
  CONSTRAINT products_pkey PRIMARY KEY (id),
  CONSTRAINT products_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT products_cost_usd_check CHECK (cost_usd >= 0::numeric),
  CONSTRAINT products_min_stock_alert_check CHECK (min_stock_alert >= 0::numeric),
  CONSTRAINT products_min_stock_precision_check CHECK (min_stock_alert = round(min_stock_alert, quantity_decimals::integer)),
  CONSTRAINT products_name_not_blank_check CHECK (btrim(name) <> ''::text),
  CONSTRAINT products_price_usd_check CHECK (price_usd >= 0::numeric),
  CONSTRAINT products_quantity_decimals_check CHECK (quantity_decimals >= 0 AND quantity_decimals <= 4),
  CONSTRAINT products_stock_precision_check CHECK (stock_qty = round(stock_qty, quantity_decimals::integer)),
  CONSTRAINT products_stock_qty_nonnegative_check CHECK (stock_qty >= 0::numeric),
  CONSTRAINT products_unit_not_blank_check CHECK (btrim(unit) <> ''::text)
);

CREATE TABLE public.cash_register_sessions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  opened_by uuid NOT NULL,
  opened_at timestamp with time zone DEFAULT now() NOT NULL,
  opening_cash_usd numeric(14,2) DEFAULT 0 NOT NULL,
  opening_cash_bs numeric(14,2) DEFAULT 0 NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  closed_by uuid,
  closed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  opening_rate_bcv_usd numeric(18,6) NOT NULL,
  CONSTRAINT cash_register_sessions_pkey PRIMARY KEY (id),
  CONSTRAINT cash_register_sessions_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT cash_register_sessions_close_consistency CHECK (status = 'open'::text AND closed_at IS NULL OR status = 'closed'::text AND closed_at IS NOT NULL),
  CONSTRAINT cash_register_sessions_opening_cash_bs_check CHECK (opening_cash_bs >= 0::numeric),
  CONSTRAINT cash_register_sessions_opening_cash_usd_check CHECK (opening_cash_usd >= 0::numeric),
  CONSTRAINT cash_register_sessions_opening_rate_check CHECK (opening_rate_bcv_usd > 0::numeric),
  CONSTRAINT cash_register_sessions_status_check CHECK (status = ANY (ARRAY['open'::text, 'closed'::text]))
);

-- === Nivel 2 ===

CREATE TABLE public.tenant_subscriptions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  is_current boolean DEFAULT true NOT NULL,
  starts_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone,
  plan_code_snapshot text NOT NULL,
  plan_name_snapshot text NOT NULL,
  price_amount_snapshot numeric(18,2) NOT NULL,
  currency_code_snapshot text NOT NULL,
  billing_period_snapshot text NOT NULL,
  max_users_snapshot integer NOT NULL,
  features_snapshot jsonb NOT NULL,
  assigned_by uuid,
  notes text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  billing_option_id uuid NOT NULL,
  billing_duration_months_snapshot smallint NOT NULL,
  CONSTRAINT tenant_subscriptions_pkey PRIMARY KEY (id),
  CONSTRAINT tenant_subscription_billing_period_check CHECK (billing_period_snapshot = 'monthly'::text AND billing_duration_months_snapshot = 1 OR billing_period_snapshot = 'quarterly'::text AND billing_duration_months_snapshot = 3 OR billing_period_snapshot = 'semiannual'::text AND billing_duration_months_snapshot = 6 OR billing_period_snapshot = 'annual'::text AND billing_duration_months_snapshot = 12),
  CONSTRAINT tenant_subscriptions_currency_check CHECK (currency_code_snapshot = upper(btrim(currency_code_snapshot)) AND currency_code_snapshot ~ '^[A-Z0-9]{3,10}$'::text),
  CONSTRAINT tenant_subscriptions_dates_check CHECK (expires_at IS NULL OR expires_at > starts_at),
  CONSTRAINT tenant_subscriptions_features_check CHECK (jsonb_typeof(features_snapshot) = 'object'::text),
  CONSTRAINT tenant_subscriptions_max_users_check CHECK (max_users_snapshot > 0),
  CONSTRAINT tenant_subscriptions_period_check CHECK (length(btrim(billing_period_snapshot)) > 0),
  CONSTRAINT tenant_subscriptions_plan_code_check CHECK (length(btrim(plan_code_snapshot)) > 0),
  CONSTRAINT tenant_subscriptions_plan_name_check CHECK (length(btrim(plan_name_snapshot)) > 0),
  CONSTRAINT tenant_subscriptions_price_check CHECK (price_amount_snapshot >= 0::numeric AND (price_amount_snapshot::text <> ALL (ARRAY['NaN'::text, 'Infinity'::text, '-Infinity'::text]))),
  CONSTRAINT tenant_subscriptions_status_check CHECK (status = ANY (ARRAY['pending'::text, 'active'::text, 'suspended'::text, 'expired'::text, 'cancelled'::text]))
);

CREATE TABLE public.inventory_movements (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  product_id uuid NOT NULL,
  supplier_id uuid,
  movement_type text NOT NULL,
  qty_delta numeric(14,4) NOT NULL,
  stock_before numeric(14,4) NOT NULL,
  stock_after numeric(14,4) NOT NULL,
  unit_cost_usd numeric(14,4),
  reference_type text,
  reference_id uuid,
  notes text,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT inventory_movements_pkey PRIMARY KEY (id),
  CONSTRAINT inventory_movements_movement_type_check CHECK (movement_type = ANY (ARRAY['purchase_in'::text, 'sale_out'::text, 'sale_void_in'::text, 'internal_use'::text, 'waste'::text, 'adjustment'::text])),
  CONSTRAINT inventory_movements_qty_delta_check CHECK (qty_delta <> 0::numeric),
  CONSTRAINT inventory_movements_stock_after_nonnegative_check CHECK (stock_after >= 0::numeric),
  CONSTRAINT inventory_movements_stock_before_nonnegative_check CHECK (stock_before >= 0::numeric),
  CONSTRAINT inventory_movements_stock_consistency_check CHECK ((stock_before + qty_delta) = stock_after),
  CONSTRAINT inventory_movements_unit_cost_nonnegative_check CHECK (unit_cost_usd IS NULL OR unit_cost_usd >= 0::numeric)
);

CREATE TABLE public.delivery_notes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  correlative_number bigint NOT NULL,
  customer_id uuid,
  status text DEFAULT 'completed'::text NOT NULL,
  iva_rate numeric(5,2) DEFAULT 0.00 NOT NULL,
  subtotal_usd numeric(14,2) DEFAULT 0 NOT NULL,
  iva_usd numeric(14,2) DEFAULT 0 NOT NULL,
  total_usd numeric(14,2) DEFAULT 0 NOT NULL,
  paid_usd numeric(14,2) DEFAULT 0 NOT NULL,
  credit_added_usd numeric(14,2) DEFAULT 0 NOT NULL,
  overpayment_added_usd numeric(14,2) DEFAULT 0 NOT NULL,
  rate_bcv_usd numeric(18,6),
  rate_euro numeric(18,6),
  rate_usdt numeric(18,6),
  notes text,
  void_reason text,
  voided_by uuid,
  voided_at timestamp with time zone,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  change_usd numeric DEFAULT 0 NOT NULL,
  change_amount_original numeric DEFAULT 0 NOT NULL,
  change_currency text,
  change_exchange_rate_used numeric,
  session_id uuid,
  CONSTRAINT delivery_notes_pkey PRIMARY KEY (id),
  CONSTRAINT delivery_notes_tenant_id_correlative_number_key UNIQUE (tenant_id, correlative_number),
  CONSTRAINT delivery_notes_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT delivery_notes_change_consistency_check CHECK (change_usd >= 0::numeric AND change_amount_original >= 0::numeric AND (change_usd = 0::numeric AND change_amount_original = 0::numeric AND change_currency IS NULL AND change_exchange_rate_used IS NULL OR change_usd > 0::numeric AND change_amount_original > 0::numeric AND (change_currency = ANY (ARRAY['USD'::text, 'BS'::text])) AND change_exchange_rate_used > 0::numeric)),
  CONSTRAINT delivery_notes_credit_added_usd_check CHECK (credit_added_usd >= 0::numeric),
  CONSTRAINT delivery_notes_iva_rate_check CHECK (iva_rate >= 0::numeric AND iva_rate <= 100::numeric),
  CONSTRAINT delivery_notes_iva_usd_check CHECK (iva_usd >= 0::numeric),
  CONSTRAINT delivery_notes_overpayment_added_usd_check CHECK (overpayment_added_usd >= 0::numeric),
  CONSTRAINT delivery_notes_paid_usd_check CHECK (paid_usd >= 0::numeric),
  CONSTRAINT delivery_notes_status_check CHECK (status = ANY (ARRAY['completed'::text, 'voided'::text])),
  CONSTRAINT delivery_notes_subtotal_usd_check CHECK (subtotal_usd >= 0::numeric),
  CONSTRAINT delivery_notes_total_usd_check CHECK (total_usd >= 0::numeric)
);

COMMENT ON COLUMN public.delivery_notes.change_usd IS 'Equivalente en USD del cambio entregado al cliente.';
COMMENT ON COLUMN public.delivery_notes.change_amount_original IS 'Cantidad física de cambio entregada en su moneda original.';
COMMENT ON COLUMN public.delivery_notes.change_currency IS 'Moneda en la que se entregó el cambio: USD o BS.';
COMMENT ON COLUMN public.delivery_notes.change_exchange_rate_used IS 'Tasa utilizada para calcular el cambio en su moneda original.';

CREATE TABLE public.cash_closures (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  period_start timestamp with time zone NOT NULL,
  period_end timestamp with time zone DEFAULT now() NOT NULL,
  expected_summary jsonb DEFAULT '{}'::jsonb NOT NULL,
  counted_summary jsonb DEFAULT '{}'::jsonb NOT NULL,
  diff_summary jsonb DEFAULT '{}'::jsonb NOT NULL,
  total_expected_usd numeric(14,2) DEFAULT 0 NOT NULL,
  total_counted_usd numeric(14,2) DEFAULT 0 NOT NULL,
  total_diff_usd numeric(14,2) DEFAULT 0 NOT NULL,
  notes text,
  closed_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  session_id uuid,
  closing_rate_bcv_usd numeric(18,6),
  CONSTRAINT cash_closures_pkey PRIMARY KEY (id),
  CONSTRAINT cash_closures_check CHECK (period_end >= period_start),
  CONSTRAINT cash_closures_closing_rate_bcv_usd_positive CHECK (closing_rate_bcv_usd IS NULL OR closing_rate_bcv_usd > 0::numeric)
);

-- === Nivel 3 ===

CREATE TABLE public.delivery_note_items (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  delivery_note_id uuid NOT NULL,
  product_id uuid NOT NULL,
  qty numeric(14,4) NOT NULL,
  unit_price_usd numeric(14,4) NOT NULL,
  line_total_usd numeric(14,2) NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  product_name_snapshot text NOT NULL,
  unit_snapshot text NOT NULL,
  CONSTRAINT delivery_note_items_pkey PRIMARY KEY (id),
  CONSTRAINT delivery_note_items_line_total_usd_check CHECK (line_total_usd >= 0::numeric),
  CONSTRAINT delivery_note_items_product_name_snapshot_check CHECK (btrim(product_name_snapshot) <> ''::text),
  CONSTRAINT delivery_note_items_qty_check CHECK (qty > 0::numeric),
  CONSTRAINT delivery_note_items_unit_price_usd_check CHECK (unit_price_usd >= 0::numeric),
  CONSTRAINT delivery_note_items_unit_snapshot_check CHECK (btrim(unit_snapshot) <> ''::text)
);

CREATE TABLE public.payments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  delivery_note_id uuid,
  customer_id uuid,
  payment_kind text DEFAULT 'sale_payment'::text NOT NULL,
  method text NOT NULL,
  currency text NOT NULL,
  amount_original numeric(14,4) NOT NULL,
  exchange_rate_used numeric(18,6) DEFAULT 1 NOT NULL,
  amount_usd_equivalent numeric(14,2) NOT NULL,
  reference_code text,
  is_voided boolean DEFAULT false NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  session_id uuid,
  CONSTRAINT payments_pkey PRIMARY KEY (id),
  CONSTRAINT payments_amount_original_check CHECK (amount_original > 0::numeric),
  CONSTRAINT payments_amount_usd_equivalent_check CHECK (amount_usd_equivalent > 0::numeric),
  CONSTRAINT payments_currency_check CHECK (currency = ANY (ARRAY['USD'::text, 'BS'::text, 'USDT'::text])),
  CONSTRAINT payments_exchange_rate_used_check CHECK (exchange_rate_used > 0::numeric),
  CONSTRAINT payments_method_check CHECK (method = ANY (ARRAY['cash_usd'::text, 'cash_bs'::text, 'pago_movil'::text, 'transfer_bs'::text, 'usdt'::text, 'customer_credit'::text])),
  CONSTRAINT payments_payment_kind_check CHECK (payment_kind = ANY (ARRAY['sale_payment'::text, 'customer_credit_payment'::text]))
);

CREATE TABLE public.delivery_note_refunds (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL,
  delivery_note_id uuid NOT NULL,
  method text NOT NULL,
  currency text NOT NULL,
  amount_original numeric(14,2) NOT NULL,
  exchange_rate_used numeric(18,6) NOT NULL,
  amount_usd_equivalent numeric(14,2) NOT NULL,
  reason text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  session_id uuid,
  CONSTRAINT delivery_note_refunds_pkey PRIMARY KEY (id),
  CONSTRAINT delivery_note_refunds_amount_original_check CHECK (amount_original > 0::numeric),
  CONSTRAINT delivery_note_refunds_amount_usd_equivalent_check CHECK (amount_usd_equivalent > 0::numeric),
  CONSTRAINT delivery_note_refunds_currency_check CHECK (currency = ANY (ARRAY['USD'::text, 'BS'::text, 'USDT'::text])),
  CONSTRAINT delivery_note_refunds_exchange_rate_used_check CHECK (exchange_rate_used > 0::numeric),
  CONSTRAINT delivery_note_refunds_method_check CHECK (method = ANY (ARRAY['cash_usd'::text, 'cash_bs'::text, 'pago_movil'::text, 'transfer_bs'::text, 'usdt'::text])),
  CONSTRAINT delivery_note_refunds_method_currency_check CHECK (method = 'cash_usd'::text AND currency = 'USD'::text OR method = 'cash_bs'::text AND currency = 'BS'::text OR method = 'pago_movil'::text AND currency = 'BS'::text OR method = 'transfer_bs'::text AND currency = 'BS'::text OR method = 'usdt'::text AND currency = 'USDT'::text),
  CONSTRAINT delivery_note_refunds_reason_check CHECK (char_length(TRIM(BOTH FROM reason)) >= 3)
);

-- -----------------------------------------------------------------------------
-- 3. CLAVES FORÁNEAS (46 FOREIGN KEY con nombres literales de producción)
-- -----------------------------------------------------------------------------

-- public.profiles (1 FK)
ALTER TABLE ONLY public.profiles
  ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- public.platform_admins (1 FK)
ALTER TABLE ONLY public.platform_admins
  ADD CONSTRAINT platform_admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- public.platform_audit_logs (2 FK)
ALTER TABLE ONLY public.platform_audit_logs
  ADD CONSTRAINT platform_audit_logs_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.platform_audit_logs
  ADD CONSTRAINT platform_audit_logs_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE SET NULL;

-- public.plan_billing_options (1 FK)
ALTER TABLE ONLY public.plan_billing_options
  ADD CONSTRAINT plan_billing_options_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.plans(id) ON DELETE RESTRICT;

-- public.tenant_memberships (2 FK)
ALTER TABLE ONLY public.tenant_memberships
  ADD CONSTRAINT tenant_memberships_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.tenant_memberships
  ADD CONSTRAINT tenant_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

-- public.tenant_sequences (1 FK)
ALTER TABLE ONLY public.tenant_sequences
  ADD CONSTRAINT tenant_sequences_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;

-- public.audit_logs (2 FK)
ALTER TABLE ONLY public.audit_logs
  ADD CONSTRAINT audit_logs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.audit_logs
  ADD CONSTRAINT audit_logs_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;

-- public.exchange_rates (2 FK)
ALTER TABLE ONLY public.exchange_rates
  ADD CONSTRAINT exchange_rates_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.exchange_rates
  ADD CONSTRAINT exchange_rates_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;

-- public.suppliers (1 FK)
ALTER TABLE ONLY public.suppliers
  ADD CONSTRAINT suppliers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;

-- public.customers (1 FK)
ALTER TABLE ONLY public.customers
  ADD CONSTRAINT customers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;

-- public.products (1 FK)
ALTER TABLE ONLY public.products
  ADD CONSTRAINT products_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;

-- public.cash_register_sessions (3 FK)
ALTER TABLE ONLY public.cash_register_sessions
  ADD CONSTRAINT cash_register_sessions_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES public.profiles(id);
ALTER TABLE ONLY public.cash_register_sessions
  ADD CONSTRAINT cash_register_sessions_opened_by_fkey FOREIGN KEY (opened_by) REFERENCES public.profiles(id);
ALTER TABLE ONLY public.cash_register_sessions
  ADD CONSTRAINT cash_register_sessions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

-- public.tenant_subscriptions (4 FK)
ALTER TABLE ONLY public.tenant_subscriptions
  ADD CONSTRAINT tenant_subscriptions_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.tenant_subscriptions
  ADD CONSTRAINT tenant_subscriptions_billing_option_id_fkey FOREIGN KEY (billing_option_id) REFERENCES public.plan_billing_options(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.tenant_subscriptions
  ADD CONSTRAINT tenant_subscriptions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.plans(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.tenant_subscriptions
  ADD CONSTRAINT tenant_subscriptions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;

-- public.inventory_movements (4 FK)
ALTER TABLE ONLY public.inventory_movements
  ADD CONSTRAINT fk_inventory_movements_tenant_product FOREIGN KEY (tenant_id, product_id) REFERENCES public.products(tenant_id, id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.inventory_movements
  ADD CONSTRAINT fk_inventory_movements_tenant_supplier FOREIGN KEY (tenant_id, supplier_id) REFERENCES public.suppliers(tenant_id, id) ON DELETE SET NULL (supplier_id);
ALTER TABLE ONLY public.inventory_movements
  ADD CONSTRAINT inventory_movements_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.inventory_movements
  ADD CONSTRAINT inventory_movements_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;

-- public.delivery_notes (5 FK)
ALTER TABLE ONLY public.delivery_notes
  ADD CONSTRAINT delivery_notes_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.delivery_notes
  ADD CONSTRAINT delivery_notes_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.delivery_notes
  ADD CONSTRAINT delivery_notes_voided_by_fkey FOREIGN KEY (voided_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.delivery_notes
  ADD CONSTRAINT fk_delivery_notes_tenant_customer FOREIGN KEY (tenant_id, customer_id) REFERENCES public.customers(tenant_id, id) ON DELETE SET NULL (customer_id);
ALTER TABLE ONLY public.delivery_notes
  ADD CONSTRAINT fk_delivery_notes_tenant_session FOREIGN KEY (tenant_id, session_id) REFERENCES public.cash_register_sessions(tenant_id, id);

-- public.cash_closures (3 FK)
ALTER TABLE ONLY public.cash_closures
  ADD CONSTRAINT cash_closures_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.cash_closures
  ADD CONSTRAINT cash_closures_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.cash_closures
  ADD CONSTRAINT fk_cash_closures_tenant_session FOREIGN KEY (tenant_id, session_id) REFERENCES public.cash_register_sessions(tenant_id, id);

-- public.delivery_note_items (3 FK)
ALTER TABLE ONLY public.delivery_note_items
  ADD CONSTRAINT delivery_note_items_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.delivery_note_items
  ADD CONSTRAINT fk_delivery_note_items_tenant_note FOREIGN KEY (tenant_id, delivery_note_id) REFERENCES public.delivery_notes(tenant_id, id) ON DELETE CASCADE;
ALTER TABLE ONLY public.delivery_note_items
  ADD CONSTRAINT fk_delivery_note_items_tenant_product FOREIGN KEY (tenant_id, product_id) REFERENCES public.products(tenant_id, id) ON DELETE RESTRICT;

-- public.payments (5 FK)
ALTER TABLE ONLY public.payments
  ADD CONSTRAINT fk_payments_tenant_customer FOREIGN KEY (tenant_id, customer_id) REFERENCES public.customers(tenant_id, id) ON DELETE SET NULL (customer_id);
ALTER TABLE ONLY public.payments
  ADD CONSTRAINT fk_payments_tenant_delivery_note FOREIGN KEY (tenant_id, delivery_note_id) REFERENCES public.delivery_notes(tenant_id, id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.payments
  ADD CONSTRAINT fk_payments_tenant_session FOREIGN KEY (tenant_id, session_id) REFERENCES public.cash_register_sessions(tenant_id, id);
ALTER TABLE ONLY public.payments
  ADD CONSTRAINT payments_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.payments
  ADD CONSTRAINT payments_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;

-- public.delivery_note_refunds (4 FK)
ALTER TABLE ONLY public.delivery_note_refunds
  ADD CONSTRAINT delivery_note_refunds_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id);
ALTER TABLE ONLY public.delivery_note_refunds
  ADD CONSTRAINT delivery_note_refunds_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);
ALTER TABLE ONLY public.delivery_note_refunds
  ADD CONSTRAINT fk_delivery_note_refunds_tenant_note FOREIGN KEY (tenant_id, delivery_note_id) REFERENCES public.delivery_notes(tenant_id, id);
ALTER TABLE ONLY public.delivery_note_refunds
  ADD CONSTRAINT fk_delivery_note_refunds_tenant_session FOREIGN KEY (tenant_id, session_id) REFERENCES public.cash_register_sessions(tenant_id, id);

-- -----------------------------------------------------------------------------
-- 4. ÍNDICES EXPLÍCITOS (44 índices adicionales; 29 PK/UNIQUE ya creados en §2)
-- -----------------------------------------------------------------------------
-- Conciliación exacta: 21 PK + 8 UNIQUE constraints (29) + 44 explícitos = 73.

-- public.plans
CREATE UNIQUE INDEX plans_code_unique_idx ON public.plans USING btree (lower(code));

-- public.platform_audit_logs
CREATE INDEX platform_audit_admin_created_idx ON public.platform_audit_logs USING btree (admin_user_id, created_at DESC);
CREATE INDEX platform_audit_tenant_created_idx ON public.platform_audit_logs USING btree (tenant_id, created_at DESC);

-- public.plan_billing_options
CREATE INDEX plan_billing_options_plan_active_idx ON public.plan_billing_options USING btree (plan_id, is_active);

-- public.tenant_memberships
CREATE INDEX idx_memberships_tenant ON public.tenant_memberships USING btree (tenant_id);
CREATE INDEX idx_memberships_user_active ON public.tenant_memberships USING btree (user_id, is_active);
CREATE UNIQUE INDEX tenant_memberships_one_owner_per_tenant_idx ON public.tenant_memberships USING btree (tenant_id) WHERE (role = 'owner'::text);

-- public.audit_logs
CREATE INDEX idx_audit_logs_tenant_created ON public.audit_logs USING btree (tenant_id, created_at DESC);

-- public.exchange_rates
CREATE INDEX idx_exchange_rates_tenant_currency_date ON public.exchange_rates USING btree (tenant_id, currency_code, created_at DESC);

-- public.suppliers
CREATE INDEX idx_suppliers_tenant ON public.suppliers USING btree (tenant_id, is_active);
CREATE UNIQUE INDEX uq_suppliers_tenant_document ON public.suppliers USING btree (tenant_id, lower(btrim(rif_or_id))) WHERE ((rif_or_id IS NOT NULL) AND (btrim(rif_or_id) <> ''::text));

-- public.customers
CREATE INDEX idx_customers_tenant_active ON public.customers USING btree (tenant_id, is_active);
CREATE UNIQUE INDEX uq_customers_tenant_document ON public.customers USING btree (tenant_id, lower(btrim(document_id))) WHERE ((document_id IS NOT NULL) AND (btrim(document_id) <> ''::text));

-- public.products
CREATE INDEX idx_products_tenant_active ON public.products USING btree (tenant_id, is_active);
CREATE UNIQUE INDEX uq_products_tenant_sku ON public.products USING btree (tenant_id, sku) WHERE ((sku IS NOT NULL) AND (sku <> ''::text));

-- public.cash_register_sessions
CREATE UNIQUE INDEX idx_cash_register_sessions_one_open_per_tenant ON public.cash_register_sessions USING btree (tenant_id) WHERE (status = 'open'::text);
CREATE INDEX idx_cash_register_sessions_tenant_history ON public.cash_register_sessions USING btree (tenant_id, opened_at DESC);

-- public.tenant_subscriptions
CREATE UNIQUE INDEX tenant_subscriptions_one_current_idx ON public.tenant_subscriptions USING btree (tenant_id) WHERE (is_current = true);
CREATE INDEX tenant_subscriptions_plan_idx ON public.tenant_subscriptions USING btree (plan_id);
CREATE INDEX tenant_subscriptions_status_expiration_idx ON public.tenant_subscriptions USING btree (status, expires_at);
CREATE INDEX tenant_subscriptions_tenant_history_idx ON public.tenant_subscriptions USING btree (tenant_id, created_at DESC);

-- public.inventory_movements
CREATE INDEX idx_inventory_movements_product ON public.inventory_movements USING btree (product_id, created_at DESC);
CREATE INDEX idx_inventory_movements_tenant_date ON public.inventory_movements USING btree (tenant_id, created_at DESC);
CREATE INDEX idx_inventory_movements_tenant_product_fk ON public.inventory_movements USING btree (tenant_id, product_id);
CREATE INDEX idx_inventory_movements_tenant_supplier_fk ON public.inventory_movements USING btree (tenant_id, supplier_id) WHERE (supplier_id IS NOT NULL);

-- public.delivery_notes
CREATE INDEX idx_delivery_notes_customer ON public.delivery_notes USING btree (customer_id, created_at DESC);
CREATE INDEX idx_delivery_notes_session ON public.delivery_notes USING btree (tenant_id, session_id);
CREATE INDEX idx_delivery_notes_tenant_created ON public.delivery_notes USING btree (tenant_id, created_at DESC);
CREATE INDEX idx_delivery_notes_tenant_customer_fk ON public.delivery_notes USING btree (tenant_id, customer_id) WHERE (customer_id IS NOT NULL);

-- public.cash_closures
CREATE UNIQUE INDEX idx_cash_closures_one_per_session ON public.cash_closures USING btree (session_id) WHERE (session_id IS NOT NULL);
CREATE INDEX idx_cash_closures_tenant_created ON public.cash_closures USING btree (tenant_id, created_at DESC);
CREATE INDEX idx_cash_closures_tenant_session_fk ON public.cash_closures USING btree (tenant_id, session_id) WHERE (session_id IS NOT NULL);

-- public.delivery_note_items
CREATE INDEX idx_delivery_note_items_note ON public.delivery_note_items USING btree (delivery_note_id);
CREATE INDEX idx_delivery_note_items_tenant_note_fk ON public.delivery_note_items USING btree (tenant_id, delivery_note_id);
CREATE INDEX idx_delivery_note_items_tenant_product_fk ON public.delivery_note_items USING btree (tenant_id, product_id);

-- public.payments
CREATE INDEX idx_payments_delivery_note ON public.payments USING btree (delivery_note_id);
CREATE INDEX idx_payments_session ON public.payments USING btree (tenant_id, session_id);
CREATE INDEX idx_payments_tenant_created ON public.payments USING btree (tenant_id, created_at DESC);
CREATE INDEX idx_payments_tenant_customer_fk ON public.payments USING btree (tenant_id, customer_id) WHERE (customer_id IS NOT NULL);
CREATE INDEX idx_payments_tenant_delivery_note_fk ON public.payments USING btree (tenant_id, delivery_note_id) WHERE (delivery_note_id IS NOT NULL);

-- public.delivery_note_refunds
CREATE INDEX idx_delivery_note_refunds_created_at ON public.delivery_note_refunds USING btree (tenant_id, created_at);
CREATE INDEX idx_delivery_note_refunds_note ON public.delivery_note_refunds USING btree (tenant_id, delivery_note_id);
CREATE INDEX idx_delivery_note_refunds_session ON public.delivery_note_refunds USING btree (tenant_id, session_id);
CREATE INDEX idx_delivery_note_refunds_tenant ON public.delivery_note_refunds USING btree (tenant_id);

-- -----------------------------------------------------------------------------
-- 5. FUNCIONES AUXILIARES Y HELPERS (8 funciones)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_platform_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.platform_admins pa
        WHERE pa.user_id = auth.uid()
    );
$function$;

CREATE OR REPLACE FUNCTION public.is_tenant_member(p_tenant_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select exists (
    select 1
    from public.tenant_memberships tm
    where tm.tenant_id = p_tenant_id
      and tm.user_id = auth.uid()
      and tm.is_active = true
  );
$function$;

CREATE OR REPLACE FUNCTION public.has_tenant_role(p_tenant_id uuid, p_roles text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select exists (
    select 1
    from public.tenant_memberships tm
    where tm.tenant_id = p_tenant_id
      and tm.user_id = auth.uid()
      and tm.is_active = true
      and tm.role = any (p_roles)
  );
$function$;

CREATE OR REPLACE FUNCTION public._get_tenant_effective_entitlements(p_tenant_id uuid)
 RETURNS TABLE(subscription_id uuid, max_users integer, features jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_current public.tenant_subscriptions%ROWTYPE;
    v_previous public.tenant_subscriptions%ROWTYPE;
BEGIN
    IF p_tenant_id IS NULL THEN
        RETURN;
    END IF;

    SELECT s.*
    INTO v_current
    FROM public.tenant_subscriptions s
    WHERE s.tenant_id = p_tenant_id
      AND s.is_current = true;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    -- Una suspensión o cancelación administrativa
    -- prevalece sobre cualquier período anterior.
    IF v_current.status IN ('suspended', 'cancelled', 'expired') THEN
        RETURN;
    END IF;

    -- Suscripción actual dentro de su vigencia.
    IF v_current.status IN ('active', 'pending')
       AND v_current.starts_at <= now()
       AND (
           v_current.expires_at IS NULL
           OR v_current.expires_at > now()
       ) THEN

        RETURN QUERY
        SELECT
            v_current.id,
            v_current.max_users_snapshot,
            v_current.features_snapshot;

        RETURN;
    END IF;

    -- Si hay una renovación futura, recuperar el período
    -- anterior que todavía siga vigente.
    IF v_current.status = 'pending'
       AND v_current.starts_at > now() THEN

        SELECT s.*
        INTO v_previous
        FROM public.tenant_subscriptions s
        WHERE s.tenant_id = p_tenant_id
          AND s.is_current = false
          AND s.status IN ('active', 'pending')
          AND s.starts_at <= now()
          AND (
              s.expires_at IS NULL
              OR s.expires_at > now()
          )
        ORDER BY
            s.starts_at DESC,
            s.created_at DESC
        LIMIT 1;

        IF FOUND THEN
            RETURN QUERY
            SELECT
                v_previous.id,
                v_previous.max_users_snapshot,
                v_previous.features_snapshot;

            RETURN;
        END IF;
    END IF;

    RETURN;
END;
$function$;

CREATE OR REPLACE FUNCTION public.assert_tenant_feature_access(p_tenant_id uuid, p_feature_key text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_tenant_active BOOLEAN;
  v_features JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión.'
      USING ERRCODE = '28000';
  END IF;

  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Debes indicar un negocio válido.'
      USING ERRCODE = '22023';
  END IF;

  -- La función no sustituye los permisos por rol:
  -- exige también una membresía activa en el negocio.
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'cajero', 'almacen']
  ) THEN
    RAISE EXCEPTION
      'No tienes una membresía activa en este negocio.'
      USING ERRCODE = '42501';
  END IF;

  -- El negocio debe seguir activo.
  SELECT t.is_active
  INTO v_tenant_active
  FROM public.tenants t
  WHERE t.id = p_tenant_id;

  IF NOT FOUND OR v_tenant_active IS NOT TRUE THEN
    RAISE EXCEPTION
      'El negocio está inactivo.'
      USING ERRCODE = 'K0001';
  END IF;

  -- Recuperar las condiciones efectivas de la suscripción.
  SELECT e.features
  INTO v_features
  FROM public._get_tenant_effective_entitlements(p_tenant_id) e
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'La suscripción del negocio no está vigente.'
      USING ERRCODE = 'K0002';
  END IF;

  -- NULL significa comprobar únicamente la suscripción.
  IF p_feature_key IS NULL THEN
    RETURN;
  END IF;

  IF NULLIF(BTRIM(p_feature_key), '') IS NULL THEN
    RAISE EXCEPTION 'La funcionalidad indicada no es válida.'
      USING ERRCODE = '22023';
  END IF;

  -- Comprobar que el plan incluya expresamente el módulo.
  IF COALESCE(
    v_features -> p_feature_key = 'true'::JSONB,
    FALSE
  ) IS NOT TRUE THEN
    RAISE EXCEPTION
      'La funcionalidad "%" no está incluida en el plan contratado.',
      p_feature_key
      USING ERRCODE = 'K0003';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.tenant_has_feature(p_tenant_id uuid, p_feature_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_features jsonb;
BEGIN
    IF auth.uid() IS NULL
       OR p_tenant_id IS NULL
       OR NULLIF(btrim(p_feature_key), '') IS NULL THEN
        RETURN false;
    END IF;

    -- No permitir consultar las funcionalidades
    -- de negocios ajenos.
    IF NOT public.has_tenant_role(
        p_tenant_id,
        ARRAY['owner', 'admin', 'cajero', 'almacen']
    ) THEN
        RETURN false;
    END IF;

    SELECT e.features
    INTO v_features
    FROM public._get_tenant_effective_entitlements(p_tenant_id) e
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    RETURN COALESCE(
        v_features -> p_feature_key = 'true'::jsonb,
        false
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.next_delivery_note_number(p_tenant_id uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_next bigint;
begin
  insert into public.tenant_sequences (tenant_id, last_delivery_note_number)
  values (p_tenant_id, 1)
  on conflict (tenant_id) do update
    set last_delivery_note_number = public.tenant_sequences.last_delivery_note_number + 1,
        updated_at = now()
  returning last_delivery_note_number into v_next;

  return v_next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.jsonb_object_length(p_json jsonb)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE STRICT
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT count(*)::integer
  FROM jsonb_object_keys(p_json);
$function$;

-- -----------------------------------------------------------------------------
-- 6A. FUNCIONES DE TRIGGER (7 funciones)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.assign_delivery_note_session()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_session_id uuid;
  v_tenant_id uuid;
BEGIN
  -- Serializa la operación con la apertura y el cierre de caja.
  SELECT id
  INTO v_tenant_id
  FROM public.tenants
  WHERE id = NEW.tenant_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  SELECT id
  INTO v_session_id
  FROM public.cash_register_sessions
  WHERE tenant_id = NEW.tenant_id
    AND status = 'open';

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'No hay una sesión de caja abierta para registrar la venta';
  END IF;

  NEW.session_id := v_session_id;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.assign_open_cash_session()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_session_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'payments' THEN

    IF NEW.payment_kind <> 'sale_payment' THEN
      RETURN NEW;
    END IF;

    SELECT session_id
    INTO v_session_id
    FROM public.delivery_notes
    WHERE id = NEW.delivery_note_id
      AND tenant_id = NEW.tenant_id;

    IF NOT FOUND OR v_session_id IS NULL THEN
      RAISE EXCEPTION
        'No se encontró la sesión de caja de la venta';
    END IF;

    NEW.session_id := v_session_id;

    RETURN NEW;
  END IF;

  -- Las devoluciones pertenecen a la sesión abierta
  -- en el momento en que se entrega el dinero.
  IF TG_TABLE_NAME = 'delivery_note_refunds' THEN

    PERFORM 1
    FROM public.tenants
    WHERE id = NEW.tenant_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'El negocio no existe o está inactivo';
    END IF;

    SELECT id
    INTO v_session_id
    FROM public.cash_register_sessions
    WHERE tenant_id = NEW.tenant_id
      AND status = 'open';

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'No hay una sesión de caja abierta para registrar la devolución';
    END IF;

    NEW.session_id := v_session_id;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_delivery_note_item_quantity_precision()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_quantity_decimals smallint;
BEGIN
  SELECT p.quantity_decimals
  INTO v_quantity_decimals
  FROM public.products p
  WHERE p.id = NEW.product_id
    AND p.tenant_id = NEW.tenant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado en el tenant del ítem';
  END IF;

  IF NEW.qty <> round(NEW.qty, v_quantity_decimals) THEN
    RAISE EXCEPTION
      'La cantidad % supera la precisión permitida de % decimales para este producto',
      NEW.qty,
      v_quantity_decimals;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_inventory_movement_quantity_precision()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_quantity_decimals smallint;
BEGIN
  SELECT p.quantity_decimals
  INTO v_quantity_decimals
  FROM public.products p
  WHERE p.id = NEW.product_id
    AND p.tenant_id = NEW.tenant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado en el tenant del movimiento';
  END IF;

  IF NEW.qty_delta <> round(NEW.qty_delta, v_quantity_decimals)
     OR NEW.stock_before <> round(NEW.stock_before, v_quantity_decimals)
     OR NEW.stock_after <> round(NEW.stock_after, v_quantity_decimals)
  THEN
    RAISE EXCEPTION
      'El movimiento supera la precisión permitida de % decimales para este producto',
      v_quantity_decimals;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.prevent_incompatible_product_precision_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.quantity_decimals IS NOT DISTINCT FROM OLD.quantity_decimals THEN
    RETURN NEW;
  END IF;

  -- Verificar ventas históricas.
  IF EXISTS (
    SELECT 1
    FROM public.delivery_note_items dni
    WHERE dni.product_id = OLD.id
      AND dni.tenant_id = OLD.tenant_id
      AND dni.qty <> round(dni.qty, NEW.quantity_decimals)
  ) THEN
    RAISE EXCEPTION
      'No se puede reducir la precisión: existen ventas históricas con cantidades incompatibles';
  END IF;

  -- Verificar movimientos históricos.
  IF EXISTS (
    SELECT 1
    FROM public.inventory_movements im
    WHERE im.product_id = OLD.id
      AND im.tenant_id = OLD.tenant_id
      AND (
        im.qty_delta <> round(im.qty_delta, NEW.quantity_decimals)
        OR im.stock_before <> round(im.stock_before, NEW.quantity_decimals)
        OR im.stock_after <> round(im.stock_after, NEW.quantity_decimals)
      )
  ) THEN
    RAISE EXCEPTION
      'No se puede reducir la precisión: existen movimientos históricos con cantidades incompatibles';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_delivery_note_item_snapshots()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_product_name text;
  v_unit text;
BEGIN
  SELECT p.name, p.unit
  INTO v_product_name, v_unit
  FROM public.products p
  WHERE p.id = NEW.product_id
    AND p.tenant_id = NEW.tenant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Producto no encontrado en el negocio correspondiente';
  END IF;

  NEW.product_name_snapshot := v_product_name;
  NEW.unit_snapshot := v_unit;

  RETURN NEW;
END;
$function$;

-- -----------------------------------------------------------------------------
-- 6B. FUNCIONES RPC DE NEGOCIO Y PLATAFORMA (34 funciones)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.add_tenant_member(p_tenant_id uuid, p_user_id uuid, p_role text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_actor_id uuid := auth.uid();
    v_actor_role text;
    v_membership_id uuid;
    v_locked_tenant_id uuid;

    v_max_users integer;
    v_active_members integer;
    v_features jsonb;
BEGIN
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Debes iniciar sesión';
    END IF;

    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el usuario que deseas incorporar';
    END IF;

    IF p_role IS NULL
       OR p_role NOT IN ('admin', 'cajero', 'almacen') THEN
        RAISE EXCEPTION 'El rol solicitado no está permitido';
    END IF;

    -- Serializar las operaciones de miembros del negocio.
    SELECT id
    INTO v_locked_tenant_id
    FROM public.tenants
    WHERE id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe';
    END IF;

    SELECT role
    INTO v_actor_role
    FROM public.tenant_memberships
    WHERE tenant_id = p_tenant_id
      AND user_id = v_actor_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND OR v_actor_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'No tienes permisos para incorporar miembros';
    END IF;

    IF v_actor_role = 'admin' AND p_role = 'admin' THEN
        RAISE EXCEPTION 'Solo el propietario puede incorporar administradores';
    END IF;

    PERFORM 1
    FROM public.profiles
    WHERE id = p_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El usuario no tiene una cuenta registrada en Kora POS';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.tenant_memberships
        WHERE tenant_id = p_tenant_id
          AND user_id = p_user_id
    ) THEN
        RAISE EXCEPTION
            'Este usuario ya tiene una membresía en el negocio. Utiliza la función de activación si está desactivada';
    END IF;

    -- Verificar suscripción y límite efectivo.
    SELECT e.max_users, e.features
    INTO v_max_users, v_features
    FROM public._get_tenant_effective_entitlements(p_tenant_id) e;

    IF v_max_users IS NULL THEN
        RAISE EXCEPTION
            'El negocio no tiene una suscripción vigente que permita incorporar miembros.';
    END IF;

    IF COALESCE(
        v_features -> 'team' = 'true'::jsonb,
        FALSE
    ) IS NOT TRUE THEN
        RAISE EXCEPTION
            'El plan contratado no incluye la gestión de equipo.';
    END IF;

    SELECT COUNT(*)::integer
    INTO v_active_members
    FROM public.tenant_memberships
    WHERE tenant_id = p_tenant_id
      AND is_active = true;

    -- El propietario también ocupa una plaza.
    IF v_active_members >= v_max_users THEN
        RAISE EXCEPTION
            'El plan permite hasta % usuarios activos. Actualmente hay %.',
            v_max_users,
            v_active_members
            USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.tenant_memberships (
        tenant_id,
        user_id,
        role,
        is_active
    )
    VALUES (
        p_tenant_id,
        p_user_id,
        p_role,
        true
    )
    RETURNING id INTO v_membership_id;

    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        p_tenant_id,
        v_actor_id,
        'membership.created',
        'tenant_membership',
        v_membership_id,
        jsonb_build_object(
            'user_id', p_user_id,
            'role', p_role,
            'subscription_max_users', v_max_users,
            'active_members_before', v_active_members
        )
    );

    RETURN v_membership_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.close_cash_register(p_tenant_id uuid, p_session_id uuid, p_counted_summary jsonb, p_closing_rate_bcv_usd numeric, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tenant_active boolean;
  v_session public.cash_register_sessions%ROWTYPE;

  v_pay_cash_usd numeric(18,2) := 0;
  v_pay_cash_bs numeric(18,2) := 0;
  v_pay_pago_movil numeric(18,2) := 0;
  v_pay_transfer_bs numeric(18,2) := 0;
  v_pay_usdt numeric(18,2) := 0;

  v_refund_cash_usd numeric(18,2) := 0;
  v_refund_cash_bs numeric(18,2) := 0;
  v_refund_pago_movil numeric(18,2) := 0;
  v_refund_transfer_bs numeric(18,2) := 0;
  v_refund_usdt numeric(18,2) := 0;

  v_change_usd numeric(18,2) := 0;
  v_change_bs numeric(18,2) := 0;

  v_expected_cash_usd numeric(18,2);
  v_expected_cash_bs numeric(18,2);
  v_expected_pago_movil numeric(18,2);
  v_expected_transfer_bs numeric(18,2);
  v_expected_usdt numeric(18,2);

  v_counted_cash_usd numeric(18,2);
  v_counted_cash_bs numeric(18,2);
  v_counted_pago_movil numeric(18,2);
  v_counted_transfer_bs numeric(18,2);
  v_counted_usdt numeric(18,2);

  v_expected_summary jsonb;
  v_counted_summary jsonb;
  v_diff_summary jsonb;

  v_total_expected_usd numeric(18,2);
  v_total_counted_usd numeric(18,2);
  v_total_diff_usd numeric(18,2);

  v_closed_at timestamptz := now();
  v_closure_id uuid;
BEGIN
  -- Autenticación y permisos generales.
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para cerrar la caja.';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para cerrar esta caja.';
  END IF;

  -- Validar tasa de cierre.
  IF p_closing_rate_bcv_usd IS NULL
     OR p_closing_rate_bcv_usd <= 0 THEN
    RAISE EXCEPTION 'La tasa BCV de cierre debe ser mayor que cero.';
  END IF;

  -- Validar estructura del conteo enviado.
  IF p_counted_summary IS NULL
     OR jsonb_typeof(p_counted_summary) <> 'object'
     OR jsonb_object_length(p_counted_summary) <> 5
     OR NOT (
       p_counted_summary ?& ARRAY[
         'cash_usd',
         'cash_bs',
         'pago_movil_bs',
         'transfer_bs',
         'usdt'
       ]
     ) THEN
    RAISE EXCEPTION
      'El conteo debe incluir exactamente cash_usd, cash_bs, pago_movil_bs, transfer_bs y usdt.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_each(p_counted_summary) AS entry(key, value)
    WHERE CASE
      WHEN jsonb_typeof(entry.value) = 'number'
        THEN entry.value::text::numeric < 0
      ELSE true
    END
  ) THEN
    RAISE EXCEPTION
      'Todos los importes contados deben ser números mayores o iguales a cero.';
  END IF;

  -- Bloquear primero el tenant.
  -- Esto serializa el cierre con ventas, reembolsos y aperturas.
  SELECT t.is_active
  INTO v_tenant_active
  FROM public.tenants t
  WHERE t.id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND OR v_tenant_active IS NOT TRUE THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo.';
  END IF;

  -- Bloquear la sesión.
  SELECT *
  INTO v_session
  FROM public.cash_register_sessions s
  WHERE s.id = p_session_id
    AND s.tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La sesión de caja no existe para este negocio.';
  END IF;

  IF v_session.status <> 'open' THEN
    RAISE EXCEPTION 'Esta sesión de caja ya está cerrada.';
  END IF;

  -- El cajero que abrió puede cerrar su sesión.
  -- Owner y admin también pueden hacerlo.
  IF v_session.opened_by <> v_actor_id
     AND NOT public.has_tenant_role(
       p_tenant_id,
       ARRAY['owner', 'admin']
     ) THEN
    RAISE EXCEPTION
      'Solo quien abrió la sesión, un propietario o un administrador puede cerrarla.';
  END IF;

  -- Pagos recibidos durante esta sesión.
  -- Se incluyen aunque la venta haya sido anulada posteriormente:
  -- el dinero sí ingresó originalmente.
  SELECT
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'cash_usd' AND p.currency = 'USD'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'cash_bs' AND p.currency = 'BS'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'pago_movil' AND p.currency = 'BS'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'transfer_bs' AND p.currency = 'BS'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'usdt' AND p.currency = 'USDT'
    ), 0)
  INTO
    v_pay_cash_usd,
    v_pay_cash_bs,
    v_pay_pago_movil,
    v_pay_transfer_bs,
    v_pay_usdt
  FROM public.payments p
  WHERE p.tenant_id = p_tenant_id
    AND p.session_id = p_session_id
    AND p.payment_kind = 'sale_payment';

  -- Cambio entregado durante las ventas de esta sesión.
  SELECT
    COALESCE(SUM(dn.change_amount_original) FILTER (
      WHERE dn.change_currency = 'USD'
    ), 0),
    COALESCE(SUM(dn.change_amount_original) FILTER (
      WHERE dn.change_currency = 'BS'
    ), 0)
  INTO
    v_change_usd,
    v_change_bs
  FROM public.delivery_notes dn
  WHERE dn.tenant_id = p_tenant_id
    AND dn.session_id = p_session_id;

  -- Reembolsos entregados físicamente durante esta sesión.
  SELECT
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'cash_usd' AND r.currency = 'USD'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'cash_bs' AND r.currency = 'BS'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'pago_movil' AND r.currency = 'BS'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'transfer_bs' AND r.currency = 'BS'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'usdt' AND r.currency = 'USDT'
    ), 0)
  INTO
    v_refund_cash_usd,
    v_refund_cash_bs,
    v_refund_pago_movil,
    v_refund_transfer_bs,
    v_refund_usdt
  FROM public.delivery_note_refunds r
  WHERE r.tenant_id = p_tenant_id
    AND r.session_id = p_session_id;

  -- Saldos esperados por canal.
  v_expected_cash_usd :=
    v_session.opening_cash_usd
    + v_pay_cash_usd
    - v_change_usd
    - v_refund_cash_usd;

  v_expected_cash_bs :=
    v_session.opening_cash_bs
    + v_pay_cash_bs
    - v_change_bs
    - v_refund_cash_bs;

  v_expected_pago_movil :=
    v_pay_pago_movil - v_refund_pago_movil;

  v_expected_transfer_bs :=
    v_pay_transfer_bs - v_refund_transfer_bs;

  v_expected_usdt :=
    v_pay_usdt - v_refund_usdt;

  -- Importes contados por el cajero.
  v_counted_cash_usd :=
    (p_counted_summary ->> 'cash_usd')::numeric;

  v_counted_cash_bs :=
    (p_counted_summary ->> 'cash_bs')::numeric;

  v_counted_pago_movil :=
    (p_counted_summary ->> 'pago_movil_bs')::numeric;

  v_counted_transfer_bs :=
    (p_counted_summary ->> 'transfer_bs')::numeric;

  v_counted_usdt :=
    (p_counted_summary ->> 'usdt')::numeric;

  -- Resúmenes en sus monedas originales.
  v_expected_summary := jsonb_build_object(
    'cash_usd', v_expected_cash_usd,
    'cash_bs', v_expected_cash_bs,
    'pago_movil_bs', v_expected_pago_movil,
    'transfer_bs', v_expected_transfer_bs,
    'usdt', v_expected_usdt
  );

  v_counted_summary := jsonb_build_object(
    'cash_usd', v_counted_cash_usd,
    'cash_bs', v_counted_cash_bs,
    'pago_movil_bs', v_counted_pago_movil,
    'transfer_bs', v_counted_transfer_bs,
    'usdt', v_counted_usdt
  );

  -- Diferencia positiva = sobrante.
  -- Diferencia negativa = faltante.
  v_diff_summary := jsonb_build_object(
    'cash_usd', v_counted_cash_usd - v_expected_cash_usd,
    'cash_bs', v_counted_cash_bs - v_expected_cash_bs,
    'pago_movil_bs', v_counted_pago_movil - v_expected_pago_movil,
    'transfer_bs', v_counted_transfer_bs - v_expected_transfer_bs,
    'usdt', v_counted_usdt - v_expected_usdt
  );

  -- Total esperado en USD usando equivalencias históricas.
  -- La apertura en Bs usa su tasa original.
  SELECT
    COALESCE(SUM(p.amount_usd_equivalent), 0)
  INTO v_total_expected_usd
  FROM public.payments p
  WHERE p.tenant_id = p_tenant_id
    AND p.session_id = p_session_id
    AND p.payment_kind = 'sale_payment';

 v_total_expected_usd :=
    v_session.opening_cash_usd
    + (
      v_session.opening_cash_bs
      / v_session.opening_rate_bcv_usd
    )
    + v_total_expected_usd
    - COALESCE((
      SELECT SUM(dn.change_usd)
      FROM public.delivery_notes dn
      WHERE dn.tenant_id = p_tenant_id
        AND dn.session_id = p_session_id
    ), 0)
    - COALESCE((
      SELECT SUM(r.amount_usd_equivalent)
      FROM public.delivery_note_refunds r
      WHERE r.tenant_id = p_tenant_id
        AND r.session_id = p_session_id
    ), 0);

  v_total_expected_usd :=
    ROUND(v_total_expected_usd, 2);

  -- Total contado convertido con la tasa BCV del cierre.
  v_total_counted_usd := ROUND(
    v_counted_cash_usd
    + (
      v_counted_cash_bs
      + v_counted_pago_movil
      + v_counted_transfer_bs
    ) / p_closing_rate_bcv_usd
    + v_counted_usdt,
    2
  );

  v_total_diff_usd := ROUND(
    v_total_counted_usd - v_total_expected_usd,
    2
  );

  -- Registrar el cierre.
  INSERT INTO public.cash_closures (
    tenant_id,
    session_id,
    period_start,
    period_end,
    expected_summary,
    counted_summary,
    diff_summary,
    total_expected_usd,
    total_counted_usd,
    total_diff_usd,
    closing_rate_bcv_usd,
    notes,
    closed_by,
    created_at
  )
  VALUES (
    p_tenant_id,
    p_session_id,
    v_session.opened_at,
    v_closed_at,
    v_expected_summary,
    v_counted_summary,
    v_diff_summary,
    v_total_expected_usd,
    v_total_counted_usd,
    v_total_diff_usd,
    p_closing_rate_bcv_usd,
    NULLIF(BTRIM(p_notes), ''),
    v_actor_id,
    v_closed_at
  )
  RETURNING id INTO v_closure_id;

  -- Marcar la sesión como cerrada.
  UPDATE public.cash_register_sessions
  SET
    status = 'closed',
    closed_by = v_actor_id,
    closed_at = v_closed_at
  WHERE id = p_session_id
    AND tenant_id = p_tenant_id;

  -- Auditoría.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata,
    created_at
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'cash_register_closed',
    'cash_register_session',
    p_session_id,
    jsonb_build_object(
      'closure_id', v_closure_id,
      'expected_summary', v_expected_summary,
      'counted_summary', v_counted_summary,
      'diff_summary', v_diff_summary,
      'total_expected_usd', v_total_expected_usd,
      'total_counted_usd', v_total_counted_usd,
      'total_diff_usd', v_total_diff_usd,
      'closing_rate_bcv_usd', p_closing_rate_bcv_usd
    ),
    v_closed_at
  );

  RETURN v_closure_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_customer(p_tenant_id uuid, p_name text, p_document_id text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_email text DEFAULT NULL::text, p_address text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_customer_id uuid;
  v_document_id text := NULLIF(btrim(p_document_id), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'customers');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id, ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para crear clientes';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del cliente es obligatorio';
  END IF;

  INSERT INTO public.customers (
    tenant_id, name, document_id, phone,
    email, address, notes
  )
  VALUES (
    p_tenant_id,
    btrim(p_name),
    v_document_id,
    NULLIF(btrim(p_phone), ''),
    NULLIF(btrim(p_email), ''),
    NULLIF(btrim(p_address), ''),
    NULLIF(btrim(p_notes), '')
  )
  RETURNING id INTO v_customer_id;

  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action,
    entity_type, entity_id, metadata
  )
  VALUES (
    p_tenant_id, v_actor_id,
    'customer.created', 'customer', v_customer_id,
    jsonb_build_object(
      'name', btrim(p_name),
      'document_id', v_document_id
    )
  );

  RETURN v_customer_id;

EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION
    'Ya existe un cliente con ese documento en este negocio'
    USING ERRCODE = '23505';
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_delivery_note(p_tenant_id uuid, p_customer_id uuid DEFAULT NULL::uuid, p_iva_rate numeric DEFAULT 0.00, p_rate_bcv_usd numeric DEFAULT NULL::numeric, p_rate_euro numeric DEFAULT NULL::numeric, p_rate_usdt numeric DEFAULT NULL::numeric, p_notes text DEFAULT NULL::text, p_items jsonb DEFAULT '[]'::jsonb, p_payments jsonb DEFAULT '[]'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_note_id uuid;
  v_correlative bigint;
  v_item record;
  v_product record;
  v_pay record;

  v_line_total numeric(14,2);
  v_subtotal numeric(14,2) := 0;
  v_iva_amount numeric(14,2) := 0;
  v_total numeric(14,2) := 0;

  v_paid_usd numeric(14,2) := 0;
  v_pay_usd numeric(14,2);

  v_cash_usd numeric(14,2) := 0;
  v_last_cash_usd numeric(14,2) := 0;
  v_electronic_usd numeric(14,2) := 0;

  v_change_usd numeric(14,2) := 0;
  v_change_amount numeric(14,2) := 0;
  v_change_currency text := NULL;
  v_change_rate numeric(18,6) := NULL;

BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'sales');
  -- Autenticación y permisos
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para registrar una venta';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para emitir notas de entrega en este tenant';
  END IF;

  -- Validar IVA
  IF p_iva_rate IS NULL OR p_iva_rate < 0 OR p_iva_rate > 100 THEN
    RAISE EXCEPTION 'El porcentaje de IVA debe estar entre 0 y 100';
  END IF;

  -- Validar tasas
  IF (p_rate_bcv_usd IS NOT NULL AND p_rate_bcv_usd <= 0)
     OR (p_rate_euro IS NOT NULL AND p_rate_euro <= 0)
     OR (p_rate_usdt IS NOT NULL AND p_rate_usdt <= 0) THEN
    RAISE EXCEPTION 'Las tasas de cambio deben ser mayores a cero';
  END IF;

  -- Validar productos
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'La nota de entrega debe incluir al menos un producto';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_items) AS elem
    WHERE jsonb_typeof(elem) IS DISTINCT FROM 'object'
  ) THEN
    RAISE EXCEPTION 'Cada ítem de venta debe ser un objeto válido';
  END IF;

  IF EXISTS (
    SELECT elem ->> 'product_id'
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY elem ->> 'product_id'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'No se permiten productos duplicados en una misma venta';
  END IF;

  -- Validar pagos
  IF jsonb_typeof(p_payments) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'La estructura de pagos debe ser un array';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_payments) AS elem
    WHERE jsonb_typeof(elem) IS DISTINCT FROM 'object'
  ) THEN
    RAISE EXCEPTION 'Cada pago debe ser un objeto válido';
  END IF;

  -- Validar cliente (opcional, incluso si está inactivo)
  IF p_customer_id IS NOT NULL THEN
    PERFORM 1
    FROM public.customers
    WHERE id = p_customer_id
      AND tenant_id = p_tenant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'El cliente no pertenece a este tenant';
    END IF;
  END IF;

  -- Calcular subtotal y validar stock
  FOR v_item IN
    SELECT
      (elem ->> 'product_id')::uuid AS product_id,
      (elem ->> 'qty')::numeric(14,4) AS qty,
      CASE
        WHEN elem ? 'unit_price_usd'
          AND (elem ->> 'unit_price_usd') <> ''
        THEN (elem ->> 'unit_price_usd')::numeric(14,4)
        ELSE NULL
      END AS custom_price
    FROM jsonb_array_elements(p_items) AS elem
  LOOP
    IF v_item.product_id IS NULL THEN
      RAISE EXCEPTION 'Cada ítem debe incluir un product_id válido';
    END IF;

    IF v_item.qty IS NULL OR v_item.qty <= 0 THEN
      RAISE EXCEPTION 'Cantidad inválida en ítem de venta';
    END IF;

    IF v_item.custom_price IS NOT NULL AND v_item.custom_price < 0 THEN
      RAISE EXCEPTION 'El precio personalizado no puede ser negativo';
    END IF;

    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Producto % no encontrado o inactivo', v_item.product_id;
    END IF;

    IF v_product.stock_qty < v_item.qty THEN
      RAISE EXCEPTION
        'Stock insuficiente para "%". Disponible: %, Solicitado: %',
        v_product.name,
        v_product.stock_qty,
        v_item.qty;
    END IF;

    v_line_total := round(
      v_item.qty * coalesce(v_item.custom_price, v_product.price_usd),
      2
    );

    v_subtotal := v_subtotal + v_line_total;
  END LOOP;

  v_iva_amount := round(v_subtotal * (p_iva_rate / 100.0), 2);
  v_total := round(v_subtotal + v_iva_amount, 2);

  -- Calcular pagos en orden de registro
  FOR v_pay IN
    SELECT
      elem ->> 'method' AS method,
      elem ->> 'currency' AS currency,
      (elem ->> 'amount_original')::numeric(14,4) AS amount_original,
      coalesce(
        nullif(elem ->> 'exchange_rate_used', '')::numeric(18,6),
        CASE
          WHEN elem ->> 'currency' IN ('USD', 'USDT') THEN 1
          ELSE NULL
        END
      ) AS rate_used,
      nullif(elem ->> 'reference_code', '') AS reference_code
    FROM jsonb_array_elements(p_payments)
      WITH ORDINALITY AS p(elem, ordinality)
    ORDER BY ordinality
  LOOP
    IF v_pay.method IS NULL OR v_pay.method NOT IN (
      'cash_usd',
      'cash_bs',
      'pago_movil',
      'transfer_bs',
      'usdt'
    ) THEN
      RAISE EXCEPTION 'Método de pago no permitido: %', v_pay.method;
    END IF;

    IF v_pay.currency IS NULL OR v_pay.currency NOT IN ('USD', 'BS', 'USDT') THEN
      RAISE EXCEPTION 'Moneda de pago no soportada: %', v_pay.currency;
    END IF;

    IF NOT (
      (v_pay.method = 'cash_usd' AND v_pay.currency = 'USD')
      OR (v_pay.method = 'cash_bs' AND v_pay.currency = 'BS')
      OR (v_pay.method = 'pago_movil' AND v_pay.currency = 'BS')
      OR (v_pay.method = 'transfer_bs' AND v_pay.currency = 'BS')
      OR (v_pay.method = 'usdt' AND v_pay.currency = 'USDT')
    ) THEN
      RAISE EXCEPTION
        'La moneda % no corresponde al método de pago %',
        v_pay.currency,
        v_pay.method;
    END IF;

    IF v_pay.amount_original IS NULL OR v_pay.amount_original <= 0 THEN
      RAISE EXCEPTION 'Monto de pago inválido';
    END IF;

    IF v_pay.rate_used IS NULL OR v_pay.rate_used <= 0 THEN
      RAISE EXCEPTION 'La tasa del pago debe ser mayor a cero';
    END IF;

    IF v_pay.currency IN ('USD', 'USDT') THEN
      v_pay_usd := round(v_pay.amount_original, 2);
    ELSE
      v_pay_usd := round(v_pay.amount_original / v_pay.rate_used, 2);
    END IF;

    IF v_pay_usd <= 0 THEN
      RAISE EXCEPTION 'El equivalente en USD del pago debe ser mayor a cero';
    END IF;

    v_paid_usd := v_paid_usd + v_pay_usd;

    IF v_pay.method IN ('cash_usd', 'cash_bs') THEN
      v_cash_usd := v_cash_usd + v_pay_usd;

      -- Guardar el último pago en efectivo individualmente.
      v_last_cash_usd := v_pay_usd;
      v_change_currency := v_pay.currency;
      v_change_rate := v_pay.rate_used;
    ELSE
      v_electronic_usd := v_electronic_usd + v_pay_usd;
    END IF;
  END LOOP;

  v_paid_usd := round(v_paid_usd, 2);
  v_cash_usd := round(v_cash_usd, 2);
  v_last_cash_usd := round(v_last_cash_usd, 2);
  v_electronic_usd := round(v_electronic_usd, 2);

  -- Los pagos electrónicos no pueden generar cambio.
  IF v_electronic_usd > v_total THEN
    RAISE EXCEPTION
      'Los pagos electrónicos superan el total de la venta. No se puede devolver cambio desde un pago electrónico';
  END IF;

  -- Exigir pago completo.
  IF v_paid_usd < v_total THEN
    RAISE EXCEPTION
      'Pago insuficiente. Total: % USD. Recibido: % USD',
      v_total,
      v_paid_usd;
  END IF;

  -- Calcular cambio.
  v_change_usd := round(v_paid_usd - v_total, 2);

  IF v_change_usd > 0 THEN

    -- Validar que el último pago en efectivo cubra
    -- individualmente el importe completo del cambio.
    IF v_cash_usd < v_change_usd
       OR v_last_cash_usd < v_change_usd
       OR v_change_currency IS NULL THEN
      RAISE EXCEPTION
        'El último pago en efectivo no es suficiente para entregar el cambio en su misma moneda';
    END IF;

    IF v_change_currency = 'USD' THEN
      v_change_amount := v_change_usd;
    ELSE
      v_change_amount := round(v_change_usd * v_change_rate, 2);
    END IF;

    IF v_change_amount <= 0 THEN
      RAISE EXCEPTION 'El importe físico del cambio debe ser mayor a cero';
    END IF;

  ELSE
    v_change_currency := NULL;
    v_change_rate := NULL;
    v_change_amount := 0;
  END IF;

  -- Obtener correlativo
  v_correlative := public.next_delivery_note_number(p_tenant_id);

  -- Crear nota de entrega
  INSERT INTO public.delivery_notes (
    tenant_id,
    correlative_number,
    customer_id,
    status,
    iva_rate,
    subtotal_usd,
    iva_usd,
    total_usd,
    paid_usd,
    credit_added_usd,
    overpayment_added_usd,
    change_usd,
    change_amount_original,
    change_currency,
    change_exchange_rate_used,
    rate_bcv_usd,
    rate_euro,
    rate_usdt,
    notes,
    created_by
  )
  VALUES (
    p_tenant_id,
    v_correlative,
    p_customer_id,
    'completed',
    p_iva_rate,
    v_subtotal,
    v_iva_amount,
    v_total,
    v_paid_usd,
    0,
    0,
    v_change_usd,
    v_change_amount,
    v_change_currency,
    v_change_rate,
    p_rate_bcv_usd,
    p_rate_euro,
    p_rate_usdt,
    p_notes,
    v_actor_id
  )
  RETURNING id INTO v_note_id;

  -- Insertar ítems y descontar inventario
  FOR v_item IN
    SELECT
      (elem ->> 'product_id')::uuid AS product_id,
      (elem ->> 'qty')::numeric(14,4) AS qty,
      CASE
        WHEN elem ? 'unit_price_usd'
          AND (elem ->> 'unit_price_usd') <> ''
        THEN (elem ->> 'unit_price_usd')::numeric(14,4)
        ELSE NULL
      END AS custom_price
    FROM jsonb_array_elements(p_items) AS elem
  LOOP
    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se pudo recuperar el producto de la venta';
    END IF;

    v_line_total := round(
      v_item.qty * coalesce(v_item.custom_price, v_product.price_usd),
      2
    );

    INSERT INTO public.delivery_note_items (
      tenant_id,
      delivery_note_id,
      product_id,
      qty,
      unit_price_usd,
      line_total_usd
    )
    VALUES (
      p_tenant_id,
      v_note_id,
      v_item.product_id,
      v_item.qty,
      coalesce(v_item.custom_price, v_product.price_usd),
      v_line_total
    );

    UPDATE public.products
    SET
      stock_qty = stock_qty - v_item.qty,
      updated_at = now()
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id;

    INSERT INTO public.inventory_movements (
      tenant_id,
      product_id,
      movement_type,
      qty_delta,
      stock_before,
      stock_after,
      unit_cost_usd,
      reference_type,
      reference_id,
      notes,
      created_by
    )
    VALUES (
      p_tenant_id,
      v_item.product_id,
      'sale_out',
      -v_item.qty,
      v_product.stock_qty,
      v_product.stock_qty - v_item.qty,
      v_product.cost_usd,
      'delivery_note',
      v_note_id,
      'Nota de entrega #' || v_correlative,
      v_actor_id
    );
  END LOOP;

  -- Registrar pagos
  FOR v_pay IN
    SELECT
      elem ->> 'method' AS method,
      elem ->> 'currency' AS currency,
      (elem ->> 'amount_original')::numeric(14,4) AS amount_original,
      coalesce(
        nullif(elem ->> 'exchange_rate_used', '')::numeric(18,6),
        CASE
          WHEN elem ->> 'currency' IN ('USD', 'USDT') THEN 1
          ELSE NULL
        END
      ) AS rate_used,
      nullif(elem ->> 'reference_code', '') AS reference_code
    FROM jsonb_array_elements(p_payments)
      WITH ORDINALITY AS p(elem, ordinality)
    ORDER BY ordinality
  LOOP
    IF v_pay.currency IN ('USD', 'USDT') THEN
      v_pay_usd := round(v_pay.amount_original, 2);
    ELSE
      v_pay_usd := round(v_pay.amount_original / v_pay.rate_used, 2);
    END IF;

    INSERT INTO public.payments (
      tenant_id,
      delivery_note_id,
      customer_id,
      payment_kind,
      method,
      currency,
      amount_original,
      exchange_rate_used,
      amount_usd_equivalent,
      reference_code,
      created_by
    )
    VALUES (
      p_tenant_id,
      v_note_id,
      p_customer_id,
      'sale_payment',
      v_pay.method,
      v_pay.currency,
      v_pay.amount_original,
      v_pay.rate_used,
      v_pay_usd,
      v_pay.reference_code,
      v_actor_id
    );
  END LOOP;

  -- Auditoría
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'sale.created',
    'delivery_note',
    v_note_id,
    jsonb_build_object(
      'correlative_number', v_correlative,
      'total_usd', v_total,
      'paid_usd', v_paid_usd,
      'cash_usd', v_cash_usd,
      'last_cash_usd', v_last_cash_usd,
      'electronic_usd', v_electronic_usd,
      'change_usd', v_change_usd,
      'change_amount_original', v_change_amount,
      'change_currency', v_change_currency,
      'change_exchange_rate_used', v_change_rate
    )
  );

  RETURN v_note_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_product(p_tenant_id uuid, p_name text, p_unit text DEFAULT 'und'::text, p_sku text DEFAULT NULL::text, p_cost_usd numeric DEFAULT 0, p_price_usd numeric DEFAULT 0, p_min_stock_alert numeric DEFAULT 0, p_quantity_decimals smallint DEFAULT 0)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_product_id uuid;
  v_sku text := NULLIF(btrim(p_sku), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para crear productos';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del producto es obligatorio';
  END IF;

  IF p_unit IS NULL OR btrim(p_unit) = '' THEN
    RAISE EXCEPTION 'La unidad del producto es obligatoria';
  END IF;

  IF p_cost_usd IS NULL OR p_cost_usd < 0
     OR p_price_usd IS NULL OR p_price_usd < 0 THEN
    RAISE EXCEPTION 'El costo y precio deben ser mayores o iguales a cero';
  END IF;

  IF p_min_stock_alert IS NULL OR p_min_stock_alert < 0 THEN
    RAISE EXCEPTION 'El stock mínimo no puede ser negativo';
  END IF;

  IF p_quantity_decimals IS NULL
     OR p_quantity_decimals NOT BETWEEN 0 AND 4 THEN
    RAISE EXCEPTION 'La precisión debe estar entre 0 y 4 decimales';
  END IF;

  IF p_min_stock_alert <> round(
    p_min_stock_alert,
    p_quantity_decimals
  ) THEN
    RAISE EXCEPTION
      'El stock mínimo supera la precisión configurada para el producto';
  END IF;

  INSERT INTO public.products (
    tenant_id,
    sku,
    name,
    unit,
    cost_usd,
    price_usd,
    stock_qty,
    min_stock_alert,
    quantity_decimals,
    is_active,
    updated_at
  )
  VALUES (
    p_tenant_id,
    v_sku,
    btrim(p_name),
    btrim(p_unit),
    p_cost_usd,
    p_price_usd,
    0,
    p_min_stock_alert,
    p_quantity_decimals,
    true,
    now()
  )
  RETURNING id INTO v_product_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'product.created',
    'product',
    v_product_id,
    jsonb_build_object(
      'name', btrim(p_name),
      'sku', v_sku,
      'unit', btrim(p_unit),
      'cost_usd', p_cost_usd,
      'price_usd', p_price_usd,
      'min_stock_alert', p_min_stock_alert,
      'quantity_decimals', p_quantity_decimals
    )
  );

  RETURN v_product_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_supplier(p_tenant_id uuid, p_name text, p_rif_or_id text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_supplier_id uuid;
  v_document text := NULLIF(btrim(p_rif_or_id), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'suppliers');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id, ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para crear proveedores';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del proveedor es obligatorio';
  END IF;

  INSERT INTO public.suppliers (
    tenant_id, name, rif_or_id, phone, notes
  )
  VALUES (
    p_tenant_id,
    btrim(p_name),
    v_document,
    NULLIF(btrim(p_phone), ''),
    NULLIF(btrim(p_notes), '')
  )
  RETURNING id INTO v_supplier_id;

  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action,
    entity_type, entity_id, metadata
  )
  VALUES (
    p_tenant_id, v_actor_id,
    'supplier.created', 'supplier', v_supplier_id,
    jsonb_build_object(
      'name', btrim(p_name),
      'rif_or_id', v_document
    )
  );

  RETURN v_supplier_id;

EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION
    'Ya existe un proveedor con ese documento en este negocio'
    USING ERRCODE = '23505';
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_tenant(p_name text, p_rif text DEFAULT NULL::text, p_default_iva numeric DEFAULT 0)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tenant_id uuid;

  v_name text := NULLIF(btrim(p_name), '');
  v_rif text := NULLIF(btrim(p_rif), '');
BEGIN
  -- Autenticación
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para crear un negocio';
  END IF;

  -- Validación del nombre
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'El nombre del negocio es obligatorio';
  END IF;

  -- Validación del IVA
  IF p_default_iva IS NULL
     OR p_default_iva::text IN ('NaN', 'Infinity', '-Infinity')
     OR p_default_iva < 0
     OR p_default_iva > 100 THEN
    RAISE EXCEPTION 'El IVA debe ser un número finito entre 0 y 100';
  END IF;

  -- Verificar que el usuario tenga perfil registrado.
  PERFORM 1
  FROM public.profiles
  WHERE id = v_actor_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el perfil del usuario autenticado';
  END IF;

  -- Crear negocio.
  INSERT INTO public.tenants (
    name,
    rif,
    default_iva,
    is_active,
    updated_at
  )
  VALUES (
    v_name,
    v_rif,
    p_default_iva,
    true,
    now()
  )
  RETURNING id INTO v_tenant_id;

  -- El creador se convierte automáticamente en propietario.
  INSERT INTO public.tenant_memberships (
    tenant_id,
    user_id,
    role,
    is_active
  )
  VALUES (
    v_tenant_id,
    v_actor_id,
    'owner',
    true
  );

  -- Auditoría de creación del negocio.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    v_tenant_id,
    v_actor_id,
    'tenant.created',
    'tenant',
    v_tenant_id,
    jsonb_build_object(
      'name', v_name,
      'rif', v_rif,
      'default_iva', p_default_iva
    )
  );

  -- Auditoría de asignación del propietario inicial.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  SELECT
    v_tenant_id,
    v_actor_id,
    'membership.created',
    'tenant_membership',
    tm.id,
    jsonb_build_object(
      'user_id', v_actor_id,
      'role', 'owner',
      'is_active', true,
      'reason', 'tenant_initial_owner'
    )
  FROM public.tenant_memberships tm
  WHERE tm.tenant_id = v_tenant_id
    AND tm.user_id = v_actor_id;

  RETURN v_tenant_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_tenant_members(p_tenant_id uuid)
 RETURNS TABLE(membership_id uuid, user_id uuid, full_name text, email text, role text, is_active boolean, joined_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  -- Solo propietario y administrador pueden consultar el equipo.
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para consultar el equipo';
  END IF;

  -- No permitir consultas de negocios inexistentes o inactivos.
  IF NOT EXISTS (
    SELECT 1
    FROM public.tenants t
    WHERE t.id = p_tenant_id
      AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  RETURN QUERY
  SELECT
    tm.id,
    tm.user_id,
    p.full_name,
    p.email,
    tm.role,
    tm.is_active,
    tm.created_at
  FROM public.tenant_memberships tm
  INNER JOIN public.profiles p
    ON p.id = tm.user_id
  WHERE tm.tenant_id = p_tenant_id
  ORDER BY
    CASE tm.role
      WHEN 'owner' THEN 1
      WHEN 'admin' THEN 2
      WHEN 'cajero' THEN 3
      WHEN 'almacen' THEN 4
      ELSE 5
    END,
    p.full_name NULLS LAST;
END;
$function$;

CREATE OR REPLACE FUNCTION public.open_cash_register(p_tenant_id uuid, p_opening_cash_usd numeric, p_opening_cash_bs numeric, p_opening_rate_bcv_usd numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_session_id uuid;
  v_tenant_active boolean;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'cash_register');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para abrir caja';
  END IF;

  IF p_opening_cash_usd IS NULL OR p_opening_cash_usd < 0
     OR p_opening_cash_bs IS NULL OR p_opening_cash_bs < 0 THEN
    RAISE EXCEPTION 'El efectivo inicial no puede ser negativo';
  END IF;

  IF p_opening_rate_bcv_usd IS NULL
     OR p_opening_rate_bcv_usd <= 0 THEN
    RAISE EXCEPTION 'La tasa BCV debe ser mayor a cero';
  END IF;

  SELECT is_active
  INTO v_tenant_active
  FROM public.tenants
  WHERE id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND OR v_tenant_active IS NOT TRUE THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.cash_register_sessions
    WHERE tenant_id = p_tenant_id
      AND status = 'open'
  ) THEN
    RAISE EXCEPTION 'Ya existe una caja abierta para este negocio';
  END IF;

  INSERT INTO public.cash_register_sessions (
    tenant_id,
    opened_by,
    opening_cash_usd,
    opening_cash_bs,
    opening_rate_bcv_usd
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    round(p_opening_cash_usd, 2),
    round(p_opening_cash_bs, 2),
    p_opening_rate_bcv_usd
  )
  RETURNING id INTO v_session_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'cash_register.opened',
    'cash_register_session',
    v_session_id,
    jsonb_build_object(
      'opening_cash_usd', p_opening_cash_usd,
      'opening_cash_bs', p_opening_cash_bs,
      'opening_rate_bcv_usd', p_opening_rate_bcv_usd
    )
  );

  RETURN v_session_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_assign_subscription(p_tenant_id uuid, p_billing_option_id uuid, p_starts_at timestamp with time zone DEFAULT now(), p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_option public.plan_billing_options%ROWTYPE;
    v_plan public.plans%ROWTYPE;

    v_subscription_id uuid;
    v_starts_at timestamptz := COALESCE(p_starts_at, now());
    v_expires_at timestamptz;
    v_status text;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar suscripciones.'
            USING ERRCODE = '42501';
    END IF;

    IF p_tenant_id IS NULL OR p_billing_option_id IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el negocio y la modalidad.';
    END IF;

    PERFORM 1
    FROM public.tenants
    WHERE id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.tenant_subscriptions
        WHERE tenant_id = p_tenant_id
          AND is_current = true
    ) THEN
        RAISE EXCEPTION
            'El negocio ya tiene una suscripción actual.';
    END IF;

    SELECT *
    INTO v_option
    FROM public.plan_billing_options
    WHERE id = p_billing_option_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La modalidad no existe o está inactiva.';
    END IF;

    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = v_option.plan_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan no existe o está inactivo.';
    END IF;

    v_expires_at :=
        v_starts_at + make_interval(
            months => v_option.duration_months::integer
        );

    IF v_expires_at <= now() THEN
        RAISE EXCEPTION 'El período contratado ya habría vencido.';
    END IF;

    v_status := CASE
        WHEN v_starts_at > now() THEN 'pending'
        ELSE 'active'
    END;

    INSERT INTO public.tenant_subscriptions (
        tenant_id,
        plan_id,
        billing_option_id,
        status,
        is_current,
        starts_at,
        expires_at,
        plan_code_snapshot,
        plan_name_snapshot,
        price_amount_snapshot,
        currency_code_snapshot,
        billing_period_snapshot,
        billing_duration_months_snapshot,
        max_users_snapshot,
        features_snapshot,
        assigned_by,
        notes
    )
    VALUES (
        p_tenant_id,
        v_plan.id,
        v_option.id,
        v_status,
        true,
        v_starts_at,
        v_expires_at,
        v_plan.code,
        v_plan.name,
        v_option.price_amount,
        v_option.currency_code,
        v_option.billing_period,
        v_option.duration_months,
        v_plan.max_users,
        v_plan.features,
        v_admin_id,
        NULLIF(btrim(p_notes), '')
    )
    RETURNING id INTO v_subscription_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        tenant_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        p_tenant_id,
        'subscription.assigned',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'plan_id', v_plan.id,
            'billing_option_id', v_option.id,
            'billing_period', v_option.billing_period,
            'duration_months', v_option.duration_months,
            'price_amount', v_option.price_amount,
            'currency_code', v_option.currency_code,
            'starts_at', v_starts_at,
            'expires_at', v_expires_at
        )
    );

    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        p_tenant_id,
        v_admin_id,
        'subscription.assigned',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'billing_period', v_option.billing_period,
            'status', v_status
        )
    );

    RETURN v_subscription_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_create_billing_option(p_plan_id uuid, p_billing_period text, p_price_amount numeric, p_currency_code text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();

    v_period text := lower(btrim(p_billing_period));
    v_currency text := upper(btrim(p_currency_code));

    v_duration smallint;
    v_option_id uuid;
    v_plan public.plans%ROWTYPE;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar modalidades.'
            USING ERRCODE = '42501';
    END IF;

    v_duration := CASE v_period
        WHEN 'monthly' THEN 1
        WHEN 'quarterly' THEN 3
        WHEN 'semiannual' THEN 6
        WHEN 'annual' THEN 12
        ELSE NULL
    END;

    IF v_duration IS NULL THEN
        RAISE EXCEPTION 'La modalidad debe ser monthly, quarterly, semiannual o annual.';
    END IF;

    IF p_price_amount IS NULL
       OR p_price_amount::text IN ('NaN', 'Infinity', '-Infinity')
       OR p_price_amount < 0
       OR p_price_amount <> round(p_price_amount, 2) THEN
        RAISE EXCEPTION 'El precio debe ser finito, no negativo y tener máximo dos decimales.';
    END IF;

    IF v_currency IS NULL
       OR v_currency !~ '^[A-Z0-9]{3,10}$' THEN
        RAISE EXCEPTION 'El código de moneda no es válido.';
    END IF;

    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = p_plan_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan no existe o está inactivo.';
    END IF;

    INSERT INTO public.plan_billing_options (
        plan_id,
        billing_period,
        duration_months,
        price_amount,
        currency_code
    )
    VALUES (
        p_plan_id,
        v_period,
        v_duration,
        p_price_amount,
        v_currency
    )
    RETURNING id INTO v_option_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        'billing_option.created',
        'plan_billing_option',
        v_option_id,
        jsonb_build_object(
            'plan_id', p_plan_id,
            'period', v_period,
            'duration_months', v_duration,
            'price_amount', p_price_amount,
            'currency_code', v_currency
        )
    );

    RETURN v_option_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_create_plan(p_code text, p_name text, p_description text, p_max_users integer, p_features jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_plan_id uuid;

    v_code text := lower(btrim(p_code));
    v_name text := NULLIF(btrim(p_name), '');
    v_features jsonb := COALESCE(p_features, '{}'::jsonb);
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar planes.'
            USING ERRCODE = '42501';
    END IF;

    IF v_code IS NULL OR v_code !~ '^[a-z0-9][a-z0-9_-]*$' THEN
        RAISE EXCEPTION 'El código del plan no es válido.';
    END IF;

    IF v_name IS NULL THEN
        RAISE EXCEPTION 'El nombre del plan es obligatorio.';
    END IF;

    IF p_max_users IS NULL OR p_max_users <= 0 THEN
        RAISE EXCEPTION 'El máximo de usuarios debe ser mayor que cero.';
    END IF;

    IF jsonb_typeof(v_features) <> 'object' THEN
        RAISE EXCEPTION 'Las funcionalidades deben ser un objeto JSON.';
    END IF;

    INSERT INTO public.plans (
        code,
        name,
        description,
        max_users,
        features
    )
    VALUES (
        v_code,
        v_name,
        NULLIF(btrim(p_description), ''),
        p_max_users,
        v_features
    )
    RETURNING id INTO v_plan_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        'plan.created',
        'plan',
        v_plan_id,
        jsonb_build_object(
            'code', v_code,
            'name', v_name,
            'max_users', p_max_users,
            'features', v_features
        )
    );

    RETURN v_plan_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_create_tenant(p_name text, p_owner_email text, p_billing_option_id uuid, p_rif text DEFAULT NULL::text, p_default_iva numeric DEFAULT 0, p_starts_at timestamp with time zone DEFAULT now(), p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();

    v_name text := NULLIF(btrim(p_name), '');
    v_email text := lower(btrim(p_owner_email));
    v_rif text := NULLIF(btrim(p_rif), '');

    v_owner_count integer;
    v_owner_id uuid;

    v_plan public.plans%ROWTYPE;
    v_option public.plan_billing_options%ROWTYPE;

    v_tenant_id uuid;
    v_membership_id uuid;
    v_subscription_id uuid;

    v_starts_at timestamptz := COALESCE(p_starts_at, now());
    v_expires_at timestamptz;
    v_status text;
BEGIN
    -- Autorización global.
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para crear negocios.'
            USING ERRCODE = '42501';
    END IF;

    -- Datos del negocio.
    IF v_name IS NULL THEN
        RAISE EXCEPTION 'El nombre del negocio es obligatorio.';
    END IF;

    IF v_email IS NULL OR position('@' IN v_email) < 2 THEN
        RAISE EXCEPTION 'El correo del propietario no es válido.';
    END IF;

    IF p_default_iva IS NULL
       OR p_default_iva::text IN ('NaN', 'Infinity', '-Infinity')
       OR p_default_iva < 0
       OR p_default_iva > 100 THEN
        RAISE EXCEPTION 'El IVA debe estar entre 0 y 100.';
    END IF;

    IF p_billing_option_id IS NULL OR v_starts_at IS NULL THEN
        RAISE EXCEPTION 'Debes seleccionar una modalidad y una fecha de inicio.';
    END IF;

    -- Identificar cuenta existente.
    SELECT COUNT(*)::integer
    INTO v_owner_count
    FROM auth.users u
    WHERE lower(btrim(u.email)) = v_email;

    IF v_owner_count <> 1 THEN
        RAISE EXCEPTION
            'El correo no identifica una única cuenta de Kora.';
    END IF;

    SELECT u.id
    INTO v_owner_id
    FROM auth.users u
    WHERE lower(btrim(u.email)) = v_email
      AND u.email_confirmed_at IS NOT NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El correo del propietario no está confirmado.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_owner_id
    ) THEN
        RAISE EXCEPTION 'La cuenta no tiene un perfil en Kora.';
    END IF;

    -- Bloquear la modalidad contratada.
    SELECT *
    INTO v_option
    FROM public.plan_billing_options
    WHERE id = p_billing_option_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La modalidad no existe o está inactiva.';
    END IF;

    -- Bloquear y comprobar el plan.
    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = v_option.plan_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan está inactivo.';
    END IF;

    -- Calcular vigencia según calendario.
    v_expires_at :=
        v_starts_at + make_interval(
            months => v_option.duration_months::integer
        );

    v_status := CASE
        WHEN v_starts_at > now() THEN 'pending'
        ELSE 'active'
    END;

    -- Crear negocio.
    INSERT INTO public.tenants (
        name,
        rif,
        default_iva,
        is_active,
        updated_at
    )
    VALUES (
        v_name,
        v_rif,
        p_default_iva,
        true,
        now()
    )
    RETURNING id INTO v_tenant_id;

    -- Asignar propietario.
    INSERT INTO public.tenant_memberships (
        tenant_id,
        user_id,
        role,
        is_active
    )
    VALUES (
        v_tenant_id,
        v_owner_id,
        'owner',
        true
    )
    RETURNING id INTO v_membership_id;

    -- Crear suscripción con condiciones contratadas.
    INSERT INTO public.tenant_subscriptions (
        tenant_id,
        plan_id,
        billing_option_id,
        status,
        is_current,
        starts_at,
        expires_at,
        plan_code_snapshot,
        plan_name_snapshot,
        price_amount_snapshot,
        currency_code_snapshot,
        billing_period_snapshot,
        billing_duration_months_snapshot,
        max_users_snapshot,
        features_snapshot,
        assigned_by,
        notes
    )
    VALUES (
        v_tenant_id,
        v_plan.id,
        v_option.id,
        v_status,
        true,
        v_starts_at,
        v_expires_at,
        v_plan.code,
        v_plan.name,
        v_option.price_amount,
        v_option.currency_code,
        v_option.billing_period,
        v_option.duration_months,
        v_plan.max_users,
        v_plan.features,
        v_admin_id,
        NULLIF(btrim(p_notes), '')
    )
    RETURNING id INTO v_subscription_id;

    -- Auditoría del negocio.
    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES
    (
        v_tenant_id,
        v_admin_id,
        'tenant.created',
        'tenant',
        v_tenant_id,
        jsonb_build_object(
            'name', v_name,
            'created_by_platform_admin', true
        )
    ),
    (
        v_tenant_id,
        v_admin_id,
        'membership.created',
        'tenant_membership',
        v_membership_id,
        jsonb_build_object(
            'user_id', v_owner_id,
            'role', 'owner',
            'reason', 'platform_admin_onboarding'
        )
    ),
    (
        v_tenant_id,
        v_admin_id,
        'subscription.created',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'plan_id', v_plan.id,
            'billing_option_id', v_option.id,
            'billing_period', v_option.billing_period,
            'duration_months', v_option.duration_months,
            'price_amount', v_option.price_amount,
            'currency_code', v_option.currency_code,
            'starts_at', v_starts_at,
            'expires_at', v_expires_at
        )
    );

    -- Auditoría global.
    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        tenant_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        v_tenant_id,
        'tenant.created',
        'tenant',
        v_tenant_id,
        jsonb_build_object(
            'owner_user_id', v_owner_id,
            'subscription_id', v_subscription_id,
            'plan_id', v_plan.id,
            'billing_option_id', v_option.id,
            'billing_period', v_option.billing_period,
            'duration_months', v_option.duration_months,
            'status', v_status,
            'expires_at', v_expires_at
        )
    );

    RETURN v_tenant_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_replace_subscription(p_tenant_id uuid, p_billing_option_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();

    v_previous public.tenant_subscriptions%ROWTYPE;
    v_option public.plan_billing_options%ROWTYPE;
    v_plan public.plans%ROWTYPE;

    v_subscription_id uuid;
    v_starts_at timestamptz;
    v_expires_at timestamptz;
    v_status text;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar suscripciones.'
            USING ERRCODE = '42501';
    END IF;

    IF p_tenant_id IS NULL OR p_billing_option_id IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el negocio y la modalidad.';
    END IF;

    PERFORM 1
    FROM public.tenants
    WHERE id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe.';
    END IF;

    SELECT *
    INTO v_previous
    FROM public.tenant_subscriptions
    WHERE tenant_id = p_tenant_id
      AND is_current = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no tiene una suscripción actual.';
    END IF;

    IF v_previous.status = 'suspended'
       AND v_previous.expires_at > now() THEN
        RAISE EXCEPTION
            'La suscripción está suspendida. Debes resolver la suspensión antes de renovarla o cambiarla.';
    END IF;

    -- Preservar el período pendiente o vigente.
    IF v_previous.status IN ('active', 'pending')
       AND v_previous.expires_at > now() THEN
        v_starts_at := v_previous.expires_at;
    ELSE
        v_starts_at := now();
    END IF;

    SELECT *
    INTO v_option
    FROM public.plan_billing_options
    WHERE id = p_billing_option_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La modalidad no existe o está inactiva.';
    END IF;

    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = v_option.plan_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan no existe o está inactivo.';
    END IF;

    v_expires_at :=
        v_starts_at + make_interval(
            months => v_option.duration_months::integer
        );

    v_status := CASE
        WHEN v_starts_at > now() THEN 'pending'
        ELSE 'active'
    END;

    -- Conservar íntegra la suscripción histórica.
    UPDATE public.tenant_subscriptions
    SET
        is_current = false,
        updated_at = now()
    WHERE id = v_previous.id;

    INSERT INTO public.tenant_subscriptions (
        tenant_id,
        plan_id,
        billing_option_id,
        status,
        is_current,
        starts_at,
        expires_at,
        plan_code_snapshot,
        plan_name_snapshot,
        price_amount_snapshot,
        currency_code_snapshot,
        billing_period_snapshot,
        billing_duration_months_snapshot,
        max_users_snapshot,
        features_snapshot,
        assigned_by,
        notes
    )
    VALUES (
        p_tenant_id,
        v_plan.id,
        v_option.id,
        v_status,
        true,
        v_starts_at,
        v_expires_at,
        v_plan.code,
        v_plan.name,
        v_option.price_amount,
        v_option.currency_code,
        v_option.billing_period,
        v_option.duration_months,
        v_plan.max_users,
        v_plan.features,
        v_admin_id,
        NULLIF(btrim(p_notes), '')
    )
    RETURNING id INTO v_subscription_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        tenant_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        p_tenant_id,
        'subscription.replaced',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'previous_subscription_id', v_previous.id,
            'previous_plan_id', v_previous.plan_id,
            'new_plan_id', v_plan.id,
            'billing_option_id', v_option.id,
            'billing_period', v_option.billing_period,
            'starts_at', v_starts_at,
            'expires_at', v_expires_at
        )
    );

    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        p_tenant_id,
        v_admin_id,
        'subscription.replaced',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'previous_subscription_id', v_previous.id,
            'new_plan_code', v_plan.code,
            'billing_period', v_option.billing_period
        )
    );

    RETURN v_subscription_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_set_billing_option_active(p_option_id uuid, p_is_active boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_option public.plan_billing_options%ROWTYPE;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar modalidades.'
            USING ERRCODE = '42501';
    END IF;

    IF p_option_id IS NULL OR p_is_active IS NULL THEN
        RAISE EXCEPTION 'Debes indicar la modalidad y su estado.';
    END IF;

    SELECT *
    INTO v_option
    FROM public.plan_billing_options
    WHERE id = p_option_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La modalidad no existe.';
    END IF;

    IF p_is_active THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.plans
            WHERE id = v_option.plan_id
              AND is_active = true
        ) THEN
            RAISE EXCEPTION 'No se puede activar una modalidad cuyo plan está inactivo.';
        END IF;
    END IF;

    IF v_option.is_active = p_is_active THEN
        RETURN p_option_id;
    END IF;

    UPDATE public.plan_billing_options
    SET
        is_active = p_is_active,
        updated_at = now()
    WHERE id = p_option_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        CASE
            WHEN p_is_active THEN 'billing_option.activated'
            ELSE 'billing_option.deactivated'
        END,
        'plan_billing_option',
        p_option_id,
        jsonb_build_object(
            'previous_status', v_option.is_active,
            'new_status', p_is_active,
            'plan_id', v_option.plan_id,
            'billing_period', v_option.billing_period
        )
    );

    RETURN p_option_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_set_plan_active(p_plan_id uuid, p_is_active boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_plan public.plans%ROWTYPE;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar planes.'
            USING ERRCODE = '42501';
    END IF;

    IF p_plan_id IS NULL OR p_is_active IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el plan y su nuevo estado.';
    END IF;

    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = p_plan_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan no existe.';
    END IF;

    IF v_plan.is_active = p_is_active THEN
        RETURN p_plan_id;
    END IF;

    UPDATE public.plans
    SET
        is_active = p_is_active,
        updated_at = now()
    WHERE id = p_plan_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        CASE
            WHEN p_is_active THEN 'plan.activated'
            ELSE 'plan.deactivated'
        END,
        'plan',
        p_plan_id,
        jsonb_build_object(
            'previous_status', v_plan.is_active,
            'new_status', p_is_active,
            'code', v_plan.code
        )
    );

    RETURN p_plan_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_set_subscription_status(p_tenant_id uuid, p_new_status text, p_reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();

    v_subscription public.tenant_subscriptions%ROWTYPE;
    v_new_status text := lower(btrim(p_new_status));
    v_effective_status text;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar suscripciones.'
            USING ERRCODE = '42501';
    END IF;

    IF p_tenant_id IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el negocio.';
    END IF;

    IF v_new_status NOT IN (
        'active',
        'suspended',
        'cancelled'
    ) THEN
        RAISE EXCEPTION
            'Estado no permitido. Utiliza active, suspended o cancelled.';
    END IF;

    PERFORM 1
    FROM public.tenants
    WHERE id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe.';
    END IF;

    SELECT *
    INTO v_subscription
    FROM public.tenant_subscriptions
    WHERE tenant_id = p_tenant_id
      AND is_current = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no tiene una suscripción actual.';
    END IF;

    IF v_new_status = 'active' THEN

        IF v_subscription.status = 'cancelled' THEN
            RAISE EXCEPTION
                'Una suscripción cancelada no puede reactivarse. Debes crear un nuevo período.';
        END IF;

        IF v_subscription.starts_at > now() THEN
            v_effective_status := 'pending';
        ELSE
            IF v_subscription.expires_at IS NOT NULL
               AND v_subscription.expires_at <= now() THEN
                RAISE EXCEPTION
                    'La suscripción venció. Debes contratar un nuevo período.';
            END IF;

            v_effective_status := 'active';
        END IF;

    ELSE
        v_effective_status := v_new_status;
    END IF;

    IF v_subscription.status = v_effective_status THEN
        RETURN v_subscription.id;
    END IF;

    UPDATE public.tenant_subscriptions
    SET
        status = v_effective_status,
        updated_at = now()
    WHERE id = v_subscription.id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        tenant_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        p_tenant_id,
        'subscription.status_changed',
        'tenant_subscription',
        v_subscription.id,
        jsonb_build_object(
            'previous_status', v_subscription.status,
            'new_status', v_effective_status,
            'reason', NULLIF(btrim(p_reason), '')
        )
    );

    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        p_tenant_id,
        v_admin_id,
        'subscription.status_changed',
        'tenant_subscription',
        v_subscription.id,
        jsonb_build_object(
            'previous_status', v_subscription.status,
            'new_status', v_effective_status,
            'reason', NULLIF(btrim(p_reason), '')
        )
    );

    RETURN v_subscription.id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_update_billing_option(p_option_id uuid, p_price_amount numeric, p_currency_code text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_option public.plan_billing_options%ROWTYPE;
    v_old_price numeric(18,2);
    v_old_currency text;

    v_currency text := upper(btrim(p_currency_code));
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar modalidades.'
            USING ERRCODE = '42501';
    END IF;

    IF p_price_amount IS NULL
       OR p_price_amount::text IN ('NaN', 'Infinity', '-Infinity')
       OR p_price_amount < 0
       OR p_price_amount <> round(p_price_amount, 2) THEN
        RAISE EXCEPTION 'El precio debe ser finito, no negativo y tener máximo dos decimales.';
    END IF;

    IF v_currency IS NULL
       OR v_currency !~ '^[A-Z0-9]{3,10}$' THEN
        RAISE EXCEPTION 'El código de moneda no es válido.';
    END IF;

    SELECT *
    INTO v_option
    FROM public.plan_billing_options
    WHERE id = p_option_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La modalidad no existe.';
    END IF;

    v_old_price := v_option.price_amount;
    v_old_currency := v_option.currency_code;

    UPDATE public.plan_billing_options
    SET
        price_amount = p_price_amount,
        currency_code = v_currency,
        updated_at = now()
    WHERE id = p_option_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        'billing_option.updated',
        'plan_billing_option',
        p_option_id,
        jsonb_build_object(
            'old_price', v_old_price,
            'new_price', p_price_amount,
            'old_currency', v_old_currency,
            'new_currency', v_currency
        )
    );

    RETURN p_option_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_update_plan(p_plan_id uuid, p_name text, p_description text, p_max_users integer, p_features jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_plan public.plans%ROWTYPE;
    v_before jsonb;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar planes.'
            USING ERRCODE = '42501';
    END IF;

    IF NULLIF(btrim(p_name), '') IS NULL THEN
        RAISE EXCEPTION 'El nombre del plan es obligatorio.';
    END IF;

    IF p_max_users IS NULL OR p_max_users <= 0 THEN
        RAISE EXCEPTION 'El máximo de usuarios debe ser mayor que cero.';
    END IF;

    IF jsonb_typeof(p_features) <> 'object' THEN
        RAISE EXCEPTION 'Las funcionalidades deben ser un objeto JSON.';
    END IF;

    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = p_plan_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan no existe.';
    END IF;

    v_before := to_jsonb(v_plan);

    UPDATE public.plans
    SET
        name = btrim(p_name),
        description = NULLIF(btrim(p_description), ''),
        max_users = p_max_users,
        features = p_features,
        updated_at = now()
    WHERE id = p_plan_id;

    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        'plan.updated',
        'plan',
        p_plan_id,
        jsonb_build_object(
            'before', v_before,
            'after', (
                SELECT to_jsonb(p)
                FROM public.plans p
                WHERE p.id = p_plan_id
            )
        )
    );

    RETURN p_plan_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.register_customer_payment(p_tenant_id uuid, p_customer_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric DEFAULT 1, p_reference_code text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_actor_id uuid := auth.uid();
  v_customer record;
  v_amount_usd numeric(14, 2);
  v_to_debt numeric(14, 2);
  v_to_overpayment numeric(14, 2);
  v_payment_id uuid;
begin
  if not public.has_tenant_role(p_tenant_id, array['owner', 'admin', 'cajero']) then
    raise exception 'No tienes permisos para registrar abonos de clientes';
  end if;

  if p_amount_original is null or p_amount_original <= 0 then
    raise exception 'El monto del abono debe ser mayor a cero';
  end if;

  select * into v_customer
  from public.customers
  where id = p_customer_id and tenant_id = p_tenant_id
  for update;

  if not found then
    raise exception 'Cliente no encontrado en el tenant';
  end if;

  if p_currency in ('USD', 'USDT') then
    v_amount_usd := round(p_amount_original, 2);
  elsif p_currency = 'BS' then
    if p_exchange_rate_used is null or p_exchange_rate_used <= 0 then
      raise exception 'Tasa inválida para abono en Bs';
    end if;
    v_amount_usd := round(p_amount_original / p_exchange_rate_used, 2);
  else
    raise exception 'Moneda no soportada: %', p_currency;
  end if;

  v_to_debt := least(v_customer.credit_balance_usd, v_amount_usd);
  v_to_overpayment := greatest(0, round(v_amount_usd - v_to_debt, 2));

  update public.customers
  set
    credit_balance_usd = round(credit_balance_usd - v_to_debt, 2),
    overpayment_balance_usd = round(overpayment_balance_usd + v_to_overpayment, 2),
    updated_at = now()
  where id = p_customer_id;

  insert into public.payments (
    tenant_id, delivery_note_id, customer_id, payment_kind,
    method, currency, amount_original, exchange_rate_used,
    amount_usd_equivalent, reference_code, created_by
  )
  values (
    p_tenant_id, null, p_customer_id, 'customer_credit_payment',
    p_method, p_currency, p_amount_original, p_exchange_rate_used,
    v_amount_usd, p_reference_code, v_actor_id
  )
  returning id into v_payment_id;

  insert into public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    p_tenant_id,
    v_actor_id,
    'customer.payment_registered',
    'customer',
    p_customer_id,
    jsonb_build_object(
      'payment_id', v_payment_id,
      'amount_usd', v_amount_usd,
      'applied_to_debt_usd', v_to_debt,
      'added_to_overpayment_usd', v_to_overpayment
    )
  );

  return v_payment_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.register_delivery_note_refund(p_tenant_id uuid, p_delivery_note_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_note record;
  v_refund_id uuid;
  v_amount_usd numeric(14,2);
  v_previous_refunds numeric(14,2);
  v_refundable_total numeric(14,2);
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para registrar devoluciones';
  END IF;

  IF p_method NOT IN (
    'cash_usd',
    'cash_bs',
    'pago_movil',
    'transfer_bs',
    'usdt'
  ) THEN
    RAISE EXCEPTION 'Método de devolución no permitido';
  END IF;

  IF NOT (
    (p_method = 'cash_usd' AND p_currency = 'USD')
    OR (p_method = 'cash_bs' AND p_currency = 'BS')
    OR (p_method = 'pago_movil' AND p_currency = 'BS')
    OR (p_method = 'transfer_bs' AND p_currency = 'BS')
    OR (p_method = 'usdt' AND p_currency = 'USDT')
  ) THEN
    RAISE EXCEPTION 'La moneda no corresponde al método de devolución';
  END IF;

  IF p_amount_original IS NULL OR p_amount_original <= 0 THEN
    RAISE EXCEPTION 'El importe debe ser mayor a cero';
  END IF;

  IF p_exchange_rate_used IS NULL OR p_exchange_rate_used <= 0 THEN
    RAISE EXCEPTION 'La tasa debe ser mayor a cero';
  END IF;

  IF p_reason IS NULL OR char_length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Debes indicar un motivo válido';
  END IF;

  -- Bloquear la venta para evitar devoluciones concurrentes.
  SELECT
    id,
    status,
    total_usd,
    paid_usd,
    change_usd
  INTO v_note
  FROM public.delivery_notes
  WHERE id = p_delivery_note_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La nota de entrega no existe en este tenant';
  END IF;

  IF v_note.status <> 'voided' THEN
    RAISE EXCEPTION 'Solo se pueden devolver ventas anuladas';
  END IF;

  -- Calcular equivalente en USD.
  IF p_currency IN ('USD', 'USDT') THEN
    v_amount_usd := round(p_amount_original, 2);
  ELSE
    v_amount_usd := round(
      p_amount_original / p_exchange_rate_used,
      2
    );
  END IF;

  IF v_amount_usd <= 0 THEN
    RAISE EXCEPTION 'El equivalente en USD debe ser mayor a cero';
  END IF;

  -- Importe neto efectivamente recibido por la venta.
  v_refundable_total := round(
    least(
      v_note.total_usd,
      v_note.paid_usd - v_note.change_usd
    ),
    2
  );

  SELECT coalesce(sum(amount_usd_equivalent), 0)
  INTO v_previous_refunds
  FROM public.delivery_note_refunds
  WHERE tenant_id = p_tenant_id
    AND delivery_note_id = p_delivery_note_id;

  IF round(v_previous_refunds + v_amount_usd, 2) > v_refundable_total THEN
    RAISE EXCEPTION
      'La devolución supera el importe pendiente de devolver. Máximo disponible: % USD',
      round(v_refundable_total - v_previous_refunds, 2);
  END IF;

  -- Registrar devolución.
  INSERT INTO public.delivery_note_refunds (
    tenant_id,
    delivery_note_id,
    method,
    currency,
    amount_original,
    exchange_rate_used,
    amount_usd_equivalent,
    reason,
    created_by
  )
  VALUES (
    p_tenant_id,
    p_delivery_note_id,
    p_method,
    p_currency,
    p_amount_original,
    p_exchange_rate_used,
    v_amount_usd,
    trim(p_reason),
    v_actor_id
  )
  RETURNING id INTO v_refund_id;

  -- Auditoría.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'sale.refund_registered',
    'delivery_note_refund',
    v_refund_id,
    jsonb_build_object(
      'delivery_note_id', p_delivery_note_id,
      'method', p_method,
      'currency', p_currency,
      'amount_original', p_amount_original,
      'amount_usd_equivalent', v_amount_usd,
      'reason', trim(p_reason)
    )
  );

  RETURN v_refund_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.register_exchange_rate(p_tenant_id uuid, p_currency_code text, p_rate_value numeric, p_source_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_rate_id uuid;
  v_currency_code text;
  v_source_note text;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'exchange_rates');

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para registrar tasas';
  END IF;

  v_currency_code := lower(btrim(p_currency_code));

  IF v_currency_code IS NULL OR v_currency_code NOT IN (
    'bcv_usd',
    'euro',
    'usdt'
  ) THEN
    RAISE EXCEPTION 'Código de moneda no permitido';
  END IF;

  IF p_rate_value IS NULL
     OR p_rate_value <= 0
     OR p_rate_value::text IN ('NaN', 'Infinity', '-Infinity')
  THEN
    RAISE EXCEPTION 'La tasa debe ser un número finito mayor que cero';
  END IF;

  v_source_note := NULLIF(btrim(p_source_note), '');

  INSERT INTO public.exchange_rates (
    tenant_id,
    currency_code,
    rate_value,
    source_note,
    created_by
  )
  VALUES (
    p_tenant_id,
    v_currency_code,
    p_rate_value,
    v_source_note,
    v_actor_id
  )
  RETURNING id INTO v_rate_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'exchange_rate.created',
    'exchange_rate',
    v_rate_id,
    jsonb_build_object(
      'currency_code', v_currency_code,
      'rate_value', p_rate_value,
      'source_note', v_source_note
    )
  );

  RETURN v_rate_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.register_inventory_movement(p_tenant_id uuid, p_product_id uuid, p_movement_type text, p_qty numeric, p_unit_cost_usd numeric DEFAULT NULL::numeric, p_supplier_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_stock_before numeric(14, 4);
  v_stock_after numeric(14, 4);
  v_qty_delta numeric(14, 4);
  v_movement_id uuid;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');
  -- Validar permisos
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para registrar movimientos de inventario en este tenant';
  END IF;

  -- Validar tipo de movimiento
  IF p_movement_type IS NULL OR p_movement_type NOT IN (
    'purchase_in',
    'internal_use',
    'waste',
    'adjustment'
  ) THEN
    RAISE EXCEPTION 'Tipo de movimiento no permitido: %', p_movement_type;
  END IF;

  -- Validar cantidad
  IF p_qty IS NULL OR p_qty = 0 THEN
    RAISE EXCEPTION 'La cantidad debe ser distinta de cero';
  END IF;

  -- Evitar costos negativos
  IF p_unit_cost_usd IS NOT NULL AND p_unit_cost_usd < 0 THEN
    RAISE EXCEPTION 'El costo unitario no puede ser negativo';
  END IF;

  -- Validar proveedor dentro del mismo tenant
  IF p_supplier_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.suppliers
    WHERE id = p_supplier_id
      AND tenant_id = p_tenant_id
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'El proveedor no existe, está inactivo o no pertenece a este tenant';
  END IF;

  -- Determinar signo de la cantidad
  IF p_movement_type = 'purchase_in' THEN
    IF p_qty < 0 THEN
      RAISE EXCEPTION 'Una compra debe tener cantidad positiva';
    END IF;

    v_qty_delta := p_qty;

  ELSIF p_movement_type IN ('internal_use', 'waste') THEN
    v_qty_delta := -abs(p_qty);

  ELSE
    v_qty_delta := p_qty;
  END IF;

  -- Bloquear producto para evitar condiciones de carrera
  SELECT stock_qty
  INTO v_stock_before
  FROM public.products
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado en este tenant';
  END IF;

  v_stock_after := v_stock_before + v_qty_delta;

  IF v_stock_after < 0 THEN
    RAISE EXCEPTION
      'Stock insuficiente. Stock actual: %, delta solicitado: %',
      v_stock_before,
      v_qty_delta;
  END IF;

  -- Actualizar existencias y costo cuando corresponda
  UPDATE public.products
  SET
    stock_qty = v_stock_after,
    cost_usd = CASE
      WHEN p_movement_type = 'purchase_in'
        AND p_unit_cost_usd IS NOT NULL
      THEN p_unit_cost_usd
      ELSE cost_usd
    END,
    updated_at = now()
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id;

  -- Registrar movimiento
  INSERT INTO public.inventory_movements (
    tenant_id,
    product_id,
    supplier_id,
    movement_type,
    qty_delta,
    stock_before,
    stock_after,
    unit_cost_usd,
    reference_type,
    notes,
    created_by
  )
  VALUES (
    p_tenant_id,
    p_product_id,
    p_supplier_id,
    p_movement_type,
    v_qty_delta,
    v_stock_before,
    v_stock_after,
    p_unit_cost_usd,
    'manual',
    p_notes,
    v_actor_id
  )
  RETURNING id INTO v_movement_id;

  -- Registrar auditoría para movimientos relevantes
  IF p_movement_type IN ('internal_use', 'waste', 'adjustment') THEN
    INSERT INTO public.audit_logs (
      tenant_id,
      actor_id,
      action,
      entity_type,
      entity_id,
      metadata
    )
    VALUES (
      p_tenant_id,
      v_actor_id,
      'inventory.' || p_movement_type,
      'product',
      p_product_id,
      jsonb_build_object(
        'movement_id', v_movement_id,
        'qty_delta', v_qty_delta,
        'stock_before', v_stock_before,
        'stock_after', v_stock_after,
        'notes', coalesce(p_notes, '')
      )
    );
  END IF;

  RETURN v_movement_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_customer_active(p_tenant_id uuid, p_customer_id uuid, p_is_active boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_previous_status boolean;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'customers');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id, ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para modificar clientes';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el estado del cliente';
  END IF;

  SELECT is_active
  INTO v_previous_status
  FROM public.customers
  WHERE id = p_customer_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente no encontrado en este negocio';
  END IF;

  IF v_previous_status = p_is_active THEN
    RETURN p_customer_id;
  END IF;

  UPDATE public.customers
  SET is_active = p_is_active,
      updated_at = now()
  WHERE id = p_customer_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action,
    entity_type, entity_id, metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    CASE WHEN p_is_active
      THEN 'customer.activated'
      ELSE 'customer.deactivated'
    END,
    'customer',
    p_customer_id,
    jsonb_build_object(
      'previous_status', v_previous_status,
      'new_status', p_is_active
    )
  );

  RETURN p_customer_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_product_active(p_tenant_id uuid, p_product_id uuid, p_is_active boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_current_active boolean;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para modificar el estado del producto';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el estado del producto';
  END IF;

  SELECT is_active
  INTO v_current_active
  FROM public.products
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado en este negocio';
  END IF;

  IF v_current_active = p_is_active THEN
    RETURN p_product_id;
  END IF;

  UPDATE public.products
  SET
    is_active = p_is_active,
    updated_at = now()
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    CASE
      WHEN p_is_active THEN 'product.activated'
      ELSE 'product.deactivated'
    END,
    'product',
    p_product_id,
    jsonb_build_object(
      'previous_status', v_current_active,
      'new_status', p_is_active
    )
  );

  RETURN p_product_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_supplier_active(p_tenant_id uuid, p_supplier_id uuid, p_is_active boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_previous_status boolean;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'suppliers');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id, ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para modificar proveedores';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el estado del proveedor';
  END IF;

  SELECT is_active
  INTO v_previous_status
  FROM public.suppliers
  WHERE id = p_supplier_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proveedor no encontrado en este negocio';
  END IF;

  IF v_previous_status = p_is_active THEN
    RETURN p_supplier_id;
  END IF;

  UPDATE public.suppliers
  SET is_active = p_is_active,
      updated_at = now()
  WHERE id = p_supplier_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action,
    entity_type, entity_id, metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    CASE WHEN p_is_active
      THEN 'supplier.activated'
      ELSE 'supplier.deactivated'
    END,
    'supplier',
    p_supplier_id,
    jsonb_build_object(
      'previous_status', v_previous_status,
      'new_status', p_is_active
    )
  );

  RETURN p_supplier_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_tenant_member_active(p_tenant_id uuid, p_membership_id uuid, p_is_active boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_actor_id uuid := auth.uid();
    v_actor_role text;

    v_target_user_id uuid;
    v_target_role text;
    v_previous_active boolean;

    v_locked_tenant_id uuid;

    v_max_users integer;
    v_active_members integer;
    v_features jsonb;
BEGIN
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Debes iniciar sesión';
    END IF;

    IF p_is_active IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el nuevo estado de la membresía';
    END IF;

    SELECT id
    INTO v_locked_tenant_id
    FROM public.tenants
    WHERE id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe';
    END IF;

    SELECT role
    INTO v_actor_role
    FROM public.tenant_memberships
    WHERE tenant_id = p_tenant_id
      AND user_id = v_actor_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND OR v_actor_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'No tienes permisos para gestionar miembros';
    END IF;

    SELECT user_id, role, is_active
    INTO v_target_user_id, v_target_role, v_previous_active
    FROM public.tenant_memberships
    WHERE id = p_membership_id
      AND tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La membresía no existe en este negocio';
    END IF;

    IF v_target_role = 'owner' THEN
        RAISE EXCEPTION 'No se puede modificar el estado del propietario';
    END IF;

    IF v_target_user_id = v_actor_id THEN
        RAISE EXCEPTION 'No puedes modificar tu propio estado de membresía';
    END IF;

    IF v_actor_role = 'admin'
       AND v_target_role = 'admin' THEN
        RAISE EXCEPTION
            'Solo el propietario puede gestionar la membresía de otro administrador';
    END IF;

    IF v_previous_active = p_is_active THEN
        RETURN p_membership_id;
    END IF;

    -- Comprobar cupo únicamente cuando se reactiva.
    IF p_is_active THEN

        SELECT e.max_users, e.features
        INTO v_max_users, v_features
        FROM public._get_tenant_effective_entitlements(p_tenant_id) e;

        IF v_max_users IS NULL THEN
            RAISE EXCEPTION
                'El negocio no tiene una suscripción vigente que permita reactivar miembros.';
        END IF;

        IF COALESCE(
            v_features -> 'team' = 'true'::jsonb,
            FALSE
        ) IS NOT TRUE THEN
            RAISE EXCEPTION
                'El plan contratado no incluye la gestión de equipo.';
        END IF;

        SELECT COUNT(*)::integer
        INTO v_active_members
        FROM public.tenant_memberships
        WHERE tenant_id = p_tenant_id
          AND is_active = true;

        IF v_active_members >= v_max_users THEN
            RAISE EXCEPTION
                'El plan permite hasta % usuarios activos. Actualmente hay %.',
                v_max_users,
                v_active_members
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    UPDATE public.tenant_memberships
    SET is_active = p_is_active
    WHERE id = p_membership_id
      AND tenant_id = p_tenant_id;

    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        p_tenant_id,
        v_actor_id,
        CASE
            WHEN p_is_active THEN 'membership.activated'
            ELSE 'membership.deactivated'
        END,
        'tenant_membership',
        p_membership_id,
        jsonb_build_object(
            'user_id', v_target_user_id,
            'role', v_target_role,
            'previous_status', v_previous_active,
            'new_status', p_is_active,
            'subscription_max_users', v_max_users
        )
    );

    RETURN p_membership_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.transfer_tenant_ownership(p_tenant_id uuid, p_new_owner_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();

  v_current_membership_id uuid;
  v_current_role text;

  v_target_membership_id uuid;
  v_target_role text;
  v_target_active boolean;

  v_locked_tenant_id uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF p_new_owner_user_id IS NULL
     OR p_new_owner_user_id = v_actor_id THEN
    RAISE EXCEPTION 'Debes seleccionar otro usuario como propietario';
  END IF;

  -- Bloquear el negocio.
  SELECT id
  INTO v_locked_tenant_id
  FROM public.tenants
  WHERE id = p_tenant_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  -- Verificar y bloquear al propietario actual.
  SELECT id, role
  INTO v_current_membership_id, v_current_role
  FROM public.tenant_memberships
  WHERE tenant_id = p_tenant_id
    AND user_id = v_actor_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND OR v_current_role <> 'owner' THEN
    RAISE EXCEPTION 'Solo el propietario actual puede transferir la propiedad';
  END IF;

  -- Verificar y bloquear al futuro propietario.
  SELECT id, role, is_active
  INTO v_target_membership_id, v_target_role, v_target_active
  FROM public.tenant_memberships
  WHERE tenant_id = p_tenant_id
    AND user_id = p_new_owner_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El nuevo propietario debe pertenecer al negocio';
  END IF;

  IF v_target_active IS NOT TRUE THEN
    RAISE EXCEPTION 'El nuevo propietario debe tener una membresía activa';
  END IF;

  IF v_target_role = 'owner' THEN
    RAISE EXCEPTION 'El usuario seleccionado ya es propietario';
  END IF;

  -- El antiguo propietario conserva acceso como administrador.
  UPDATE public.tenant_memberships
  SET role = 'admin'
  WHERE id = v_current_membership_id
    AND tenant_id = p_tenant_id;

  -- Asignar la propiedad al nuevo propietario.
  UPDATE public.tenant_memberships
  SET role = 'owner'
  WHERE id = v_target_membership_id
    AND tenant_id = p_tenant_id;

  -- Registrar la transferencia.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'tenant.ownership_transferred',
    'tenant',
    p_tenant_id,
    jsonb_build_object(
      'previous_owner_user_id', v_actor_id,
      'previous_owner_new_role', 'admin',
      'new_owner_user_id', p_new_owner_user_id,
      'previous_target_role', v_target_role,
      'new_owner_role', 'owner'
    )
  );

  RETURN v_target_membership_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_customer(p_tenant_id uuid, p_customer_id uuid, p_name text, p_document_id text, p_phone text, p_email text, p_address text, p_notes text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_customer public.customers%ROWTYPE;
  v_document_id text := NULLIF(btrim(p_document_id), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'customers');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id, ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para editar clientes';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del cliente es obligatorio';
  END IF;

  SELECT *
  INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente no encontrado en este negocio';
  END IF;

  UPDATE public.customers
  SET
    name = btrim(p_name),
    document_id = v_document_id,
    phone = NULLIF(btrim(p_phone), ''),
    email = NULLIF(btrim(p_email), ''),
    address = NULLIF(btrim(p_address), ''),
    notes = NULLIF(btrim(p_notes), ''),
    updated_at = now()
  WHERE id = p_customer_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action,
    entity_type, entity_id, metadata
  )
  VALUES (
    p_tenant_id, v_actor_id,
    'customer.updated', 'customer', p_customer_id,
    jsonb_build_object(
      'before', jsonb_build_object(
        'name', v_customer.name,
        'document_id', v_customer.document_id,
        'phone', v_customer.phone,
        'email', v_customer.email,
        'address', v_customer.address,
        'notes', v_customer.notes
      ),
      'after', jsonb_build_object(
        'name', btrim(p_name),
        'document_id', v_document_id,
        'phone', NULLIF(btrim(p_phone), ''),
        'email', NULLIF(btrim(p_email), ''),
        'address', NULLIF(btrim(p_address), ''),
        'notes', NULLIF(btrim(p_notes), '')
      )
    )
  );

  RETURN p_customer_id;

EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION
    'Ya existe otro cliente con ese documento en este negocio'
    USING ERRCODE = '23505';
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_product(p_tenant_id uuid, p_product_id uuid, p_name text, p_unit text, p_sku text, p_cost_usd numeric, p_price_usd numeric, p_min_stock_alert numeric, p_quantity_decimals smallint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_product public.products%ROWTYPE;
  v_sku text := NULLIF(btrim(p_sku), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para editar productos';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del producto es obligatorio';
  END IF;

  IF p_unit IS NULL OR btrim(p_unit) = '' THEN
    RAISE EXCEPTION 'La unidad del producto es obligatoria';
  END IF;

  IF p_cost_usd IS NULL OR p_cost_usd < 0
     OR p_price_usd IS NULL OR p_price_usd < 0 THEN
    RAISE EXCEPTION 'El costo y precio deben ser mayores o iguales a cero';
  END IF;

  IF p_min_stock_alert IS NULL OR p_min_stock_alert < 0 THEN
    RAISE EXCEPTION 'El stock mínimo no puede ser negativo';
  END IF;

  IF p_quantity_decimals IS NULL
     OR p_quantity_decimals NOT BETWEEN 0 AND 4 THEN
    RAISE EXCEPTION 'La precisión debe estar entre 0 y 4 decimales';
  END IF;

  IF p_min_stock_alert <> round(
    p_min_stock_alert,
    p_quantity_decimals
  ) THEN
    RAISE EXCEPTION
      'El stock mínimo supera la precisión configurada para el producto';
  END IF;

  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado en este negocio';
  END IF;

  UPDATE public.products
  SET
    name = btrim(p_name),
    unit = btrim(p_unit),
    sku = v_sku,
    cost_usd = p_cost_usd,
    price_usd = p_price_usd,
    min_stock_alert = p_min_stock_alert,
    quantity_decimals = p_quantity_decimals,
    updated_at = now()
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'product.updated',
    'product',
    p_product_id,
    jsonb_build_object(
      'before', jsonb_build_object(
        'name', v_product.name,
        'sku', v_product.sku,
        'unit', v_product.unit,
        'cost_usd', v_product.cost_usd,
        'price_usd', v_product.price_usd,
        'min_stock_alert', v_product.min_stock_alert,
        'quantity_decimals', v_product.quantity_decimals
      ),
      'after', jsonb_build_object(
        'name', btrim(p_name),
        'sku', v_sku,
        'unit', btrim(p_unit),
        'cost_usd', p_cost_usd,
        'price_usd', p_price_usd,
        'min_stock_alert', p_min_stock_alert,
        'quantity_decimals', p_quantity_decimals
      )
    )
  );

  RETURN p_product_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_supplier(p_tenant_id uuid, p_supplier_id uuid, p_name text, p_rif_or_id text, p_phone text, p_notes text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_supplier public.suppliers%ROWTYPE;
  v_document text := NULLIF(btrim(p_rif_or_id), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'suppliers');
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id, ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para editar proveedores';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del proveedor es obligatorio';
  END IF;

  SELECT *
  INTO v_supplier
  FROM public.suppliers
  WHERE id = p_supplier_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proveedor no encontrado en este negocio';
  END IF;

  UPDATE public.suppliers
  SET
    name = btrim(p_name),
    rif_or_id = v_document,
    phone = NULLIF(btrim(p_phone), ''),
    notes = NULLIF(btrim(p_notes), ''),
    updated_at = now()
  WHERE id = p_supplier_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action,
    entity_type, entity_id, metadata
  )
  VALUES (
    p_tenant_id, v_actor_id,
    'supplier.updated', 'supplier', p_supplier_id,
    jsonb_build_object(
      'before', jsonb_build_object(
        'name', v_supplier.name,
        'rif_or_id', v_supplier.rif_or_id,
        'phone', v_supplier.phone,
        'notes', v_supplier.notes
      ),
      'after', jsonb_build_object(
        'name', btrim(p_name),
        'rif_or_id', v_document,
        'phone', NULLIF(btrim(p_phone), ''),
        'notes', NULLIF(btrim(p_notes), '')
      )
    )
  );

  RETURN p_supplier_id;

EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION
    'Ya existe otro proveedor con ese documento en este negocio'
    USING ERRCODE = '23505';
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_tenant_member_role(p_tenant_id uuid, p_membership_id uuid, p_new_role text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_role text;

  v_target_user_id uuid;
  v_target_role text;
  v_target_active boolean;

  v_locked_tenant_id uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF p_new_role IS NULL
     OR p_new_role NOT IN ('admin', 'cajero', 'almacen') THEN
    RAISE EXCEPTION 'El nuevo rol no está permitido';
  END IF;

  -- Bloquear el negocio.
  SELECT id
  INTO v_locked_tenant_id
  FROM public.tenants
  WHERE id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe';
  END IF;

  -- Validar actor.
  SELECT role
  INTO v_actor_role
  FROM public.tenant_memberships
  WHERE tenant_id = p_tenant_id
    AND user_id = v_actor_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND OR v_actor_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'No tienes permisos para cambiar roles';
  END IF;

  -- Recuperar y bloquear la membresía objetivo.
  SELECT user_id, role, is_active
  INTO v_target_user_id, v_target_role, v_target_active
  FROM public.tenant_memberships
  WHERE id = p_membership_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La membresía no existe en este negocio';
  END IF;

  -- Proteger al propietario.
  IF v_target_role = 'owner' THEN
    RAISE EXCEPTION 'No se puede modificar el rol del propietario';
  END IF;

  -- Impedir que alguien modifique su propia membresía.
  IF v_target_user_id = v_actor_id THEN
    RAISE EXCEPTION 'No puedes modificar tu propio rol';
  END IF;

  -- Un administrador solo puede gestionar cajeros y almacén.
  IF v_actor_role = 'admin'
     AND (
       v_target_role NOT IN ('cajero', 'almacen')
       OR p_new_role NOT IN ('cajero', 'almacen')
     ) THEN
    RAISE EXCEPTION
      'Los administradores solo pueden cambiar roles entre cajero y almacén';
  END IF;

  -- Evitar auditorías innecesarias.
  IF v_target_role = p_new_role THEN
    RETURN p_membership_id;
  END IF;

  UPDATE public.tenant_memberships
  SET role = p_new_role
  WHERE id = p_membership_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'membership.role_changed',
    'tenant_membership',
    p_membership_id,
    jsonb_build_object(
      'user_id', v_target_user_id,
      'previous_role', v_target_role,
      'new_role', p_new_role
    )
  );

  RETURN p_membership_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_tenant_settings(p_tenant_id uuid, p_name text, p_rif text, p_default_iva numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tenant public.tenants%ROWTYPE;
  v_rif text := NULLIF(btrim(p_rif), '');
  v_name text := NULLIF(btrim(p_name), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, NULL);
  -- Autenticación
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  -- Permisos iniciales
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION
      'No tienes permisos para modificar la configuración del negocio';
  END IF;

  -- Validar nombre
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'El nombre del negocio es obligatorio';
  END IF;

  -- Validar IVA
  IF p_default_iva IS NULL
     OR p_default_iva::text IN ('NaN', 'Infinity', '-Infinity')
     OR p_default_iva < 0
     OR p_default_iva > 100 THEN
    RAISE EXCEPTION
      'El IVA debe ser un número finito entre 0 y 100';
  END IF;

  -- Bloquear el negocio para serializar cambios de configuración
  -- y operaciones de administración de miembros.
  SELECT *
  INTO v_tenant
  FROM public.tenants
  WHERE id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe';
  END IF;

  -- Volver a comprobar permisos después del bloqueo.
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'Tu membresía ya no permite modificar este negocio';
  END IF;

  -- Evitar auditorías innecesarias cuando no hay cambios.
  IF v_tenant.name IS NOT DISTINCT FROM v_name
     AND v_tenant.rif IS NOT DISTINCT FROM v_rif
     AND v_tenant.default_iva = p_default_iva THEN
    RETURN p_tenant_id;
  END IF;

  -- Actualizar únicamente los campos permitidos.
  UPDATE public.tenants
  SET
    name = v_name,
    rif = v_rif,
    default_iva = p_default_iva,
    updated_at = now()
  WHERE id = p_tenant_id;

  -- Registrar auditoría.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'tenant.settings_updated',
    'tenant',
    p_tenant_id,
    jsonb_build_object(
      'before', jsonb_build_object(
        'name', v_tenant.name,
        'rif', v_tenant.rif,
        'default_iva', v_tenant.default_iva
      ),
      'after', jsonb_build_object(
        'name', v_name,
        'rif', v_rif,
        'default_iva', p_default_iva
      )
    )
  );

  RETURN p_tenant_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_note record;
  v_item record;
  v_product record;
BEGIN
  -- Autenticación
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para anular una venta';
  END IF;

  -- Validar motivo
  IF p_void_reason IS NULL OR length(trim(p_void_reason)) < 3 THEN
    RAISE EXCEPTION 'Debes indicar un motivo de anulación válido';
  END IF;

  -- Bloquear nota para evitar anulaciones concurrentes
  SELECT *
  INTO v_note
  FROM public.delivery_notes
  WHERE id = p_delivery_note_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nota de entrega no encontrada';
  END IF;

  -- Validar permisos
  IF NOT public.has_tenant_role(
    v_note.tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'Solo owner o admin pueden anular notas de entrega';
  END IF;

  IF v_note.status = 'voided' THEN
    RAISE EXCEPTION 'Esta nota de entrega ya se encuentra anulada';
  END IF;

  -- Devolver stock de cada artículo
  FOR v_item IN
    SELECT *
    FROM public.delivery_note_items
    WHERE delivery_note_id = v_note.id
      AND tenant_id = v_note.tenant_id
  LOOP
    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = v_note.tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'No se encontró el producto % para devolver el inventario',
        v_item.product_id;
    END IF;

    UPDATE public.products
    SET
      stock_qty = stock_qty + v_item.qty,
      updated_at = now()
    WHERE id = v_product.id
      AND tenant_id = v_note.tenant_id;

    INSERT INTO public.inventory_movements (
      tenant_id,
      product_id,
      movement_type,
      qty_delta,
      stock_before,
      stock_after,
      unit_cost_usd,
      reference_type,
      reference_id,
      notes,
      created_by
    )
    VALUES (
      v_note.tenant_id,
      v_product.id,
      'sale_void_in',
      v_item.qty,
      v_product.stock_qty,
      v_product.stock_qty + v_item.qty,
      v_product.cost_usd,
      'delivery_note_void',
      v_note.id,
      'Anulación nota #' || v_note.correlative_number,
      v_actor_id
    );
  END LOOP;

  -- Anular únicamente los pagos de esta nota y tenant
  UPDATE public.payments
  SET is_voided = true
  WHERE delivery_note_id = v_note.id
    AND tenant_id = v_note.tenant_id
    AND is_voided = false;

  -- No modificar saldos del cliente.
  -- Los créditos y saldos a favor están fuera del alcance actual.

  -- Actualizar estado de la nota
  UPDATE public.delivery_notes
  SET
    status = 'voided',
    void_reason = trim(p_void_reason),
    voided_by = v_actor_id,
    voided_at = now()
  WHERE id = v_note.id
    AND tenant_id = v_note.tenant_id;

  -- Registrar auditoría
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    v_note.tenant_id,
    v_actor_id,
    'sale.voided',
    'delivery_note',
    v_note.id,
    jsonb_build_object(
      'correlative_number', v_note.correlative_number,
      'total_usd', v_note.total_usd,
      'paid_usd', v_note.paid_usd,
      'change_usd', v_note.change_usd,
      'change_amount_original', v_note.change_amount_original,
      'change_currency', v_note.change_currency,
      'void_reason', trim(p_void_reason)
    )
  );
END;
$function$;

-- -----------------------------------------------------------------------------
-- 7. TRIGGERS (8 triggers: 1 en auth.users + 7 en public)
-- -----------------------------------------------------------------------------
-- Nota Supabase: on_auth_user_created requiere ejecutar la migración con un
-- rol autorizado sobre auth.users (rol postgres estándar de Supabase).

-- auth.users -> on_auth_user_created
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- public.products -> trg_product_precision_history
CREATE TRIGGER trg_product_precision_history BEFORE UPDATE OF quantity_decimals ON public.products FOR EACH ROW EXECUTE FUNCTION public.prevent_incompatible_product_precision_change();

-- public.inventory_movements -> trg_inventory_movement_quantity_precision
CREATE TRIGGER trg_inventory_movement_quantity_precision BEFORE INSERT OR UPDATE ON public.inventory_movements FOR EACH ROW EXECUTE FUNCTION public.enforce_inventory_movement_quantity_precision();

-- public.delivery_notes -> delivery_notes_assign_cash_session
CREATE TRIGGER delivery_notes_assign_cash_session BEFORE INSERT ON public.delivery_notes FOR EACH ROW EXECUTE FUNCTION public.assign_delivery_note_session();

-- public.delivery_note_items -> trg_delivery_note_item_quantity_precision
CREATE TRIGGER trg_delivery_note_item_quantity_precision BEFORE INSERT OR UPDATE ON public.delivery_note_items FOR EACH ROW EXECUTE FUNCTION public.enforce_delivery_note_item_quantity_precision();

-- public.delivery_note_items -> trg_delivery_note_item_snapshots
CREATE TRIGGER trg_delivery_note_item_snapshots BEFORE INSERT OR UPDATE OF product_id, tenant_id ON public.delivery_note_items FOR EACH ROW EXECUTE FUNCTION public.set_delivery_note_item_snapshots();

-- public.payments -> payments_assign_cash_session
CREATE TRIGGER payments_assign_cash_session BEFORE INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION public.assign_open_cash_session();

-- public.delivery_note_refunds -> refunds_assign_cash_session
CREATE TRIGGER refunds_assign_cash_session BEFORE INSERT ON public.delivery_note_refunds FOR EACH ROW EXECUTE FUNCTION public.assign_open_cash_session();

-- -----------------------------------------------------------------------------
-- 8. VISTAS (6 vistas normales, todas con security_invoker = true)
-- -----------------------------------------------------------------------------

-- public.current_exchange_rates
CREATE OR REPLACE VIEW public.current_exchange_rates
WITH (security_invoker = true) AS
 SELECT DISTINCT ON (tenant_id, currency_code) id,
    tenant_id,
    currency_code,
    rate_value,
    source_note,
    created_by,
    created_at
   FROM public.exchange_rates er
  ORDER BY tenant_id, currency_code, created_at DESC, id DESC;

-- public.v_latest_exchange_rates
CREATE OR REPLACE VIEW public.v_latest_exchange_rates
WITH (security_invoker = true) AS
 SELECT DISTINCT ON (tenant_id, currency_code) id,
    tenant_id,
    currency_code,
    rate_value,
    source_note,
    created_by,
    created_at
   FROM public.exchange_rates
  ORDER BY tenant_id, currency_code, created_at DESC;

-- public.product_stock_alerts
CREATE OR REPLACE VIEW public.product_stock_alerts
WITH (security_invoker = true) AS
 SELECT id AS product_id,
    tenant_id,
    sku,
    name,
    unit,
    stock_qty,
    min_stock_alert,
    quantity_decimals,
    round(GREATEST(min_stock_alert - stock_qty, 0::numeric), quantity_decimals::integer) AS missing_quantity,
    updated_at
   FROM public.products p
  WHERE is_active = true AND min_stock_alert > 0::numeric AND stock_qty <= min_stock_alert;

-- public.customer_product_purchase_summary
CREATE OR REPLACE VIEW public.customer_product_purchase_summary
WITH (security_invoker = true) AS
 SELECT dn.customer_id,
    dn.tenant_id,
    dni.product_id,
    dni.product_name_snapshot AS product_name,
    dni.unit_snapshot AS unit,
    count(DISTINCT dn.id) AS purchase_count,
    sum(dni.qty) AS total_quantity,
    sum(dni.line_total_usd)::numeric(14,2) AS total_spent_usd,
    min(dn.created_at) AS first_purchase_at,
    max(dn.created_at) AS last_purchase_at
   FROM public.delivery_notes dn
     JOIN public.delivery_note_items dni ON dni.delivery_note_id = dn.id AND dni.tenant_id = dn.tenant_id
  WHERE dn.customer_id IS NOT NULL AND dn.status = 'completed'::text
  GROUP BY dn.customer_id, dn.tenant_id, dni.product_id, dni.product_name_snapshot, dni.unit_snapshot;

-- public.customer_purchase_summary
CREATE OR REPLACE VIEW public.customer_purchase_summary
WITH (security_invoker = true) AS
 SELECT c.id AS customer_id,
    c.tenant_id,
    c.name AS customer_name,
    c.document_id,
    c.is_active,
    c.created_at AS customer_since,
    COALESCE(s.completed_purchases, 0::bigint) AS completed_purchases,
    COALESCE(s.voided_purchases, 0::bigint) AS voided_purchases,
    COALESCE(s.total_spent_usd, 0::numeric)::numeric(14,2) AS total_spent_usd,
    COALESCE(s.voided_sales_total_usd, 0::numeric)::numeric(14,2) AS voided_sales_total_usd,
    COALESCE(r.total_refunded_usd, 0::numeric)::numeric(14,2) AS total_refunded_usd,
    COALESCE(s.average_ticket_usd, 0::numeric)::numeric(14,2) AS average_ticket_usd,
    s.first_purchase_at,
    s.last_purchase_at
   FROM public.customers c
     LEFT JOIN LATERAL ( SELECT count(*) FILTER (WHERE dn.status = 'completed'::text) AS completed_purchases,
            count(*) FILTER (WHERE dn.status = 'voided'::text) AS voided_purchases,
            sum(dn.total_usd) FILTER (WHERE dn.status = 'completed'::text) AS total_spent_usd,
            sum(dn.total_usd) FILTER (WHERE dn.status = 'voided'::text) AS voided_sales_total_usd,
            avg(dn.total_usd) FILTER (WHERE dn.status = 'completed'::text) AS average_ticket_usd,
            min(dn.created_at) FILTER (WHERE dn.status = 'completed'::text) AS first_purchase_at,
            max(dn.created_at) FILTER (WHERE dn.status = 'completed'::text) AS last_purchase_at
           FROM public.delivery_notes dn
          WHERE dn.customer_id = c.id AND dn.tenant_id = c.tenant_id) s ON true
     LEFT JOIN LATERAL ( SELECT sum(rf.amount_usd_equivalent) AS total_refunded_usd
           FROM public.delivery_note_refunds rf
             JOIN public.delivery_notes dn ON dn.id = rf.delivery_note_id AND dn.tenant_id = rf.tenant_id
          WHERE dn.customer_id = c.id AND dn.tenant_id = c.tenant_id) r ON true;

-- public.customer_purchase_history
CREATE OR REPLACE VIEW public.customer_purchase_history
WITH (security_invoker = true) AS
 SELECT c.id AS customer_id,
    c.tenant_id,
    c.name AS customer_name,
    dn.id AS delivery_note_id,
    dn.correlative_number,
    dn.status,
    dn.created_at,
    dn.subtotal_usd,
    dn.iva_rate,
    dn.iva_usd,
    dn.total_usd,
    dn.paid_usd,
    dn.change_usd,
    dn.notes,
    dn.void_reason,
    dn.voided_at,
    COALESCE(i.item_count, 0::bigint) AS item_count,
    COALESCE(i.items, '[]'::jsonb) AS items,
    COALESCE(r.total_refunded_usd, 0::numeric)::numeric(14,2) AS total_refunded_usd,
    COALESCE(r.refunds, '[]'::jsonb) AS refunds
   FROM public.customers c
     JOIN public.delivery_notes dn ON dn.customer_id = c.id AND dn.tenant_id = c.tenant_id
     LEFT JOIN LATERAL ( SELECT count(*) AS item_count,
            jsonb_agg(jsonb_build_object('product_id', dni.product_id, 'product_name', dni.product_name_snapshot, 'unit', dni.unit_snapshot, 'quantity', dni.qty, 'unit_price_usd', dni.unit_price_usd, 'line_total_usd', dni.line_total_usd) ORDER BY dni.id) AS items
           FROM public.delivery_note_items dni
          WHERE dni.delivery_note_id = dn.id AND dni.tenant_id = dn.tenant_id) i ON true
     LEFT JOIN LATERAL ( SELECT sum(rf.amount_usd_equivalent) AS total_refunded_usd,
            jsonb_agg(jsonb_build_object('refund_id', rf.id, 'method', rf.method, 'currency', rf.currency, 'amount_original', rf.amount_original, 'amount_usd_equivalent', rf.amount_usd_equivalent, 'reason', rf.reason, 'created_at', rf.created_at) ORDER BY rf.created_at) AS refunds
           FROM public.delivery_note_refunds rf
          WHERE rf.delivery_note_id = dn.id AND rf.tenant_id = dn.tenant_id) r ON true;

-- -----------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY (21 tablas con RLS activo + 22 políticas originales)
-- -----------------------------------------------------------------------------
-- FORCE ROW LEVEL SECURITY permanece desactivado (false) en las 21 tablas.
-- public.platform_admins queda sin políticas (deny-all).
-- La normalización de 16 políticas {public} -> {authenticated} y el retiro
-- de profiles_update_own pertenecen a 00004_normalize_rls_policies_to_authenticated.

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_register_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_note_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_note_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exchange_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_billing_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;

CREATE POLICY audit_logs_select_owner_admin
  ON public.audit_logs
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.has_tenant_role(tenant_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY cash_closures_select_member
  ON public.cash_closures
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY cash_register_sessions_select_member
  ON public.cash_register_sessions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY customers_select_member
  ON public.customers
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY delivery_note_items_select_member
  ON public.delivery_note_items
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY delivery_note_refunds_select_member
  ON public.delivery_note_refunds
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY delivery_notes_select_member
  ON public.delivery_notes
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY rates_select_member
  ON public.exchange_rates
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY inv_movements_select_member
  ON public.inventory_movements
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY payments_select_member
  ON public.payments
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY plan_billing_options_select_platform_admin
  ON public.plan_billing_options
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (public.is_platform_admin());

CREATE POLICY plans_select_platform_admin
  ON public.plans
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (public.is_platform_admin());

CREATE POLICY platform_audit_select_admin
  ON public.platform_audit_logs
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (public.is_platform_admin());

CREATE POLICY products_select_member
  ON public.products
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY profiles_select_own
  ON public.profiles
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING ((id = auth.uid()));

CREATE POLICY profiles_update_own
  ON public.profiles
  AS PERMISSIVE
  FOR UPDATE
  TO public
  USING ((id = auth.uid()))
  WITH CHECK ((id = auth.uid()));

CREATE POLICY suppliers_select_member
  ON public.suppliers
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY memberships_select_own
  ON public.tenant_memberships
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING ((user_id = auth.uid()));

CREATE POLICY memberships_select_same_tenant
  ON public.tenant_memberships
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY sequences_select_member
  ON public.tenant_sequences
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.is_tenant_member(tenant_id));

CREATE POLICY subscriptions_select_authorized
  ON public.tenant_subscriptions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((public.is_platform_admin() OR public.has_tenant_role(tenant_id, ARRAY['owner'::text, 'admin'::text])));

CREATE POLICY tenants_select_member
  ON public.tenants
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING (public.is_tenant_member(id));

-- -----------------------------------------------------------------------------
-- 10. GRANTS Y PERMISOS BASE (reproducción fiel del estado auditado en prod)
-- -----------------------------------------------------------------------------
-- Nota: Este bloque reproduce literalmente las ACL auditadas de producción
-- (incluyendo privilegios residuales xtm/Dxtm, permisos extra en
-- v_latest_exchange_rates y EXECUTE en register_customer_payment) para
-- preservar paridad 1:1 antes de aplicar las migraciones independientes
-- 00002 (default_acl), 00003 (limpieza de grants) y 00005 (revocación RPC).

-- 10.1 Esquema public
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;

-- 10.2 Tablas (21 tablas)
REVOKE ALL ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.audit_logs TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.audit_logs TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.audit_logs TO service_role;
REVOKE ALL ON TABLE public.cash_closures FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.cash_closures TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.cash_closures TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.cash_closures TO service_role;
REVOKE ALL ON TABLE public.cash_register_sessions FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.cash_register_sessions TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.cash_register_sessions TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.cash_register_sessions TO service_role;
REVOKE ALL ON TABLE public.customers FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.customers TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.customers TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.customers TO service_role;
REVOKE ALL ON TABLE public.delivery_note_items FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.delivery_note_items TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.delivery_note_items TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.delivery_note_items TO service_role;
REVOKE ALL ON TABLE public.delivery_note_refunds FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.delivery_note_refunds TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.delivery_note_refunds TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.delivery_note_refunds TO service_role;
REVOKE ALL ON TABLE public.delivery_notes FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.delivery_notes TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.delivery_notes TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.delivery_notes TO service_role;
REVOKE ALL ON TABLE public.exchange_rates FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.exchange_rates TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.exchange_rates TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.exchange_rates TO service_role;
REVOKE ALL ON TABLE public.inventory_movements FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.inventory_movements TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.inventory_movements TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.inventory_movements TO service_role;
REVOKE ALL ON TABLE public.payments FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.payments TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.payments TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.payments TO service_role;
REVOKE ALL ON TABLE public.plan_billing_options FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.plan_billing_options TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.plan_billing_options TO service_role;
REVOKE ALL ON TABLE public.plans FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.plans TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.plans TO service_role;
REVOKE ALL ON TABLE public.platform_admins FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.platform_admins TO service_role;
REVOKE ALL ON TABLE public.platform_audit_logs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.platform_audit_logs TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.platform_audit_logs TO service_role;
REVOKE ALL ON TABLE public.products FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.products TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.products TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.products TO service_role;
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.profiles TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.profiles TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.profiles TO service_role;
REVOKE ALL ON TABLE public.suppliers FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.suppliers TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.suppliers TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.suppliers TO service_role;
REVOKE ALL ON TABLE public.tenant_memberships FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.tenant_memberships TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.tenant_memberships TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.tenant_memberships TO service_role;
REVOKE ALL ON TABLE public.tenant_sequences FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.tenant_sequences TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.tenant_sequences TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.tenant_sequences TO service_role;
REVOKE ALL ON TABLE public.tenant_subscriptions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tenant_subscriptions TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.tenant_subscriptions TO service_role;
REVOKE ALL ON TABLE public.tenants FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.tenants TO anon;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.tenants TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.tenants TO service_role;

-- 10.3 Vistas (6 vistas)
REVOKE ALL ON TABLE public.current_exchange_rates FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.current_exchange_rates TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.current_exchange_rates TO service_role;
REVOKE ALL ON TABLE public.customer_product_purchase_summary FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.customer_product_purchase_summary TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.customer_product_purchase_summary TO service_role;
REVOKE ALL ON TABLE public.customer_purchase_history FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.customer_purchase_history TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.customer_purchase_history TO service_role;
REVOKE ALL ON TABLE public.customer_purchase_summary FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.customer_purchase_summary TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.customer_purchase_summary TO service_role;
REVOKE ALL ON TABLE public.product_stock_alerts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.product_stock_alerts TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.product_stock_alerts TO service_role;
REVOKE ALL ON TABLE public.v_latest_exchange_rates FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES, TRIGGER, MAINTAIN ON TABLE public.v_latest_exchange_rates TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.v_latest_exchange_rates TO authenticated;
GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.v_latest_exchange_rates TO service_role;

-- 10.4 Funciones (49 funciones)
REVOKE ALL ON FUNCTION public._get_tenant_effective_entitlements(p_tenant_id uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.add_tenant_member(p_tenant_id uuid, p_user_id uuid, p_role text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.add_tenant_member(p_tenant_id uuid, p_user_id uuid, p_role text) TO authenticated;
REVOKE ALL ON FUNCTION public.assert_tenant_feature_access(p_tenant_id uuid, p_feature_key text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.assign_delivery_note_session() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.assign_open_cash_session() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.close_cash_register(p_tenant_id uuid, p_session_id uuid, p_counted_summary jsonb, p_closing_rate_bcv_usd numeric, p_notes text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.close_cash_register(p_tenant_id uuid, p_session_id uuid, p_counted_summary jsonb, p_closing_rate_bcv_usd numeric, p_notes text) TO authenticated;
REVOKE ALL ON FUNCTION public.create_customer(p_tenant_id uuid, p_name text, p_document_id text, p_phone text, p_email text, p_address text, p_notes text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_customer(p_tenant_id uuid, p_name text, p_document_id text, p_phone text, p_email text, p_address text, p_notes text) TO authenticated;
REVOKE ALL ON FUNCTION public.create_delivery_note(p_tenant_id uuid, p_customer_id uuid, p_iva_rate numeric, p_rate_bcv_usd numeric, p_rate_euro numeric, p_rate_usdt numeric, p_notes text, p_items jsonb, p_payments jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_delivery_note(p_tenant_id uuid, p_customer_id uuid, p_iva_rate numeric, p_rate_bcv_usd numeric, p_rate_euro numeric, p_rate_usdt numeric, p_notes text, p_items jsonb, p_payments jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.create_product(p_tenant_id uuid, p_name text, p_unit text, p_sku text, p_cost_usd numeric, p_price_usd numeric, p_min_stock_alert numeric, p_quantity_decimals smallint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_product(p_tenant_id uuid, p_name text, p_unit text, p_sku text, p_cost_usd numeric, p_price_usd numeric, p_min_stock_alert numeric, p_quantity_decimals smallint) TO authenticated;
REVOKE ALL ON FUNCTION public.create_supplier(p_tenant_id uuid, p_name text, p_rif_or_id text, p_phone text, p_notes text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_supplier(p_tenant_id uuid, p_name text, p_rif_or_id text, p_phone text, p_notes text) TO authenticated;
REVOKE ALL ON FUNCTION public.create_tenant(p_name text, p_rif text, p_default_iva numeric) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.enforce_delivery_note_item_quantity_precision() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.enforce_inventory_movement_quantity_precision() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_tenant_members(p_tenant_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_tenant_members(p_tenant_id uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.has_tenant_role(p_tenant_id uuid, p_roles text[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_tenant_role(p_tenant_id uuid, p_roles text[]) TO authenticated;
REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;
REVOKE ALL ON FUNCTION public.is_tenant_member(p_tenant_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_tenant_member(p_tenant_id uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.jsonb_object_length(p_json jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.next_delivery_note_number(p_tenant_id uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.open_cash_register(p_tenant_id uuid, p_opening_cash_usd numeric, p_opening_cash_bs numeric, p_opening_rate_bcv_usd numeric) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.open_cash_register(p_tenant_id uuid, p_opening_cash_usd numeric, p_opening_cash_bs numeric, p_opening_rate_bcv_usd numeric) TO authenticated;
REVOKE ALL ON FUNCTION public.platform_assign_subscription(p_tenant_id uuid, p_billing_option_id uuid, p_starts_at timestamp with time zone, p_notes text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_assign_subscription(p_tenant_id uuid, p_billing_option_id uuid, p_starts_at timestamp with time zone, p_notes text) TO authenticated;
REVOKE ALL ON FUNCTION public.platform_create_billing_option(p_plan_id uuid, p_billing_period text, p_price_amount numeric, p_currency_code text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_create_billing_option(p_plan_id uuid, p_billing_period text, p_price_amount numeric, p_currency_code text) TO authenticated;
REVOKE ALL ON FUNCTION public.platform_create_plan(p_code text, p_name text, p_description text, p_max_users integer, p_features jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_create_plan(p_code text, p_name text, p_description text, p_max_users integer, p_features jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.platform_create_tenant(p_name text, p_owner_email text, p_billing_option_id uuid, p_rif text, p_default_iva numeric, p_starts_at timestamp with time zone, p_notes text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_create_tenant(p_name text, p_owner_email text, p_billing_option_id uuid, p_rif text, p_default_iva numeric, p_starts_at timestamp with time zone, p_notes text) TO authenticated;
REVOKE ALL ON FUNCTION public.platform_replace_subscription(p_tenant_id uuid, p_billing_option_id uuid, p_notes text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_replace_subscription(p_tenant_id uuid, p_billing_option_id uuid, p_notes text) TO authenticated;
REVOKE ALL ON FUNCTION public.platform_set_billing_option_active(p_option_id uuid, p_is_active boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_set_billing_option_active(p_option_id uuid, p_is_active boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.platform_set_plan_active(p_plan_id uuid, p_is_active boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_set_plan_active(p_plan_id uuid, p_is_active boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.platform_set_subscription_status(p_tenant_id uuid, p_new_status text, p_reason text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_set_subscription_status(p_tenant_id uuid, p_new_status text, p_reason text) TO authenticated;
REVOKE ALL ON FUNCTION public.platform_update_billing_option(p_option_id uuid, p_price_amount numeric, p_currency_code text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_update_billing_option(p_option_id uuid, p_price_amount numeric, p_currency_code text) TO authenticated;
REVOKE ALL ON FUNCTION public.platform_update_plan(p_plan_id uuid, p_name text, p_description text, p_max_users integer, p_features jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_update_plan(p_plan_id uuid, p_name text, p_description text, p_max_users integer, p_features jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.prevent_incompatible_product_precision_change() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.register_customer_payment(p_tenant_id uuid, p_customer_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric, p_reference_code text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.register_customer_payment(p_tenant_id uuid, p_customer_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric, p_reference_code text) TO authenticated;
REVOKE ALL ON FUNCTION public.register_delivery_note_refund(p_tenant_id uuid, p_delivery_note_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric, p_reason text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.register_delivery_note_refund(p_tenant_id uuid, p_delivery_note_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric, p_reason text) TO authenticated;
REVOKE ALL ON FUNCTION public.register_exchange_rate(p_tenant_id uuid, p_currency_code text, p_rate_value numeric, p_source_note text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.register_exchange_rate(p_tenant_id uuid, p_currency_code text, p_rate_value numeric, p_source_note text) TO authenticated;
REVOKE ALL ON FUNCTION public.register_inventory_movement(p_tenant_id uuid, p_product_id uuid, p_movement_type text, p_qty numeric, p_unit_cost_usd numeric, p_supplier_id uuid, p_notes text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.register_inventory_movement(p_tenant_id uuid, p_product_id uuid, p_movement_type text, p_qty numeric, p_unit_cost_usd numeric, p_supplier_id uuid, p_notes text) TO authenticated;
REVOKE ALL ON FUNCTION public.set_customer_active(p_tenant_id uuid, p_customer_id uuid, p_is_active boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_customer_active(p_tenant_id uuid, p_customer_id uuid, p_is_active boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.set_delivery_note_item_snapshots() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_product_active(p_tenant_id uuid, p_product_id uuid, p_is_active boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_product_active(p_tenant_id uuid, p_product_id uuid, p_is_active boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.set_supplier_active(p_tenant_id uuid, p_supplier_id uuid, p_is_active boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_supplier_active(p_tenant_id uuid, p_supplier_id uuid, p_is_active boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.set_tenant_member_active(p_tenant_id uuid, p_membership_id uuid, p_is_active boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_tenant_member_active(p_tenant_id uuid, p_membership_id uuid, p_is_active boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.tenant_has_feature(p_tenant_id uuid, p_feature_key text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenant_has_feature(p_tenant_id uuid, p_feature_key text) TO authenticated;
REVOKE ALL ON FUNCTION public.transfer_tenant_ownership(p_tenant_id uuid, p_new_owner_user_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transfer_tenant_ownership(p_tenant_id uuid, p_new_owner_user_id uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.update_customer(p_tenant_id uuid, p_customer_id uuid, p_name text, p_document_id text, p_phone text, p_email text, p_address text, p_notes text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_customer(p_tenant_id uuid, p_customer_id uuid, p_name text, p_document_id text, p_phone text, p_email text, p_address text, p_notes text) TO authenticated;
REVOKE ALL ON FUNCTION public.update_product(p_tenant_id uuid, p_product_id uuid, p_name text, p_unit text, p_sku text, p_cost_usd numeric, p_price_usd numeric, p_min_stock_alert numeric, p_quantity_decimals smallint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_product(p_tenant_id uuid, p_product_id uuid, p_name text, p_unit text, p_sku text, p_cost_usd numeric, p_price_usd numeric, p_min_stock_alert numeric, p_quantity_decimals smallint) TO authenticated;
REVOKE ALL ON FUNCTION public.update_supplier(p_tenant_id uuid, p_supplier_id uuid, p_name text, p_rif_or_id text, p_phone text, p_notes text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_supplier(p_tenant_id uuid, p_supplier_id uuid, p_name text, p_rif_or_id text, p_phone text, p_notes text) TO authenticated;
REVOKE ALL ON FUNCTION public.update_tenant_member_role(p_tenant_id uuid, p_membership_id uuid, p_new_role text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_tenant_member_role(p_tenant_id uuid, p_membership_id uuid, p_new_role text) TO authenticated;
REVOKE ALL ON FUNCTION public.update_tenant_settings(p_tenant_id uuid, p_name text, p_rif text, p_default_iva numeric) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_tenant_settings(p_tenant_id uuid, p_name text, p_rif text, p_default_iva numeric) TO authenticated;
REVOKE ALL ON FUNCTION public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text) TO authenticated;
