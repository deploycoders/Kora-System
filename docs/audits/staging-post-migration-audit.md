# Kora POS — Auditoría Post-Migración de Staging (`00001`–`00009`)

## 1. Identidad del proyecto y metadatos de la auditoría

| Campo | Valor verificado |
|---|---|
| **Fase** | Fase 3.10 — Auditoría post-migración de staging |
| **Fecha de auditoría** | `2026-11-30` |
| **Proyecto objetivo** | `kora-pos-staging` |
| **Project ref** | `cnezjenbqwmljvnndjhx` |
| **URL de proyecto** | `https://cnezjenbqwmljvnndjhx.supabase.co` |
| **Motor PostgreSQL** | `PostgreSQL 17.12 on aarch64-unknown-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit` |
| **Base de datos / Rol consultor** | `postgres` / `postgres` |
| **Canal utilizado** | Exclusivamente MCP `supabase-staging` en modo **solo lectura** |
| **Referencia de comparación** | `docs/audits/production-schema-audit.md` y migraciones `supabase/migrations/00001`–`00009` |

### Cumplimiento de restricciones obligatorias

- Se utilizó únicamente `supabase-staging` en modo de solo lectura (`SELECT` de catálogos, `get_project_url`, `list_migrations`, `get_advisors`).
- No se realizó ninguna consulta a `supabase-prod-readonly`.
- No se ejecutaron sentencias `INSERT`, `UPDATE`, `DELETE`, `ALTER`, `DROP`, `CREATE`, `GRANT`, `REVOKE` ni RPC de escritura.
- No se ejecutaron migraciones ni se modificó ningún archivo existente del repositorio; únicamente se creó este informe (`docs/audits/staging-post-migration-audit.md`).
- No se expusieron secretos, tokens ni credenciales.
- Conforme a la restricción 7, la prueba transaccional con `CREATE ...; ROLLBACK;` de la migración `00002` (verificación dinámica de default privileges sobre objetos nuevos) **no se ejecutó** porque requiere DDL de escritura; se documenta como hallazgo `INFO-05`.

---

## 2. Resultado de cada comprobación

### 2.1 Integridad estructural — `PASS`

Todos los objetos estructurales en `kora-pos-staging` coinciden exactamente con el baseline `00001` más las modificaciones de `00002`–`00009`:

- **Versión PostgreSQL:** `17.12` (exacta).
- **Tablas en `public` (`relkind = 'r'`):** **21 / 21** (total **223 columnas**; 0 tablas faltantes, 0 tablas adicionales):
  - `audit_logs` (8), `cash_closures` (15), `cash_register_sessions` (11), `customers` (14), `delivery_note_items` (10), `delivery_note_refunds` (12), `delivery_notes` (26), `exchange_rates` (7), `inventory_movements` (14), `payments` (15), `plan_billing_options` (9), `plans` (9), `platform_admins` (2), `platform_audit_logs` (8), `products` (13), `profiles` (5), `suppliers` (9), `tenant_memberships` (6), `tenant_sequences` (3), `tenant_subscriptions` (20), `tenants` (7).
- **Vistas normales en `public` (`relkind = 'v'`):** **6 / 6**, todas con `reloptions = ["security_invoker=true"]`:
  - `current_exchange_rates`, `customer_product_purchase_summary`, `customer_purchase_history`, `customer_purchase_summary`, `product_stock_alerts`, `v_latest_exchange_rates`.
- **Otras relaciones (`m`, `S`, `p`, `f`) en `public`:** **0 / 0**.
- **Funciones en `public`:** **49 / 49**:
  - `48` funciones `SECURITY DEFINER` con `search_path=pg_catalog, public`.
  - `1` función `SECURITY INVOKER` (`jsonb_object_length`) con `search_path=pg_catalog`.
- **Triggers activos:** **8 / 8**, todos habilitados (`tgenabled = 'O'`):
  - `auth.users`: `on_auth_user_created` (`AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user()`).
  - `public.delivery_note_items`: `trg_delivery_note_item_quantity_precision`, `trg_delivery_note_item_snapshots`.
  - `public.delivery_note_refunds`: `refunds_assign_cash_session`.
  - `public.delivery_notes`: `delivery_notes_assign_cash_session`.
  - `public.inventory_movements`: `trg_inventory_movement_quantity_precision`.
  - `public.payments`: `payments_assign_cash_session`.
  - `public.products`: `trg_product_precision_history`.
