-- =============================================================================
-- Kora POS — Migración 00004: Normalización de políticas RLS a `authenticated`
-- =============================================================================
-- Referencia:
--   docs/audits/security-remediation-plan.md (§2.3)
--   docs/audits/security-findings-review.md (§2)
--
-- Propósito:
--   1. Eliminar la política huérfana `profiles_update_own` sobre `public.profiles`
--      (carece de `GRANT UPDATE` en tabla y columnas; no tiene consumidor activo).
--   2. Reorientar las 15 políticas RLS activas que apuntaban a `TO public` para
--      que apunten explícitamente a `TO authenticated` mediante `ALTER POLICY`,
--      preservando de forma atómica e intacta sus expresiones `USING` y
--      `WITH CHECK` originales (sin ventana de política ausente y fallando si
--      faltara alguna política esperada).
--
-- Resultado esperado:
--   - 21 tablas con RLS habilitado (`rowsecurity = true`, `platform_admins` en deny-all).
--   - Exactamente 21 políticas RLS activas en `public` (6 que ya apuntaban a
--     `authenticated` + 15 normalizadas aquí), 100 % con `roles = '{authenticated}'`.
--   - Sin ampliación ni debilitamiento del aislamiento multi-tenant.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Retiro de política huérfana sin GRANT UPDATE
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_update_own ON public.profiles;

-- -----------------------------------------------------------------------------
-- 2. Normalización de las 15 políticas activas `TO public` -> `TO authenticated`
-- -----------------------------------------------------------------------------
ALTER POLICY audit_logs_select_owner_admin
  ON public.audit_logs
  TO authenticated;

ALTER POLICY cash_closures_select_member
  ON public.cash_closures
  TO authenticated;

ALTER POLICY customers_select_member
  ON public.customers
  TO authenticated;

ALTER POLICY delivery_note_items_select_member
  ON public.delivery_note_items
  TO authenticated;

ALTER POLICY delivery_notes_select_member
  ON public.delivery_notes
  TO authenticated;

ALTER POLICY rates_select_member
  ON public.exchange_rates
  TO authenticated;

ALTER POLICY inv_movements_select_member
  ON public.inventory_movements
  TO authenticated;

ALTER POLICY payments_select_member
  ON public.payments
  TO authenticated;

ALTER POLICY products_select_member
  ON public.products
  TO authenticated;

ALTER POLICY profiles_select_own
  ON public.profiles
  TO authenticated;

ALTER POLICY suppliers_select_member
  ON public.suppliers
  TO authenticated;

ALTER POLICY memberships_select_own
  ON public.tenant_memberships
  TO authenticated;

ALTER POLICY memberships_select_same_tenant
  ON public.tenant_memberships
  TO authenticated;

ALTER POLICY sequences_select_member
  ON public.tenant_sequences
  TO authenticated;

ALTER POLICY tenants_select_member
  ON public.tenants
  TO authenticated;
