import {
  Card,
  MetricCardSkeleton,
  Skeleton,
} from '@/components/ui';

export default function BitacoraLoading() {
  return (
    <div className="space-y-5" aria-label="Cargando Bitácora">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </div>
        <Skeleton className="h-8 w-28 rounded-lg" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCardSkeleton featured />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
      </div>

      <Card className="p-4 space-y-3">
        <Skeleton className="h-8 w-96 max-w-full rounded-lg" />
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
          <Skeleton className="h-9 sm:col-span-2 lg:col-span-5 rounded-lg" />
          <Skeleton className="h-9 lg:col-span-4 rounded-lg" />
          <Skeleton className="h-9 lg:col-span-3 rounded-lg" />
        </div>
      </Card>

      <div className="space-y-2.5">
        <Skeleton className="h-4 w-24" />
        <Card className="divide-y divide-(--border-subtle)">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex items-start gap-3.5 px-4 py-3.5">
              <Skeleton className="size-9 shrink-0 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-3/4 max-w-md" />
                <Skeleton className="h-3 w-1/2 max-w-xs" />
                <Skeleton className="h-4 w-28 rounded-md" />
              </div>
              <Skeleton className="h-3 w-12" />
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
