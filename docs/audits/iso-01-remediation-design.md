# Kora POS — Fase 3.14: Análisis y Diseño de Remediación de ISO-01

**Fecha:** `2026-12-01`  
**Proyecto inspeccionado (exclusivamente solo lectura):** `kora-pos-staging` (`cnezjenbqwmljvnndjhx` · `https://cnezjenbqwmljvnndjhx.supabase.co` · `PostgreSQL 17.12`)  
**Estado:** **DISEÑO PARA REVISIÓN — NO IMPLEMENTADO** (sin cambios en código, migraciones, permisos, RLS ni base de datos).

---

## 1. Diagnóstico técnico

### 1.1 Naturaleza del hallazgo (`ISO-01` — `MEDIUM`, acompañado de `ISO-02` — `LOW`)

En el flujo actual de anulación de notas de entrega:

1. `voidDeliveryNoteAction` (`apps/web/src/app/actions/sales.ts:176-203`) resuelve y valida correctamente el contexto del negocio seleccionado en la cookie `kora_tenant_id` (`resolved.tenantId`) mediante `resolveSalesContext(['owner', 'admin'], { allowInactiveSubscription: true })`.
2. Sin embargo, al invocar el wrapper `voidDeliveryNote(resolved.supabase, deliveryNoteId, voidReason)` (`packages/db/src/queries/sales.ts:214-225`), **descarta `resolved.tenantId`** porque el RPC PostgreSQL `public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text)` **no recibe `p_tenant_id`**.
3. Dentro de PostgreSQL, `public.void_delivery_note` obtiene la nota únicamente por `WHERE id = p_delivery_note_id FOR UPDATE`, deriva `v_note.tenant_id` de la fila encontrada y luego evalúa `public.has_tenant_role(v_note.tenant_id, ARRAY['owner', 'admin'])`.

### 1.2 Efecto funcional y de seguridad

- **Escenario afectado (`ISO-01` — Confusión de contexto multi-tenant):** si un usuario autenticado posee rol `owner` o `admin` simultáneamente en **Tenant A** y **Tenant B**, y su sesión operativa está fijada en **Tenant A** (`kora_tenant_id = Tenant A`), una petición manipulada o desincronizada hacia `voidDeliveryNoteAction` con el `delivery_note_id` de **Tenant B** pasará la validación de contexto sobre Tenant A y anulará la nota de **Tenant B** en PostgreSQL.
- **Escenario NO vulnerable:** un usuario que sea `owner`/`admin` solo en Tenant A **no** puede anular notas de Tenant B porque `has_tenant_role(v_note.tenant_id, ARRAY['owner', 'admin'])` lo rechaza.
- **Hallazgo colateral corregible en el mismo cambio (`ISO-02` — Oráculo de existencia + lock prematuro):** actualmente `void_delivery_note` bloquea `delivery_notes WHERE id = p_delivery_note_id FOR UPDATE` **antes** de verificar `has_tenant_role(...)`. Esto permite distinguir `'Nota de entrega no encontrada'` frente a `'Solo owner o admin pueden anular notas de entrega'` para UUIDs de otros tenants y adquiere brevemente un bloqueo de fila antes del rollback.

### 1.3 Verificación de otros RPC del sistema (Punto 5 de la investigación)

Se consultó `pg_proc` en `kora-pos-staging` buscando todas las funciones ejecutables por `authenticated` cuya firma **no** incluye `p_tenant_id`:

| Función ejecutable por `authenticated` sin `p_tenant_id` | Tipo | ¿Requiere `p_tenant_id`? |
|---|---|---|
| `is_platform_admin()` | Global de plataforma | No |
| `platform_create_plan(...)` | Global de plataforma | No |
| `platform_update_plan(...)` | Global de plataforma | No |
| `platform_set_plan_active(...)` | Global de plataforma | No |
| `platform_create_billing_option(...)` | Global de plataforma | No |
| `platform_update_billing_option(...)` | Global de plataforma | No |
| `platform_set_billing_option_active(...)` | Global de plataforma | No |
| `platform_create_tenant(...)` | Global de plataforma | No |
| **`void_delivery_note(p_delivery_note_id uuid, p_void_reason text)`** | **Operativa de tenant** | **SÍ (única anomalía en todo el esquema)** |

