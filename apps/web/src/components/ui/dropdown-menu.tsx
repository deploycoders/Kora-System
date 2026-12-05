
'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from './cn';

type DropdownMenuProps = {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  children: (props: { close: () => void }) => ReactNode;
  align?: 'left' | 'right';
  panelClassName?: string;
};

type Position = {
  top: number;
  left: number;
  placement: 'top' | 'bottom';
};

const VIEWPORT_PADDING = 12;
const MENU_GAP = 6;

export function DropdownMenu({
  trigger,
  children,
  align = 'right',
  panelClassName,
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setPosition(null);
  }, []);

  const toggle = useCallback(() => {
    setOpen((previous) => !previous);
  }, []);

  const updatePosition = useCallback(() => {
    const triggerElement = triggerRef.current;
    const panelElement = panelRef.current;

    if (!triggerElement || !panelElement) return;

    const triggerRect = triggerElement.getBoundingClientRect();
    const panelRect = panelElement.getBoundingClientRect();

    const spaceBelow = window.innerHeight - triggerRect.bottom;
    const spaceAbove = triggerRect.top;

    const shouldOpenAbove =
      spaceBelow < panelRect.height + MENU_GAP + VIEWPORT_PADDING &&
      spaceAbove > spaceBelow;

    const placement = shouldOpenAbove ? 'top' : 'bottom';

    const top = shouldOpenAbove
      ? Math.max(
        VIEWPORT_PADDING,
        triggerRect.top - panelRect.height - MENU_GAP
      )
      : Math.min(
        window.innerHeight - panelRect.height - VIEWPORT_PADDING,
        triggerRect.bottom + MENU_GAP
      );

    let left =
      align === 'right'
        ? triggerRect.right - panelRect.width
        : triggerRect.left;

    left = Math.max(
      VIEWPORT_PADDING,
      Math.min(
        left,
        window.innerWidth - panelRect.width - VIEWPORT_PADDING
      )
    );

    setPosition({ top, left, placement });
  }, [align]);

  useLayoutEffect(() => {
    if (!open || !mounted) return;

    updatePosition();

    const handleScroll = () => updatePosition();
    const handleResize = () => updatePosition();

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    const resizeObserver = new ResizeObserver(updatePosition);

    if (panelRef.current) {
      resizeObserver.observe(panelRef.current);
    }

    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
    };
  }, [open, mounted, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;

      if (
        rootRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }

      close();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, close]);

  return (
    <div ref={rootRef} className="inline-flex">
      <div ref={triggerRef}>
        {trigger({ open, toggle })}
      </div>

      {open &&
        mounted &&
        createPortal(
          <div
            ref={panelRef}
            role="menu"
            style={{
              position: 'fixed',
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              visibility: position ? 'visible' : 'hidden',
            }}
            className={cn(
              'z-100 min-w-57 max-w-[calc(100vw-1.5rem)] rounded-xl border border-(--border-subtle) bg-(--bg-surface-elevated) p-1.5 text-(--fg-primary) shadow-(--shadow-floating) kora-animate-panel',
              position?.placement === 'top'
                ? 'origin-bottom'
                : 'origin-top',
              panelClassName
            )}
          >
            {children({ close })}
          </div>,
          document.body
        )}
    </div>
  );
}
