# Kora POS — Fase 3.16: Informe de Aplicación y Verificación de Migración `00010` en Staging (`cnezjenbqwmljvnndjhx`)

**Fecha:** 2026-12-01  
**Proyecto autorizado:** `kora-pos-staging` (`cnezjenbqwmljvnndjhx`)  
**Migración aplicada:** `supabase/migrations/00010_add_tenant_scope_to_void_delivery_note.sql`  
**Método de aplicación:** Supabase CLI (`00010` aplicada por el usuario mediante CLI y verificada en modo solo lectura vía `supabase-staging` + `pnpm exec supabase migration list --remote`)  
**Producción (`fbcbdbsmvufgucptdmna`):** NO consultada ni modificada  
**Estado final:** **`PASS — APLICADA Y VERIFICADA EN STAGING`**

---

## 1. Identidad del proyecto confirmada

| Canal de verificación | Resultado exacto | Estado |
| --- | --- | --- |
| MCP `supabase-staging/get_project_url` | `https://cnezjenbqwmljvnndjhx.supabase.co` | **PASS** |
| Supabase CLI `pnpm exec supabase migration list --remote` | `project_ref: "cnezjenbqwmljvnndjhx"`, `project_name: "kora-pos-staging"` | **PASS** |

---

## 2. Resultados exactos de las 5 comprobaciones post-aplicación

| # | Comprobación | Resultado | Evidencia exacta en staging (`cnezjenbqwmljvnndjhx`) |
| --- | --- | --- | --- |
| **1** | Existe `public.void_delivery_note(uuid, uuid, text)` | **PASS** | `pg_proc` devuelve exactamente **1** fila: `void_delivery_note(uuid,uuid,text)` con argumentos `p_tenant_id uuid, p_delivery_note_id uuid, p_void_reason text`, `security_definer = true`, `config = ["search_path=pg_catalog, public"]`. |
| **2** | NO existe `public.void_delivery_note(uuid, text)` | **PASS** | 0 coincidencias para la firma legada `(uuid, text)` en `pg_proc` (`nspname = 'public' AND proname = 'void_delivery_note'`). |
| **3** | Privilegios efectivos de `EXECUTE` (`has_function_privilege`) | **PASS** | `authenticated = true`, `anon = false`, `service_role = false`, `PUBLIC = false`. |
| **4** | Registro en `supabase_migrations.schema_migrations` y `list_migrations` | **PASS** | `version = '00010'`, `name = 'add_tenant_scope_to_void_delivery_note'`, `stmt_len = 6564` (10 migraciones registradas: `00001`–`00010`). |
| **5** | Sincronización local/remota (`pnpm exec supabase migration list --remote`) | **PASS** | Exit code `0`. Paridad 1:1 en `local` y `remote` para las 10 migraciones (`00001` a `00010`), incluyendo `{"local":"00010","remote":"00010","time":"00010"}`. |

---

## 3. Evidencia técnica detallada

### 3.1 Catálogo `pg_proc` y privilegios efectivos (`supabase-staging/execute_sql`, solo lectura)

```json
[
  {
    "signature": "void_delivery_note(uuid,uuid,text)",
    "identity_args": "p_tenant_id uuid, p_delivery_note_id uuid, p_void_reason text",
    "security_definer": true,
    "config": ["search_path=pg_catalog, public"],
    "authenticated_exec": true,
    "anon_exec": false,
    "service_role_exec": false,
    "public_exec": false
  }
]
```

### 3.2 Tabla `supabase_migrations.schema_migrations` (`supabase-staging/execute_sql` y `list_migrations`)

| Versión | Nombre | Longitud de `statements` |
| --- | --- | ---: |
| `00001` | `baseline_production_schema` | 201 640 |
| `00002` | `harden_default_privileges` | 4 495 |
| `00003` | `cleanup_residual_grants_and_rates_view` | 15 439 |
| `00004` | `normalize_rls_policies_to_authenticated` | 3 101 |
| `00005` | `revoke_unused_register_customer_payment` | 1 280 |
| `00006` | `harden_void_refund_and_cash_close_rpcs` | 13 460 |
| `00007` | `harden_tenant_active_state` | 17 161 |
| `00008` | `selective_fk_indexes` | 1 658 |
| `00009` | `allow_platform_admin_select_tenants` | 1 946 |
| **`00010`** | **`add_tenant_scope_to_void_delivery_note`** | **6 564** |

### 3.3 Salida de `pnpm exec supabase migration list --remote`

```text
Target: project kora-pos-staging (cnezjenbqwmljvnndjhx) · production
Initialising login role...
Skipping migration README.md... (file name must match pattern "<timestamp>_name.sql")
{"migrations":[{"local":"00001","remote":"00001","time":"00001"},{"local":"00002","remote":"00002","time":"00002"},{"local":"00003","remote":"00003","time":"00003"},{"local":"00004","remote":"00004","time":"00004"},{"local":"00005","remote":"00005","time":"00005"},{"local":"00006","remote":"00006","time":"00006"},{"local":"00007","remote":"00007","time":"00007"},{"local":"00008","remote":"00008","time":"00008"},{"local":"00009","remote":"00009","time":"00009"},{"local":"00010","remote":"00010","time":"00010"}],"message":"Migrations listed","target":{"kind":"linked","project_ref":"cnezjenbqwmljvnndjhx","project_name":"kora-pos-staging","environment":"production"}}
```

---

## 4. Nota histórica de ejecución previa

Los dos intentos previos de aplicación desde la CLI (`13:50` HTTP 403 `DbConfigLoginRoleStatusError` antes del re-login y `14:03–14:10` `DbConfigConnectTempRoleError` sobre el pooler Supavisor) quedaron superados tras la aplicación directa ejecutada por el usuario mediante Supabase CLI; la verificación posterior confirma conectividad limpia de `pnpm exec supabase migration list --remote` (`exit code 0`) y sincronización completa `00001`–`00010`.

---

## 5. Pendiente funcional (fuera del alcance de Fase 3.16)

- Cuando existan dos tenants de prueba en staging (fases funcionales posteriores), validar con JWT real de usuario multi-tenant (`owner`/`admin` en Tenant A y Tenant B) que `void_delivery_note(p_tenant_id = A, p_delivery_note_id = nota_de_B, ...)` rechaza la anulación con `'Nota de entrega no encontrada en este negocio'` y que la anulación legítima en A (incluyendo con suscripción vencida y `tenants.is_active = true`) funciona extremo a extremo.
- Si el servidor web local (`pnpm --filter web start`) estuviera sirviendo un build previo a Fase 3.15, reiniciarlo con el build actualizado para que use la firma de 3 argumentos `(p_tenant_id, p_delivery_note_id, p_void_reason)`.

---

## 6. Confirmación de restricciones cumplidas

- **Solo lectura en staging (`cnezjenbqwmljvnndjhx`):** únicamente `get_project_url`, `list_migrations`, `SELECT` sobre `pg_proc`/`schema_migrations` y `pnpm exec supabase migration list --remote`; **0 sentencias SQL de escritura**.
- **Producción (`fbcbdbsmvufgucptdmna`):** 0 accesos, 0 cambios.
- **Repositorio local:** no se modificaron migraciones ni `.env`, no se repitieron pruebas unitarias ni auditorías previas, y no se ejecutó ninguna operación Git; únicamente se actualizó `docs/audits/iso-01-staging-application-report.md`.