**Conclusión:** De los **25 RPC operativos de tenant** ejecutables por `authenticated`, **`public.void_delivery_note` es el único que omite `p_tenant_id`**. Todas las demás funciones operativas (incluidas `create_delivery_note`, `register_delivery_note_refund`, `close_cash_register`, `update_product`, `update_customer`, `update_supplier`, `update_tenant_member_role`, `set_tenant_member_active`, `transfer_tenant_ownership` y `update_tenant_settings`) ya exigen `p_tenant_id` como primer parámetro y filtran `WHERE id = ... AND tenant_id = p_tenant_id`.

---

## 2. Definición actual de `public.void_delivery_note` en staging

Extraída directamente de `kora-pos-staging` (`cnezjenbqwmljvnndjhx`):

- **Firma actual:** `public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text) RETURNS void`
- **Atributos:** `LANGUAGE plpgsql`, `SECURITY DEFINER`, `SET search_path TO 'pg_catalog', 'public'`
- **ACL (`proacl`):** `{postgres=X/postgres,authenticated=X/postgres}` (`PUBLIC`, `anon` y `service_role` sin `EXECUTE`)
- **Dependencias en catálogo (`pg_depend`):** `[]` (ninguna vista, trigger, política ni función SQL depende de esta firma)
- **Efectos secundarios:**
  1. Restaura `public.products.stock_qty` por cada ítem de `delivery_note_items` (ordenado por `product_id`).
  2. Inserta movimientos `'sale_void_in'` en `public.inventory_movements` (`reference_type = 'delivery_note_void'`).
  3. Marca `is_voided = true` en `public.payments` de esa nota y tenant.
  4. Actualiza `public.delivery_notes` (`status = 'voided'`, `void_reason`, `voided_by`, `voided_at`).
  5. Inserta evento `'sale.voided'` en `public.audit_logs`.
  6. **No** modifica saldos de crédito del cliente ni invoca `assert_tenant_feature_access` (preserva la anulación correctiva cuando la suscripción esté vencida o suspendida, exigiendo `tenants.is_active = true`).

```sql
CREATE OR REPLACE FUNCTION public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_note record;
  v_item record;
  v_product record;
BEGIN
  -- Autenticación
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para anular una venta';
  END IF;

  -- Validar motivo
  IF p_void_reason IS NULL OR length(trim(p_void_reason)) < 3 THEN
    RAISE EXCEPTION 'Debes indicar un motivo de anulación válido';
  END IF;

  -- Bloquear nota primero para evitar anulaciones concurrentes y preservar el
  -- orden de bloqueos delivery_notes -> products -> tenants.
  SELECT *
  INTO v_note
  FROM public.delivery_notes
  WHERE id = p_delivery_note_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nota de entrega no encontrada';
  END IF;

  -- Validar permisos antes de exponer el estado del negocio.
  IF NOT public.has_tenant_role(
    v_note.tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'Solo owner o admin pueden anular notas de entrega';
  END IF;

  -- Comprobación temprana sin bloqueo de fila (lectura MVCC) para fallo rápido.
  IF NOT EXISTS (
    SELECT 1
    FROM public.tenants t
    WHERE t.id = v_note.tenant_id
      AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  IF v_note.status = 'voided' THEN
    RAISE EXCEPTION 'Esta nota de entrega ya se encuentra anulada';
  END IF;

  -- Devolver stock de cada artículo en orden determinista por product_id.
  FOR v_item IN
    SELECT *
    FROM public.delivery_note_items
    WHERE delivery_note_id = v_note.id
      AND tenant_id = v_note.tenant_id
    ORDER BY product_id
  LOOP
    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = v_note.tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'No se encontró el producto % para devolver el inventario',
        v_item.product_id;
    END IF;

    UPDATE public.products
    SET
      stock_qty = stock_qty + v_item.qty,
      updated_at = now()
    WHERE id = v_product.id
      AND tenant_id = v_note.tenant_id;

    INSERT INTO public.inventory_movements (
      tenant_id, product_id, movement_type, qty_delta,
      stock_before, stock_after, unit_cost_usd,
      reference_type, reference_id, notes, created_by
    )
    VALUES (
      v_note.tenant_id, v_product.id, 'sale_void_in', v_item.qty,
      v_product.stock_qty, v_product.stock_qty + v_item.qty, v_product.cost_usd,
      'delivery_note_void', v_note.id, 'Anulación nota #' || v_note.correlative_number, v_actor_id
    );
  END LOOP;

  -- Serialización final contra desactivación concurrente del negocio.
  PERFORM 1
  FROM public.tenants
  WHERE id = v_note.tenant_id
    AND is_active = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  -- Anular únicamente los pagos de esta nota y tenant
  UPDATE public.payments
  SET is_voided = true
  WHERE delivery_note_id = v_note.id
    AND tenant_id = v_note.tenant_id
    AND is_voided = false;

  -- Actualizar estado de la nota
  UPDATE public.delivery_notes
  SET
    status = 'voided',
    void_reason = trim(p_void_reason),
    voided_by = v_actor_id,
    voided_at = now()
  WHERE id = v_note.id
    AND tenant_id = v_note.tenant_id;

  -- Registrar auditoría
  INSERT INTO public.audit_logs (
    tenant_id, actor_id, action, entity_type, entity_id, metadata
  )
  VALUES (
    v_note.tenant_id, v_actor_id, 'sale.voided', 'delivery_note', v_note.id,
    jsonb_build_object(
      'correlative_number', v_note.correlative_number,
      'total_usd', v_note.total_usd,
      'paid_usd', v_note.paid_usd,
      'change_usd', v_note.change_usd,
      'change_amount_original', v_note.change_amount_original,
      'change_currency', v_note.change_currency,
      'void_reason', trim(p_void_reason)
    )
  );
END;
$function$;
```