- **Constraints en `public`:** **155 / 155** (`21` PRIMARY KEY `p`, `8` UNIQUE `u`, `80` CHECK `c`, `46` FOREIGN KEY `f`).
- **Índices en `public`:** **75 / 75** (`73` del baseline `00001` + `2` añadidos por `00008`), **0 duplicados**.
- **Extensiones instaladas:** **5 / 5** en los esquemas exactos esperados:
  - `plpgsql` (`1.0`, esquema `pg_catalog`)
  - `pgcrypto` (`1.3`, esquema `extensions`)
  - `uuid-ossp` (`1.1`, esquema `extensions`)
  - `pg_stat_statements` (`1.11`, esquema `extensions`)
  - `supabase_vault` (`0.3.2`, esquema `vault`)

---

### 2.2 Historial de migraciones — `PASS`

Tanto `supabase_migrations.schema_migrations` como `list_migrations` confirman exactamente las **9 migraciones** esperadas, sin entradas faltantes, adicionales ni desordenadas:

| Versión | Nombre registrado | Estado de contenido verificado en catálogo |
|---|---|---|
| `00001` | `baseline_production_schema` | Verificado (21 tablas, 6 vistas, 49 funciones, 8 triggers, 155 constraints, 73 índices base) |
| `00002` | `harden_default_privileges` | Verificado en `pg_default_acl` (`postgres` global `f` y esquema `public` `r/S/f`) |
| `00003` | `cleanup_residual_grants_and_rates_view` | Verificado (0 grants residuales `xtm`/`Dxtm` ni `service_role`; `v_latest_exchange_rates` con `authenticated=r`) |
| `00004` | `normalize_rls_policies_to_authenticated` | Verificado (`profiles_update_own` eliminada; 100 % políticas `TO authenticated` y `FOR SELECT`) |
| `00005` | `revoke_unused_register_customer_payment` | Verificado (`register_customer_payment` presente pero con `EXECUTE = false` para `PUBLIC`/`anon`/`authenticated`/`service_role`) |
| `00006` | `harden_void_refund_and_cash_close_rpcs` | Verificado en `pg_get_functiondef` (`void_delivery_note` y `register_delivery_note_refund` con validación `is_active` y lock ordering seguro; `close_cash_register` íntegro) |
| `00007` | `harden_tenant_active_state` | Verificado en `pg_get_functiondef` (`add_tenant_member`, `set_tenant_member_active`, `update_tenant_member_role`, `tenant_has_feature`) |
| `00008` | `selective_fk_indexes` | Verificado (`idx_tenant_subscriptions_billing_option_id` e `idx_audit_logs_actor_id` creados; 0 duplicados) |
| `00009` | `allow_platform_admin_select_tenants` | Verificado (`tenants_select_platform_admin` creada `FOR SELECT TO authenticated USING (is_platform_admin())`) |

---

### 2.3 Seguridad y RLS — `PASS`

- **RLS habilitado:** **21 / 21 tablas** en `public` con `relrowsecurity = true` (`relforcerowsecurity = false`).
- **Políticas finales en `pg_policies` (`public`):** **22 / 22** políticas:
  - `22 / 22` son `PERMISSIVE`.
  - `22 / 22` son exclusivamente `FOR SELECT` (`cmd = 'SELECT'`, `with_check = NULL`).
  - `22 / 22` aplican exclusivamente al rol `{authenticated}` (`0` políticas en `{public}` o `{anon}`).
  - **0 políticas de escritura** (`INSERT`, `UPDATE`, `DELETE` o `ALL`).
- **`profiles_update_own`:** Confirmada **ausente** (eliminada por `00004`).
- **`tenants_select_platform_admin`:** Confirmada **presente** (`FOR SELECT TO authenticated USING (is_platform_admin())`), coexistiendo con `tenants_select_member` (`FOR SELECT TO authenticated USING (is_tenant_member(id))`) y sin riesgo de recursión porque `is_platform_admin()` es `STABLE SECURITY DEFINER` consultando únicamente `public.platform_admins`.
- **`platform_admins`:** Confirmada con **RLS habilitado y 0 políticas** (deny-all intacto) y sin privilegios de tabla para ningún rol cliente.

---

### 2.4 Privilegios y Default ACLs — `PASS`

#### Privilegios de tablas (21) y vistas (6) en `public`

