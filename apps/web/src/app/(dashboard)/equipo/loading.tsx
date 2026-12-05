import {
  ActivityTableSkeleton,
  MetricCardSkeleton,
  Skeleton,
} from '@/components/ui';

export default function EquipoLoading() {
  return (
    <div className="space-y-5" aria-label="Cargando módulo de Equipo">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-36 rounded-lg" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCardSkeleton featured />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--border-subtle) pb-3">
        <Skeleton className="h-9 w-72 rounded-lg" />
        <Skeleton className="h-3.5 w-36" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-72 rounded-lg" />
        <Skeleton className="h-9 w-48 rounded-lg" />
        <Skeleton className="h-9 w-44 rounded-lg" />
      </div>

      <ActivityTableSkeleton rows={5} />
    </div>
  );
}