---

## 3. Lista completa de consumidores en el repositorio

Búsqueda exhaustiva en `apps/`, `packages/` y `supabase/` (excluyendo `node_modules`, `.next`, `.turbo`):

| Archivo | Línea(s) | Tipo de referencia | ¿Requiere actualización? |
|---|---|---|---|
| `supabase/migrations/00001_baseline_production_schema.sql` | 5477, 6168–6169 | Baseline histórica (inmutable) | **No** (no modificar migraciones aplicadas) |
| `supabase/migrations/00003_cleanup_residual_grants_and_rates_view.sql` | 181 | Migración aplicada (inmutable) | **No** |
| `supabase/migrations/00006_harden_void_refund_and_cash_close_rpcs.sql` | 11, 48–226 | Migración aplicada (inmutable) | **No** |
| `supabase/database.types.generated.ts` | 1766–1769 | Tipos generados de `Functions.void_delivery_note.Args` | **Sí** (regenerar / actualizar tras `00010`) |
| `packages/db/src/queries/sales.ts` | 214–225 | Wrapper `voidDeliveryNote(client, deliveryNoteId, voidReason)` | **Sí** (añadir parámetro `tenantId`) |
| `packages/db/test/services.test.mjs` | 11, 156, 163 | Test unitario de contrato de `voidDeliveryNote` | **Sí** (actualizar llamada y aserción de `p_tenant_id`) |
| `apps/web/src/app/actions/sales.ts` | 13, 176–203 | `voidDeliveryNoteAction` (invoca `voidDeliveryNote` en línea 194) | **Sí** (pasar `resolved.tenantId`) |
| `apps/web/src/app/(dashboard)/ventas/_components/VoidNoteForm.tsx` | 4–30 | Formulario UI (envía solo `delivery_note_id` y `void_reason`) | **No** (`tenantId` viene siempre del contexto servidor) |
| `apps/web/src/app/(dashboard)/ventas/page.tsx` | 15, 40–41, 120 | Renderiza `<VoidNoteForm deliveryNoteId={note.id} />` | **No** |
| `apps/web/src/lib/tenant/context.ts` | 60 | Comentario documental | **No** |
| `apps/web/test/tenant-isolation-rbac.test.mjs` | 137, 191 | Pruebas unitarias de `voidDeliveryNoteAction` | **Sí** (añadir casos específicos de `ISO-01`) |

**Consumidores externos o SQL (`pg_depend`):** `0`.

---

## 4. Solución recomendada

### Decisión arquitectónica: Migración `00010` + actualización coordinada de `packages/db` y `apps/web`

Se descarta una solución exclusivamente en TypeScript (pre-consulta `getDeliveryNoteById` en `voidDeliveryNoteAction`) porque dejaría vulnerable el endpoint directo `/rest/v1/rpc/void_delivery_note`, mantendría el oráculo de existencia `ISO-02` y rompería la uniformidad con los otros 24 RPCs operativos.

La solución integral recomendada comprende 4 piezas atómicas y coordinadas:

