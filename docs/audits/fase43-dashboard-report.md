# Informe Técnico — Fase 4.3: Dashboard Real del Negocio

**Fecha:** 2026-12-02  
**Defecto resuelto:** `DEF-QA-05` (dashboard principal `/` con métricas en cero fijo y textos provisionales).  
**Entorno intervenido:** Repositorio local exclusivamente.

---

## 1. Diagnóstico previo

`apps/web/src/app/(dashboard)/page.tsx` mostraba placeholders estáticos (`$0.00`, `Abierta`, `No registrada`, `0`) y bloques textuales de andamiaje sin consultar las tablas ni RPCs reales del negocio.

---

## 2. Implementación realizada

- **Archivos modificados/creados:**
  - `apps/web/src/app/(dashboard)/page.tsx`
  - `apps/web/src/app/(dashboard)/_lib/dashboard-helpers.ts`
- **Datos reales consultados en paralelo y aislados por `tenant_id`:**
  1. **Ventas de hoy (zona horaria Venezuela `America/Caracas`, UTC-4):** mediante `resolveDashboardTodayBounds` + `getCommercialReport`, mostrando monto vendido en USD, operaciones completadas y anuladas de la jornada real. Distingue explícitamente `0` real (negocio nuevo o día sin ventas) de `No disponible` (error o rol sin acceso comercial como `almacen`).
  2. **Estado real de caja:** mediante `getOpenCashRegister` y `getCashRegisterHistory(..., 1)`, distinguiendo **`Caja abierta`** (con hora de apertura), **`Caja cerrada`** (con fecha del último cierre) y **`Sin caja abierta`** (negocio nuevo sin sesiones previas).
  3. **Tasa BCV activa:** mediante `loadTenantEffectiveRates`, mostrando tasa USD oficial o manual vigente (plus EUR si existe), origen (`Oficial BCV` vs `Ajuste manual`), aviso de obsolescencia cuando aplique, y `No disponible` cuando aún no existe ninguna tasa (nunca confundido con `0`).
  4. **Productos con stock bajo:** mediante `getProductStockAlerts`, mostrando contador y tabla resumen de productos bajo el stock mínimo configurado con enlace directo a `/inventario?stock=low`.
  5. **Actividad comercial reciente:** mediante `getDeliveryNotes(..., { limit: 6 })`, mostrando las últimas notas de entrega reales del negocio (correlativo, fecha, cliente, estado y total USD), respetando el acceso por rol.

---

## 3. Cobertura de pruebas

- Suite: `apps/web/test/mvp-closure-43-45.test.mjs` (`4.3-01` a `4.3-03`):
  - Cálculo exacto de límites de día en `America/Caracas` (UTC-4) incluso después de medianoche UTC.
  - Distinción entre `0` real y estado `No disponible` en ventas y tasa de cambio.
  - Distinción entre `Caja abierta`, `Caja cerrada` y `Sin caja abierta`.
- Resultado: **PASS**.
