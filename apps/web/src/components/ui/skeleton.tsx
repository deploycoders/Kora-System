import type { HTMLAttributes } from 'react';
import { cn } from './cn';

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn('kora-skeleton rounded-md', className)}
      {...props}
    />
  );
}

/**
 * Esqueleto para la métrica protagonista de Ventas + barra de tendencia 7 días.
 */
export function HeroMetricSkeleton() {
  const barHeights = ['h-6', 'h-10', 'h-8', 'h-14', 'h-9', 'h-12', 'h-16'];
  return (
    <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-5 flex flex-col justify-between gap-5">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2.5">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-9 w-40" />
          <div className="flex items-center gap-3">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3.5 w-28" />
          </div>
        </div>
        <Skeleton className="h-7 w-24 rounded-md" />
      </div>

      <div className="border-t border-(--border-subtle) pt-4 space-y-2">
        <div className="flex items-center justify-between">
          <Skeleton className="h-3 w-36" />
          <Skeleton className="h-3 w-20" />
        </div>
        <div className="grid grid-cols-7 items-end gap-2 h-16 pt-2">
          {barHeights.map((heightClass, idx) => (
            <Skeleton key={idx} className={cn('w-full rounded-sm', heightClass)} />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Esqueleto para el widget operativo de Caja y desglose por canal.
 */
export function CashWidgetSkeleton() {
  return (
    <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-5 flex flex-col justify-between gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-6 w-32" />
        </div>
        <Skeleton className="h-5 w-16 rounded-[5px]" />
      </div>

      <div className="divide-y divide-(--border-subtle) border-y border-(--border-subtle)">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div key={idx} className="flex items-center justify-between py-2.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3.5 w-20" />
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <Skeleton className="h-3 w-36" />
        <Skeleton className="h-7 w-24 rounded-lg" />
      </div>
    </div>
  );
}

/**
 * Esqueleto para las tiras compactas apiladas de telemetría (Tasa BCV + Stock).
 */
export function CompactTelemetrySkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-1">
      {Array.from({ length: 2 }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-4 flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="size-7 rounded-lg" />
          </div>
          <Skeleton className="h-6 w-28" />
          <div className="flex items-center justify-between">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-3 w-12" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Esqueleto para tarjetas de visualización / distribución (métodos de pago o top productos).
 */
export function ChartSkeleton({ rows = 4 }: { rows?: number }) {
  const widths = ['w-11/12', 'w-4/5', 'w-3/5', 'w-2/5'];
  return (
    <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) overflow-hidden">
      <div className="flex items-center justify-between border-b border-(--border-subtle) px-5 py-3.5">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-28" />
        </div>
        <Skeleton className="h-5 w-16 rounded-[5px]" />
      </div>
      <div className="p-5 space-y-3.5">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-3 w-16" />
            </div>
            <Skeleton className={cn('h-2 rounded-sm', widths[idx % widths.length])} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Esqueleto de alertas de reposición con barras de proporción.
 */
export function AlertsListSkeleton({ items = 4 }: { items?: number }) {
  return (
    <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) overflow-hidden">
      <div className="flex items-center justify-between border-b border-(--border-subtle) px-5 py-3.5">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-44" />
        </div>
        <Skeleton className="h-7 w-20 rounded-lg" />
      </div>
      <div className="divide-y divide-(--border-subtle)">
        {Array.from({ length: items }).map((_, idx) => (
          <div key={idx} className="px-5 py-3.5 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5 flex-1">
                <Skeleton className="h-3.5 w-3/5" />
                <Skeleton className="h-3 w-2/5" />
              </div>
              <Skeleton className="h-5 w-12 rounded-[5px]" />
            </div>
            <Skeleton className="h-1.5 w-full rounded-sm" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Esqueleto para tabla de actividad comercial con buscador integrado.
 */
export function ActivityTableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--border-subtle) px-5 py-3.5">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-3 w-56" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8.5 w-48 rounded-lg" />
          <Skeleton className="h-8 w-20 rounded-lg" />
        </div>
      </div>
      <div className="divide-y divide-(--border-subtle)">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div
            key={rowIdx}
            className="grid grid-cols-4 items-center gap-3 px-5 py-3.5"
          >
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-12" />
              <Skeleton className="h-2.5 w-24" />
            </div>
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-5 w-20 rounded-[5px]" />
            <Skeleton className="ml-auto h-3.5 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function MetricCardSkeleton({ featured = false }: { featured?: boolean }) {
  return (
    <div
      className={cn(
        'rounded-xl border p-5 space-y-3',
        featured
          ? 'border-(--border-hero) bg-(--bg-hero)'
          : 'border-(--border-subtle) bg-(--bg-surface)'
      )}
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="size-8 rounded-lg" />
      </div>
      <Skeleton className="h-7 w-28" />
      <Skeleton className="h-3 w-36" />
    </div>
  );
}

export function TableSkeleton({
  rows = 5,
  columns = 4,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) overflow-hidden">
      <div className="flex items-center justify-between border-b border-(--border-subtle) px-5 py-3.5">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-7 w-24 rounded-lg" />
      </div>
      <div className="divide-y divide-(--border-subtle)">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div
            key={rowIdx}
            className="grid gap-3 px-5 py-3.5"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: columns }).map((__, colIdx) => (
              <Skeleton
                key={colIdx}
                className={cn('h-3.5', colIdx === columns - 1 ? 'ml-auto w-16' : 'w-4/5')}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ListSkeleton({ items = 4 }: { items?: number }) {
  return <AlertsListSkeleton items={items} />;
}

export function FormSkeleton({ fields = 4 }: { fields?: number }) {
  return (
    <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-5 space-y-4">
      <Skeleton className="h-4 w-44" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {Array.from({ length: fields }).map((_, idx) => (
          <div key={idx} className="space-y-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
        ))}
      </div>
      <Skeleton className="h-9 w-32 rounded-lg" />
    </div>
  );
}

export function NavSkeleton({ items = 6 }: { items?: number }) {
  return (
    <div className="space-y-1.5 px-3 py-2">
      {Array.from({ length: items }).map((_, idx) => (
        <div key={idx} className="flex items-center gap-2.5 px-2.5 py-2">
          <Skeleton className="size-4 rounded" />
          <Skeleton className="h-3.5 w-28" />
        </div>
      ))}
    </div>
  );
}

/**
 * Esqueleto compuesto del Dashboard con geometría exacta del layout fluido de 12 columnas.
 */
export function DashboardSkeleton() {
  return (
    <div className="space-y-5" aria-label="Cargando resumen operativo">
      {/* Encabezado */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-6 w-52" />
          <Skeleton className="h-3.5 w-64" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-28 rounded-lg" />
          <Skeleton className="h-9 w-24 rounded-lg" />
          <Skeleton className="h-9 w-24 rounded-lg" />
        </div>
      </div>

      {/* Banda superior asimétrica de 12 columnas */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-5 2xl:col-span-6">
          <HeroMetricSkeleton />
        </div>
        <div className="xl:col-span-4 2xl:col-span-3">
          <CashWidgetSkeleton />
        </div>
        <div className="xl:col-span-3">
          <CompactTelemetrySkeleton />
        </div>
      </div>

      {/* Banda operativa inferior de 12 columnas */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7 2xl:col-span-8">
          <ActivityTableSkeleton rows={5} />
        </div>
        <div className="xl:col-span-5 2xl:col-span-4 space-y-5">
          <AlertsListSkeleton items={3} />
          <ChartSkeleton rows={3} />
        </div>
      </div>
    </div>
  );
}