1. **Nueva migración `supabase/migrations/00010_add_tenant_scope_to_void_delivery_note.sql`:**
   - **Eliminar explícitamente la sobrecarga anterior de 2 argumentos** (`DROP FUNCTION IF EXISTS public.void_delivery_note(uuid, text);`) dentro de la misma transacción. En PostgreSQL, `CREATE OR REPLACE` con 3 argumentos crearía una sobrecarga y dejaría activa la firma insegura de 2 argumentos en PostgREST.
   - Crear `public.void_delivery_note(p_tenant_id uuid, p_delivery_note_id uuid, p_void_reason text)` con `p_tenant_id` como primer parámetro (idéntico a `register_delivery_note_refund` y `create_delivery_note`).
   - Validar `auth.uid()`, parámetros no nulos (`p_tenant_id`, `p_delivery_note_id`, `p_void_reason`), **`has_tenant_role(p_tenant_id, ARRAY['owner', 'admin'])`** y la comprobación temprana MVCC `tenants.is_active = true` **antes** de adquirir el bloqueo `FOR UPDATE` sobre `public.delivery_notes`.
   - Bloquear la nota usando **ambas columnas** (`WHERE id = p_delivery_note_id AND tenant_id = p_tenant_id FOR UPDATE`), aprovechando el índice/constraint único ya existente `delivery_notes_tenant_id_id_key` (`UNIQUE (tenant_id, id)`).
   - Preservar íntegramente el orden de bloqueos de `00006` (`delivery_notes → products (ORDER BY product_id) → tenants FOR SHARE`), sin llamar a `assert_tenant_feature_access`.
   - Aplicar `REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role` y `GRANT EXECUTE ... TO authenticated`.
2. **Actualizar `packages/db/src/queries/sales.ts`** y regenerar/actualizar `supabase/database.types.generated.ts`.
3. **Actualizar `apps/web/src/app/actions/sales.ts`** para pasar `resolved.tenantId` a `voidDeliveryNote(resolved.supabase, resolved.tenantId, deliveryNoteId, voidReason)`.
4. **Actualizar y ampliar tests** en `packages/db/test/services.test.mjs` y `apps/web/test/tenant-isolation-rbac.test.mjs`, más pruebas reales con dos tenants en staging.

---

## 5. Firma SQL y contenido propuesto para `00010` (solo diseño — NO ejecutado)

