import {
  ActivityTableSkeleton,
  MetricCardSkeleton,
  Skeleton,
} from '@/components/ui';

export default function ProductDetailLoading() {
  return (
    <div className="space-y-5" aria-label="Cargando detalle de producto">
      <Skeleton className="h-4 w-36" />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-5 w-20 rounded-[5px]" />
            <Skeleton className="h-5 w-24 rounded-[5px]" />
          </div>
          <Skeleton className="h-3.5 w-64" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-36 rounded-lg" />
          <Skeleton className="h-9 w-28 rounded-lg" />
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCardSkeleton featured />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
      </div>

      <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-5 space-y-4">
        <Skeleton className="h-4 w-44" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="space-y-1.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-4 w-32" />
            </div>
          ))}
        </div>
      </div>

      <ActivityTableSkeleton rows={5} />
    </div>
  );
}
