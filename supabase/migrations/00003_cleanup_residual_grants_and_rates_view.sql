-- =============================================================================
-- Kora POS — Migración 00003: Limpieza de grants residuales y vista de tasas
-- =============================================================================
-- Referencia:
--   docs/audits/security-remediation-plan.md (§2.2)
--   docs/audits/security-findings-review.md
--   docs/audits/final-migration-readiness-review.md (Auditoría 3)
--
-- Propósito:
--   1. Adoptar definitivamente la Opción B para `service_role`: revocar TODOS
--      los privilegios sobre las 21 tablas, 6 vistas y 49 funciones de `public`
--      (eliminando `TRUNCATE`, `REFERENCES`, `TRIGGER` y `MAINTAIN` residuales;
--      sin conceder privilegios preventivos).
--   2. Eliminar los privilegios residuales `REFERENCES`, `TRIGGER` y `MAINTAIN`
--      sobre las 21 tablas y 6 vistas para `anon` y `authenticated`.
--   3. Restringir `public.v_latest_exchange_rates` a únicamente `SELECT` para
--      `authenticated` (retirando `INSERT`, `UPDATE`, `DELETE`, `REFERENCES`,
--      `TRIGGER` y `MAINTAIN` sin alterar la definición ni `security_invoker`).
--   4. Mantener `public.platform_admins` en deny-all (0 privilegios directos).
--
-- Alcance y límites explícitos:
--   - Opera EXCLUSIVAMENTE sobre el esquema `public`.
--   - NO modifica permisos en `auth`, `storage`, `extensions`, `vault` ni otros
--     esquemas gestionados por Supabase.
--   - En `public` no existen secuencias (0 secuencias auditadas).
--   - No modifica `GRANT EXECUTE TO authenticated` de funciones (la revocación
--     específica de `register_customer_payment` corresponde a la migración 00005).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. TABLAS DEL ESQUEMA `public` (21 tablas)
-- -----------------------------------------------------------------------------
-- Resultado esperado:
--   - PUBLIC, anon, service_role: 0 privilegios en las 21 tablas.
--   - authenticated: únicamente SELECT en 20 tablas; 0 privilegios en platform_admins.

REVOKE ALL PRIVILEGES ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.audit_logs TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.cash_closures FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.cash_closures TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.cash_register_sessions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.cash_register_sessions TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.customers FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.customers TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.delivery_note_items FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.delivery_note_items TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.delivery_note_refunds FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.delivery_note_refunds TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.delivery_notes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.delivery_notes TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.exchange_rates FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.exchange_rates TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.inventory_movements FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.inventory_movements TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.payments FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.payments TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.plan_billing_options FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.plan_billing_options TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.plans FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.plans TO authenticated;

-- public.platform_admins: deny-all para roles cliente (solo accesible vía SECURITY DEFINER)
REVOKE ALL PRIVILEGES ON TABLE public.platform_admins FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL PRIVILEGES ON TABLE public.platform_audit_logs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.platform_audit_logs TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.products FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.products TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.profiles FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.profiles TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.suppliers FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.suppliers TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.tenant_memberships FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tenant_memberships TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.tenant_sequences FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tenant_sequences TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.tenant_subscriptions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tenant_subscriptions TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.tenants FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tenants TO authenticated;

-- -----------------------------------------------------------------------------
-- 2. VISTAS DEL ESQUEMA `public` (6 vistas; todas con security_invoker = true)
-- -----------------------------------------------------------------------------
-- Resultado esperado:
--   - PUBLIC, anon, service_role: 0 privilegios en las 6 vistas.
--   - authenticated: únicamente SELECT en las 6 vistas (incluida v_latest_exchange_rates).

REVOKE ALL PRIVILEGES ON TABLE public.current_exchange_rates FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.current_exchange_rates TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.customer_product_purchase_summary FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.customer_product_purchase_summary TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.customer_purchase_history FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.customer_purchase_history TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.customer_purchase_summary FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.customer_purchase_summary TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.product_stock_alerts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.product_stock_alerts TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.v_latest_exchange_rates FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.v_latest_exchange_rates TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. FUNCIONES DEL ESQUEMA `public` (49 funciones)
-- -----------------------------------------------------------------------------
-- Garantiza explícitamente 0 privilegios para PUBLIC, anon y service_role en las
-- 49 funciones de `public`, preservando los permisos vigentes de `authenticated`
-- definidos en el baseline (la revocación de register_customer_payment se aplica
-- de forma dedicada en 00005).

