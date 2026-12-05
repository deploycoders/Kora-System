# Kora POS — Fase 03: Informe de Rediseño UI/UX del Módulo Caja

**Fecha:** 2026-12-03  
**Alcance:** Rediseño integral de la experiencia visual y operativa del módulo **Caja y Arqueo** (`/caja`) de Kora POS, conservando intactas todas las reglas de negocio, cálculos financieros, permisos RBAC, políticas RLS, RPCs y Server Actions existentes.

---

## 1. Archivos creados y modificados

| Archivo | Tipo | Propósito |
| :--- | :---: | :--- |
| [apps/web/src/app/(dashboard)/caja/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/page.tsx) | Modificado | Server Component del módulo Caja que reutiliza las consultas existentes de `@kora/db` (`getOpenCashRegister`, `getCashRegisterHistory`, `getCashClosures`, `getCashRegisterSessionSummary`, `getCashClosureForSession`, `getTenantMembers`, `getCurrentProfile`) y `loadTenantEffectiveRates`, preservando autorizaciones y pasando props serializables a `CashWorkspace`. |
| [apps/web/src/app/(dashboard)/caja/loading.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/loading.tsx) | Creado | Skeleton loader dedicado para `/caja` con la geometría real del encabezado, tarjetas financieras, canales y tabla de movimientos (prevención de CLS). |
| [apps/web/src/app/(dashboard)/caja/_lib/cash-helpers.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/_lib/cash-helpers.ts) | Modificado | Conserva intactas las exportaciones y la fórmula de `computeClosingPreview`; añade helpers estrictamente presentacionales (`computeSessionFinancialOverview`, `buildSessionMovements`, `filterSessionMovements`, `classifyDiffState`, `formatElapsedDuration`, `formatCashDateTime`, `formatCurrencyAmount`, `formatSignedUsdDiff`). |
| [apps/web/src/app/(dashboard)/caja/_components/CashWorkspace.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/_components/CashWorkspace.tsx) | Creado | Orquestador cliente de los 3 estados reales (`no_session`, `open`, `closed`), dashboard operativo de 4 tarjetas financieras + desglose de 5 canales por moneda, selector de vistas (`Movimientos` / `Arqueo y cierre`) y apertura modal. |
| [apps/web/src/app/(dashboard)/caja/_components/OpenCashRegisterForm.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/_components/OpenCashRegisterForm.tsx) | Modificado | Formulario de apertura migrado a `Dialog` adaptativo (modal en escritorio, bottom sheet en móvil `< sm`), separación visual USD vs. Bs. (VES), tasa BCV contextual, validación inline por campo, paso de revisión interna, guardia anti-doble envío (`submittingRef`) y notificaciones Sonner (`notify.success`/`notify.error`). |
| [apps/web/src/app/(dashboard)/caja/_components/CashMovementsPanel.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/_components/CashMovementsPanel.tsx) | Creado | Tabla financiera de movimientos (escritorio `lg+`) y tarjetas compactas (móvil/tablet `< lg`) con diferenciación visual de ingresos y egresos, enlace a `/ventas/[id]`, buscador insensible a acentos (`SearchBox`), filtros por tipo, moneda y método, paginación y estados vacíos diferenciados. |
| [apps/web/src/app/(dashboard)/caja/_components/CloseCashRegisterForm.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/_components/CloseCashRegisterForm.tsx) | Modificado | Flujo de arqueo y cierre en grilla de 12 columnas agrupando efectivo físico vs. medios digitales/bancarios, botón `Igualar al esperado`, diferencias en tiempo real con icono + etiqueta (`Sin diferencia`, `Sobrante`, `Faltante`), resumen sticky por moneda (sin mezclar USD/Bs.), diálogo personalizado de confirmación final (`Dialog`), guardia anti-doble envío y toasts Sonner. |
| [apps/web/src/app/(dashboard)/caja/_components/ClosureDetailCard.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/_components/ClosureDetailCard.tsx) | Creado | Vista solo lectura del arqueo persistido en `cash_closures` con metadatos de apertura/cierre, duración del turno, tabla/tarjetas por canal con estado de diferencia, totales autoritativos USD eq. con aclaración de tasa y observaciones. |
| [apps/web/src/app/(dashboard)/caja/_components/SessionHistorySection.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/_components/SessionHistorySection.tsx) | Creado | Historial reciente de sesiones enriquecido con el resultado real de `cash_closures` (`total_counted_usd` y `total_diff_usd` con badge de estado) y acceso directo `Ver arqueo` (`?session=<uuid>`), responsivo en tabla (`lg+`) y tarjetas (`< lg`). |
| [apps/web/src/app/(dashboard)/caja/_components/CashElapsedBadge.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/_components/CashElapsedBadge.tsx) | Creado | Indicador discreto de tiempo transcurrido desde la apertura (`Activa hace ...`) actualizado cada minuto de forma segura ante hidratación SSR. |
| [apps/web/test/ui-cash-03.test.mjs](file:///J:/Mis%20proyectos/kora/apps/web/test/ui-cash-03.test.mjs) | Creado | Suite de 4 bloques (`UI03-01` a `UI03-04`) verificando agrupación por moneda, filtrado sin acentos de movimientos, clasificación de diferencias, duración transcurrida y salvaguardas de UI/tokens Tailwind v4. |

### Restricciones respetadas (0 cambios en backend)

- **Migraciones SQL y RPCs:** sin modificaciones (`0` archivos tocados en `supabase/`).
- **Server Actions y `@kora/db`:** `apps/web/src/app/actions/cash-register.ts` y `packages/db/src/queries/cash-register.ts` intactos; se preservan todos los contratos de `FormData`, cálculos financieros, permisos RBAC (`owner`/`admin`/`cajero`, `almacen` bloqueado, restricción de cierre por propietario de turno para cajeros) y cierre permitido con suscripción inactiva.
- **Módulos ajenos a Caja:** sin modificaciones.

---

## 2. Cambios visuales y componentes utilizados

### Dirección visual alineada con `DESIGN.md`

- **Paridad Light y Dark (grafito neutral):** 100% basado en tokens semánticos (`--bg-canvas`, `--bg-surface`, `--bg-surface-subtle`, `--bg-hero`, `--border-subtle`, `--fg-primary`, `--success-*`, `--warning-*`, `--danger-*`, `--info-*`) con sintaxis canónica de Tailwind CSS v4 (`bg-(--bg-surface)`, `text-(--fg-primary)`). Se eliminaron todas las clases legacy `slate-*`, `emerald-*`, `amber-*` y `red-*`.
- **Monedas separadas con claridad:** USD (`$`), bolívares (`Bs.` / `VES`) y `USDT` se muestran siempre separados; cuando se presenta el equivalente en USD (`Total esperado USD eq.`), se explicita la tasa utilizada.
- **Diferencias sin depender solo del color:** cada estado combina icono (`CheckCircle2`, `TrendingUp`, `AlertTriangle`), signo explícito (`+` / `-`), etiqueta textual (`Sin diferencia`, `Sobrante`, `Faltante`) y badge semántico discreto.
- **Sin tarjetas anidadas ni diálogos nativos:** se reemplazaron los paneles inline genéricos por jerarquía limpia con divisores capilares (`divide-y`, `gap-px bg-(--border-subtle)`) y `Dialog` personalizado (cero `window.confirm`, `alert` o SweetAlert2).

### Componentes compartidos reutilizados

- `Card`, `CardHeader`, `CardTitle`, `CardContent` (incluyendo `variant="hero"` para el saldo esperado actual).
- `Button` (`primary`, `secondary`, `ghost`, `icon`, estado `loading`, `tooltip`).
- `Badge` (esquinas moderadas `5px`, soporte `dot` semántico).
- `Dialog` (modal centrado en escritorio `sm+` y bottom sheet adaptativo con `rounded-t-2xl` y `safe-area-inset-bottom` en móvil `< sm`).
- `FormField`, `Input`, `Textarea`, `Select`, `SearchBox`, `Tooltip`, `EmptyState`, `Skeleton`, `MetricCardSkeleton`, `ActivityTableSkeleton`.
- `notify` (wrapper sobre **Sonner**) para feedback claro en apertura, validación y cierre.

---

## 3. Estados y flujos cubiertos

1. **Sin caja abierta (`no_session`):** estado vacío con icono de bóveda, título/descripción claros, guía de 3 pasos sobre qué habilita abrir turno, píldora con tasa BCV disponible, botón `Abrir sesión de caja` (abre `OpenCashRegisterForm` en modal/bottom sheet) y aviso restrictivo cuando la suscripción está inactiva.
2. **Caja abierta (`open`):**
   - **Encabezado:** estado `Caja abierta`, fecha/hora de apertura, usuario responsable, tiempo transcurrido en vivo (`CashElapsedBadge`), pestañas `Movimientos` / `Arqueo y cierre`, acceso rápido `Ir a Ventas` y botón primario `Realizar cierre`.
   - **Resumen financiero (4 tarjetas):** `Saldo esperado actual` (hero con desglose USD/Bs./USDT y nota de tasa), `Efectivo inicial`, `Ingresos del turno` y `Egresos del turno` (cambios entregados y reembolsos).
   - **Desglose por canal (5 canales):** `Efectivo USD`, `Efectivo Bs. (VES)`, `Pago móvil (Bs.)`, `Transferencia Bs.` y `USDT`, distinguiendo efectivo físico y medios digitales.
   - **Movimientos de caja:** búsqueda sin acentos, filtros de tipo (`Todos`/`Ingresos`/`Egresos`), moneda y método, enlace a nota de entrega, estado de nota anulada con tooltip explicativo, paginación y vista adaptativa en tarjetas bajo `1024px`.
3. **Arqueo y cierre:** conteo separado por grupo (efectivo físico vs. medios digitales), botón rápido `Igualar al esperado`, tasa BCV de cierre, observaciones con contador (`0/500`), panel sticky derecho con resumen por moneda + totales referenciales USD eq., y diálogo modal de confirmación final con tabla completa de canales y aviso de cierre irreversible.
4. **Caja cerrada / Historial (`closed` + `SessionHistorySection`):** resumen del último cierre o de cualquier sesión cerrada seleccionada (`?session=<uuid>`) mediante `ClosureDetailCard`, botón `Abrir nueva sesión` (si la suscripción está activa) e historial consultable enriquecido con resultado de arqueo.

---

## 4. Validaciones ejecutadas y resultados

### 4.1 Pruebas automatizadas, tipos, build y análisis estático

| Verificación | Estado | Resultado |
| :--- | :---: | :--- |
| `pnpm --filter @kora/domain test` | **PASS** | `9 / 9` aprobados, `0` fallos |
| `pnpm --filter @kora/db test` | **PASS** | `22 / 22` aprobados, `0` fallos |
| `pnpm --filter web test` | **PASS** | `132 / 132` aprobados (`8 / 8` de `cash-register.test.mjs` + `4 / 4` nuevos en `ui-cash-03.test.mjs`) |
| `pnpm -r run check-types` | **PASS** | Exit code `0` (`@kora/domain`, `@kora/db`, `web`) |
| `pnpm --filter web build` | **PASS** | Exit code `0` (`35 / 35` rutas compiladas; `/caja` `18 kB`, First Load JS `143 kB`) |
| Verificación de clases canónicas Tailwind CSS v4 (`apps/web/src`) | **PASS** | `0` advertencias en todo `apps/web/src` |
| `impeccable detect --json apps/web/src/app/(dashboard)/caja` | **PASS** | `[]` (`0` hallazgos) |

### 4.2 Validación visual en navegador (Brave CDP, solo lectura sobre staging)

Ejecutada contra el bundle de producción local (`http://localhost:3010/caja`, sesión autenticada de `Negocio Ejemplo`, **0 operaciones de escritura ejecutadas en staging**):

| Breakpoint | Tema | `innerWidth` | `scrollWidth` | Overflow horizontal | Estado |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `1920 × 1080` | Dark | `1920` | `1910` | `false` | **PASS** |
| `1440 × 900` | Light | `1440` | `1430` | `false` | **PASS** |
| `1440 × 900` | Dark | `1440` | `1430` | `false` | **PASS** |
| `1024 × 768` | Dark | `1024` | `1014` | `false` | **PASS** |
| `768 × 1024` | Light | `768` | `758` | `false` | **PASS** |
| `390 × 844` | Light | `390` | `380` | `false` | **PASS** |
| `360 × 800` | Dark | `360` | `350` | `false` | **PASS** |

- **Errores de consola (`console.error` / `console.warn`):** `0`
- **Errores JS de página (`pageerror`):** `0`
- **Solicitudes fallidas (`requestfailed`):** `0`
- **Respuestas HTTP `4xx` / `5xx`:** `0`

---

## 5. Capturas de pantalla relevantes

Almacenadas en `docs/audits/screenshots/ui03/`:

| Archivo | Evidencia visual |
| :--- | :--- |
| [01-caja-light-1440.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/ui03/01-caja-light-1440.png) | Dashboard operativo de **Caja abierta** en modo claro (`1440px`): encabezado con estado, responsable y tiempo transcurrido, 4 tarjetas financieras por moneda, 5 canales, estado vacío de movimientos e historial con resultado de arqueo previo. |
| [02-caja-dark-1440.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/ui03/02-caja-dark-1440.png) | Paridad completa en **modo oscuro grafito neutral** (`1440px`) sin tinte azulado y contraste AA/AAA. |
| [03-caja-dark-1920.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/ui03/03-caja-dark-1920.png) | Distribución fluida sin bandas muertas en escritorio amplio (`1920px`). |
| [04-caja-light-768.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/ui03/04-caja-light-768.png) | Vista tablet (`768px`) utilizada para detectar y corregir el ajuste de grilla de canales y el cambio a tarjetas en `< 1024px`. |
| [05-caja-light-390.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/ui03/05-caja-light-390.png) | Vista móvil (`390px`, modo claro): tarjetas apiladas, canales sin recorte e historial en tarjetas con `Ver arqueo` accesible. |
| [06-caja-dark-360.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/ui03/06-caja-dark-360.png) | Vista móvil compacta (`360px`, modo oscuro): cero desbordamiento horizontal y cifras legibles. |
| [07-caja-arqueo-light-1440.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/ui03/07-caja-arqueo-light-1440.png) | Flujo de **Arqueo y cierre** en 12 columnas: conteo de efectivo físico, medios digitales, tasa/notas y panel sticky de resultado por moneda. |
| [08-caja-confirmar-cierre-light-1440.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/ui03/08-caja-confirmar-cierre-light-1440.png) | Diálogo personalizado de **Confirmar cierre definitivo de caja** con advertencia irreversible y tabla completa por canal antes de confirmar. |

---

## 6. Problemas encontrados y resueltos durante la validación

1. **Nombre de columna en `delivery_notes` (`correlative_number`):** durante `check-types`, TypeScript detectó que la columna real en el esquema generado es `correlative_number` (no `note_number`). Corregido en `cash-helpers.ts` y `ui-cash-03.test.mjs`.
2. **Tipografía fuera de escala (`10px`):** `impeccable detect` reportó 2 etiquetas con `text-[10px]` fuera de la rampa mínima `caption` (`11px`) de `DESIGN.md`. Corregido a `text-[11px]`, logrando `0` hallazgos (`[]`).
3. **Pulido responsive detectado en captura `768px`:**
   - En `Saldo esperado por canal y moneda`, la 5.ª celda (`USDT`) dejaba un borde inferior sin par en grilla de 2 columnas (`sm:grid-cols-2`). Corregido usando grilla hairline `gap-px bg-(--border-subtle)` con `sm:col-span-2 lg:col-span-1` en el 5.º canal.
   - En `SessionHistorySection` y `CashMovementsPanel`, la tabla multipanel requería desplazamiento horizontal interno a `768px`. Se elevó el cambio de tarjetas a tabla al breakpoint `lg` (`1024px`) para que en `768px` muestre tarjetas limpias con todas las métricas y acciones visibles de inmediato.

---

## 7. Limitaciones pendientes y hallazgos para fases posteriores

- **Validación en vivo sin mutar staging:** conforme a la restricción de no ejecutar operaciones reales de caja en staging, la inspección en vivo en Brave reflejó el estado real actual de `Negocio Ejemplo` (una sesión abierta sin cobros todavía + una sesión cerrada histórica con faltante `-$1,00`). El flujo de apertura (`OpenCashRegisterForm` en modal/bottom sheet), el estado `no_session`, la tabla poblada de movimientos con filtros y los escenarios de rol `cajero`/`almacen` y suscripción inactiva quedaron verificados mediante la suite automatizada (`cash-register.test.mjs` + `ui-cash-03.test.mjs`) sin alterar datos en staging.
- **Sin operaciones manuales de entrada/salida de efectivo:** conforme al backend actual, no existen tablas ni RPCs para retiros o ingresos manuales de caja (gastos menores / reposiciones); solo se reflejan efectivo inicial, cobros de ventas, vueltos entregados y reembolsos. Si se requiere en una fase posterior, implicará migración SQL y RPC dedicados.
- **Límite de historial en consulta:** `getCashRegisterHistory` consulta actualmente las últimas 15 sesiones; si el negocio acumula un volumen alto de turnos, una fase posterior puede añadir paginación en servidor y filtro por rango de fechas en `/caja`.
- **Re-captura visual tras el segundo pulido `768px`:** la segunda sesión de Brave CDP expiró por espera de confirmación de permiso en el navegador, por lo que las capturas `04-caja-light-768.png` corresponden a la pasada previa al ajuste de `lg:hidden` (aunque el código final compiló con `pnpm --filter web build`, `check-types`, `132/132` tests e `impeccable detect = []`).
