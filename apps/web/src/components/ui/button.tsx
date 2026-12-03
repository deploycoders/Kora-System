'use client';

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from './cn';
import { Tooltip, type TooltipSide } from './tooltip';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  tooltip?: ReactNode;
  tooltipSide?: TooltipSide;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-(--bg-primary) text-(--fg-on-primary) border border-transparent hover:bg-(--bg-primary-hover) shadow-[0_1px_2px_rgba(0,0,0,0.08)]',
  secondary:
    'bg-(--bg-surface) text-(--fg-primary) border border-(--border-strong) hover:bg-(--bg-surface-subtle)',
  tertiary:
    'bg-(--bg-surface-subtle) text-(--fg-primary) border border-(--border-subtle) hover:border-(--border-strong) hover:bg-(--bg-secondary-hover)',
  ghost:
    'bg-transparent text-(--fg-secondary) border border-transparent hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)',
  destructive:
    'bg-(--danger-solid) text-white border border-transparent hover:bg-(--danger-solid-hover) shadow-[0_1px_2px_rgba(220,38,38,0.18)]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-2.5 text-xs gap-1.5 rounded-lg',
  md: 'h-9 px-3.5 text-xs font-medium gap-1.5 rounded-lg',
  lg: 'h-10 px-4 text-sm font-medium gap-2 rounded-lg',
  icon: 'h-9 w-9 p-0 rounded-lg shrink-0',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    disabled,
    tooltip,
    tooltipSide = 'top',
    className,
    children,
    type = 'button',
    ...props
  },
  ref
) {
  const isDisabled = Boolean(disabled || loading);

  const buttonNode = (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        'kora-pressable inline-flex items-center justify-center font-medium select-none whitespace-nowrap disabled:pointer-events-none disabled:opacity-45',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    >
      {loading && <Loader2 className="size-3.5 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );

  if (tooltip) {
    return (
      <Tooltip content={tooltip} side={tooltipSide}>
        {buttonNode}
      </Tooltip>
    );
  }

  return buttonNode;
});