```sql
-- ============================================================================
-- Migration 00010: Add explicit tenant scope (p_tenant_id) to void_delivery_note
-- Remediates ISO-01 (cross-tenant context confusion for multi-tenant admins)
-- and ISO-02 (pre-authorization row lock / UUID existence oracle).
-- ============================================================================

DROP FUNCTION IF EXISTS public.void_delivery_note(uuid, text);

CREATE OR REPLACE FUNCTION public.void_delivery_note(
  p_tenant_id uuid,
  p_delivery_note_id uuid,
  p_void_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_note record;
  v_item record;
  v_product record;
BEGIN
  -- 1. Autenticación
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para anular una venta';
  END IF;

  -- 2. Validar parámetros obligatorios antes de consultar tablas
  IF p_tenant_id IS NULL OR p_delivery_note_id IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el negocio y la nota de entrega';
  END IF;

  IF p_void_reason IS NULL OR length(trim(p_void_reason)) < 3 THEN
    RAISE EXCEPTION 'Debes indicar un motivo de anulación válido';
  END IF;

  -- 3. Validar permisos sobre p_tenant_id ANTES de bloquear delivery_notes
  --    (elimina ISO-01 e ISO-02: ningún usuario no autorizado adquiere locks ni
  --    obtiene oráculo de existencia de UUIDs ajenos).
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'Solo owner o admin pueden anular notas de entrega';
  END IF;

  -- 4. Comprobación temprana MVCC sin lock sobre tenants (conserva el grafo
  --    de bloqueos de 00006: delivery_notes -> products -> tenants FOR SHARE).
  IF NOT EXISTS (
    SELECT 1
    FROM public.tenants t
    WHERE t.id = p_tenant_id
      AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  -- 5. Bloquear la nota exigiendo coincidencia exacta (tenant_id, id).
  SELECT *
  INTO v_note
  FROM public.delivery_notes
  WHERE id = p_delivery_note_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nota de entrega no encontrada en este negocio';
  END IF;

  IF v_note.status = 'voided' THEN
    RAISE EXCEPTION 'Esta nota de entrega ya se encuentra anulada';
  END IF;

  -- 6. Devolver stock en orden determinista por product_id.
  FOR v_item IN
    SELECT *
    FROM public.delivery_note_items
    WHERE delivery_note_id = v_note.id
      AND tenant_id = p_tenant_id
    ORDER BY product_id
  LOOP
    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'No se encontró el producto % para devolver el inventario',
        v_item.product_id;
    END IF;

    UPDATE public.products
    SET
      stock_qty = stock_qty + v_item.qty,
      updated_at = now()
    WHERE id = v_product.id
      AND tenant_id = p_tenant_id;

    INSERT INTO public.inventory_movements (
      tenant_id,
      product_id,
      movement_type,
      qty_delta,
      stock_before,
      stock_after,
      unit_cost_usd,
      reference_type,
      reference_id,
      notes,
      created_by
    )
    VALUES (
      p_tenant_id,
      v_product.id,
      'sale_void_in',
      v_item.qty,
      v_product.stock_qty,
      v_product.stock_qty + v_item.qty,
      v_product.cost_usd,
      'delivery_note_void',
      v_note.id,
      'Anulación nota #' || v_note.correlative_number,
      v_actor_id
    );
  END LOOP;

  -- 7. Serialización final contra desactivación concurrente del negocio.
  PERFORM 1
  FROM public.tenants
  WHERE id = p_tenant_id
    AND is_active = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  -- 8. Anular pagos de esta nota y tenant.
  UPDATE public.payments
  SET is_voided = true
  WHERE delivery_note_id = v_note.id
    AND tenant_id = p_tenant_id
    AND is_voided = false;

  -- 9. Marcar nota como anulada.
  UPDATE public.delivery_notes
  SET
    status = 'voided',
    void_reason = trim(p_void_reason),
    voided_by = v_actor_id,
    voided_at = now()
  WHERE id = v_note.id
    AND tenant_id = p_tenant_id;

  -- 10. Auditoría.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'sale.voided',
    'delivery_note',
    v_note.id,
    jsonb_build_object(
      'correlative_number', v_note.correlative_number,
      'total_usd', v_note.total_usd,
      'paid_usd', v_note.paid_usd,
      'change_usd', v_note.change_usd,
      'change_amount_original', v_note.change_amount_original,
      'change_currency', v_note.change_currency,
      'void_reason', trim(p_void_reason)
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.void_delivery_note(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.void_delivery_note(uuid, uuid, text)
  TO authenticated;
```

---

## 6. Cambios necesarios en TypeScript

1. **`supabase/database.types.generated.ts` (líneas 1766–1769):**
   ```ts
   void_delivery_note: {
     Args: {
       p_delivery_note_id: string
       p_tenant_id: string
       p_void_reason: string
     }
     Returns: undefined
   }
   ```
2. **`packages/db/src/queries/sales.ts` (líneas 214–225):**
   ```ts
   export async function voidDeliveryNote(
     client: AppSupabaseClient,
     tenantId: string,
     deliveryNoteId: string,
     voidReason: string
   ) {
     const args: Database['public']['Functions']['void_delivery_note']['Args'] = {
       p_tenant_id: tenantId,
       p_delivery_note_id: deliveryNoteId,
       p_void_reason: voidReason,
     };

     return client.rpc('void_delivery_note', args);
   }
   ```
3. **`apps/web/src/app/actions/sales.ts` (línea 194):**
   ```ts
   const { error } = await voidDeliveryNote(
     resolved.supabase,
     resolved.tenantId,
     deliveryNoteId,
     voidReason
   );
   ```
4. **`apps/web/src/app/(dashboard)/ventas/_components/VoidNoteForm.tsx`:** sin cambios (`tenantId` nunca proviene del cliente).

---

## 7. Compatibilidad con consumidores existentes

