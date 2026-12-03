import { ActivityTableSkeleton, MetricCardSkeleton, Skeleton } from '@/components/ui';

export default function VentasLoading() {
  return (
    <div className="space-y-5" aria-label="Cargando módulo de Ventas y Notas">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-3.5 w-80" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-48 rounded-lg" />
          <Skeleton className="h-9 w-32 rounded-lg" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCardSkeleton featured />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
      </div>

      <ActivityTableSkeleton rows={6} />
    </div>
  );
}
