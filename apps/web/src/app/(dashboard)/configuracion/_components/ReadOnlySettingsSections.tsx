'use client';

import Link from 'next/link';
import {
  ArrowUpRight,
  Bell,
  Boxes,
  Check,
  Clock,
  Coins,
  Globe,
  History,
  KeyRound,
  Monitor,
  Moon,
  Shield,
  Sun,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AppRole } from '@kora/db';
import {
  Badge,
  Card,
  notify,
  useTheme,
  type ThemePreference,
} from '@/components/ui';
import {
  SETTINGS_ROLE_LABELS,
  formatSettingsDate,
} from '../_lib/settings-helpers';

/* ========================================================================== */
/* B. Preferencias regionales                                                 */
/* ========================================================================== */
export interface RegionalSettingsSectionProps {
  latestUsdRate: number | null;
  latestUsdRateDate: string | null;
}

export function RegionalSettingsSection({
  latestUsdRate,
  latestUsdRateDate,
}: RegionalSettingsSectionProps) {
  const formattedRate =
    latestUsdRate !== null
      ? `Bs. ${new Intl.NumberFormat('es-VE', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 4,
        }).format(latestUsdRate)}`
      : 'Sin tasa registrada';

  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-(--border-subtle) pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-(--fg-primary)">
                Moneda, horario y formato regional
              </h2>
              <Badge variant="neutral">Operación estándar</Badge>
            </div>
            <p className="text-xs text-(--fg-secondary)">
              Parámetros regionales vigentes utilizados para cálculos, reportes y cierres de caja.
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-4 space-y-1.5">
            <dt className="flex items-center gap-2 text-xs font-medium text-(--fg-secondary)">
              <Coins className="size-3.5 text-(--fg-muted)" />
              Moneda base contable
            </dt>
            <dd className="text-sm font-semibold text-(--fg-primary)">
              USD — Dólar estadounidense
            </dd>
            <p className="text-[11px] leading-relaxed text-(--fg-muted)">
              Los precios de catálogo y reportes consolidados se expresan en USD. En caja y
              ventas puedes cobrar en USD, Bs. y USDT sin mezclar monedas.
            </p>
          </div>

          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-4 space-y-1.5">
            <dt className="flex items-center gap-2 text-xs font-medium text-(--fg-secondary)">
              <Clock className="size-3.5 text-(--fg-muted)" />
              Zona horaria operativa
            </dt>
            <dd className="text-sm font-semibold text-(--fg-primary)">
              America/Caracas (UTC-4)
            </dd>
            <p className="text-[11px] leading-relaxed text-(--fg-muted)">
              Aplicada en reportes diarios, cortes de caja y agrupación por fecha en Bitácora.
            </p>
          </div>

          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-4 space-y-1.5">
            <dt className="flex items-center gap-2 text-xs font-medium text-(--fg-secondary)">
              <Globe className="size-3.5 text-(--fg-muted)" />
              Formato de fechas e importes
            </dt>
            <dd className="text-sm font-semibold text-(--fg-primary)">
              Español — Venezuela (es-VE)
            </dd>
            <p className="text-[11px] leading-relaxed text-(--fg-muted)">
              Separador decimal coma, separador de miles punto y fechas en formato día/mes/año.
            </p>
          </div>

          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-4 space-y-1.5">
            <dt className="flex items-center justify-between gap-2 text-xs font-medium text-(--fg-secondary)">
              <span>Última tasa USD registrada</span>
              <Link
                href="/tasas"
                className="inline-flex items-center gap-0.5 text-[11px] font-medium text-(--fg-primary) hover:underline"
              >
                Ver tasas
                <ArrowUpRight className="size-3" />
              </Link>
            </dt>
            <dd className="font-mono text-sm font-semibold text-(--fg-primary) tabular-nums">
              {formattedRate}
            </dd>
            <p className="text-[11px] text-(--fg-muted)">
              {latestUsdRateDate
                ? `Registrada el ${formatSettingsDate(latestUsdRateDate)}`
                : 'Configura la tasa oficial o manual en el módulo Tasas.'}
            </p>
          </div>
        </dl>
      </Card>
    </div>
  );
}

/* ========================================================================== */
/* D. Inventario                                                              */
/* ========================================================================== */
export interface InventorySettingsSectionProps {
  inventoryEnabled: boolean;
  activeProductsCount: number;
  productsWithAlertCount: number;
  lowStockProductsCount: number;
  categoriesCount: number;
}

