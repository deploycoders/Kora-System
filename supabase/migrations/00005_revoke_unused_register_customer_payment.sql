-- =============================================================================
-- Kora POS — Migración 00005: Revocación de EXECUTE en register_customer_payment
-- =============================================================================
-- Referencia:
--   docs/audits/security-remediation-plan.md (§2.4)
--   docs/audits/baseline-adversarial-review.md (ADV-02)
--
-- Propósito:
--   Conservar intacta la definición SQL de `public.register_customer_payment`
--   en el catálogo `pg_proc`, revocando el privilegio `EXECUTE` a todos los
--   roles cliente (`PUBLIC`, `anon`, `authenticated` y `service_role`) por
--   tratarse de funcionalidad de abonos/crédito fuera del alcance operativo
--   actual y sin validaciones de tenant activo, cliente activo ni entitlements.
--
-- Alcance explícito:
--   - NO elimina (`DROP`) ni reescribe la función.
--   - Únicamente revoca `EXECUTE` sobre su firma exacta del baseline 00001.
-- =============================================================================

REVOKE ALL ON FUNCTION public.register_customer_payment(
  p_tenant_id uuid,
  p_customer_id uuid,
  p_method text,
  p_currency text,
  p_amount_original numeric,
  p_exchange_rate_used numeric,
  p_reference_code text
) FROM PUBLIC, anon, authenticated, service_role;
