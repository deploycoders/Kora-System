'use client';

import { Toaster, toast } from 'sonner';
import { useTheme } from './theme-provider';

export function KoraToaster() {
  const { resolvedTheme } = useTheme();

  return (
    <Toaster
      theme={resolvedTheme}
      position="bottom-right"
      closeButton
      visibleToasts={4}
      duration={4200}
      toastOptions={{
        classNames: {
          toast:
            'rounded-xl border border-(--border-subtle) bg-(--bg-surface-elevated) text-(--fg-primary) shadow-(--shadow-floating) font-sans text-xs',
          title: 'font-semibold text-(--fg-primary)',
          description: 'text-(--fg-secondary)',
          actionButton:
            'bg-(--bg-primary) text-(--fg-on-primary) rounded-lg text-xs font-medium px-2.5 py-1',
          cancelButton:
            'bg-(--bg-secondary) text-(--fg-primary) rounded-lg text-xs font-medium px-2.5 py-1',
        },
      }}
    />
  );
}

/**
 * Helper semántico sobre Sonner para notificaciones breves y actualizaciones
 * de una misma operación (loading -> success/error mediante el mismo `id`).
 */
export const notify = {
  success: (message: string, options?: { description?: string; id?: string | number }) =>
    toast.success(message, options),
  error: (message: string, options?: { description?: string; id?: string | number }) =>
    toast.error(message, options),
  warning: (message: string, options?: { description?: string; id?: string | number }) =>
    toast.warning(message, options),
  info: (message: string, options?: { description?: string; id?: string | number }) =>
    toast.info(message, options),
  loading: (message: string, options?: { description?: string; id?: string | number }) =>
    toast.loading(message, options),
  dismiss: (id?: string | number) => toast.dismiss(id),
};