Verificados mediante `has_table_privilege` para los 8 derechos PostgreSQL 17 (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN`) y `pg_class.relacl`:

- **20 tablas de lectura + 6 vistas (incluyendo `v_latest_exchange_rates`):**
  - `relacl`: `{postgres=arwdDxtm/postgres,authenticated=r/postgres}`.
  - `PUBLIC`: ninguno (`""`).
  - `anon`: ninguno (`""`).
  - `service_role`: ninguno (`""`) — **0 privilegios residuales** en objetos de `public`.
  - `authenticated`: exclusivamente **`SELECT`** (`r`) — **0 privilegios de escritura** y **0 residuales `TRUNCATE`/`REFERENCES`/`TRIGGER`/`MAINTAIN`**.
- **`platform_admins`:**
  - `relacl`: `{postgres=arwdDxtm/postgres}`.
  - `PUBLIC`, `anon`, `authenticated`, `service_role`: **ninguno** (`""`).

#### Privilegios de ejecución de funciones (49) en `public`

Verificados mediante `has_function_privilege`:

- `PUBLIC`: `false` en **49 / 49**.
- `anon`: `false` en **49 / 49**.
- `service_role`: `false` en **49 / 49**.
- `authenticated`:
  - `true` en exactamente **36 funciones** autorizadas (RPCs de aplicación y helpers RLS `is_platform_admin`, `is_tenant_member`, `has_tenant_role`, `tenant_has_feature`).
  - `false` en exactamente **13 funciones** privadas/internas/revocadas:
    `_get_tenant_effective_entitlements`, `assert_tenant_feature_access`, `assign_delivery_note_session`, `assign_open_cash_session`, `create_tenant`, `enforce_delivery_note_item_quantity_precision`, `enforce_inventory_movement_quantity_precision`, `handle_new_user`, `jsonb_object_length`, `next_delivery_note_number`, `prevent_incompatible_product_precision_change`, **`register_customer_payment`**, `set_delivery_note_item_snapshots`.

#### Default privileges (`pg_default_acl`)

| Rol propietario | Esquema | Tipo (`defaclobjtype`) | ACL verificado (`defaclacl`) | Interpretación |
|---|---|---|---|---|
| `postgres` | `<GLOBAL>` | `f` (Functions) | `{postgres=X/postgres}` | Revoca el default incorporado `PUBLIC=X` a nivel global para nuevas funciones creadas por `postgres`. |
| `postgres` | `public` | `r` (Tables/Views) | `{postgres=arwdDxtm/postgres}` | 0 grants automáticos para `PUBLIC`, `anon`, `authenticated` o `service_role`. |
| `postgres` | `public` | `S` (Sequences) | `{postgres=rwU/postgres}` | 0 grants automáticos para `PUBLIC`, `anon`, `authenticated` o `service_role`. |
| `postgres` | `public` | `f` (Functions) | `{postgres=X/postgres}` | 0 grants automáticos para `PUBLIC`, `anon`, `authenticated` o `service_role`. |
| `supabase_admin` | `public` | `r`, `S`, `f` | Defaults gestionados de plataforma | Intactos por frontera de permisos no-superusuario (comportamiento esperado y documentado en `00002`). |

> Nota técnica: PostgreSQL omite filas `<GLOBAL>` en `pg_default_acl` para tablas (`r`) y secuencias (`S`) cuando el estado resultante coincide con el default incorporado del motor (que ya no otorga permisos a `PUBLIC`, `anon`, `authenticated` ni `service_role`).

---

### 2.5 Funciones críticas (9 / 9) — `PASS`

Inspeccionadas mediante `pg_get_functiondef`, `prosecdef`, `proconfig` y `has_function_privilege`:

| Función | `SECURITY DEFINER` / `search_path` | `authenticated` `EXECUTE` | Verificación de definición |
|---|---|---|---|
| `void_delivery_note` | `true` / `pg_catalog, public` | `true` | **`00006` confirmado:** bloquea `delivery_notes FOR UPDATE`, verifica `has_tenant_role(owner/admin)`, chequeo temprano MVCC `tenants.is_active = true`, orden determinístico `ORDER BY product_id`, bloquea `products FOR UPDATE`, y cierra con `SELECT ... FROM tenants ... FOR SHARE` (`is_active = true`); sin bloqueo por entitlements. |
| `register_delivery_note_refund` | `true` / `pg_catalog, public` | `true` | **`00006` confirmado:** chequeo temprano MVCC `tenants.is_active = true` antes de `delivery_notes FOR UPDATE`, sin bloqueo temprano sobre `tenants` (evitando inversión de locks con el trigger `assign_open_cash_session`, que toma `tenants FOR UPDATE`); sin bloqueo por entitlements. |
| `close_cash_register` | `true` / `pg_catalog, public` | `true` | **Íntegro (`00006`):** bloquea `tenants FOR UPDATE` verificando `is_active = true`, valida rol/pertenencia y sesión abierta, sin bloqueo por entitlements. |
| `add_tenant_member` | `true` / `pg_catalog, public` | `true` | **`00007` confirmado:** `SELECT ... FROM tenants WHERE id = p_tenant_id AND is_active = true FOR UPDATE` con error `'El negocio no existe o está inactivo'`. |
| `set_tenant_member_active` | `true` / `pg_catalog, public` | `true` | **`00007` confirmado:** `SELECT ... FROM tenants WHERE id = p_tenant_id AND is_active = true FOR UPDATE` con error `'El negocio no existe o está inactivo'`. |
| `update_tenant_member_role` | `true` / `pg_catalog, public` | `true` | **`00007` confirmado:** `SELECT ... FROM tenants WHERE id = p_tenant_id AND is_active = true FOR UPDATE` con error `'El negocio no existe o está inactivo'`. |
| `tenant_has_feature` | `true` / `pg_catalog, public` (`STABLE`) | `true` | **`00007` confirmado:** comprueba `tenants.is_active = true` y retorna `false` si el tenant está inactivo o no existe. |
| `is_platform_admin` | `true` / `pg_catalog, public` (`STABLE`) | `true` | **Dependencia de `00009` confirmada:** consulta únicamente `public.platform_admins` con `auth.uid()`, sin recursión hacia `tenants`. |
| `register_customer_payment` | `true` / `pg_catalog, public` | **`false`** | **`00005` confirmado:** definición conservada intacta; `EXECUTE` revocado de `PUBLIC`, `anon`, `authenticated` y `service_role`. |

---

### 2.6 Índices selectivos y no duplicación — `PASS`

- **Índices nuevos de `00008` confirmados:**
  - `idx_tenant_subscriptions_billing_option_id`: `CREATE INDEX idx_tenant_subscriptions_billing_option_id ON public.tenant_subscriptions USING btree (billing_option_id)`
  - `idx_audit_logs_actor_id`: `CREATE INDEX idx_audit_logs_actor_id ON public.audit_logs USING btree (actor_id)`
- **Total de índices en `public`:** **75 / 75** (`73` baseline + `2` selectivos).
- **Duplicados estructurales:** **0** (agrupación en `pg_index` por `(table_name, indkey, predicate)` retornó 0 filas).

---

### 2.7 Supabase Advisors (`security` y `performance`)

#### Security Advisors (`get_advisors(type: "security")`)

- `rls_enabled_no_policy` (`INFO`, 1): `public.platform_admins` — **esperado e intencional** (política deny-all; acceso exclusivamente vía funciones `SECURITY DEFINER`). Documentación: [0008_rls_enabled_no_policy](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).
- `authenticated_security_definer_function_executable` (`WARN`, 36): exactamente las 36 funciones autorizadas para `authenticated` — **diseño arquitectónico esperado** (toda mutación ocurre vía RPC `SECURITY DEFINER` con `search_path = pg_catalog, public` y validaciones internas estrictas de `auth.uid()`, membresía/rol y estado del tenant; las 13 funciones privadas/revocadas NO aparecen expuestas). Documentación: [0029_authenticated_security_definer_function_executable](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable).
- **0** alertas `security_definer_view`, **0** alertas `function_search_path_mutable`, **0** alertas `rls_disabled_in_public`.

#### Performance Advisors (`get_advisors(type: "performance")`)

- `auth_rls_initplan` (`WARN`, 2): `public.profiles` (`profiles_select_own`) y `public.tenant_memberships` (`memberships_select_own`) llaman a `auth.uid()` sin envolverlo en `(select auth.uid())` — **preexistente en `00001`**, impacto bajo (`LOW`). Documentación: [0003_auth_rls_initplan](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan).
- `multiple_permissive_policies` (`WARN`, 2): `public.tenant_memberships` (`{memberships_select_own, memberships_select_same_tenant}`, preexistente en `00001`) y `public.tenants` (`{tenants_select_member, tenants_select_platform_admin}`, introducido intencionalmente por `00009`) — impacto bajo (`LOW`). Documentación: [0006_multiple_permissive_policies](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies).
- `unindexed_foreign_keys` (`INFO`, 10): exactamente las 10 FKs de auditoría/usuario excluidas deliberadamente del índice en el plan de `00008` (`cash_closures_closed_by_fkey`, `cash_register_sessions_closed_by_fkey`, `cash_register_sessions_opened_by_fkey`, `delivery_note_refunds_created_by_fkey`, `delivery_notes_created_by_fkey`, `delivery_notes_voided_by_fkey`, `exchange_rates_created_by_fkey`, `inventory_movements_created_by_fkey`, `payments_created_by_fkey`, `tenant_subscriptions_assigned_by_fkey`). Documentación: [0001_unindexed_foreign_keys](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys).
- `unused_index` (`INFO`, 38): esperado en un entorno de staging recién migrado sin tráfico ni datos operativos. Documentación: [0005_unused_index](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index).

---

## 3. Comparación Esperado vs. Encontrado

| Dimensión verificada | Esperado (`00001`–`00009`) | Encontrado en `kora-pos-staging` | Estado |
|---|---|---|---|
| Project ref | `cnezjenbqwmljvnndjhx` | `cnezjenbqwmljvnndjhx` | Coincide |
| PostgreSQL | `17.12` | `17.12` | Coincide |
| Migraciones registradas | `9` (`00001`–`00009`) | `9` (`00001`–`00009`) | Coincide |
| Tablas en `public` | `21` (`223` columnas) | `21` (`223` columnas) | Coincide |
| Vistas normales en `public` | `6` (todas `security_invoker=true`) | `6` (todas `security_invoker=true`) | Coincide |
| Otras relaciones (`m/S/p/f`) en `public` | `0` | `0` | Coincide |
| Funciones en `public` | `49` (`48` SD + `1` SI) | `49` (`48` SD + `1` SI) | Coincide |
| Triggers activos (`public` + `auth.users`) | `8` (`7` + `1`, todos `O`) | `8` (`7` + `1`, todos `O`) | Coincide |
| Constraints en `public` | `155` (`21p`, `8u`, `80c`, `46f`) | `155` (`21p`, `8u`, `80c`, `46f`) | Coincide |
| Índices en `public` | `75` (`73` base + `2` de `00008`) | `75` (`0` duplicados) | Coincide |
| Extensiones y esquemas | `5` (`plpgsql`, `pgcrypto`, `uuid-ossp`, `pg_stat_statements`, `supabase_vault`) | `5` en esquemas exactos | Coincide |
| Tablas con RLS habilitado | `21 / 21` | `21 / 21` | Coincide |
| Políticas RLS totales | `22` (todas `SELECT`, `authenticated`) | `22` (todas `SELECT`, `authenticated`) | Coincide |
| `profiles_update_own` | Ausente (`00004`) | Ausente | Coincide |
| `tenants_select_platform_admin` | Presente (`00009`) | Presente | Coincide |
| `platform_admins` | RLS ON, `0` políticas, `0` grants cliente | RLS ON, `0` políticas, `0` grants cliente | Coincide |
| Grants `PUBLIC`/`anon`/`service_role` en `public` | `0` en tablas, vistas y funciones | `0` en tablas, vistas y funciones | Coincide |
| Grants `authenticated` en tablas/vistas | Solo `SELECT` en 20 tablas + 6 vistas | Solo `SELECT` en 20 tablas + 6 vistas | Coincide |
| `EXECUTE` de `authenticated` en funciones | `36` autorizadas / `13` revocadas | `36` autorizadas / `13` revocadas | Coincide |
| `register_customer_payment` `EXECUTE` | `false` para roles cliente (`00005`) | `false` para `PUBLIC`/`anon`/`authenticated`/`service_role` | Coincide |
| `pg_default_acl` de `postgres` | Global `f` y `public` `r/S/f` endurecidos (`00002`) | Global `f` y `public` `r/S/f` endurecidos | Coincide |
| 9 funciones críticas | Definiciones `00005`/`00006`/`00007`/`00009` | `9 / 9` verificadas en `pg_get_functiondef` | Coincide |
| Índices selectivos `00008` | `idx_tenant_subscriptions_billing_option_id`, `idx_audit_logs_actor_id` | Ambos presentes y sin duplicados | Coincide |

---

## 4. Hallazgos clasificados

| ID | Severidad | Categoría | Descripción | Estado / Acción recomendada |
|---|---|---|---|---|
| — | `CRITICAL` | — | Ninguno encontrado. | — |
| — | `HIGH` | — | Ninguno encontrado. | — |
| — | `MEDIUM` | — | Ninguno encontrado. | — |
| `LOW-01` | `LOW` | Rendimiento (Advisor `auth_rls_initplan`) | Las políticas `profiles_select_own` (`public.profiles`) y `memberships_select_own` (`public.tenant_memberships`), heredadas de `00001`, evalúan `auth.uid()` sin subconsulta `(select auth.uid())`. | No bloqueante. Optimizable opcionalmente en una migración futura de mantenimiento de rendimiento. |
| `LOW-02` | `LOW` | Rendimiento (Advisor `multiple_permissive_policies`) | `public.tenant_memberships` (`memberships_select_own` + `memberships_select_same_tenant`, preexistente en `00001`) y `public.tenants` (`tenants_select_member` + `tenants_select_platform_admin`, intencional por `00009`) tienen 2 políticas permisivas `SELECT` para `authenticated`. | No bloqueante. En `tenants` es separación explícita de autorización tenant vs. `platform_admin`; en ambas tablas puede consolidarse en una sola expresión `OR` solo si el volumen llegara a justificarlo. |
| `INFO-01` | `INFO` | Seguridad (Advisor `rls_enabled_no_policy`) | `public.platform_admins` tiene RLS activado sin políticas. | Diseño intencional (deny-all). Mantener sin cambios. |
| `INFO-02` | `INFO` | Seguridad (Advisor `authenticated_security_definer_function_executable`) | 36 funciones `SECURITY DEFINER` ejecutables por `authenticated`. | Superficie RPC esperada y auditada; todas fijan `search_path = pg_catalog, public` y validan identidad/rol/tenant internamente. Las 13 privadas/revocadas están protegidas. |
| `INFO-03` | `INFO` | Rendimiento (Advisor `unindexed_foreign_keys`) | 10 FKs de auditoría/usuario sin índice (`*_created_by_fkey`, `*_closed_by_fkey`, `*_opened_by_fkey`, `*_voided_by_fkey`, `*_assigned_by_fkey`). | Exclusión deliberada aprobada en el plan de `00008` para evitar sobrecarga de escritura innecesaria. |
| `INFO-04` | `INFO` | Rendimiento (Advisor `unused_index`) | 38 índices reportados sin uso en `pg_stat_user_indexes`. | Comportamiento normal en una base de datos de staging recién creada sin tráfico. Reevaluar solo tras pruebas de carga / operación real. |
| `INFO-05` | `INFO` | Verificación diferida (Restricción 7) | La prueba transaccional `BEGIN; CREATE TABLE/VIEW/SEQUENCE/FUNCTION ...; ROLLBACK;` especificada en `00002` no fue ejecutada porque requiere DDL de escritura, prohibido en esta fase de solo lectura. | El catálogo `pg_default_acl` confirma que las reglas de `00002` están registradas correctamente. Si se desea validación empírica adicional, ejecutar el bloque `ROLLBACK` en una ventana autorizada con escritura transaccional. |
| `INFO-06` | `INFO` | Plataforma (`pg_default_acl`) | Las entradas `pg_default_acl` del rol `supabase_admin` en `public` permanecen gestionadas por la plataforma Supabase. | Comportamiento esperado y documentado en `00002`; las migraciones se ejecutan como `postgres`, cuyos defaults sí están endurecidos. |

---

## 5. Consultas utilizadas y resultados relevantes

Todas las consultas se ejecutaron exclusivamente en `supabase-staging` en modo solo lectura:

1. **Identidad y versión del proyecto:**
   - MCP `supabase-staging/get_project_url` → `https://cnezjenbqwmljvnndjhx.supabase.co`.
   - MCP `supabase-staging/list_migrations` → 9 versiones (`00001`–`00009`).

2. **Resumen estructural y conteos maestros:**
   ```sql
   SELECT
     version() AS pg_version,
     current_database() AS db_name,
     current_user AS cur_user,
     (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r') AS table_count,
     (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'v') AS view_count,
     (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('m','S','p','f')) AS other_rel_count,
     (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public') AS function_count,
     (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE NOT t.tgisinternal AND (n.nspname = 'public' OR (n.nspname = 'auth' AND c.relname = 'users'))) AS trigger_count,
     (SELECT count(*) FROM pg_constraint con JOIN pg_namespace n ON n.oid = con.connamespace WHERE n.nspname = 'public') AS constraint_count,
     (SELECT count(*) FROM pg_indexes WHERE schemaname = 'public') AS index_count;
   ```
   **Resultado:** `PG 17.12`, `table_count = 21`, `view_count = 6`, `other_rel_count = 0`, `function_count = 49`, `trigger_count = 8`, `constraint_count = 155`, `index_count = 75`.

3. **Detalle de tablas, columnas, RLS, vistas (`security_invoker`), triggers, constraints por tipo, extensiones e historial `supabase_migrations.schema_migrations`:**
   - Consultas de lectura sobre `pg_class`, `pg_attribute`, `pg_trigger`, `pg_constraint`, `pg_extension`, `supabase_migrations.schema_migrations`.
   - **Resultado:** 21 tablas / 223 columnas / 21 con `relrowsecurity = true`; 6 vistas todas con `security_invoker=true`; 8 triggers todos `tgenabled = 'O'`; constraints `21p / 8u / 80c / 46f`; 5 extensiones en `pg_catalog`, `extensions` y `vault`; 9 filas exactas en `supabase_migrations.schema_migrations`.

4. **Políticas RLS (`pg_policies`):**
   ```sql
   SELECT tablename, policyname, permissive, cmd, roles::text, qual, with_check
   FROM pg_policies
   WHERE schemaname = 'public'
   ORDER BY tablename, policyname;
   ```
   **Resultado:** 22 políticas, todas `PERMISSIVE`, `SELECT`, `{authenticated}`, `with_check = null`; `profiles_update_own` ausente; `tenants_select_platform_admin` presente; `platform_admins` con 0 políticas.

5. **Matriz de privilegios de tablas y vistas (`has_table_privilege` + `relacl`):**
   ```sql
   WITH rels AS (
     SELECT c.oid, c.relname, c.relkind, COALESCE(c.relacl::text, '<DEFAULT>') AS relacl
     FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r','v')
   ),
   roles(rol) AS (VALUES ('PUBLIC'), ('anon'), ('authenticated'), ('service_role')),
   privs(p) AS (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN'))
   SELECT
     r.relname, r.relkind, r.relacl,
     COALESCE(string_agg(DISTINCT CASE WHEN rl.rol = 'PUBLIC' AND has_table_privilege('public', r.oid, pr.p) THEN pr.p END, ', '), '') AS public_privs,
     COALESCE(string_agg(DISTINCT CASE WHEN rl.rol = 'anon' AND has_table_privilege('anon', r.oid, pr.p) THEN pr.p END, ', '), '') AS anon_privs,
     COALESCE(string_agg(DISTINCT CASE WHEN rl.rol = 'authenticated' AND has_table_privilege('authenticated', r.oid, pr.p) THEN pr.p END, ', '), '') AS authenticated_privs,
     COALESCE(string_agg(DISTINCT CASE WHEN rl.rol = 'service_role' AND has_table_privilege('service_role', r.oid, pr.p) THEN pr.p END, ', '), '') AS service_role_privs
   FROM rels r CROSS JOIN roles rl CROSS JOIN privs pr
   GROUP BY r.relname, r.relkind, r.relacl
   ORDER BY r.relkind, r.relname;
   ```
   **Resultado:** 20 tablas + 6 vistas con `authenticated = SELECT` únicamente y `PUBLIC/anon/service_role = ""`; `platform_admins` con `""` para los cuatro roles.

6. **Matriz de privilegios y atributos de las 49 funciones (`pg_proc` + `has_function_privilege`) y definiciones de las 9 funciones críticas (`pg_get_functiondef`):**
   - **Resultado:** `PUBLIC/anon/service_role = false` en `49 / 49`; `authenticated = true` en exactamente `36` y `false` en `13` (incluyendo `register_customer_payment`); las 9 definiciones críticas coinciden con `00005`, `00006`, `00007` y `00009`.

7. **Default privileges (`pg_default_acl`):**
   - **Resultado:** `postgres` `<GLOBAL>` `f = {postgres=X/postgres}`; `postgres` `public` `r = {postgres=arwdDxtm/postgres}`, `S = {postgres=rwU/postgres}`, `f = {postgres=X/postgres}`.

8. **Índices nuevos y detección de duplicados (`pg_index`):**
   ```sql
   SELECT
     t.relname AS table_name,
     i.indkey::text AS indkey,
     COALESCE(pg_get_expr(i.indpred, i.indrelid), '') AS predicate,
     array_agg(ic.relname ORDER BY ic.relname) AS index_names,
     count(*) AS dup_count
   FROM pg_index i
   JOIN pg_class t ON t.oid = i.indrelid
   JOIN pg_class ic ON ic.oid = i.indexrelid
   JOIN pg_namespace n ON n.oid = t.relnamespace
   WHERE n.nspname = 'public'
   GROUP BY t.relname, i.indkey::text, COALESCE(pg_get_expr(i.indpred, i.indrelid), '')
   HAVING count(*) > 1
   ORDER BY t.relname;
   ```
   **Resultado:** `[]` (0 duplicados) y presencia confirmada de `idx_tenant_subscriptions_billing_option_id` e `idx_audit_logs_actor_id`.

9. **Advisors de Supabase:**
   - MCP `supabase-staging/get_advisors(type: "security")` y `get_advisors(type: "performance")`.

---

## 6. Diferencias respecto al esquema auditado de producción

En comparación con el estado original documentado en `docs/audits/production-schema-audit.md` (equivalente a `00001`), **todas las diferencias observadas en `kora-pos-staging` corresponden exactamente a los endurecimientos intencionales introducidos por las migraciones `00002`–`00009`**:

1. **Default privileges (`00002`):** En producción existían defaults permisivos que exponían futuros objetos de `postgres`. En staging, los defaults globales de funciones y los defaults del esquema `public` (`TABLES`, `SEQUENCES`, `FUNCTIONS`) de `postgres` quedaron restringidos exclusivamente al propietario.
2. **Limpieza de grants residuales y vista `v_latest_exchange_rates` (`00003`):** Se eliminaron todos los privilegios residuales (`TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN` y permisos de `service_role`/`anon`/`PUBLIC`) sobre tablas y vistas de `public`, y `v_latest_exchange_rates` quedó alineada con el resto de vistas (`authenticated = SELECT` únicamente).
3. **Normalización RLS (`00004`):** Se eliminó la política `profiles_update_own` y todas las políticas pasaron de `{public}` a `{authenticated}` únicamente (`FOR SELECT`).
4. **Revocación de RPC sin uso (`00005`):** Se revocó `EXECUTE` sobre `register_customer_payment` para `PUBLIC`, `anon`, `authenticated` y `service_role`, manteniendo la definición por seguridad histórica.
5. **Endurecimiento de RPCs de anulación/devolución (`00006`):** `void_delivery_note` y `register_delivery_note_refund` incorporan verificación de estado activo del tenant (`is_active = true`) con ordenamiento seguro de locks sin invertir `tenants` frente a `assign_open_cash_session`.
6. **Endurecimiento de estado activo del tenant en membresías y entitlements (`00007`):** `add_tenant_member`, `set_tenant_member_active`, `update_tenant_member_role` y `tenant_has_feature` bloquean operaciones/evaluaciones sobre negocios inactivos (`is_active = false`).
7. **Índices selectivos de FK (`00008`):** El conteo de índices en `public` pasó de `73` (producción) a `75` (staging) al añadir `idx_tenant_subscriptions_billing_option_id` e `idx_audit_logs_actor_id`.
8. **Lectura de `tenants` para `platform_admin` (`00009`):** El conteo de políticas RLS pasó de `22` originales (`-1` `profiles_update_own` en `00004`, `+1` `tenants_select_platform_admin` en `00009` = `22` finales), habilitando la visibilidad de negocios para administradores globales sin recursión RLS.

No se detectó **ninguna diferencia no planificada**, deriva estructural ni regresión de seguridad.

---

## 7. Veredicto final

### **`PASS WITH FINDINGS`**

**Resumen de dictamen:**

- **Integridad de migraciones y seguridad (`00001`–`00009`): `100 % PASS`** (`0` hallazgos `CRITICAL`, `0` `HIGH`, `0` `MEDIUM`, `0` discrepancias estructurales, `0` regresiones de RLS o privilegios).
- El veredicto se clasifica como **`PASS WITH FINDINGS`** únicamente por transparencia frente a:
  1. Dos observaciones `LOW` no bloqueantes reportadas por Supabase Performance Advisors (`auth_rls_initplan` en 2 políticas heredadas de `00001` y `multiple_permissive_policies` en `tenant_memberships` y `tenants`).
  2. Seis elementos `INFO` esperados/documentados, incluida la prueba transaccional `CREATE ...; ROLLBACK;` de `00002` que se difirió deliberadamente para respetar la prohibición estricta de escritura de la Fase 3.10.

El entorno `kora-pos-staging` (`cnezjenbqwmljvnndjhx`) queda **verificado y técnicamente apto** en su capa de esquema, permisos y seguridad conforme a `00001`–`00009`.
