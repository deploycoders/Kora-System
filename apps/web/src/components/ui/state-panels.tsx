import type { ReactNode } from 'react';
import { AlertCircle, Inbox } from 'lucide-react';
import { cn } from './cn';

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center px-6 py-10 text-center',
        className
      )}
    >
      <div className="mb-3 flex size-10 items-center justify-center rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) text-(--fg-muted)">
        {icon ?? <Inbox className="size-4" strokeWidth={1.75} />}
      </div>
      <h4 className="text-sm font-semibold text-(--fg-primary)">{title}</h4>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-(--fg-secondary)">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'No se pudo cargar esta sección',
  description = 'Ocurrió un problema al consultar los datos. Intenta recargar en unos segundos.',
  action,
  className,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center rounded-[14px] border border-(--danger-border) bg-(--danger-bg) px-6 py-8 text-center',
        className
      )}
    >
      <div className="mb-2.5 flex size-9 items-center justify-center rounded-xl bg-(--bg-surface) text-(--danger-fg) border border-(--danger-border)">
        <AlertCircle className="size-4" strokeWidth={1.9} />
      </div>
      <h4 className="text-sm font-semibold text-(--danger-fg)">{title}</h4>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-(--fg-secondary)">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
