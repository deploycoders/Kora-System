# Kora POS — Fase 3.1: Revisión de generación del baseline SQL (`00001`)

**Fecha:** 2026-11-30 · **Proyecto de referencia (solo lectura):** `fbcbdbsmvufgucptdmna` · **Destino futuro:** `cnezjenbqwmljvnndjhx` (`kora-pos-staging`)

**Fuentes utilizadas:**
- [production-schema-audit.md](file:///J:/Mis%20proyectos/kora/docs/audits/production-schema-audit.md) (y volcados de catálogo `pg_catalog` / `information_schema` extraídos en Fase 1)
- [security-findings-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-findings-review.md)
- [staging-reconstruction-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/staging-reconstruction-plan.md)
- [supabase/config.toml](file:///J:/Mis%20proyectos/kora/supabase/config.toml) y [supabase/database.types.generated.ts](file:///J:/Mis%20proyectos/kora/supabase/database.types.generated.ts)

---

## 1. Archivo SQL generado

| Propiedad | Valor |
|---|---|
| **Ruta** | [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql) |
| **Tamaño** | `202,465` bytes (~197.7 KB; muy por debajo del límite de 1 MB de `apply_migration`) |
| **Líneas** | `6,169` líneas (codificación UTF-8, saltos de línea uniformes LF) |
| **Sentencias DDL top-level** | `410` sentencias SQL completas |
| **Límite de alcance respetado** | Contiene únicamente el baseline fiel `00001`; no incluye cambios de `00002`–`00008` ni seeds |

---

## 2. Inventario de objetos reproducidos

| Categoría | Auditado en producción | Reproducido en `00001` | Cobertura |
|---|---:|---:|---:|
| Extensiones (`pg_extension`) | 5 (`plpgsql`, `pgcrypto`, `uuid-ossp`, `pg_stat_statements`, `supabase_vault`) | 5 | 100 % |
| Tablas base (`public`) | 21 (en 4 niveles topológicos FK) | 21 | 100 % |
| Columnas (con tipos exactos, defaults y `NOT NULL`) | 223 | 223 | 100 % |
| Comentarios de columna (`delivery_notes`) | 4 | 4 | 100 % |
| Restricciones totales (`PK` / `UNIQUE` / `CHECK` / `FK`) | 155 (`21` / `8` / `80` / `46`) | 155 (`21` / `8` / `80` / `46`) | 100 % |
| Hints de FK usados por PostgREST en `packages/db` | 7 nombres literales | 7 / 7 literales | 100 % |
| Índices totales (`29` de PK/UNIQUE + `44` explícitos) | 73 (`21` PK, `16` UNIQUE no-PK, `12` parciales, `36` regulares) | 73 (`29` automáticos en §2 + `44` `CREATE INDEX` en §4, 0 duplicados) | 100 % |
| Funciones (`public`) | 49 (`8` auxiliares + `7` trigger + `34` RPCs) | 49 (`pg_get_functiondef` completo, `48` `SECURITY DEFINER`, `1` `SECURITY INVOKER`, `49/49` con `search_path`) | 100 % |
| Triggers | 8 (`1` en `auth.users` + `7` en `public`) | 8 | 100 % |
| Vistas normales (`security_invoker = true`) | 6 (incluyendo `v_latest_exchange_rates`) | 6 | 100 % |
| Tablas con `ENABLE ROW LEVEL SECURITY` | 21 (`FORCE RLS = false` en las 21) | 21 (`FORCE RLS = false`) | 100 % |
| Políticas RLS originales | 22 (`16` `TO public` + `6` `TO authenticated`, incl. `profiles_update_own`; `platform_admins` sin políticas) | 22 | 100 % |
| Grants / Revokes base | 21 tablas + 6 vistas + 49 funciones (`37` `GRANT EXECUTE TO authenticated`) | 100 % fiel a las ACL auditadas | 100 % |

---

## 3. Validaciones locales ejecutadas

Se ejecutó una batería automatizada de **28 validaciones estáticas locales** sobre `00001_baseline_production_schema.sql` (sin conexión a ninguna base remota):

| Grupo de validación | Resultado | Detalle |
|---|---|---|
| **Integridad léxica y terminación** | ✅ **6 / 6 superadas** | Sin CRLF, sin `;;`, 0 secretos/tokens, 98 delimitadores `$function$` balanceados (49 pares), 410 sentencias terminadas limpiamente sin residuos, paréntesis balanceados en las 410 sentencias. |
| **Paridad estructural y nombres exactos** | ✅ **12 / 12 superadas** | 5 extensiones, 21 tablas, 223 columnas con tipos SQL exactos, 4 comentarios, 46 FKs, 155/155 nombres de restricciones, 7/7 hints PostgREST (`fk_inventory_movements_tenant_product`, `fk_inventory_movements_tenant_supplier`, `tenant_subscriptions_tenant_id_fkey`, `fk_delivery_notes_tenant_customer`, `fk_delivery_note_items_tenant_note`, `fk_payments_tenant_delivery_note`, `fk_delivery_note_refunds_tenant_note`), 44 índices explícitos sin solapamiento con los 29 de PK/UNIQUE, 49 funciones, 8 triggers (`auth.users` incluido), 6 vistas (`security_invoker = true`, `v_latest_exchange_rates` presente), 21 RLS + 22 políticas originales. |
| **Seguridad de funciones y aislamiento de alcance** | ✅ **5 / 5 superadas** | 48 `SECURITY DEFINER` + 1 `SECURITY INVOKER`, 49/49 con `SET search_path`, 49 `REVOKE ALL` + 37 `GRANT EXECUTE TO authenticated`, 0 `ALTER DEFAULT PRIVILEGES` (`00002` excluida), `register_customer_payment` conserva `EXECUTE` (`00005` excluida), 0 índices de `00008`. |
| **Orden de dependencias** | ✅ **2 / 2 superadas** | Orden estricto verificado: `Extensions < Tables < FKs < Indexes < Functions < Triggers < Views < RLS/Policies < Grants`; además helpers internos (`_get_tenant_effective_entitlements`, `assert_tenant_feature_access`, `next_delivery_note_number`, `jsonb_object_length`) y `handle_new_user` preceden a todos sus invocadores y triggers. |
| **Validación con parser/motor PostgreSQL local (`psql` / `docker`)** | ⚠️ **No disponible localmente** | Ni `psql` ni `docker` están instalados en esta máquina Windows (`where.exe` sin resultados). La ejecución contra PostgreSQL 17 real queda pendiente para la fase de aplicación autorizada sobre staging (`cnezjenbqwmljvnndjhx`). |

**Resumen:** **28 / 28** validaciones estáticas locales superadas (**0 fallidas**); validación contra instancia PostgreSQL 17 viva pendiente por ausencia de `psql`/`docker` local.

---

## 4. Definiciones incompletas y decisiones pendientes

- **Definiciones SQL incompletas o truncadas:** **Ninguna (0).** El 100 % de las tablas, columnas, restricciones, índices, cuerpos de las 49 funciones (`pg_get_functiondef`), 8 triggers, 6 vistas, 22 políticas y grants se recuperaron íntegramente desde `pg_catalog` sin inferir nada desde TypeScript.
- **Decisiones pendientes (fuera del baseline `00001`):**
  1. **Permisos definitivos de `service_role` para la migración `00003`:** En `00001` se reprodujeron literalmente los privilegios auditados de producción (`TRUNCATE, REFERENCES, TRIGGER, MAINTAIN` en las 21 tablas y 6 vistas, sin `SELECT/INSERT/UPDATE/DELETE` ni `EXECUTE`). La decisión entre Opción 1 (`REVOKE ALL` completo en `public`) u Opción 2 (grants explícitos controlados) queda pendiente para `00003_cleanup_residual_grants_and_rates_view.sql`.
  2. **Valores ficticios del catálogo de planes/facturación** para `supabase/seed.sql` de staging.

---

## 5. Diferencias respecto a la auditoría original

No existe **ninguna diferencia funcional, de estructura, de nombres ni de permisos efectivos** respecto al estado auditado de producción. Las únicas 3 adaptaciones estrictamente sintácticas / de portabilidad aplicadas para garantizar ejecución limpia desde cero son:

1. **Normalización de saltos de línea (`CRLF` → `LF`):** 47 funciones almacenadas en `pg_proc` contenían `\r\n` dentro del cuerpo; se normalizaron a `\n` y se añadió el `;` final a cada `CREATE OR REPLACE FUNCTION` (que `pg_get_functiondef` omite).
2. **Cualificación explícita con `public.`:** donde `pg_get_constraintdef`, `pg_get_triggerdef`, `pg_get_viewdef` y `pg_policies` omitían el prefijo `public.` por estar en `search_path`, se cualificó explícitamente (`REFERENCES public.<tabla>`, `ON public.<tabla>`, `EXECUTE FUNCTION public.<fn>()`, `FROM/JOIN public.<tabla>`, `public.is_tenant_member(...)`, `public.has_tenant_role(...)`, `public.is_platform_admin()`) para hacer la migración inmune a configuraciones estrictas de `search_path`.
3. **`REVOKE ALL` previo en Sección 10:** en un proyecto Supabase recién creado, `pg_default_acl` otorga privilegios amplios a tablas/vistas/funciones nuevas; por ello la Sección 10 ejecuta `REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role` antes de otorgar exactamente los privilegios auditados de producción, garantizando paridad 1:1 en ACL efectivas.

---

## 6. Riesgos de compatibilidad con Supabase PostgreSQL 17

| Riesgo | Nivel | Descripción y mitigación |
|---|---|---|
| **Trigger `on_auth_user_created` sobre `auth.users`** | **Medio** | Requiere que el rol ejecutor tenga privilegio `TRIGGER` sobre `auth.users`. En Supabase (tanto CLI `db push` con rol `postgres` como MCP `apply_migration`), `postgres` tiene este permiso, pero en un entorno sin permisos sobre `auth` fallaría. Verificar explícitamente su creación tras aplicar `00001`. |
| **Extensiones gestionadas (`supabase_vault`, `pg_stat_statements`, `plpgsql`)** | **Bajo** | Todas usan `CREATE EXTENSION IF NOT EXISTS ... WITH SCHEMA ...`. En proyectos Supabase PostgreSQL 17 ya vienen preinstaladas, por lo que son *no-op* seguros. En un PostgreSQL genérico fuera de Supabase sin el binario `supabase_vault` o el esquema `vault`, la línea 40 fallaría. |
| **Privilegio `MAINTAIN` (PostgreSQL 17)** | **Bajo** | `GRANT ... MAINTAIN` es sintaxis nativa de PostgreSQL 17 (verificado: tanto producción `17.12` como staging `17.12` y `supabase/config.toml` usan PG 17). No sería compatible con PostgreSQL ≤ 16. |
| **`GRANT TRUNCATE` en vistas para `service_role`** | **Bajo** | Es sintaxis válida en PostgreSQL 17 y reproduce literalmente `service_role=Dxtm/postgres` de las 6 vistas de producción; será limpiado posteriormente en `00003`. |
| **`GRANT USAGE ON SCHEMA public`** | **Bajo** | En Supabase PG 17, `public` pertenece a `pg_database_owner` (el rol `postgres` propietario de la BD) y ya tiene `USAGE` otorgado a `anon`, `authenticated` y `service_role`. |
| **Propietarios (`OWNER TO postgres`)** | **Info** | Todos los objetos en producción pertenecen a `postgres`. Al aplicar la migración con la conexión estándar de Supabase (`postgres`), todos los objetos quedarán propiedad de `postgres` automáticamente sin requerir `ALTER ... OWNER TO` con privilegios de superusuario. |

---

## 7. Confirmación de restricciones

- **Cero operaciones remotas ejecutadas:** no se ejecutó SQL en producción ni en staging, no se invocó ninguna herramienta MCP de Supabase ni ningún comando `supabase db push` / `db pull` / `db reset` / `migration up`.
- **Alcance de archivos estricto:** únicamente se crearon [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql) y este informe (`docs/audits/baseline-generation-review.md`). No se crearon las migraciones `00002`–`00008`, no se creó `seed.sql` y no se ejecutó ninguna operación de Git (`git add`/`commit`/`push`).
- **Verificación local previa:** confirmado `git log -1` (`a63929f initial Kora POS baseline`) y `supabase/.temp/linked-project.json` enlazado exclusivamente a `cnezjenbqwmljvnndjhx` (`kora-pos-staging`).