REVOKE ALL PRIVILEGES ON FUNCTION public._get_tenant_effective_entitlements(p_tenant_id uuid) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.add_tenant_member(p_tenant_id uuid, p_user_id uuid, p_role text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.assert_tenant_feature_access(p_tenant_id uuid, p_feature_key text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.assign_delivery_note_session() FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.assign_open_cash_session() FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.close_cash_register(p_tenant_id uuid, p_session_id uuid, p_counted_summary jsonb, p_closing_rate_bcv_usd numeric, p_notes text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.create_customer(p_tenant_id uuid, p_name text, p_document_id text, p_phone text, p_email text, p_address text, p_notes text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.create_delivery_note(p_tenant_id uuid, p_customer_id uuid, p_iva_rate numeric, p_rate_bcv_usd numeric, p_rate_euro numeric, p_rate_usdt numeric, p_notes text, p_items jsonb, p_payments jsonb) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.create_product(p_tenant_id uuid, p_name text, p_unit text, p_sku text, p_cost_usd numeric, p_price_usd numeric, p_min_stock_alert numeric, p_quantity_decimals smallint) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.create_supplier(p_tenant_id uuid, p_name text, p_rif_or_id text, p_phone text, p_notes text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.create_tenant(p_name text, p_rif text, p_default_iva numeric) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.enforce_delivery_note_item_quantity_precision() FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.enforce_inventory_movement_quantity_precision() FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.get_tenant_members(p_tenant_id uuid) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.has_tenant_role(p_tenant_id uuid, p_roles text[]) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.is_platform_admin() FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.is_tenant_member(p_tenant_id uuid) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.jsonb_object_length(p_json jsonb) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.next_delivery_note_number(p_tenant_id uuid) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.open_cash_register(p_tenant_id uuid, p_opening_cash_usd numeric, p_opening_cash_bs numeric, p_opening_rate_bcv_usd numeric) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.platform_assign_subscription(p_tenant_id uuid, p_billing_option_id uuid, p_starts_at timestamp with time zone, p_notes text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.platform_create_billing_option(p_plan_id uuid, p_billing_period text, p_price_amount numeric, p_currency_code text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.platform_create_plan(p_code text, p_name text, p_description text, p_max_users integer, p_features jsonb) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.platform_create_tenant(p_name text, p_owner_email text, p_billing_option_id uuid, p_rif text, p_default_iva numeric, p_starts_at timestamp with time zone, p_notes text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.platform_replace_subscription(p_tenant_id uuid, p_billing_option_id uuid, p_notes text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.platform_set_billing_option_active(p_option_id uuid, p_is_active boolean) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.platform_set_plan_active(p_plan_id uuid, p_is_active boolean) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.platform_set_subscription_status(p_tenant_id uuid, p_new_status text, p_reason text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.platform_update_billing_option(p_option_id uuid, p_price_amount numeric, p_currency_code text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.platform_update_plan(p_plan_id uuid, p_name text, p_description text, p_max_users integer, p_features jsonb) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.prevent_incompatible_product_precision_change() FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.register_customer_payment(p_tenant_id uuid, p_customer_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric, p_reference_code text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.register_delivery_note_refund(p_tenant_id uuid, p_delivery_note_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric, p_reason text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.register_exchange_rate(p_tenant_id uuid, p_currency_code text, p_rate_value numeric, p_source_note text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.register_inventory_movement(p_tenant_id uuid, p_product_id uuid, p_movement_type text, p_qty numeric, p_unit_cost_usd numeric, p_supplier_id uuid, p_notes text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.set_customer_active(p_tenant_id uuid, p_customer_id uuid, p_is_active boolean) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.set_delivery_note_item_snapshots() FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.set_product_active(p_tenant_id uuid, p_product_id uuid, p_is_active boolean) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.set_supplier_active(p_tenant_id uuid, p_supplier_id uuid, p_is_active boolean) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.set_tenant_member_active(p_tenant_id uuid, p_membership_id uuid, p_is_active boolean) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.tenant_has_feature(p_tenant_id uuid, p_feature_key text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.transfer_tenant_ownership(p_tenant_id uuid, p_new_owner_user_id uuid) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.update_customer(p_tenant_id uuid, p_customer_id uuid, p_name text, p_document_id text, p_phone text, p_email text, p_address text, p_notes text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.update_product(p_tenant_id uuid, p_product_id uuid, p_name text, p_unit text, p_sku text, p_cost_usd numeric, p_price_usd numeric, p_min_stock_alert numeric, p_quantity_decimals smallint) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.update_supplier(p_tenant_id uuid, p_supplier_id uuid, p_name text, p_rif_or_id text, p_phone text, p_notes text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.update_tenant_member_role(p_tenant_id uuid, p_membership_id uuid, p_new_role text) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.update_tenant_settings(p_tenant_id uuid, p_name text, p_rif text, p_default_iva numeric) FROM PUBLIC, anon, service_role;
REVOKE ALL PRIVILEGES ON FUNCTION public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text) FROM PUBLIC, anon, service_role;
