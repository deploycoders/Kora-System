-- =============================================================================
-- Kora POS — Migración 00008: Índices selectivos de llaves foráneas
-- =============================================================================
-- Referencia:
--   docs/audits/security-remediation-plan.md (§2.7)
--   docs/audits/staging-reconstruction-plan.md
--
-- Propósito:
--   Crear exclusivamente los 2 índices FK aprobados cuya utilidad está
--   justificada (descartando las otras 10 llaves foráneas sin índice del
--   baseline 00001).
--
-- Verificación previa de duplicados contra 00001_baseline_production_schema.sql:
--   - `public.tenant_subscriptions` posee actualmente 5 índices:
--       `tenant_subscriptions_pkey` (id),
--       `tenant_subscriptions_one_current_idx` (tenant_id WHERE is_current),
--       `tenant_subscriptions_plan_idx` (plan_id),
--       `tenant_subscriptions_status_expiration_idx` (status, expires_at),
--       `tenant_subscriptions_tenant_history_idx` (tenant_id, created_at DESC).
--     Ninguno cubre `(billing_option_id)`.
--   - `public.audit_logs` posee actualmente 2 índices:
--       `audit_logs_pkey` (id),
--       `idx_audit_logs_tenant_created` (tenant_id, created_at DESC).
--     Ninguno cubre `(actor_id)`.
--
-- Resultado esperado:
--   Total de índices en `public`: 73 (baseline) + 2 = 75 índices.
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_tenant_subscriptions_billing_option_id
  ON public.tenant_subscriptions USING btree (billing_option_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id
  ON public.audit_logs USING btree (actor_id);
