# Kora POS — Informe de Verificación Post-Migración `00017` en STAGING

**Fecha:** `2026-12-02`  
**Migración verificada:** `00017_global_official_rates_and_inventory_audit`  
**Proyecto verificado:** `kora-pos-staging` (`cnezjenbqwmljvnndjhx`) — `https://cnezjenbqwmljvnndjhx.supabase.co`  
**Producción (`fbcbdbsmvufgucptdmna`):** `0` conexiones, `0` consultas, `0` modificaciones  
**Operaciones ejecutadas:** Exclusivamente lecturas (`supabase-staging/get_project_url`, `supabase-staging/list_migrations` y `SELECT` vía `supabase-staging/execute_sql`). Ninguna escritura remota.

---

## Dictamen Final: **`PASS`**

Todas las comprobaciones de objetos, vistas, índices, políticas RLS, firmas `SECURITY DEFINER` con `search_path`, privilegios de tablas/vistas/columnas/funciones, protección de `official_rate_sync_state.last_error`, permisos de `service_role`, actualización de `register_inventory_movement` (`inventory.purchase_in`) y registro en `supabase_migrations.schema_migrations` coinciden **100%** con lo esperado.

---

## 1. Identidad del proyecto confirmada

| Comprobación | Esperado | Real | Estado |
|---|---|---|---|
| `supabase-staging/get_project_url` | `https://cnezjenbqwmljvnndjhx.supabase.co` | `https://cnezjenbqwmljvnndjhx.supabase.co` | **`PASS`** |
| `supabase-staging/list_migrations` | 17 migraciones (`00001`–`00017`) | 17 migraciones (`00001`–`00017`, última: `00017 / global_official_rates_and_inventory_audit`) | **`PASS`** |

---

## 2. Resultados detallados por consulta (Sección 5 del Preflight)

### Consulta 5.1 — Existencia de tablas, índice, vistas y RLS

- **Esperado:** 5 objetos (`official_exchange_rates`, `official_rate_sync_state` con `rls_enabled = true`; `idx_official_exchange_rates_latest`; `v_latest_official_exchange_rates` y `v_official_rate_sync_status` con `security_invoker=true`).
- **Resultado real:**

| `object_name` | `object_type` | `rls_enabled` | `view_options` |
|---|---|---|---|
| `idx_official_exchange_rates_latest` | `index` | `false` | `null` |
| `official_exchange_rates` | `table` | `true` | `null` |
| `official_rate_sync_state` | `table` | `true` | `null` |
| `v_latest_official_exchange_rates` | `view` | `false` | `["security_invoker=true"]` |
| `v_official_rate_sync_status` | `view` | `false` | `["security_invoker=true"]` |

- **Estado:** **`PASS`**

---

### Consulta 5.2 — Existencia, firmas, `SECURITY DEFINER` y `search_path` de RPCs

- **Esperado:** 3 funciones exactas sin sobrecargas duplicadas, todas `is_security_definer = true` y `search_path=pg_catalog, public`.
- **Resultado real:**

| `proname` | `identity_args` | `return_type` | `is_security_definer` | `fn_config` |
|---|---|---|---|---|
| `record_official_rate_sync_failure` | `p_provider_id text, p_source_label text, p_error_message text` | `void` | `true` | `["search_path=pg_catalog, public"]` |
| `register_inventory_movement` | `p_tenant_id uuid, p_product_id uuid, p_movement_type text, p_qty numeric, p_unit_cost_usd numeric, p_supplier_id uuid, p_notes text` | `uuid` | `true` | `["search_path=pg_catalog, public"]` |
| `sync_official_exchange_rates` | `p_provider_id text, p_source_label text, p_effective_date date, p_captured_at timestamp with time zone, p_rate_bcv_usd numeric, p_rate_euro numeric` | `jsonb` | `true` | `["search_path=pg_catalog, public"]` |

- **Estado:** **`PASS`**

---

### Consulta 5.3 — Permisos efectivos sobre tablas y vistas

- **Esperado:** `anon` y `service_role` con `false` en todo; `authenticated` sin `INSERT`/`UPDATE`/`DELETE` en ningún objeto, `SELECT = true` en `official_exchange_rates`, `v_latest_official_exchange_rates` y `v_official_rate_sync_status`, y `SELECT = false` a nivel de tabla completa en `official_rate_sync_state`.
- **Resultado real:**

| `object_name` | `rol` | `can_select` | `can_insert` | `can_update` | `can_delete` |
|---|---|---|---|---|---|
| `official_exchange_rates` | `anon` | `false` | `false` | `false` | `false` |
| `official_exchange_rates` | `authenticated` | `true` | `false` | `false` | `false` |
| `official_exchange_rates` | `service_role` | `false` | `false` | `false` | `false` |
| `official_rate_sync_state` | `anon` | `false` | `false` | `false` | `false` |
| `official_rate_sync_state` | `authenticated` | `false` | `false` | `false` | `false` |
| `official_rate_sync_state` | `service_role` | `false` | `false` | `false` | `false` |
| `v_latest_official_exchange_rates` | `anon` | `false` | `false` | `false` | `false` |
| `v_latest_official_exchange_rates` | `authenticated` | `true` | `false` | `false` | `false` |
| `v_latest_official_exchange_rates` | `service_role` | `false` | `false` | `false` | `false` |
| `v_official_rate_sync_status` | `anon` | `false` | `false` | `false` | `false` |
| `v_official_rate_sync_status` | `authenticated` | `true` | `false` | `false` | `false` |
| `v_official_rate_sync_status` | `service_role` | `false` | `false` | `false` | `false` |

