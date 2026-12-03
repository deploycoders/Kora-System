# Kora POS — Fase 4.1: Informe de Implementación del Módulo de Caja (`DEF-QA-01`)

**Fecha:** 2026-12-02  
**Alcance:** Resolución de **DEF-QA-01** (`docs/audits/kora-business-e2e-qa-report.md`) implementando la interfaz funcional de apertura, consulta de estado/movimientos y cierre con arqueo de caja sobre el backend existente, desbloqueando el recorrido completo `Abrir caja → Registrar venta → Consultar movimientos → Cerrar caja → Consultar arqueo`.

---

## 1. Archivos creados y modificados

| Archivo | Tipo | Propósito |
| :--- | :---: | :--- |
| [apps/web/src/app/(dashboard)/caja/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/page.tsx) | Modificado | Reemplaza el placeholder estático por la vista completa de Caja y Arqueo con los 3 estados (`Sin caja abierta`, `Caja abierta`, `Caja cerrada`), control de roles, totales autoritativos por canal, tabla de movimientos, resumen del último arqueo persistido e historial consultable (`?session=<uuid>`). |
| [apps/web/src/app/(dashboard)/caja/_components/OpenCashRegisterForm.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/_components/OpenCashRegisterForm.tsx) | Creado | Formulario controlado de apertura de caja (USD inicial, Bs. inicial, tasa BCV precargada si existe), validaciones en cliente/servidor y confirmación explícita en dos pasos antes de invocar `openCashRegisterAction`. |
| [apps/web/src/app/(dashboard)/caja/_components/CloseCashRegisterForm.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/_components/CloseCashRegisterForm.tsx) | Creado | Formulario controlado de cierre y arqueo por canal (`cash_usd`, `cash_bs`, `pago_movil_bs`, `transfer_bs`, `usdt`), tasa BCV de cierre, notas opcionales, cálculo referencial de diferencias y confirmación en dos pasos antes de invocar `closeCashRegisterAction`. |
| [apps/web/src/app/(dashboard)/caja/_lib/cash-helpers.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/_lib/cash-helpers.ts) | Creado | Descriptores de canales/monedas, formateo, parseo seguro de resúmenes JSONB (`cash_closures`), vista previa de diferencias coherente con `close_cash_register`, validación de propiedad de cierre (`canUserCloseCashSession`) y resolución de estados de UI (`resolveCashViewState`). |
| [apps/web/src/app/actions/cash-register.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/cash-register.ts) | Modificado | Endurecimiento de `parseFiniteNumber` (rechaza cadenas vacías en vez de coercionarlas a `0`), validación temprana de entitlement `cash_register` en apertura, validación previa de sesión abierta y propiedad (`cajero` no puede cerrar caja ajena) en cierre, y revalidación de `/caja`, `/ventas` y `/`. |
| [apps/web/src/lib/errors/backend-error.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/errors/backend-error.ts) | Modificado | Mapeo explícito de errores `23505` (`idx_cash_register_sessions_one_open_per_tenant`) y `P0001` de `open_cash_register` / `close_cash_register` a mensajes claros en español sin filtrar detalles SQL. |
| [apps/web/test/_harness.mjs](file:///J:/Mis%20proyectos/kora/apps/web/test/_harness.mjs) | Modificado | Soporte mock para `cash_register_sessions` y `cash_closures` en pruebas unitarias de `apps/web`. |
| [apps/web/test/cash-register.test.mjs](file:///J:/Mis%20proyectos/kora/apps/web/test/cash-register.test.mjs) | Creado | Suite unitaria de 8 bloques cubriendo apertura válida, cantidades inválidas, apertura duplicada, estados/arqueo, cierre válido (incluso con suscripción vencida), diferencias esperado vs. contado, cierre duplicado y restricciones de rol/propiedad/entitlement/tenant. |

> **Sin migraciones nuevas:** El esquema, los índices únicos, las políticas RLS y los RPC `open_cash_register` y `close_cash_register` ya cubrían todos los requisitos sin necesidad de modificar la base de datos.

---

## 2. Arquitectura reutilizada

No se creó ninguna arquitectura paralela ni se duplicaron reglas de negocio fuera del contrato existente:

- **Capa `@kora/db` ([packages/db/src/queries/cash-register.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/cash-register.ts)):**
  - Lecturas: `getOpenCashRegister`, `getCashRegisterSession`, `getCashRegisterSessionSummary` (coherente con `close_cash_register` SQL), `getCashRegisterHistory`, `getCashClosureForSession`, `getLatestExchangeRates`, `getTenantMembers` y `getCurrentProfile`.
  - Escrituras (exclusivamente vía RPC `SECURITY DEFINER`): `openCashRegister` → `public.open_cash_register(...)` y `closeCashRegister` → `public.close_cash_register(...)`.
- **Autorización y contexto:**
  - `requireTenantRole(supabase, ['owner', 'admin', 'cajero'], tenantId, ...)` utilizando el contexto validado por cookie `kora_tenant_id`.
  - Apertura exige suscripción activa y entitlement `cash_register` (`featureKey: 'cash_register'`, alineado con `assert_tenant_feature_access`).
  - Cierre permite cerrar una caja abierta incluso con suscripción vencida o suspendida (`allowInactiveSubscription: true`, alineado con `close_cash_register` y `DEF-01`), manteniendo estricto el chequeo de negocio activo y de propiedad (`opened_by === user.id` para `cajero`, o `owner`/`admin`).
- **Separación de privilegios:** Cero uso de `SUPABASE_SERVICE_ROLE_KEY`; todas las operaciones se ejecutan bajo el cliente autenticado de servidor con sesión del usuario.

---

## 3. Operaciones implementadas

1. **Estado 1 — Sin caja abierta:** muestra insignia `Estado actual: Sin caja abierta`, aviso explicativo y formulario de apertura con efectivo inicial USD, efectivo inicial Bs. (VES), tasa BCV (precargada con la última `bcv_usd` si existe), validación de entradas y confirmación en dos pasos (`Abrir caja` → resumen → `Confirmar apertura`).
2. **Estado 2 — Caja abierta:** muestra insignia `Estado actual: Caja abierta`, fecha/hora de apertura, usuario responsable, efectivo inicial, tasa de apertura, totales disponibles/esperados por los 5 canales (`Efectivo USD`, `Efectivo Bs.`, `Pago móvil`, `Transferencia Bs.`, `USDT`) y `Total esperado (USD eq.)`, tabla de movimientos registrados (cobros de ventas y reembolsos) y formulario de cierre con arqueo y confirmación en dos pasos (`Realizar cierre` → resumen de diferencias → `Confirmar cierre de caja`).
3. **Estado 3 — Caja cerrada:** muestra insignia `Estado actual: Caja cerrada`, tarjeta de **Resumen del último cierre de caja** con los datos autoritativos persistidos en `public.cash_closures` (apertura, cierre, responsables, tasa de cierre, tabla por canal `Esperado / Contado / Diferencia`, totales USD y observaciones), formulario `Abrir nueva sesión de caja` para iniciar un nuevo turno (cuando la suscripción está activa) e historial reciente de sesiones con enlace `Ver arqueo` (`?session=<uuid>`).

---

## 4. Pruebas ejecutadas y resultados

### 4.1 Pruebas automatizadas, tipos y build

| Comando | Estado | Resultado exacto |
| :--- | :---: | :--- |
| `pnpm --filter @kora/domain test` | **PASS** | `9 / 9` aprobados, `0` fallos |
| `pnpm --filter @kora/db test` | **PASS** | `22 / 22` aprobados, `0` fallos |
| `pnpm --filter web test` | **PASS** | `96 / 96` aprobados, `0` fallos (`8 / 8` nuevos en [cash-register.test.mjs](file:///J:/Mis%20proyectos/kora/apps/web/test/cash-register.test.mjs)) |
| `pnpm -r run check-types` | **PASS** | Exit code `0` (`@kora/domain`, `@kora/db`, `web`) |
| `pnpm --filter web build` | **PASS** | Exit code `0` (Next.js 15.5.29, `34 / 34` rutas compiladas; `/caja` `4.01 kB`) |

Cobertura unitaria en [cash-register.test.mjs](file:///J:/Mis%20proyectos/kora/apps/web/test/cash-register.test.mjs):
- Apertura válida (`open_cash_register` con argumentos exactos). — **PASS**
- Cantidades inválidas (vacíos `""`, negativos, tasa `0` o negativa, `NaN`, `session_id` no UUID) rechazadas sin invocar RPC. — **PASS**
- Apertura duplicada bloqueada en servidor + mapeo de `P0001` y `23505` (`idx_cash_register_sessions_one_open_per_tenant`). — **PASS**
- Estados de caja (`no_session`, `open`, `closed`) y parseo seguro de `cash_closures`. — **PASS**
- Cierre correcto (incluyendo suscripción vencida) con los 5 canales exactos y notas. — **PASS**
- Cálculo de diferencias (`exacto`, `sobrante +`, `faltante -`) y conversión a USD coherente con `close_cash_register`. — **PASS**
- Cierre duplicado rechazado antes de invocar RPC. — **PASS**
- Restricciones de rol (`almacen` bloqueado), propiedad (`cajero` bloqueado al cerrar caja ajena), aislamiento entre tenants (sesión de `Tenant B` rechazada desde `Tenant A`) y entitlement `cash_register` deshabilitado. — **PASS**

### 4.2 Validación gráfica E2E con Playwright en staging (`Negocio Ejemplo`)

Ejecutada mediante `playwright-core` conectado vía CDP a **Brave** contra el bundle de producción compilado (`http://localhost:3001`, compartiendo la sesión autenticada de `negocio@ejemplo.com` sobre `kora-pos-staging`):

| Paso E2E | Estado | Resultado verificado en interfaz |
| :--- | :---: | :--- |
| 1. Estado inicial `/caja` y validación de cantidad negativa (`-10`) | **PASS** | Muestra `Estado actual: Sin caja abierta`, precarga `Tasa BCV = 50` y rechaza `-10` (`"El efectivo inicial en dólares debe ser un número mayor o igual a cero."`). |
| 2. Apertura de caja con confirmación (`$50 USD`, `500 Bs`, tasa `50`) y recarga | **PASS** | Confirmación en dos pasos ejecutada. Tras recargar persiste `Estado actual: Caja abierta`, responsable `Usuario Ejemplo`, inicial `$50,00` / `500,00 Bs.` y `Total esperado (USD eq.): $60,00`. |
| 3. Registro de venta mixta real en `/ventas` (`$11,00`) y recarga | **PASS** | `2 × QA01 Agua Mineral 500ml` (`$5,00`) + `1 × QA01 Cafe Molido 250g` (`$6,00`), pagados con `$5,00` Efectivo USD + `300,00 Bs.` Pago móvil @ `50` (`QA41-PM-001`). Responde `"Nota de entrega emitida."` y persiste `#1 \| Ocasional \| completed \| $11,00 \| $11,00` tras recarga sin duplicación. |
| 4. Verificación de descuento de inventario en `/inventario` | **PASS** | `QA01 Agua Mineral 500ml`: `13 → 11`; `QA01 Cafe Molido 250g`: `2 → 1` (alerta actualizada: `1 und (faltan 4)`). `Kardex reciente` muestra ambos `sale_out` (`-2` y `-1`). |
| 5. Movimientos y totales en `/caja` con caja abierta | **PASS** | Totales actualizados desde servidor: `Efectivo USD: $55,00`, `Efectivo Bs.: 500,00 Bs.`, `Pago móvil (Bs.): 300,00 Bs.`, `Total esperado (USD eq.): $71,00`. Tabla de movimientos muestra ambos cobros (`$5,00` USD y `300,00 Bs. / $6,00 / QA41-PM-001`). |
| 6. Cierre de caja con diferencia controlada (`-$1,00 USD`), notas y recarga | **PASS** | Contado `$54,00` USD vs `$55,00` esperado, nota `QA41 Arqueo con faltante controlado de 1 USD`. Tras recargar persiste `Estado actual: Caja cerrada`, arqueo en `Resumen del último cierre de caja` (`Esperado $71,00`, `Contado $70,00`, `Diferencia -$1,00`), historial `(1)` y formulario `Abrir nueva sesión de caja`. |
| 7. Bloqueo de ventas con caja cerrada y contraste en `/reportes` | **PASS** | Intentar vender en `/ventas` tras cerrar caja responde `"Debes tener una sesión de caja abierta para realizar esta operación."`. `/reportes` muestra `Ventas vigentes: $11,00 (1 notas completadas)`, `Flujo neto de caja: $11,00`, `cash_usd: $5,00`, `pago_movil: 300,00 BS / $6,00` y ambos productos en `Productos más vendidos`. |
| 8. Prueba gráfica en vivo con cuentas `cajero` y `almacen` en staging | **BLOCKED** | No existen cuentas preexistentes de `cajero` ni `almacen` en staging y el plan `Base` tiene `max_users = 1` (sin crear usuarios por restricción). Cobertura de roles y propiedad de caja verificada en pruebas unitarias (`cash-register.test.mjs`, test 8). |

- **Errores JS de página (`pageerror`):** `0`.
- **Solicitudes fallidas (`requestfailed`):** `0`.
- **Respuestas HTTP `4xx` / `5xx`:** `0`.

---

## 5. Evidencias gráficas

Capturas generadas durante la ejecución E2E en `docs/audits/screenshots/fase41/`:

| Archivo | Evidencia |
| :--- | :--- |
| [01-caja-sin-abrir.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/fase41/01-caja-sin-abrir.png) | Estado inicial `Sin caja abierta` con tasa BCV precargada (`50`). |
| [02-caja-confirmar-apertura.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/fase41/02-caja-confirmar-apertura.png) | Confirmación explícita previa a la apertura (`$50,00`, `500,00 Bs.`, `50,00 Bs./USD`). |
| [03-caja-abierta-persistida.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/fase41/03-caja-abierta-persistida.png) | `Caja abierta` persistida tras recarga con responsable y saldo inicial (`$60,00`). |
| [04-venta-emitida-historial.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/fase41/04-venta-emitida-historial.png) | Venta `#1` (`$11,00`) emitida y persistida en `/ventas` tras recarga. |
| [05-inventario-descuento-venta.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/fase41/05-inventario-descuento-venta.png) | Stock descontado (`11` y `1`) y movimientos `sale_out` en `/inventario`. |
| [06-caja-movimientos-post-venta.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/fase41/06-caja-movimientos-post-venta.png) | `/caja` reflejando totales actualizados (`$71,00`) y los 2 cobros de la venta. |
| [07-caja-confirmar-cierre.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/fase41/07-caja-confirmar-cierre.png) | Confirmación en dos pasos antes del cierre con diferencia `-$1,00 USD`. |
| [08-caja-cerrada-arqueo-persistido.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/fase41/08-caja-cerrada-arqueo-persistido.png) | `Caja cerrada` persistida tras recarga con arqueo autoritativo (`$71,00 / $70,00 / -$1,00`), nota, historial y opción de nueva apertura. |
| [09-reportes-con-venta.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/fase41/09-reportes-con-venta.png) | `/reportes` contrastando exactamente los `$11,00` vendidos (`cash_usd $5,00` + `pago_movil 300 Bs / $6,00`) y los 2 productos. |

---

## 6. Defectos pendientes (fuera del alcance de Fase 4.1)

**DEF-QA-01 queda RESUELTO y verificado E2E.** Permanecen abiertos los siguientes defectos del informe QA-01 para fases posteriores (no modificados en esta fase para respetar el alcance):

- **DEF-QA-02 (CRITICAL):** Atajos de `/tasas` (`USD_BCV`, `EUR_BCV`, etc.) incompatibles con la validación `bcv_usd`, `euro`, `usdt`.
- **DEF-QA-03 (CRITICAL):** `/clientes` en placeholder y ausencia de UI para `/proveedores`.
- **DEF-QA-04 (HIGH):** Desincronización de `<select>` tras error en `DeliveryNoteForm.tsx` (`/ventas`).
- **DEF-QA-05 (HIGH):** Dashboard `/` con tarjetas placeholder (`Placeholder Bs.`, `Estado de Caja: Abierta` fijo).
- **DEF-QA-06 (HIGH):** `/inventario` sin buscador ni edición de productos existentes.
- **DEF-QA-07 a DEF-QA-10 (MEDIUM/LOW):** Auditoría de `purchase_in`, mensaje de stock en mermas, aviso de cupo `max_users` en `/equipo` y nombre de actor/hidratación menor.

---

## 7. Confirmación de restricciones cumplidas

- **Producción (`fbcbdbsmvufgucptdmna`):** NO consultada ni modificada.
- **SQL remoto:** `0` consultas o escrituras SQL ejecutadas contra staging o producción (todas las operaciones E2E se ejecutaron exclusivamente a través de la interfaz web y sus RPCs autorizados).
- **Migraciones / esquema:** `0` migraciones creadas ni aplicadas.
- **Variables de entorno, plan comercial, negocios y usuarios:** intactos, sin modificaciones ni creaciones adicionales.
- **Operaciones Git:** ninguna ejecutada.
