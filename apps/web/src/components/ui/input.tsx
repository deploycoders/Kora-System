'use client';

import {
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from './cn';

const FIELD_BASE =
  'w-full rounded-[10px] border border-(--border-strong) bg-(--bg-surface) px-3 py-2 text-base sm:text-xs text-(--fg-primary) placeholder:text-(--fg-muted) transition-colors duration-150 focus:border-(--focus-ring) focus:outline-none focus:ring-2 focus:ring-(--focus-ring-soft) disabled:cursor-not-allowed disabled:bg-(--bg-surface-subtle) disabled:text-(--fg-disabled)';

const FIELD_ERROR =
  'border-(--danger-solid) focus:border-(--danger-solid) focus:ring-(--danger-bg)';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { hasError = false, className, ...props },
  ref
) {
  return (
    <input
      ref={ref}
      aria-invalid={hasError || undefined}
      className={cn(FIELD_BASE, 'min-h-[40px] sm:min-h-[36px]', hasError && FIELD_ERROR, className)}
      {...props}
    />
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { hasError = false, className, ...props },
  ref
) {
  return (
    <textarea
      ref={ref}
      aria-invalid={hasError || undefined}
      className={cn(FIELD_BASE, 'min-h-[84px] resize-y', hasError && FIELD_ERROR, className)}
      {...props}
    />
  );
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { hasError = false, className, children, ...props },
  ref
) {
  return (
    <select
      ref={ref}
      aria-invalid={hasError || undefined}
      className={cn(FIELD_BASE, 'min-h-[40px] sm:min-h-[36px]', hasError && FIELD_ERROR, className)}
      {...props}
    >
      {children}
    </select>
  );
});

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: ReactNode;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, className, id, ...props },
  ref
) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'inline-flex min-h-[32px] cursor-pointer items-center gap-2 text-xs text-(--fg-primary) select-none',
        props.disabled && 'cursor-not-allowed opacity-60',
        className
      )}
    >
      <input
        ref={ref}
        id={id}
        type="checkbox"
        className="size-4 rounded border border-(--border-strong) accent-(--bg-primary)"
        {...props}
      />
      {label && <span>{label}</span>}
    </label>
  );
});

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: ReactNode;
}

export const Radio = forwardRef<HTMLInputElement, RadioProps>(function Radio(
  { label, className, id, ...props },
  ref
) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'inline-flex min-h-[32px] cursor-pointer items-center gap-2 text-xs text-(--fg-primary) select-none',
        props.disabled && 'cursor-not-allowed opacity-60',
        className
      )}
    >
      <input
        ref={ref}
        id={id}
        type="radio"
        className="size-4 border border-(--border-strong) accent-(--bg-primary)"
        {...props}
      />
      {label && <span>{label}</span>}
    </label>
  );
});

export function Switch({
  checked,
  onCheckedChange,
  disabled = false,
  label,
  id,
  className,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <div className={cn('inline-flex items-center gap-2.5', className)}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
          checked ? 'bg-(--bg-primary)' : 'bg-(--border-strong)'
        )}
      >
        <span
          className={cn(
            'pointer-events-none block size-4 rounded-full bg-(--bg-surface) shadow-xs transition-transform duration-150',
            checked ? 'translate-x-4' : 'translate-x-0.5'
          )}
        />
      </button>
      {label && (
        <label htmlFor={id} className="cursor-pointer text-xs text-(--fg-primary) select-none">
          {label}
        </label>
      )}
    </div>
  );
}

export function FormField({
  label,
  htmlFor,
  required,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label
        htmlFor={htmlFor}
        className="block text-xs font-medium text-(--fg-secondary)"
      >
        {label}
        {required && (
          <span className="ml-0.5 text-(--danger-fg)" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-[11px] font-medium text-(--danger-fg)">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[11px] text-(--fg-muted)">{hint}</p>
      ) : null}
    </div>
  );
}
