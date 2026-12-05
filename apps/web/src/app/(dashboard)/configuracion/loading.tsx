import { Card, Skeleton } from '@/components/ui';

export default function ConfiguracionLoading() {
  return (
    <div className="space-y-5" aria-label="Cargando Configuración">
      <div className="space-y-2">
        <Skeleton className="h-6 w-36" />
        <Skeleton className="h-3.5 w-96 max-w-full" />
      </div>

      <div className="lg:hidden">
        <Skeleton className="h-10 w-full rounded-lg" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <div className="hidden space-y-1.5 lg:block">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-10 w-full rounded-xl" />
          ))}
        </div>

        <div className="space-y-5">
          <Card className="p-6 space-y-5">
            <div className="space-y-2 border-b border-(--border-subtle) pb-4">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-3.5 w-72 max-w-full" />
            </div>
            <div className="space-y-4 max-w-xl">
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-9 w-full rounded-lg" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-44" />
                <Skeleton className="h-9 w-full rounded-lg" />
              </div>
              <Skeleton className="h-9 w-36 rounded-lg" />
            </div>
          </Card>

          <Card className="p-6 space-y-4">
            <Skeleton className="h-5 w-52" />
            <Skeleton className="h-20 w-full rounded-xl" />
          </Card>
        </div>
      </div>
    </div>
  );
}
