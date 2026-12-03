---
name: Kora POS
description: Sistema de diseño operativo multi-tenant para gestión comercial de uso continuo.
colors:
  ink-primary: "#0f172a"
  ink-hover: "#1e293b"
  canvas-light: "#f6f7f9"
  surface-light: "#ffffff"
  surface-subtle-light: "#f1f3f6"
  border-light: "#e5e9f0"
  text-secondary-light: "#475569"
  canvas-dark: "#111113"
  sidebar-dark: "#151518"
  surface-dark: "#19191d"
  surface-subtle-dark: "#222227"
  surface-elevated-dark: "#26262c"
  border-dark: "#2b2b31"
  text-primary-dark: "#f4f4f5"
  text-secondary-dark: "#a1a1aa"
  success: "#059669"
  warning: "#d97706"
  danger: "#dc2626"
  info: "#2563eb"
typography:
  display:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  touch-input:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0em"
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  nav:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "0em"
  label:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "0.01em"
  caption:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "0.01em"
  mono:
    fontFamily: "'JetBrains Mono', ui-monospace, 'SF Mono', 'Cascadia Mono', monospace"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.ink-primary}"
    textColor: "{colors.surface-light}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
  button-primary-hover:
    backgroundColor: "{colors.ink-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
  card-default:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.lg}"
    padding: "20px"
  nav-item-active:
    backgroundColor: "{colors.ink-primary}"
    textColor: "{colors.surface-light}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
---

# Design System: Kora POS

## Overview

**Creative North Star: "El Mostrador Silencioso" (Refinamiento 01B)**

Kora POS es una herramienta comercial de trabajo continuo pensada para jornadas largas en caja, inventario y administración. Su dirección visual rechaza las plantillas genéricas de dashboards planos y establece una estética de software profesional cálida, precisa y sobria:

- **Modo Claro:** conserva la identidad editorial monocromática pizarra de Kora (`#0f172a` sobre lienzo neutro `#f6f7f9` y superficies `#ffffff`).
- **Modo Oscuro (Grafito y Carbón Neutral):** elimina el matiz azulado dominante en favor de una escala neutral de grafito y carbón (`#111113` canvas, `#151518` sidebar, `#19191d` superficie, `#26262c` elevación), diferenciando planos por luminosidad y bordes capilares translúcidos en lugar de teñir de azul toda la interfaz.
- **Jerarquía real en el Dashboard:** composición asimétrica fluida de 12 columnas donde cada bloque tiene peso, densidad y rol propios (métrica protagonista de ventas con tendencia real de 7 días, widget operativo de caja con desglose de canales, telemetría compacta de tasa BCV y stock, tabla de actividad filtrable, desglose real por método de pago / productos destacados y alertas de reposición).

## Colors

### Primary & Brand Identity
- **Tinta Kora (Light):** `#0f172a` (hover `#1e293b`), texto sobre primario `#ffffff`.
- **Tinta Kora (Dark):** `#f4f4f5` en acciones primarias compactas (texto `#111113`), y superficie editorial grafito `#202026` con borde destacado para el bloque protagonista del Dashboard (evitando bloques blancos deslumbrantes en modo oscuro).

### Neutral Surfaces
| Token | Light Mode | Dark Mode (Grafito/Carbón) | Propósito |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#f6f7f9` | `#111113` | Lienzo base operativo (nunca negro puro) |
| `--bg-sidebar` | `#ffffff` | `#151518` | Navegación lateral diferenciada por luminosidad |
| `--bg-surface` | `#ffffff` | `#19191d` | Tarjetas, tablas y barra superior |
| `--bg-surface-subtle` | `#f1f3f6` | `#222227` | Cabeceras de tabla, hover neutro, contenedores secundarios |
| `--bg-surface-elevated` | `#ffffff` | `#26262c` | Popovers, dropdowns, dialogs y bottom sheet |
| `--border-subtle` | `#e4e7ec` | `rgba(255, 255, 255, 0.08)` | Separadores y bordes capilares de 1px |
| `--border-strong` | `#cfd5df` | `rgba(255, 255, 255, 0.16)` | Inputs, botones secundarios y controles interactivos |
| `--fg-primary` | `#0f172a` | `#f4f4f5` | Títulos, cifras y texto principal |
| `--fg-secondary` | `#475569` | `#a1a1aa` | Subtítulos, metadatos y etiquetas secundarias |
| `--fg-muted` | `#64748b` | `#83838d` | Notas auxiliares y placeholders (contraste AA >= 4.5:1) |

### Semantic States
- **Éxito (`#059669` / `#34d399` en dark):** Caja abierta, venta completada, tasa sincronizada.
- **Advertencia (`#d97706` / `#fbbf24` en dark):** Stock bajo mínimo, tasa manual/desactualizada, suscripción restringida.
- **Peligro (`#dc2626` / `#f87171` en dark):** Sin stock, venta anulada, errores y acciones destructivas.
- **Información (`#2563eb` / `#60a5fa` en dark):** Indicadores informativos puntuales y anillo de foco en modo oscuro.

