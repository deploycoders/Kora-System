# Kora POS — Fase 3.22: Remediación de Hallazgos Post-Migración (`POST-01`, `POST-02` y `POST-03`)

**Fecha:** 2026-12-01  
**Referencia origen:** `docs/audits/post-migration-validation-00011-00015.md`  
**Alcance:** Exclusivamente código local del repositorio (`packages/db` y `apps/web`). Sin SQL remoto, sin nuevas migraciones, sin modificaciones en staging/producción ni operaciones Git.

---

## 1. Resumen ejecutivo

| ID | Severidad original | Estado | Resolución aplicada |
| :--- | :---: | :---: | :--- |
| **POST-01** | Menor | **RESUELTO** | Semántica revisada y filtro corregido en `getPlatformAuditLogs` + columna Negocio en `/platform/audit`, preservando separación estricta entre eventos globales y eventos de negocio. |
| **POST-02** | Menor | **RESUELTO** | Orden de autenticación corregido en `GET /api/reports/commercial`: valida sesión (`401 UNAUTHENTICATED`) antes de verificar la cookie `kora_tenant_id` (`400 TENANT_REQUIRED`). |
| **POST-03** | Menor | **RESUELTO** | Validación estricta de formato UUID para `?category=` en `/inventario` antes de consultar PostgREST, con estado de alerta y enlace de restablecimiento coherente con `/platform/audit`. |

---

## 2. Detalle técnico por hallazgo

### 2.1 `POST-01` — Semántica de `platform_audit_logs` y filtrado en `getPlatformAuditLogs`

#### Revisión de semántica
Se revisó el modelo de auditoría de plataforma en `supabase/migrations/00001_baseline_production_schema.sql` y `supabase/migrations/00013_add_platform_set_tenant_active.sql`:

- **Eventos estrictamente globales** (`plan.*`, `billing_option.*`, `platform_admin.*`): no pertenecen a ningún negocio, por lo que mantienen `tenant_id = NULL` y `entity_type <> 'tenant'`.
- **Eventos de negocio históricos (`00001`)** (`tenant.created`, `subscription.assigned`, `subscription.replaced`, `subscription.status_changed`): registran `tenant_id = v_tenant_id`.
- **Eventos de estado de negocio (`00013`, `platform_set_tenant_active`)** (`tenant.activated`, `tenant.deactivated`): registran `entity_type = 'tenant'`, `entity_id = p_tenant_id` y `tenant_id = NULL`.

Dado que la migración `00013` ya está aplicada en staging y esta fase prohíbe alterar el esquema o crear migraciones SQL, existía un problema real de filtrado en la capa de consulta: al filtrar por `tenantId` en `/platform/audit` o `/api/platform/audit-logs`, `.eq('tenant_id', options.tenantId)` ocultaba los eventos `tenant.activated` y `tenant.deactivated` del negocio consultado.

#### Corrección aplicada (código local)
1. **`packages/db/src/queries/platform.ts` (`getPlatformAuditLogs`):**
   - Cuando `options.tenantId` (recortado) cumple la expresión estricta de UUID (`SAFE_UUID_RE`), el filtro utiliza:
     ```ts
     query = query.or(
       `tenant_id.eq.${trimmedTenantId},and(entity_type.eq.tenant,entity_id.eq.${trimmedTenantId})`
     );
     ```
   - Esto incluye tanto los eventos con `tenant_id = X` (`tenant.created`, `subscription.*`) como los eventos `entity_type = 'tenant'` con `entity_id = X` (`tenant.activated`, `tenant.deactivated`), manteniendo excluidos todos los eventos globales (`plan.*`, `billing_option.*`, `platform_admin.*`) y los eventos de otros negocios.
   - Si `options.tenantId` no coincide con un UUID válido, no se interpola en `.or(...)` (previniendo inyección de operadores PostgREST) y recurre a `.eq('tenant_id', trimmedTenantId)`.
   - Sin `tenantId`, la consulta sigue retornando todos los eventos (globales y de negocios) sin filtro adicional.
2. **`apps/web/src/app/platform/audit/page.tsx`:**
   - La columna **Negocio** muestra `log.tenant_id ?? (log.entity_type === 'tenant' && log.entity_id ? log.entity_id : 'Global')`, reflejando el negocio afectado en eventos `tenant.activated`/`tenant.deactivated` y conservando `Global` para eventos realmente globales.

> **Nota para mantenimiento futuro (opcional, fuera de esta fase):** si en una futura migración de mantenimiento se desea homogeneizar la columna `tenant_id` en `platform_set_tenant_active` (`tenant_id = p_tenant_id`), el filtro `.or(...)` en `getPlatformAuditLogs` seguirá siendo 100 % retrocompatible con registros históricos donde `tenant_id IS NULL`.

---

### 2.2 `POST-02` — Orden de autenticación en `GET /api/reports/commercial`

#### Problema
En `apps/web/src/app/api/reports/commercial/route.ts`, el handler leía la cookie `kora_tenant_id` y devolvía `400 TENANT_REQUIRED` antes de validar la sesión del usuario. Una petición anónima sin cookies recibía `400` en lugar de `401 UNAUTHENTICATED`.