- **Cambio incompatible (breaking change) de firma:** al eliminar `void_delivery_note(uuid, text)` y crear `void_delivery_note(uuid, uuid, text)`, cualquier instancia antigua de `apps/web` que siga enviando `{ p_delivery_note_id, p_void_reason }` recibirá `PGRST202` (función no encontrada en PostgREST).
- **Impacto real en Kora POS:**
  - En el repositorio completo solo existe **un único llamador de producción** (`voidDeliveryNoteAction` → `voidDeliveryNote`).
  - En `kora-pos-staging` no hay tráfico en producción ni clientes externos; desplegar `00010` + el código TypeScript en la misma ventana es atómico y limpio, sin dejar sobrecargas inseguras.
  - **Si en el futuro producción requiriera cero tiempo de inactividad:** se puede evitar el corte usando un patrón *expand-contract* en dos pasos (desplegar temporalmente `void_delivery_note(uuid, uuid, text)` primero, desplegar la app usando 3 parámetros, y eliminar `void_delivery_note(uuid, text)` en una migración posterior). Para el estado actual pre-lanzamiento, **no** conviene mantener la sobrecarga vulnerable de 2 argumentos.
- **PostgREST schema cache:** tras aplicar `00010`, confirmar que PostgREST refrescó el caché del esquema (Supabase lo hace automáticamente con DDL; verificable con una llamada de prueba controlada).

---

## 8. Riesgos de concurrencia, integridad y seguridad

1. **Orden de bloqueos (preservado respecto a `00006`):**
   - `delivery_notes (FOR UPDATE)` → `products (FOR UPDATE, ORDER BY product_id)` → `tenants (FOR SHARE)`.
   - La validación temprana de `tenants.is_active` usa lectura MVCC **sin bloqueo**, igual que `00006`, por lo que **no introduce ciclos de deadlock** con `create_delivery_note` (`products → tenants`) ni con `close_cash_register` (`tenants → cash_register_sessions`).
2. **Integridad referencial:**
   - `public.delivery_notes` posee `UNIQUE (tenant_id, id)` (`delivery_notes_tenant_id_id_key`) y todas las tablas hijas (`delivery_note_items`, `payments`, `delivery_note_refunds`) tienen claves foráneas compuestas `(tenant_id, delivery_note_id) → delivery_notes(tenant_id, id)`.
   - Además, `delivery_notes.tenant_id` nunca es modificado por ningún RPC ni por acceso directo (`authenticated` solo tiene `SELECT`).
3. **Revocación concurrente de membresía / desactivación de negocio:**
   - Si el negocio se desactiva concurrentemente mientras `void_delivery_note` restaura productos, el bloqueo final `SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND is_active = true FOR SHARE` aborta y revierte toda la transacción.
   - Si dos sesiones intentan anular la misma nota a la vez, la segunda espera en `SELECT ... FROM delivery_notes WHERE id = p_delivery_note_id AND tenant_id = p_tenant_id FOR UPDATE` y al desbloquearse observa `v_note.status = 'voided'` y aborta sin duplicar devolución de stock.
4. **Seguridad y privilegios (`00002` / `00003`):**
   - `REVOKE ALL` + `GRANT EXECUTE TO authenticated` garantiza que `PUBLIC`, `anon` y `service_role` permanezcan con `EXECUTE = false`.
   - `DROP FUNCTION public.void_delivery_note(uuid, text)` impide que un atacante invoque la firma antigua directamente vía `/rest/v1/rpc/void_delivery_note`.
   - Ningún parámetro `tenant_id` del cliente (`FormData`) es leído por `voidDeliveryNoteAction`; el `p_tenant_id` siempre proviene de `resolved.tenantId`.

---

## 9. Pruebas unitarias y pruebas reales necesarias (cuando se autorice implementar)

### Pruebas unitarias (`packages/db` y `apps/web`)
1. `packages/db/test/services.test.mjs`: verificar que `voidDeliveryNote(client, 'tenant-1', 'note-1', 'duplicate')` invoca `rpc('void_delivery_note', { p_tenant_id: 'tenant-1', p_delivery_note_id: 'note-1', p_void_reason: 'duplicate' })`.
2. `apps/web/test/tenant-isolation-rbac.test.mjs`:
   - `voidDeliveryNoteAction` con `kora_tenant_id = TENANT_A` y `FormData` inyectando `tenant_id = TENANT_B` debe invocar `void_delivery_note` con `p_tenant_id: TENANT_A` (nunca `TENANT_B`).
   - `voidDeliveryNoteAction` con `kora_tenant_id = TENANT_B` para un usuario sin membresía en Tenant B debe fallar sin invocar `void_delivery_note`.
   - `cajero` y `almacen` siguen bloqueados antes de invocar el RPC.
   - `owner`/`admin` con suscripción vencida (`TENANT_A` activo) sigue pudiendo invocar `void_delivery_note` con `p_tenant_id: TENANT_A`.
