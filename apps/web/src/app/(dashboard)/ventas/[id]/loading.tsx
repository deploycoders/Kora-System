import { ActivityTableSkeleton, Skeleton } from '@/components/ui';

export default function DeliveryNoteDetailLoading() {
  return (
    <div className="space-y-5" aria-label="Cargando detalle de nota de entrega">
      <div className="space-y-2">
        <Skeleton className="h-3.5 w-36" />
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-3.5 w-80" />
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8 space-y-5">
          <ActivityTableSkeleton rows={4} />
          <ActivityTableSkeleton rows={2} />
        </div>
        <div className="xl:col-span-4 space-y-5">
          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-5 space-y-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-3.5 w-32" />
          </div>
          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-5 space-y-3">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