#### Corrección aplicada
- En `apps/web/src/app/api/reports/commercial/route.ts`, se movió `await requireAuthenticatedUser(supabase)` al inicio del handler `GET` (antes de leer `TENANT_COOKIE_NAME`), respondiendo `401 UNAUTHENTICATED` para solicitudes no autenticadas mediante `toBackendError(error)`.
- Se preservaron íntegramente los controles existentes posteriores:
  1. Validación de `kora_tenant_id` (`400 TENANT_REQUIRED` para usuarios autenticados sin negocio seleccionado).
  2. Autorización RBAC `requireTenantRole(supabase, ['owner', 'admin', 'cajero'], tenantId, { allowInactiveSubscription: true })`.
  3. Validación estricta de `from`, `to` y `limit`, y ejecución de `getCommercialReport`.

---

### 2.3 `POST-03` — Validación de UUID del parámetro `category` en `/inventario`

#### Problema
En `apps/web/src/app/(dashboard)/inventario/page.tsx`, cualquier valor distinto de `''` o `'uncategorized'` en `?category=` se pasaba directamente a `getProducts(..., { categoryId })` (`.eq('category_id', categoryId)`), lo que frente a un valor no-UUID provocaba un error de PostgreSQL (`22P02 invalid input syntax for type uuid`) en PostgREST.

#### Corrección aplicada
1. **`apps/web/src/lib/inventory/category-filter.ts` (nuevo módulo puro):**
   - Introduce `parseInventoryCategoryFilter(raw?: string | null)` basado en `z.string().uuid()`, con estados discriminados:
     - `all` (`''` o ausente) → `categoryId: undefined`, `isValid: true`
     - `uncategorized` (`'uncategorized'`) → `categoryId: null`, `isValid: true`
     - `category` (UUID válido) → `categoryId: trimmed`, `isValid: true`
     - `invalid` (cualquier otro valor) → `categoryId: undefined`, `isValid: false`
2. **`apps/web/src/app/(dashboard)/inventario/page.tsx`:**
   - Valida `params.category` con `parseInventoryCategoryFilter` antes de consultar `getProducts`.
   - Cuando `!parsedCategory.isValid`, evita ejecutar la consulta filtrada a PostgREST (devuelve lista vacía sin error SQL) y renderiza una alerta `role="alert"` clara con enlace directo para restablecer los filtros (`/inventario`), replicando el patrón de manejo seguro ya usado en `/platform/audit`.

---

## 3. Archivos creados y modificados

### Código de aplicación y librería DB
- `packages/db/src/queries/platform.ts` — Filtro `POST-01` seguro en `getPlatformAuditLogs`.
- `apps/web/src/app/platform/audit/page.tsx` — Visualización coherente de Negocio vs. Global en `POST-01`.
- `apps/web/src/app/api/reports/commercial/route.ts` — Autenticación previa a validación de tenant (`POST-02`).
- `apps/web/src/lib/inventory/category-filter.ts` — Nuevo validador UUID de filtro de categoría (`POST-03`).
- `apps/web/src/app/(dashboard)/inventario/page.tsx` — Uso del validador UUID y manejo seguro de parámetros inválidos (`POST-03`).

### Pruebas automatizadas
- `packages/db/test/services.test.mjs` — Nueva prueba unitaria para `POST-01` (UUID válido con `.or(...)`, consulta sin `tenantId`, y entrada no-UUID segura sin interpolación en `.or(...)`).
- `apps/web/test/backend-closure-gaps.test.mjs` — Nuevas pruebas unitarias para `POST-02` (anónimo sin cookies → `401`; autenticado sin cookie de tenant → `400`) y `POST-03` (`parseInventoryCategoryFilter` con vacío, `uncategorized`, UUID válido, texto inválido y cadena con caracteres de inyección).

### Documentación
- `docs/audits/post-migration-findings-remediation.md` — Este informe.

---

## 4. Resultados de pruebas y validaciones

Todas las validaciones se ejecutaron en local tras finalizar los cambios:

| Comando | Resultado | Detalle exacto |
| :--- | :---: | :--- |
| `pnpm --filter @kora/domain test` | **PASS** | `7 / 7` tests aprobados, `0` fallos |
| `pnpm --filter @kora/db test` | **PASS** | `22 / 22` tests aprobados, `0` fallos |
| `pnpm --filter web test` | **PASS** | `59 / 59` tests aprobados, `0` fallos |
| `pnpm -r run check-types` | **PASS** | Exit code `0` (`@kora/domain`, `@kora/db`, `web`) |
| `pnpm --filter web build` | **PASS** | Exit code `0` (Next.js 15.5.29, `34 / 34` rutas compiladas) |

---

## 5. Verificación de restricciones

- Se trabajó únicamente en código local del repositorio.
- No se ejecutó SQL remoto ni se modificaron o crearon migraciones en `supabase/migrations/`.
- No se realizaron cambios en staging ni en producción.
- No se modificaron variables de entorno (`.env*`) ni configuración de proyectos.
- No se ejecutaron operaciones Git.