- **Estado:** **`PASS`**

---

### Consulta 5.4 — Bloqueo de `authenticated` sobre `official_rate_sync_state.last_error` y columnas de `v_official_rate_sync_status`

- **Esperado:** `auth_select = false` exclusivamente en `last_error`, `auth_select = true` en las otras 7 columnas, `anon_select = sr_select = false` en todas; `v_official_rate_sync_status` con exactamente 7 columnas sin `last_error`.
- **Resultado real (`official_rate_sync_state`):**

| `column_name` | `anon_select` | `auth_select` | `sr_select` |
|---|---|---|---|
| `provider_id` | `false` | `true` | `false` |
| `source_label` | `false` | `true` | `false` |
| `last_attempt_at` | `false` | `true` | `false` |
| `last_success_at` | `false` | `true` | `false` |
| `last_status` | `false` | `true` | `false` |
| `last_effective_date` | `false` | `true` | `false` |
| **`last_error`** | **`false`** | **`false`** | **`false`** |
| `updated_at` | `false` | `true` | `false` |

- **Resultado real (`v_official_rate_sync_status`):** `provider_id`, `source_label`, `last_attempt_at`, `last_success_at`, `last_status`, `last_effective_date`, `updated_at` (`last_error` ausente).
- **Estado:** **`PASS`**

---

### Consulta 5.5 — Políticas RLS activas

- **Esperado:** 2 políticas `PERMISSIVE` `FOR SELECT TO {authenticated} USING ((auth.uid() IS NOT NULL))`.
- **Resultado real:**

| `tablename` | `policyname` | `permissive` | `roles` | `cmd` | `qual` |
|---|---|---|---|---|---|
| `official_exchange_rates` | `official_exchange_rates_select_authenticated` | `PERMISSIVE` | `{authenticated}` | `SELECT` | `(auth.uid() IS NOT NULL)` |
| `official_rate_sync_state` | `official_rate_sync_state_select_authenticated` | `PERMISSIVE` | `{authenticated}` | `SELECT` | `(auth.uid() IS NOT NULL)` |

- **Estado:** **`PASS`**

---

### Consulta 5.6 — Permisos efectivos `EXECUTE` sobre funciones RPC

- **Esperado:** `public_exec = false` y `anon_exec = false` en las 3 RPC; `auth_exec = true` en las 3; `sr_exec = true` solo en `sync_official_exchange_rates` y `record_official_rate_sync_failure` (`false` en `register_inventory_movement`).
- **Nota de sintaxis:** En `has_function_privilege(...)`, PostgreSQL requiere `'public'` en minúsculas (el literal `'PUBLIC'` en mayúsculas de la consulta del preflight devolvió `ERROR 42704: role "PUBLIC" does not exist`; se ejecutó inmediatamente con `'public'`).
- **Resultado real:**

| `proname` | `public_exec` | `anon_exec` | `auth_exec` | `sr_exec` |
|---|---|---|---|---|
| `record_official_rate_sync_failure` | `false` | `false` | `true` | `true` |
| `register_inventory_movement` | `false` | `false` | `true` | `false` |
| `sync_official_exchange_rates` | `false` | `false` | `true` | `true` |

- **Estado:** **`PASS`**

---

### Consulta 5.7 — Integridad funcional de `register_inventory_movement` (`purchase_in`)

- **Esperado:** Validación de sesión (`v_actor_id IS NULL`), feature access (`assert_tenant_feature_access`), rol (`has_tenant_role`), mensaje específico de stock en inventario y auditoría atómica para `purchase_in`, `internal_use`, `waste` y `adjustment`.
- **Resultado real:**
  - `audits_purchase_in`: **`true`**
  - `checks_auth_uid`: **`true`**
  - `checks_feature_access`: **`true`**
  - `checks_tenant_role`: **`true`**
  - `has_inventory_stock_msg`: **`true`**
- **Estado:** **`PASS`** *(la verificación en ejecución de un registro real `inventory.purchase_in` en `audit_logs` se validará durante el QA E2E sin crear datos aquí).*

---

### Consulta 5.8 — Registro en `supabase_migrations.schema_migrations`

- **Esperado:** `00017` (`global_official_rates_and_inventory_audit`) presente a continuación de `00016`.
- **Resultado real:**

| `version` | `name` |
|---|---|
| `00015` | `add_update_my_profile_rpc` |
| `00016` | `platform_tenant_owner_onboarding` |
| `00017` | `global_official_rates_and_inventory_audit` |

- **Estado:** **`PASS`**

---

## 3. Hallazgos y discrepancias

- **Discrepancias en base de datos:** **Ninguna (`0`).**
- **Nota menor (solo en consulta de diagnóstico 5.6):** `has_function_privilege('PUBLIC', ...)` en PostgreSQL 17 distingue mayúsculas en la cadena de texto del pseudo-rol y requiere `'public'` en minúsculas; al ejecutarlo con `'public'` confirmó `public_exec = false` en las 3 funciones. No afecta la migración `00017` ni el esquema aplicado.