export function InventorySettingsSection({
  inventoryEnabled,
  activeProductsCount,
  productsWithAlertCount,
  lowStockProductsCount,
  categoriesCount,
}: InventorySettingsSectionProps) {
  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-(--border-subtle) pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-(--fg-primary)">
                Preferencias y control de inventario
              </h2>
              <Badge variant={inventoryEnabled ? 'success' : 'warning'}>
                {inventoryEnabled ? 'Habilitado en el plan' : 'No incluido en el plan'}
              </Badge>
            </div>
            <p className="text-xs text-(--fg-secondary)">
              Las alertas de stock mínimo, unidades y decimales de cantidad se definen por producto.
            </p>
          </div>

          {inventoryEnabled && (
            <Link
              href="/inventario"
              className="kora-pressable inline-flex h-8 items-center gap-1.5 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-3 text-xs font-medium text-(--fg-primary) hover:border-(--border-strong) hover:bg-(--bg-surface-subtle)"
            >
              Abrir Inventario
              <ArrowUpRight className="size-3.5" />
            </Link>
          )}
        </div>

        {inventoryEnabled ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5">
                <span className="text-[11px] text-(--fg-muted)">Productos activos</span>
                <p className="mt-1 font-mono text-xl font-semibold text-(--fg-primary) tabular-nums">
                  {activeProductsCount}
                </p>
              </div>
              <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5">
                <span className="text-[11px] text-(--fg-muted)">Con alerta mínima</span>
                <p className="mt-1 font-mono text-xl font-semibold text-(--fg-primary) tabular-nums">
                  {productsWithAlertCount}
                </p>
              </div>
              <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5">
                <span className="text-[11px] text-(--fg-muted)">En stock bajo</span>
                <p
                  className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                    lowStockProductsCount > 0
                      ? 'text-(--warning-fg)'
                      : 'text-(--fg-primary)'
                  }`}
                >
                  {lowStockProductsCount}
                </p>
              </div>
              <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5">
                <span className="text-[11px] text-(--fg-muted)">Categorías</span>
                <p className="mt-1 font-mono text-xl font-semibold text-(--fg-primary) tabular-nums">
                  {categoriesCount}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-(--fg-primary)">
                  <Bell className="size-3.5 text-(--fg-muted)" />
                  Alertas de stock mínimo
                </div>
                <p className="text-xs leading-relaxed text-(--fg-secondary)">
                  Cada producto define su propio umbral de stock mínimo. Cuando las
                  existencias alcanzan o caen por debajo de ese valor, Kora genera alertas en
                  Dashboard e Inventario.
                </p>
              </div>

              <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-(--fg-primary)">
                  <Boxes className="size-3.5 text-(--fg-muted)" />
                  Unidades y precisión de cantidades
                </div>
                <p className="text-xs leading-relaxed text-(--fg-secondary)">
                  Cada producto puede configurarse en unidades enteras o fraccionadas (hasta 4
                  decimales) según su presentación comercial (unidad, kg, litro, caja, etc.).
                </p>
              </div>
            </div>
          </>
        ) : (
          <div className="rounded-xl border border-(--warning-border) bg-(--warning-bg) p-4 text-xs leading-relaxed text-(--warning-fg)">
            El módulo de inventario no está habilitado en el plan actual de este negocio.
          </div>
        )}
      </Card>
    </div>
  );
}

/* ========================================================================== */
/* E. Apariencia                                                              */
/* ========================================================================== */
const APPEARANCE_OPTIONS: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  description: string;
  icon: typeof Sun;
}> = [
  {
    value: 'light',
    label: 'Claro',
    description: 'Superficies limpias con contraste alto para ambientes iluminados.',
    icon: Sun,
  },
  {
    value: 'dark',
    label: 'Oscuro',
    description: 'Paleta grafito neutra que reduce la fatiga visual en jornadas largas.',
    icon: Moon,
  },
  {
    value: 'system',
    label: 'Automático del sistema',
    description: 'Se adapta automáticamente a la preferencia de tu sistema operativo.',
    icon: Monitor,
  },
];

export function AppearanceSettingsSection() {
  const { theme, resolvedTheme, setTheme } = useTheme();

  const handleSelectTheme = (nextTheme: ThemePreference) => {
    if (nextTheme === theme) return;
    setTheme(nextTheme);
    const label =
      nextTheme === 'light'
        ? 'Claro'
        : nextTheme === 'dark'
          ? 'Oscuro'
          : 'Automático del sistema';
    notify.success('Apariencia actualizada', {
      description: `Tema configurado en modo ${label}.`,
    });
  };

  return (
    <Card className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-(--border-subtle) pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-(--fg-primary)">
              Tema de la interfaz
            </h2>
            <Badge variant="info">
              Activo: {resolvedTheme === 'dark' ? 'Oscuro' : 'Claro'}
            </Badge>
          </div>
          <p className="text-xs text-(--fg-secondary)">
            Esta preferencia se guarda automáticamente en este navegador y solo aplica a tu vista.
          </p>
        </div>
      </div>

      <div
        role="radiogroup"
        aria-label="Seleccionar tema de apariencia"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        {APPEARANCE_OPTIONS.map((option) => {
          const Icon = option.icon;
          const selected = theme === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => handleSelectTheme(option.value)}
              className={`flex flex-col items-start gap-3 rounded-xl border p-4 text-left transition-colors ${
                selected
                  ? 'border-(--border-strong) bg-(--bg-surface-subtle) ring-2 ring-(--focus-ring-soft)'
                  : 'border-(--border-subtle) bg-(--bg-surface) hover:border-(--border-strong)'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div
                  className={`grid size-9 place-items-center rounded-xl border ${
                    selected
                      ? 'border-(--border-strong) bg-(--bg-primary) text-(--fg-on-primary)'
                      : 'border-(--border-subtle) bg-(--bg-surface-subtle) text-(--fg-primary)'
                  }`}
                >
                  <Icon className="size-4" />
                </div>
                {selected && (
                  <span className="grid size-5 place-items-center rounded-full bg-(--bg-primary) text-(--fg-on-primary)">
                    <Check className="size-3" />
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold text-(--fg-primary)">
                  {option.label}
                </p>
                <p className="text-[11px] leading-relaxed text-(--fg-secondary)">
                  {option.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

/* ========================================================================== */
/* F. Seguridad y acceso                                                      */
/* ========================================================================== */
export interface SecurityAccessSectionProps {
  userFullName: string | null;
  userEmail: string;
  actorRole: AppRole;
}

export function SecurityAccessSection({
  userFullName,
  userEmail,
  actorRole,
}: SecurityAccessSectionProps) {
  const roleInfo = SETTINGS_ROLE_LABELS[actorRole];
  const isManager = actorRole === 'owner' || actorRole === 'admin';

  return (
    <div className="space-y-5">
      {/* Sesión actual */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-(--border-subtle) pb-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-(--fg-primary)">
              Tu sesión y permisos actuales
            </h2>
            <p className="text-xs text-(--fg-secondary)">
              Resumen de tu cuenta autenticada en este negocio.
            </p>
          </div>
          <Badge variant="info">{roleInfo.label}</Badge>
        </div>

        <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5 space-y-1">
            <dt className="flex items-center gap-1.5 text-[11px] text-(--fg-muted)">
              <UserCheck className="size-3.5" />
              Usuario conectado
            </dt>
            <dd className="font-semibold text-(--fg-primary)">
              {userFullName?.trim() || userEmail}
            </dd>
            <p className="font-mono text-[11px] text-(--fg-secondary)">{userEmail}</p>
          </div>

          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5 space-y-1">
            <dt className="flex items-center gap-1.5 text-[11px] text-(--fg-muted)">
              <Shield className="size-3.5" />
              Alcance de tu rol
            </dt>
            <dd className="font-semibold text-(--fg-primary)">{roleInfo.label}</dd>
            <p className="text-[11px] leading-relaxed text-(--fg-secondary)">
              {roleInfo.scope}
            </p>
          </div>
        </dl>
      </Card>

      {/* Accesos directos sin duplicar funcionalidad */}
      <Card className="p-5 sm:p-6 space-y-3">
        <div className="border-b border-(--border-subtle) pb-3">
          <h2 className="text-sm font-semibold text-(--fg-primary)">
            Accesos de seguridad y control
          </h2>
          <p className="mt-0.5 text-xs text-(--fg-secondary)">
            Administra tu contraseña personal, los miembros del equipo y el registro de auditoría
            desde sus módulos dedicados.
          </p>
        </div>

        <div className="divide-y divide-(--border-subtle) overflow-hidden rounded-xl border border-(--border-subtle)">
          <Link
            href="/perfil"
            className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-(--bg-surface-subtle)/60"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) text-(--fg-primary)">
                <KeyRound className="size-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-(--fg-primary)">
                  Mi perfil y cambio de contraseña
                </p>
                <p className="text-[11px] text-(--fg-secondary)">
                  Actualiza tu nombre personal o cambia tu propia contraseña de acceso.
                </p>
              </div>
            </div>
            <ArrowUpRight className="size-4 shrink-0 text-(--fg-muted)" />
          </Link>

          {isManager && (
            <Link
              href="/equipo"
              className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-(--bg-surface-subtle)/60"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) text-(--fg-primary)">
                  <Users className="size-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-(--fg-primary)">
                    Gestión de equipo y roles
                  </p>
                  <p className="text-[11px] text-(--fg-secondary)">
                    Invita integrantes, asigna roles operativos y revoca accesos al negocio.
                  </p>
                </div>
              </div>
              <ArrowUpRight className="size-4 shrink-0 text-(--fg-muted)" />
            </Link>
          )}

          {isManager && (
            <Link
              href="/bitacora"
              className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-(--bg-surface-subtle)/60"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) text-(--fg-primary)">
                  <History className="size-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-(--fg-primary)">
                    Bitácora de actividad
                  </p>
                  <p className="text-[11px] text-(--fg-secondary)">
                    Consulta el historial inmutable de cambios realizados en el negocio.
                  </p>
                </div>
              </div>
              <ArrowUpRight className="size-4 shrink-0 text-(--fg-muted)" />
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
}
