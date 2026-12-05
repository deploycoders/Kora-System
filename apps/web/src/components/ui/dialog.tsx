'use client';

import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';
import { Button } from './button';
import { cn } from './cn';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useDialogFocusAndScroll({
  open,
  panelRef,
  onOpenChange,
  closeOnEscape,
  preferCancelButton = false,
}: {
  open: boolean;
  panelRef: RefObject<HTMLDivElement | null>;
  onOpenChange: (open: boolean) => void;
  closeOnEscape: boolean;
  preferCancelButton?: boolean;
}) {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  const closeOnEscapeRef = useRef(closeOnEscape);

  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
    closeOnEscapeRef.current = closeOnEscape;
  }, [onOpenChange, closeOnEscape]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      const preferred = preferCancelButton
        ? panel.querySelector<HTMLElement>('[data-dialog-initial-focus]') ??
        focusables[0] ??
        panel
        : panel.querySelector<HTMLElement>('[autofocus]') ??
        panel.querySelector<HTMLElement>(
          'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled])'
        ) ??
        focusables[0] ??
        panel;
      preferred?.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && closeOnEscapeRef.current) {
        event.preventDefault();
        onOpenChangeRef.current(false);
        return;
      }
      if (event.key === 'Tab' && panel) {
        const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
        if (nodes.length === 0) return;
        const first = nodes[0]!;
        const last = nodes[nodes.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus();
    };
  }, [open, panelRef, preferCancelButton]);
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  closeOnEscape = true,
  closeOnOverlayClick = true,
  maxWidthClassName = 'max-w-lg',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  closeOnEscape?: boolean;
  closeOnOverlayClick?: boolean;
  maxWidthClassName?: string;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useDialogFocusAndScroll({
    open,
    panelRef,
    onOpenChange,
    closeOnEscape,
  });

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="presentation"
    >
      <div
        className="fixed inset-0 bg-(--bg-overlay) backdrop-blur-[2px] kora-animate-fade"
        onClick={() => {
          if (closeOnOverlayClick) onOpenChange(false);
        }}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          'relative z-10 flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-(--border-subtle) bg-(--bg-surface-elevated) text-(--fg-primary) shadow-(--shadow-modal) sm:rounded-2xl kora-animate-panel',
          maxWidthClassName
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-(--border-subtle) px-6 pt-5 pb-4">
          <div className="min-w-0 space-y-1">
            <h2
              id={titleId}
              className="text-base font-semibold leading-snug tracking-[-0.015em] text-(--fg-primary)"
            >
              {title}
            </h2>
            {description && (
              <p
                id={descriptionId}
                className="text-[13px] leading-relaxed text-(--fg-secondary)"
              >
                {description}
              </p>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Cerrar diálogo"
            onClick={() => onOpenChange(false)}
            className="-mr-2 -mt-1 size-8 shrink-0 text-(--fg-muted) hover:text-(--fg-primary)"
          >
            <X className="size-4" />
          </Button>
        </div>

        <div className="overflow-y-auto px-6 py-5 text-sm">{children}</div>

        {footer && (
          <div className="flex flex-col-reverse gap-2 border-t border-(--border-subtle) bg-(--bg-surface-subtle)/60 px-6 py-4 sm:flex-row sm:items-center sm:justify-end">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  note,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  destructive = false,
  loading = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  note?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useDialogFocusAndScroll({
    open,
    panelRef,
    onOpenChange,
    closeOnEscape: !loading,
    preferCancelButton: true,
  });

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="presentation"
    >
      <div
        className="fixed inset-0 bg-(--bg-overlay) backdrop-blur-[2px] kora-animate-fade"
        onClick={() => {
          if (!loading) onOpenChange(false);
        }}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        className="relative z-10 flex w-full max-w-110 flex-col overflow-hidden rounded-t-2xl border border-(--border-subtle) bg-(--bg-surface-elevated) text-(--fg-primary) shadow-(--shadow-modal) sm:rounded-2xl kora-animate-panel"
      >
        <div className="px-6 pt-6 pb-5">
          <div className="flex items-start gap-3.5">
            <div
              aria-hidden="true"
              className={cn(
                'grid size-10 shrink-0 place-items-center rounded-xl border',
                destructive
                  ? 'border-(--danger-border) bg-(--danger-bg) text-(--danger-fg)'
                  : 'border-(--border-subtle) bg-(--bg-surface-subtle) text-(--fg-primary)'
              )}
            >
              {destructive ? (
                <AlertTriangle className="size-4.5" />
              ) : (
                <HelpCircle className="size-4.5" />
              )}
            </div>

            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex items-start justify-between gap-3">
                <h2
                  id={titleId}
                  className="text-base font-semibold leading-snug tracking-[-0.015em] text-(--fg-primary)"
                >
                  {title}
                </h2>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={loading}
                  aria-label="Cerrar diálogo"
                  onClick={() => onOpenChange(false)}
                  className="-mr-2 -mt-1.5 size-7 shrink-0 text-(--fg-muted) hover:text-(--fg-primary)"
                >
                  <X className="size-4" />
                </Button>
              </div>

              <p
                id={descriptionId}
                className="mt-2 text-[13px] leading-relaxed text-(--fg-secondary)"
              >
                {description}
              </p>

              {note && (
                <p className="mt-3 rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) px-3 py-2 text-xs leading-relaxed text-(--fg-muted)">
                  {note}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-(--border-subtle) bg-(--bg-surface-subtle)/60 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            data-dialog-initial-focus=""
            disabled={loading}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={destructive ? 'destructive' : 'primary'}
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
