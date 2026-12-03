import type { HTMLAttributes } from 'react';
import { cn } from './cn';

export type CardVariant = 'default' | 'subtle' | 'hero' | 'flat';

const CARD_VARIANTS: Record<CardVariant, string> = {
  default:
    'border border-(--border-subtle) bg-(--bg-surface) text-(--fg-primary) shadow-(--shadow-card)',
  subtle:
    'border border-(--border-subtle) bg-(--bg-surface-subtle) text-(--fg-primary)',
  hero:
    'border border-(--border-hero) bg-(--bg-hero) text-(--fg-hero) shadow-(--shadow-card)',
  flat:
    'border border-(--border-subtle) bg-(--bg-surface) text-(--fg-primary)',
};

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
}

export function Card({
  variant = 'default',
  className,
  ...props
}: CardProps) {
  return (
    <div
      className={cn('rounded-xl', CARD_VARIANTS[variant], className)}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-b border-(--border-subtle) px-5 py-3.5',
        className
      )}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  ...props
}: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn(
        'text-[14px] font-semibold tracking-[-0.01em] text-(--fg-primary)',
        className
      )}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn('text-xs text-(--fg-secondary)', className)}
      {...props}
    />
  );
}

export function CardContent({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5', className)} {...props} />;
}

export function CardFooter({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 border-t border-(--border-subtle) px-5 py-3',
        className
      )}
      {...props}
    />
  );
}
