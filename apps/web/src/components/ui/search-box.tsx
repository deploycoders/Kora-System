'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Loader2, Search, X } from 'lucide-react';
import {
  filterItemsByNormalizedQuery,
  normalizeSearchText,
} from '@/lib/search/normalize-search';
import { cn } from './cn';

export type SearchSuggestion<T = unknown> = {
  id: string;
  label: string;
  secondary?: string;
  meta?: string;
  item: T;
};

export function useDebouncedValue<T>(value: T, delayMs: number = 280): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export function SearchBox<T>({
  value,
  onChange,
  onDebouncedChange,
  debounceMs = 280,
  placeholder = 'Buscar...',
  ariaLabel = 'Buscar',
  suggestions = [],
  onSelectSuggestion,
  loading = false,
  emptyMessage = 'No se encontraron coincidencias.',
  maxSuggestions = 6,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  onDebouncedChange?: (debouncedValue: string) => void;
  debounceMs?: number;
  placeholder?: string;
  ariaLabel?: string;
  suggestions?: readonly SearchSuggestion<T>[];
  onSelectSuggestion?: (suggestion: SearchSuggestion<T>) => void;
  loading?: boolean;
  emptyMessage?: string;
  maxSuggestions?: number;
  className?: string;
}) {
  const [isFocused, setIsFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const debouncedValue = useDebouncedValue(value, debounceMs);

  useEffect(() => {
    onDebouncedChange?.(debouncedValue);
  }, [debouncedValue, onDebouncedChange]);

  const filteredSuggestions = useMemo(() => {
    if (!onSelectSuggestion || !normalizeSearchText(value)) return [];
    return filterItemsByNormalizedQuery(
      suggestions,
      value,
      (s) => `${s.label} ${s.secondary ?? ''} ${s.meta ?? ''}`
    ).slice(0, maxSuggestions);
  }, [suggestions, value, maxSuggestions, onSelectSuggestion]);

  const showDropdown = Boolean(
    isFocused && onSelectSuggestion && normalizeSearchText(value).length > 0
  );

  useEffect(() => {
    setActiveIndex(-1);
  }, [value]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      if (value && !showDropdown) {
        onChange('');
      }
      setIsFocused(false);
      setActiveIndex(-1);
      return;
    }
    if (!showDropdown || filteredSuggestions.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filteredSuggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) =>
        prev <= 0 ? filteredSuggestions.length - 1 : prev - 1
      );
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      const chosen = filteredSuggestions[activeIndex];
      if (chosen) {
        onSelectSuggestion?.(chosen);
        setIsFocused(false);
      }
    }
  };

  return (
    <div ref={rootRef} className={cn('relative w-full', className)}>
      <div className="relative flex items-center">
        <span
          className="pointer-events-none absolute left-2.5 text-(--fg-muted)"
          aria-hidden="true"
        >
          {loading ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Search className="size-3.5" strokeWidth={1.85} />
          )}
        </span>

        <input
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          role={onSelectSuggestion ? 'combobox' : 'searchbox'}
          aria-label={ariaLabel}
          aria-expanded={onSelectSuggestion ? showDropdown : undefined}
          aria-controls={showDropdown ? listboxId : undefined}
          aria-activedescendant={
            showDropdown && activeIndex >= 0
              ? `${listboxId}-opt-${activeIndex}`
              : undefined
          }
          value={value}
          onFocus={() => setIsFocused(true)}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="h-8.5 w-full appearance-none rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) pl-8 pr-8 text-base sm:text-xs text-(--fg-primary) placeholder:text-(--fg-muted) outline-none shadow-none ring-0 transition-[border-color,background-color] duration-150 hover:bg-(--bg-surface) focus:border-(--fg-secondary) focus:bg-(--bg-surface) focus:outline-none focus-visible:border-(--fg-secondary) focus-visible:outline-none focus-visible:ring-0 [&::-webkit-search-cancel-button]:hidden"
        />

        {value && (
          <button
            type="button"
            aria-label="Limpiar búsqueda"
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
            }}
            className="absolute right-1.5 inline-flex size-6 items-center justify-center rounded-md text-(--fg-muted) hover:bg-(--border-subtle) hover:text-(--fg-primary) transition-colors"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-50 mt-1.5 origin-top overflow-hidden rounded-xl border border-(--border-subtle) bg-(--bg-surface-elevated) shadow-(--shadow-floating) kora-animate-panel"
        >
          {loading ? (
            <div className="flex items-center gap-2 px-3.5 py-3 text-xs text-(--fg-muted)">
              <Loader2 className="size-3.5 animate-spin" />
              Buscando...
            </div>
          ) : filteredSuggestions.length > 0 ? (
            <ul className="max-h-64 overflow-y-auto py-1">
              {filteredSuggestions.map((item, idx) => {
                const active = idx === activeIndex;
                return (
                  <li
                    key={item.id}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={active}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      onSelectSuggestion?.(item);
                      setIsFocused(false);
                    }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={cn(
                      'flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-xs transition-colors',
                      active
                        ? 'bg-(--bg-surface-subtle) text-(--fg-primary)'
                        : 'text-(--fg-secondary)'
                    )}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-(--fg-primary)">
                        {item.label}
                      </div>
                      {item.secondary && (
                        <div className="truncate text-[11px] text-(--fg-muted)">
                          {item.secondary}
                        </div>
                      )}
                    </div>
                    {item.meta && (
                      <span className="shrink-0 font-mono text-[11px] font-medium tabular-nums text-(--fg-secondary)">
                        {item.meta}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="px-3.5 py-3 text-xs text-(--fg-muted)">
              {emptyMessage}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
