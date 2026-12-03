import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export type BadgeVariant = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  success:
    'bg-(--success-bg) text-(--success-fg) border-(--success-border)',
  warning:
    'bg-(--warning-bg) text-(--warning-fg) border-(--warning-border)',
  danger:
    'bg-(--danger-bg) text-(--danger-fg) border-(--danger-border)',
  info:
    'bg-(--info-bg) text-(--info-fg) border-(--info-border)',
  neutral:
    'bg-(--bg-surface-subtle) text-(--fg-secondary) border-(--border-subtle)',
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  success: 'bg-(--success-dot)',
  warning: 'bg-(--warning-dot)',
  danger: 'bg-(--danger-dot)',
  info: 'bg-(--info-dot)',
  neutral: 'bg-(--fg-muted)',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  dot?: boolean;
  children: ReactNode;
}

/**
 * Etiqueta compacta informativa (no interactiva).
 * Utiliza esquinas moderadas (5px) para no confundirse con botones tipo píldora.
 */
export function Badge({
  variant = 'neutral',
  dot = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[5px] border px-1.5 py-0.5 text-[11px] font-medium leading-4 tracking-[0.005em] whitespace-nowrap select-none tabular-nums',
        VARIANT_CLASSES[variant],
        className
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn('size-1.5 rounded-[2px] shrink-0', DOT_CLASSES[variant])}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