**The Functional Color Rule.** El color cromático solo comunica estado operativo o validación. Nunca se usa para decorar fondos completos ni crear tarjetas pastel idénticas.

## Typography

- **UI Sans:** `Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif`
- **Tabular Data / Mono:** `'JetBrains Mono', ui-monospace, 'SF Mono', 'Cascadia Mono', monospace` con `font-variant-numeric: tabular-nums`.
- **Escala intencional:** Display `2rem` (cifra protagonista de ventas), Headline `1.375rem` (título de vista), Title `0.9375rem` (título de widget), Body `0.875rem`, Nav `0.8125rem`, Label `0.75rem`, Caption `0.6875rem`.
- **Piso móvil táctil (`@media (pointer: coarse)`):** `16px` mínimo en `input`, `select` y `textarea` para impedir zoom automático en iOS Safari sin deshabilitar zoom accesible.

## Layout & Fluid Width

- **App Shell fluido sin `max-w-7xl` global:** `<main>` ocupa `width: 100%; min-width: 0` con padding lateral adaptativo (`16px` móvil, `24px` tablet, `32px` escritorio, `40px` en `2xl`).
- **Aprovechamiento en escritorios amplios (`1280px`, `1440px`, `1600px`, `1920px`):** grilla fluida de 12 columnas que reparte espacio útil entre métricas, visualización, caja, actividad y alertas sin dejar márgenes muertos ni estirar tarjetas de forma desproporcionada. Los límites de anchura se reservan únicamente para formularios largos o lectura focalizada.
- **Sidebar escritorio (`lg+`):** `248px` expandida, `68px` contraída con tooltips inmediatos al recorrer el rail, `0px` oculta con botón de restauración en el header.
- **Header compacto (`56px`):** negocio activo, RIF, sección actual, indicador BCV + calculadora rápida (popover en `md+`, **Bottom Sheet** en `< md`), selector de tema y menú de usuario.

## Elevation, Shapes & Components

- **Radios moderados y disciplinados:** `8px` (`rounded-lg`) en botones, inputs e ítems de navegación; `12px` (`rounded-xl`) en tarjetas y paneles; `6px` (`rounded-md`) en badges compactos; `16px` (`rounded-2xl`) en diálogos y parte superior del Bottom Sheet. Se prohíben botones o badges `rounded-full` indiscriminados.
- **Botones:** jerarquía estricta (`primary`, `secondary`, `ghost`, `destructive`, `icon`, estado `loading`), sin fondos de marca en acciones secundarias, con feedback táctil instantáneo (`active:scale-[0.98]` en `120ms`).
- **Badges:** etiquetas editoriales sobrias (borde capilar + fondo semántico suave + punto opcional); los badges informativos nunca aparentan ser botones interactivos.
- **Tarjetas diferenciadas:** bloque protagonista de ventas, widget estructurado de caja con filas de canales, tiras compactas de telemetría (tasa/stock), panel tabular de actividad con buscador integrado y lista visual de alertas/métodos.
- **Calculadora rápida adaptativa:**
  - **Escritorio (`>= 768px`):** popover anclado al botón del header con `transform-origin: top right`, cierre con `Escape` y clic exterior.
  - **Móvil (`< 768px`):** Bottom Sheet renderizado vía portal en `document.body`, backdrop discreto, `max-h-[85dvh]`, `pb-[max(1rem,env(safe-area-inset-bottom))]`, indicador superior, botón de cierre explícito y controles táctiles ≥ 44px.
- **Skeletons específicos por geometría:** `HeroMetricSkeleton`, `CashWidgetSkeleton`, `CompactTelemetrySkeleton`, `ChartSkeleton`, `ActivityTableSkeleton`, `AlertsListSkeleton`, compuestos en `DashboardSkeleton` para prevenir saltos de layout (CLS = 0).

## Motion & Mobile-Native Standards

- **Curvas calibradas:**
  - `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` (entradas y respuestas UI, `140–220ms`).
  - `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` (desplazamientos en pantalla).
  - `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)` (drawer lateral y Bottom Sheet, `260ms`).
- **Propiedades GPU:** animar solo `transform` y `opacity`; prohibido `transition: all` y entradas desde `scale(0)` (usar `scale(0.96)` + `opacity`).
- **Hover seguro y plataforma móvil:** estados `:hover` protegidos con `@media (hover: hover) and (pointer: fine)` para evitar hover pegajoso en pantallas táctiles; `-webkit-tap-highlight-color: transparent`; `touch-action: manipulation` en controles táctiles; `min-h-dvh`; `prefers-reduced-motion` reduce movimiento conservando transiciones de opacidad/color.

