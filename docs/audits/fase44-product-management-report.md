# Informe Técnico — Fase 4.4: Gestión de Productos (Búsqueda y Edición)

**Fecha:** 2026-12-02  
**Defecto resuelto:** `DEF-QA-06` (catálogo de `/inventario` sin buscador ni flujo de edición de productos).  
**Entorno intervenido:** Repositorio local exclusivamente.

---

## 1. Diagnóstico previo

Aunque el backend ya disponía de `getProducts(..., { search, categoryId })` (búsqueda por `name` y `sku`), `updateProduct` y `updateProductAction` conectados al RPC `public.update_product` (`00011`), la pantalla `/inventario` únicamente ofrecía filtros por categoría y activación/desactivación de productos.

---

## 2. Implementación realizada

- **Archivos creados/modificados:**
  - `apps/web/src/lib/inventory/catalog-filters.ts`
  - `apps/web/src/app/(dashboard)/inventario/_components/CatalogSearchBar.tsx`
  - `apps/web/src/app/(dashboard)/inventario/_components/ProductEditModal.tsx`
  - `apps/web/src/app/(dashboard)/inventario/page.tsx`
  - `apps/web/src/app/actions/inventory.ts`
  - `apps/web/src/lib/errors/backend-error.ts`
- **Búsqueda eficiente y combinable:**
  - Campo de búsqueda por **nombre o SKU** con debounce (`300 ms`), sincronizado con parámetros de URL (`?q=...&category=...&stock=...`) para filtrar en servidor vía `getProducts`.
  - Compatible con filtro de categorías (`Todas`, `Sin categoría`, categoría específica) y filtro de estado de stock (`Todo el stock`, `Stock bajo`, `Sin stock (0)`).
- **Edición segura de ficha de producto:**
  - Modal de edición por fila (`ProductEditButton`) visible únicamente para roles autorizados (`owner`, `admin`, `almacen`) con suscripción activa.
  - Permite modificar: nombre, categoría, SKU, unidad, costo USD, precio USD, alerta de stock mínimo y decimales de cantidad (`0` a `4`), reutilizando íntegramente `updateProductAction` y el RPC `public.update_product`.
  - **Protección estricta de stock:** `stock_qty` se muestra en modo solo lectura dentro del modal y jamás se envía ni modifica mediante la edición genérica (el stock solo cambia mediante movimientos de kardex/ventas).
  - Revalidación de `/inventario`, `/ventas` y `/` tras actualizar un producto.
  - Mapeo específico en `backend-error.ts` para SKU duplicado (`23505`), producto inexistente/de otro tenant (`RECORD_NOT_FOUND`) y precisión decimal inválida (`VALIDATION_ERROR`).

---

## 3. Cobertura de pruebas

- Suite: `apps/web/test/mvp-closure-43-45.test.mjs` (`4.4-01`, `4.4-02`):
  - Construcción de URLs combinables (`q` + `category` + `stock`) y filtrado por estado de stock.
  - Edición válida por `owner` verificando que `stock_qty` inyectado en `FormData` nunca se propaga al RPC `update_product`.
  - Rechazo controlado de SKU duplicado (`23505`), producto inexistente (`P0001`) y bloqueo RBAC para rol `cajero`.
- Resultado: **PASS**.