3. `pnpm -r run check-types`, `pnpm --filter @kora/db test`, `pnpm --filter @kora/domain test`, `pnpm --filter web test`, `pnpm --filter web build`.

### Pruebas reales en staging (`kora-pos-staging`, con dos tenants reales)
1. **Verificación de catálogo post-`00010`:** confirmar que existe únicamente `void_delivery_note(uuid, uuid, text)` (`count = 1`), que `void_delivery_note(uuid, text)` ya no existe, que `prosecdef = true`, `search_path = pg_catalog, public` y solo `authenticated` tiene `EXECUTE`.
2. **Prueba principal de `ISO-01` (usuario `owner` en Tenant A y Tenant B):** con una nota completada en Tenant B, invocar `void_delivery_note(Tenant A, note_B, 'Prueba ISO-01')` (tanto vía `voidDeliveryNoteAction` con cookie en Tenant A como vía `/rest/v1/rpc/void_delivery_note`) → **debe fallar** con `'Nota de entrega no encontrada en este negocio'` y dejar intactos `delivery_notes.status`, `products.stock_qty` y `payments.is_voided` de Tenant B.
3. **Prueba positiva de anulación legítima:** invocar `void_delivery_note(Tenant B, note_B, 'Anulación válida')` con contexto en Tenant B → **debe aprobar**, devolver stock, crear `sale_void_in`, anular pagos y registrar `sale.voided` en `audit_logs`.
4. **Prueba de `ISO-02` (usuario sin rol en Tenant B):** invocar `void_delivery_note(Tenant B, note_B, 'Intento')` y `void_delivery_note(Tenant B, uuid_inexistente, 'Intento')` → ambos deben devolver exactamente `'Solo owner o admin pueden anular notas de entrega'` (sin oráculo de existencia).
5. **Prueba de anulación con suscripción vencida vs. tenant inactivo:** permitida si suscripción vencida y `tenants.is_active = true`; rechazada si `tenants.is_active = false`.
6. **Prueba de concurrencia:** dos llamadas simultáneas de anulación sobre la misma nota → exactamente 1 éxito y 1 rechazo (`'Esta nota de entrega ya se encuentra anulada'`), sin doble devolución de stock.

---

## 10. Plan de migración y rollback

### Plan de migración (cuando se autorice)
1. Crear `supabase/migrations/00010_add_tenant_scope_to_void_delivery_note.sql` y ejecutar validación estática (sintaxis, firma, `DROP` de 2 args, `REVOKE`/`GRANT`, orden de bloqueos).
2. Aplicar `00010` únicamente en `kora-pos-staging` (`cnezjenbqwmljvnndjhx`) vía `pnpm exec supabase db push --linked` (previo `--dry-run`).
3. Auditar en `supabase-staging` que `pg_proc` solo tenga la firma de 3 argumentos con `authenticated = true` y `PUBLIC/anon/service_role = false`, y correr `get_advisors`.
4. Actualizar en el mismo lote TypeScript (`database.types.generated.ts`, `packages/db/src/queries/sales.ts`, `apps/web/src/app/actions/sales.ts` y tests), y ejecutar `check-types`, tests y `web build`.
5. Ejecutar la validación real con dos tenants en staging.
6. *(Producción, solo cuando se planifique el pase completo de `00002`–`00010`)*: incluir `00010` en el paquete de migraciones coordinado con el despliegue de `apps/web`.

### Plan de rollback
En caso de requerir reversión antes de completar el despliegue de `apps/web`:

1. Revertir los cambios TypeScript en `supabase/database.types.generated.ts`, `packages/db/src/queries/sales.ts` y `apps/web/src/app/actions/sales.ts`.
2. Ejecutar una migración/reversión SQL que ejecute:
   - `DROP FUNCTION IF EXISTS public.void_delivery_note(uuid, uuid, text);`
   - Recreación exacta de `public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text)` tomada literalmente de `supabase/migrations/00006_harden_void_refund_and_cash_close_rpcs.sql`.
   - `REVOKE ALL ON FUNCTION public.void_delivery_note(uuid, text) FROM PUBLIC, anon, authenticated, service_role;`
   - `GRANT EXECUTE ON FUNCTION public.void_delivery_note(uuid, text) TO authenticated;`
3. **Advertencia de rollback:** revertir restaura `ISO-01` e `ISO-02`, por lo que solo debe usarse ante un incidente operativo de despliegue y nunca como estado final.