## Customizable Dashboard Architecture (Design Only — Future Phase)

Diseño arquitectónico previsto para personalización por usuario y negocio (sin implementar tablas, RPC ni migraciones en Fase 01B):

### 1. Sistema de grilla (12 columnas)
- CSS Grid configurable de 12 columnas en escritorio (`xl`), 6 en tablet (`md`) y 1 columna apilada en móvil (`< md`), manteniendo orden de lectura estable de izquierda a derecha y de arriba hacia abajo.
- **Tamaños de widget permitidos:**
  - `sm` (3 cols): telemetría compacta (Tasa BCV, Stock bajo, Acciones rápidas).
  - `md` (4–5 cols): widget operativo (Estado de caja, Métodos de pago, Productos más vendidos, Alertas).
  - `lg` (6–8 cols): protagonista o tabular (Ventas del día + evolución 7d, Actividad comercial reciente).
  - `full` (12 cols): resúmenes extensos o bitácora operativa.

### 2. Catálogo de widgets y restricciones RBAC / Plan
| Dominio | Widget ID | Tamaño base | Roles permitidos | Entitlement requerido |
| :--- | :--- | :---: | :--- | :--- |
| Ventas | `sales.today_hero` (Total vendido, # ventas, ticket promedio, evolución 7d) | `lg` | `owner`, `admin`, `cajero` | `sales` |
| Ventas | `sales.payment_methods` (Ventas por método de pago) | `md` | `owner`, `admin`, `cajero` | `reports` / `sales` |
| Ventas | `sales.recent_activity` (Notas de entrega recientes con búsqueda) | `lg` | `owner`, `admin`, `cajero` | `sales` |
| Caja | `cash.register_status` (Estado de caja + resumen por moneda/canal) | `md` | `owner`, `admin`, `cajero` | `cash_register` |
| Caja | `cash.recent_movements` (Últimos movimientos de sesión) | `md` | `owner`, `admin`, `cajero` | `cash_register` |
| Inventario | `inventory.low_stock_alerts` (Alertas y reposición) | `md` | Todos los roles activos | `inventory` |
| Inventario | `inventory.top_products` (Productos más vendidos) | `md` | `owner`, `admin`, `cajero` | `inventory` + `sales` |
| Inventario | `inventory.recent_movements` (Movimientos recientes de kardex) | `md` | `owner`, `admin`, `almacen` | `inventory` |
| Tasas | `rates.bcv_status` (BCV vigente, origen y última actualización) | `sm` | Todos los roles activos | Base |
| Comercial | `customers.recent` (Clientes recientes y actividad) | `md` | `owner`, `admin`, `cajero` | `customers` |
| Acciones | `actions.quick_launch` (Nueva venta, abrir caja, movimiento, producto) | `sm` | Filtrado por rol/plan | Por acción |

### 3. Capacidades de edición previstas
- Modo edición en el Dashboard: agregar desde catálogo filtrado por rol/plan, ocultar/eliminar widget, reordenar (arrastre y controles accesibles de teclado), alternar tamaño permitido, restaurar diseño inicial y aplicar plantillas por perfil (`Mostrador / Caja`, `Gerencia`, `Almacén`).
- Ningún widget no autorizado por rol o plan puede renderizarse ni persistirse como activo (validación en servidor al resolver el layout).

### 4. Propuesta de persistencia futura en Supabase
- **Tabla propuesta (fase posterior):** `public.tenant_dashboard_layouts` con clave primaria compuesta `(tenant_id, user_id)`, columnas `schema_version smallint not null default 1`, `template_key text`, `layout_json jsonb not null`, `updated_at timestamptz not null default now()`.
- **Aislamiento y seguridad:** RLS estricta `tenant_id` validado con membresía activa y `user_id = auth.uid()`, escritura mediante RPC `upsert_dashboard_layout(p_tenant_id, p_layout_json)` con validación de catálogo, límites de widgets y permisos. No usar `localStorage` como almacenamiento definitivo multi-dispositivo.

## Do's and Don'ts

### Do:
- **Do** usar los tokens semánticos (`--bg-canvas`, `--bg-surface`, `--bg-sidebar`, `--border-subtle`) para mantener paridad entre Light y Dark grafito.
- **Do** diferenciar la composición entre widgets según su función operativa (cifras, estado, listas, tablas).
- **Do** validar los cambios en navegador real en los 8 viewports (`320px` a `1920px`) y en ambos temas.

### Don't:
- **Don't** imponer `max-w-7xl` global ni dejar grandes bandas vacías en monitores `1440px–1920px`.
- **Don't** teñir el modo oscuro de azul slate ni usar negro puro `#000000` como superficie general.
- **Don't** usar `rounded-full` en botones/badges informativos ni inventar métricas o gráficos sin fuente real en BD.
