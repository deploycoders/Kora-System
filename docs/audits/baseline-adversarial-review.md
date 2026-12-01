# Kora POS — Fase 3.2: Revisión adversarial del baseline SQL (`00001`)

**Fecha:** 2026-11-30 · **Archivo auditado:** [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql) · **Fuentes contrastadas:** [production-schema-audit.md](file:///J:/Mis%20proyectos/kora/docs/audits/production-schema-audit.md), [security-findings-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-findings-review.md), [staging-reconstruction-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/staging-reconstruction-plan.md) y los volcados crudos de catálogo PostgreSQL 17.12 de producción (`fbcbdbsmvufgucptdmna`).

**Reglas cumplidas:** revisión estrictamente de solo lectura y sin modificar el baseline, sin crear migraciones, sin ejecutar SQL remoto ni comandos `db push`/`db reset`/`migration up`, y sin operaciones Git.

---

## 1. Resultado general

- **Fidelidad estructural frente a producción:** **100 % exacta** en el cotejo línea por línea contra `pg_catalog`:
  - **21** tablas y **223** columnas (`0` discrepancias en orden, tipo SQL exacto, `DEFAULT`, `NOT NULL` ni comentarios).
  - **155** restricciones (`21 PK`, `8 UNIQUE`, `80 CHECK`, `46 FK`: `0` discrepancias; los **7** nombres literales usados como hints de PostgREST en `packages/db` coinciden carácter por carácter).
  - **73** índices conciliados (`29` automáticos de PK/UNIQUE + `44` explícitos: `0` discrepancias y `0` duplicados).
  - **49** funciones (`0` discrepancias en cuerpo SQL respecto a `pg_get_functiondef` tras normalización LF; **48** `SECURITY DEFINER`, **1** `SECURITY INVOKER`, **49/49** con `SET search_path`).
  - **8** triggers (`1` en `auth.users` + `7` en `public`: `0` discrepancias).
  - **6** vistas normales (`security_invoker = true` en todas: `0` discrepancias).
  - **21** tablas con `ENABLE ROW LEVEL SECURITY` (`FORCE RLS = false`) + **22** políticas originales (`0` discrepancias).
  - **5** extensiones declaradas (`plpgsql`, `pgcrypto`, `uuid-ossp`, `pg_stat_statements`, `supabase_vault`).
- **Hallazgos adversariales nuevos y confirmados:** **0 CRÍTICOS**, **2 ALTOS** (heredados del esquema de producción reproducido en `00001`, incluyendo **1 brecha nueva no identificada previamente** en 3 RPCs de membresía), **4 MEDIOS** (compatibilidad Supabase/PG 17 y seguridad heredada) y **4 BAJOS**.
- **Veredicto:** **`APROBADO CON OBSERVACIONES`** (apto para aplicarse como baseline `00001` en staging vacío únicamente como primer paso encadenado a `00002`–`00006` antes de abrir staging, atendiendo las observaciones de compatibilidad y ampliando el alcance de `00006`).

---

## 2. Hallazgos clasificados por severidad

| ID | Severidad | Origen | Hallazgo | Ubicación en `00001` |
|---|---|---|---|---|
| **ADV-01** | **ALTO** | Heredado de producción *(NUEVO)* | **3 RPCs de gestión de miembros (`add_tenant_member`, `set_tenant_member_active`, `update_tenant_member_role`) no validan `tenants.is_active = true`** (y `tenant_has_feature` tampoco). Un `owner`/`admin` de un negocio desactivado puede mutar membresías vía RPC directa si la suscripción no está suspendida. | Líneas de §6B (`add_tenant_member`, `set_tenant_member_active`, `update_tenant_member_role`) y §5 (`tenant_has_feature`) |
| **ADV-02** | **ALTO** | Heredado de producción *(Confirmado)* | **`register_customer_payment` queda ejecutable por `authenticated` (incluido rol `cajero`) en `00001`**, sin `tenants.is_active`, sin `customers.is_active`, sin `assert_tenant_feature_access` y con funcionalidad fuera de alcance. Además, `void_delivery_note` tampoco valida `tenants.is_active` (a diferencia de `register_delivery_note_refund`, que sí queda protegida indirectamente por el trigger `assign_open_cash_session`). | §6B (`register_customer_payment`, `void_delivery_note`) y línea 6138 (`GRANT EXECUTE`) |
| **ADV-03** | **MEDIO** | Baseline `00001` (Compatibilidad Supabase) | **Declaración explícita de extensiones gestionadas por plataforma (`supabase_vault` en `vault` y `plpgsql` en `pg_catalog`)**. Si `supabase_vault` o el esquema `vault` no estuvieran preinstalados antes de ejecutar `00001` con el rol no-superuser `postgres`, la línea 40 fallaría por falta de esquema o permisos de superusuario. | Líneas 36 y 40 |
| **ADV-04** | **MEDIO** | Baseline `00001` (Compatibilidad PG 17 / Vistas) | **Sentencias `GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.<vista>` sobre las 6 vistas regulares** (reproduciendo las ACL residuales de producción). `MAINTAIN` es exclusivo de PostgreSQL 17, resulta semánticamente incoherente en vistas no materializadas y puede generar rechazo en herramientas o futuras versiones si se endurece la validación de privilegios sobre vistas. | Líneas 6063–6081 |
| **ADV-05** | **MEDIO** | Heredado de producción *(Confirmado)* | **Privilegios residuales `xtm`/`Dxtm` (`TRUNCATE` en `service_role` sobre las 21 tablas y 6 vistas) y `arwdxtm` en `v_latest_exchange_rates`**, reproducidos fielmente en `00001` a la espera de `00003`; además `00001` no normaliza `pg_default_acl` (a la espera de `00002`). Dejar staging solo con `00001` sin aplicar `00002`–`00003` mantendría estos riesgos activos. | Líneas 5983–6081 |
| **ADV-06** | **MEDIO** | Verificación local | **Ausencia de validación en motor PostgreSQL 17 real:** al no disponer de `psql` ni `docker` localmente, toda verificación realizada hasta ahora es estática (análisis léxico/estructural). La ejecución real de `00001` contra PostgreSQL 17 (incluyendo `CREATE TRIGGER ... ON auth.users` y `GRANT ... MAINTAIN` en vistas) solo quedará probada al ejecutarlo en staging limpio. | Todo el archivo |
| **ADV-07** | **BAJO** | Baseline `00001` (Discrepancia menor ACL) | **`GRANT USAGE ON SCHEMA public` omite `PUBLIC` respecto a `nspacl` de producción** (`=U/pg_database_owner`). En Supabase `PUBLIC` ya posee `USAGE` por defecto, pero si el ejecutor no es `pg_database_owner`, la línea 5980 puede emitir `WARNING: no privileges were granted for "public"`. | Línea 5980 |
| **ADV-08** | **BAJO** | Heredado de producción *(NUEVO)* | **Llamada no cualificada `jsonb_object_length(p_counted_summary)` dentro de `close_cash_register`**. Mitigado por `SET search_path TO 'pg_catalog', 'public'` y porque `anon`/`authenticated` no tienen `CREATE` en `public`, pero rompe la uniformidad de cualificación explícita `public.*` del resto de las 48 funciones. | §6B (`close_cash_register`) |
| **ADV-09** | **BAJO** | Heredado de producción *(NUEVO)* | **`handle_new_user` solo sincroniza `profiles` en `AFTER INSERT ON auth.users`** (no en `AFTER UPDATE` de email) y `register_customer_payment` hace `UPDATE public.customers ... WHERE id = p_customer_id` sin repetir `AND tenant_id = p_tenant_id` (mitigado por el `SELECT ... FOR UPDATE` previo con `tenant_id`). | §6A (`handle_new_user`), §6B (`register_customer_payment`) |
| **ADV-10** | **BAJO** | Heredado de producción *(Confirmado)* | **16 políticas RLS dirigidas a `TO public`** y política huérfana `profiles_update_own` sin `GRANT UPDATE` en tabla ni columnas (reproducidas fielmente en `00001` para ser limpiadas en `00004`). | Líneas 5815–5969 |

---

## 3. Auditoría detallada de funciones (49) y permisos

### 3.1 Funciones `SECURITY DEFINER` (48) y `SECURITY INVOKER` (1)

- **`search_path` y riesgo de shadowing:**
  - **48 / 48** funciones `SECURITY DEFINER` fijan `SET search_path TO 'pg_catalog', 'public'`. Al ir `pg_catalog` **antes** de `public`, ningún objeto en `public` puede suplantar funciones/operadores del sistema (`btrim`, `round`, `now`, `gen_random_uuid`, etc.).
  - **1 / 1** función `SECURITY INVOKER` (`jsonb_object_length`, `IMMUTABLE`) fija `SET search_path TO 'pg_catalog'`.
  - **Referencias a tablas no cualificadas en los 49 cuerpos:** **0** (`100 %` de los `FROM`/`JOIN`/`INTO`/`UPDATE`/`DELETE` usan prefijo `public.` o `auth.`).
  - **Llamadas a funciones de `public` sin prefijo:** únicamente **1** (`jsonb_object_length` dentro de `close_cash_register`, hallazgo **ADV-08**).

### 3.2 Funciones privadas / internas (12) — verificación de exposición

Confirmado en las líneas 6084–6169 de `00001`: las **12 funciones privadas** ejecutan `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated, service_role;` y **no tienen ningún `GRANT EXECUTE`**:
- Helpers internos (4): `_get_tenant_effective_entitlements`, `assert_tenant_feature_access`, `jsonb_object_length`, `next_delivery_note_number`.
- Función heredada (1): `create_tenant`.
- Funciones de trigger (7): `handle_new_user`, `assign_delivery_note_session`, `assign_open_cash_session`, `enforce_delivery_note_item_quantity_precision`, `enforce_inventory_movement_quantity_precision`, `prevent_incompatible_product_precision_change`, `set_delivery_note_item_snapshots`.

**Ninguna función privada queda accesible para `PUBLIC`, `anon`, `authenticated` ni `service_role`.**

### 3.3 Funciones ejecutables por `authenticated` (37) — aislamiento multi-tenant y validaciones

- **10 RPCs `platform_*` + `is_platform_admin()`:** todas validan `is_platform_admin()` (basado en `auth.uid()` contra `public.platform_admins`). `platform_replace_subscription` y `platform_set_subscription_status` actualizan por `id = v_previous.id` / `v_subscription.id` tras bloquear previamente con `WHERE tenant_id = p_tenant_id AND is_current = true FOR UPDATE` (aislamiento verificado).
- **14 RPCs de negocio con `assert_tenant_feature_access`:** validan sesión (`auth.uid()`), membresía activa, `tenants.is_active = true`, suscripción vigente y módulo del plan, además del rol específico (`has_tenant_role`).
- **3 RPCs correctivas / cierre de caja:**
  - `close_cash_register`: valida `auth.uid()`, rol `owner`/`admin`/`cajero`, `tenants.is_active = true`, propiedad `opened_by = v_actor_id` (para cajeros) y `status = 'open'`.
  - `register_delivery_note_refund`: valida `auth.uid()`, rol `owner`/`admin`, `delivery_notes` con `tenant_id = p_tenant_id`, `status = 'voided'` y tope reembolsable. **Hallazgo positivo verificado:** aunque la RPC no consulta `tenants.is_active` directamente, el trigger `BEFORE INSERT` `refunds_assign_cash_session` (`assign_open_cash_session()`) **sí ejecuta** `PERFORM 1 FROM public.tenants WHERE id = NEW.tenant_id AND is_active = true FOR UPDATE` y rechaza el `INSERT` si el tenant está inactivo o no hay caja abierta.
  - `void_delivery_note`: valida `auth.uid()`, rol `owner`/`admin` sobre `v_note.tenant_id` y `status <> 'voided'`, pero **no tiene ningún check (ni trigger) de `tenants.is_active = true`** (**ADV-02**).
- **4 RPCs de gestión de miembros/propiedad + `get_tenant_members` + `tenant_has_feature`:**
  - `transfer_tenant_ownership` y `get_tenant_members`: validan `tenants.is_active = true`, roles estrictos y `tenant_id`.
  - **`add_tenant_member`, `set_tenant_member_active` y `update_tenant_member_role` (NUEVO hallazgo ADV-01):** bloquean `public.tenants WHERE id = p_tenant_id FOR UPDATE`, validan roles (`owner`/`admin`, jerarquía y protección del `owner`), pero **omiten `AND is_active = true`** en la consulta de `public.tenants`. En `add_tenant_member` y `set_tenant_member_active(true)` se comprueba `_get_tenant_effective_entitlements`, pero esa función consulta `tenant_subscriptions`, **no `tenants.is_active`**; y `update_tenant_member_role` ni `set_tenant_member_active(false)` consultan entitlements. Por tanto, un `owner`/`admin` de un tenant desactivado (`tenants.is_active = false`) con suscripción aún `active` puede crear/activar/desactivar miembros y cambiar roles vía RPC directa.
  - `tenant_has_feature`: valida `has_tenant_role`, pero tampoco verifica `tenants.is_active = true`.
- **1 RPC huérfana expuesta (`register_customer_payment` — ADV-02):** sin `tenants.is_active`, sin `customers.is_active`, sin entitlements y sin uso en la app; se revocará en `00005`.
- **3 helpers RLS (`is_tenant_member`, `has_tenant_role`, `is_platform_admin`):** `STABLE SECURITY DEFINER`, devuelven `false` si `auth.uid()` es `NULL`.

### 3.4 Auditoría de permisos (`GRANT` / `REVOKE`) contra ACLs originales

| Objeto | ACL auditada en producción | Reproducción en `00001` | ¿Coincide? |
|---|---|---|:---:|
| Esquema `public` | `pg_database_owner=UC`, `PUBLIC=U`, `postgres=U`, `anon=U`, `authenticated=U`, `service_role=U` | `GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;` *(omite `PUBLIC`, ya presente por defecto en Supabase)* | ⚠️ Menor (**ADV-07**) |
| 16 tablas core | `anon=xtm`, `authenticated=rxtm`, `service_role=Dxtm`, `PUBLIC=NONE` | `REVOKE ALL` + `GRANT` exacto de `xtm` / `rxtm` / `Dxtm` | ✅ Exacto |
| 4 tablas SaaS (`plans`, `plan_billing_options`, `tenant_subscriptions`, `platform_audit_logs`) | `anon=NONE`, `authenticated=r`, `service_role=Dxtm`, `PUBLIC=NONE` | `REVOKE ALL` + `GRANT SELECT` a `authenticated` + `Dxtm` a `service_role` | ✅ Exacto |
| `platform_admins` | `anon=NONE`, `authenticated=NONE`, `service_role=Dxtm`, `PUBLIC=NONE` | `REVOKE ALL` + `Dxtm` a `service_role` | ✅ Exacto |
| 5 vistas estándar | `anon=NONE`, `authenticated=r`, `service_role=Dxtm`, `PUBLIC=NONE` | `REVOKE ALL` + `GRANT SELECT` a `authenticated` + `Dxtm` a `service_role` | ✅ Exacto *(riesgo PG 17 en **ADV-04**)* |
| `v_latest_exchange_rates` | `anon=xtm`, `authenticated=arwdxtm`, `service_role=Dxtm`, `PUBLIC=NONE` | `REVOKE ALL` + `xtm` / `arwdxtm` / `Dxtm` | ✅ Exacto *(riesgo PG 17 en **ADV-04**)* |
| 49 funciones | `37` con `authenticated=X`, `12` con `NONE`; `PUBLIC`/`anon`/`service_role` = `NONE` en las `49` | `49 REVOKE ALL` + `37 GRANT EXECUTE TO authenticated` (0 cláusulas `DEFAULT` en firmas) | ✅ Exacto |
| `pg_default_acl` | No alterado en `00001` (queda el default del proyecto staging hasta ejecutar `00002`) | Sin `ALTER DEFAULT PRIVILEGES` | ✅ Según plan *(aplicar `00002` inmediatamente)* |

---

## 4. Auditoría del trigger de autenticación (`auth.users.on_auth_user_created`)

- **Trigger:** `CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();` (línea 5632).
- **Función ejecutada:** `public.handle_new_user()` (definida previamente en §6A), `SECURITY DEFINER`, `SET search_path TO 'pg_catalog', 'public'`, `EXECUTE` revocado de roles cliente (`PUBLIC`, `anon`, `authenticated`, `service_role`), propiedad del rol ejecutor (`postgres`).
- **Comportamiento:** inserta `(new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.email)` en `public.profiles` con `ON CONFLICT (id) DO NOTHING`.
- **Dependencias:** requiere `public.profiles` (§2) y `public.handle_new_user()` (§6A). No toca `tenants` ni `tenant_memberships`.
- **Acoplamiento crítico con `platform_create_tenant`:** `platform_create_tenant` exige simultáneamente `auth.users.email_confirmed_at IS NOT NULL` **y** `EXISTS (SELECT 1 FROM public.profiles WHERE id = v_owner_id)`. Si este trigger no existiera o fallara al aplicarse `00001`, el onboarding de propietarios quedaría roto.
- **Compatibilidad en Supabase gestionado:** el rol `postgres` en Supabase posee permisos para adjuntar triggers `AFTER INSERT` sobre `auth.users`. No obstante, es el punto más sensible de `00001` frente a entornos gestionados y debe verificarse explícitamente en `pg_trigger` tras la ejecución.

---

## 5. Problemas de compatibilidad PostgreSQL 17 / Supabase

1. **`CREATE EXTENSION IF NOT EXISTS "plpgsql"` y `"supabase_vault"` (ADV-03):** en proyectos hosted Supabase PG 17 ya existen (`IF NOT EXISTS` emite `NOTICE` y continúa), pero si `vault` no existiera en un entorno limpio o local alternativo, la línea 40 fallaría.
2. **`GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.<vista>` (ADV-04):** aunque PostgreSQL 17 almacena esos bits en `pg_class.relacl` de vistas, `MAINTAIN` es exclusivo de PG 17 y otorgar `TRUNCATE`/`MAINTAIN` sobre vistas regulares es innecesario y frágil (además se revocará en `00003`).
3. **`GRANT USAGE ON SCHEMA public` (ADV-07):** posible `WARNING` no fatal si el ejecutor no es propietario de `public`; redundante en Supabase estándar.
4. **Orden de creación y dependencias:** verificado sin ciclos ni referencias adelantadas (`Extensions → Tables [4 niveles FK] → FKs [46] → Explicit Indexes [44] → Helper Functions [8] → Trigger & RPC Functions [41] → Triggers [8] → Views [6] → RLS & Policies [21 + 22] → Grants`).
5. **Sintaxis PG 17:** `WITH (security_invoker = true)` (PG 15+), `MAINTAIN` (PG 17+), `gen_random_uuid()` nativo en `pg_catalog` (PG 13+), `jsonb ?&` y `FILTER (WHERE ...)` — todo compatible con staging `PostgreSQL 17.12`.

---

## 6. Diferencias respecto a producción

| Elemento | Producción (`fbcbdbsmvufgucptdmna`) | Baseline `00001` | Impacto |
|---|---|---|---|
| Estructura (21 tablas, 223 cols, 155 constraints, 73 índices, 49 funciones, 8 triggers, 6 vistas, 22 políticas) | Estado auditado | Reproducción 1:1 literal | Ninguno |
| Saltos de línea en 47 funciones | `\r\n` (CRLF) | Normalizado a `\n` (LF) + `;` final | Mejora de portabilidad; 0 cambio lógico |
| Cualificación `public.` en FKs, triggers, vistas y políticas | Omitida por `pg_get_*def` al estar en `search_path` | Cualificada explícitamente con `public.` | Mejora de seguridad ante `search_path`; 0 cambio lógico |
| ACL de esquema `public` | Incluye `PUBLIC=U` | `GRANT USAGE` explícito a `postgres, anon, authenticated, service_role` (sin `PUBLIC`) | Ninguno en Supabase (ya otorga `PUBLIC=U` por defecto) |
| `pg_default_acl` | Modificado para `postgres` (`anon=Dxtm`, `authenticated=arwdDxtm`) | No replicado en `00001` (se normaliza en `00002`) | Positivo: evita replicar un defecto inseguro |

---

## 7. Correcciones recomendadas (sin ejecutar)

### Antes de aplicar `00001` en staging (opcional pero muy recomendable)
1. **ADV-03 (`supabase_vault` / `plpgsql`):** considerar comentar o eliminar `CREATE EXTENSION IF NOT EXISTS "plpgsql"` y `"supabase_vault"` del baseline (dejando `pgcrypto`, `uuid-ossp` y `pg_stat_statements` en `extensions`, y documentando `plpgsql`/`supabase_vault` como prerrequisitos gestionados de Supabase) para eliminar el riesgo de fallo si `vault` no estuviera preinicializado.
2. **ADV-04 (`GRANT TRUNCATE/MAINTAIN` sobre vistas):** al aplicar `00001` en staging, confirmar si PostgreSQL 17 acepta sin error las 8 sentencias `GRANT ... TRUNCATE/MAINTAIN ON TABLE public.<vista>`. Si devolviera error de tipo de objeto en vistas, limitar §10.3 del baseline a `SELECT` (y en `v_latest_exchange_rates`, `SELECT, INSERT, UPDATE, DELETE`) sin `TRUNCATE`/`MAINTAIN` sobre vistas.
3. **ADV-07 (`GRANT USAGE ON SCHEMA public`):** eliminar la línea 5980 o incluir `PUBLIC` solo si fuera necesario (en Supabase ya existe por defecto).

### En las migraciones posteriores ya planificadas (`00002`–`00006`)
4. **ADV-01 (ampliar alcance de `00006` o añadir migración dedicada):** agregar verificación explícita `AND is_active = true` en el bloqueo de `public.tenants` dentro de `add_tenant_member`, `set_tenant_member_active` y `update_tenant_member_role` (y evaluar añadirlo en `tenant_has_feature`), igualándolas a `transfer_tenant_ownership` y `get_tenant_members`.
5. **ADV-02 y ADV-05 (mantener compuerta estricta):** aplicar `00002`, `00003`, `00004`, `00005` y `00006` inmediatamente después de verificar la paridad de `00001`, antes de cargar seeds o exponer staging.
6. **ADV-08 (mejora menor en `00006` o posterior):** cualificar `public.jsonb_object_length(p_counted_summary)` en `close_cash_register` si esa función llega a editarse en el futuro.

---

## 8. Veredicto

### **APROBADO CON OBSERVACIONES**

- **No existen bloqueos críticos** de estructura, dependencias, integridad de datos ni exposición accidental de funciones privadas: el baseline reproduce con **0 discrepancias estructurales** los 179 objetos principales de producción.
- **Condiciones para su aplicación segura en staging (`cnezjenbqwmljvnndjhx`):**
  1. Revisar las 2 observaciones de compatibilidad en `00001` (**ADV-03** sobre `supabase_vault`/`plpgsql` y **ADV-04** sobre `GRANT TRUNCATE/MAINTAIN` en vistas) antes o durante la primera ejecución real contra PostgreSQL 17.
  2. Verificar explícitamente la creación de `auth.users.on_auth_user_created` tras aplicar `00001`.
  3. Mantener staging aislado de tráfico y credenciales reales hasta completar las migraciones de seguridad `00002`–`00006` (incorporando el hallazgo nuevo **ADV-01** en las 3 RPCs de membresía).
