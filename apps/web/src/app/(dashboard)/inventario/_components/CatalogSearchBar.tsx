'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  buildInventoryQueryHref,
  type InventoryStockFilter,
} from '@/lib/inventory/catalog-filters';

const STOCK_OPTIONS: ReadonlyArray<{ value: InventoryStockFilter; label: string }> = [
  { value: 'all', label: 'Todo el stock' },
  { value: 'low', label: 'Stock bajo' },
  { value: 'out', label: 'Sin stock (0)' },
];

export default function CatalogSearchBar({
  initialQuery,
  activeCategory,
  activeStock,
  totalMatches,
}: {
  initialQuery: string;
  activeCategory: string;
  activeStock: InventoryStockFilter;
  totalMatches: number;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const lastCommittedRef = useRef(initialQuery);

  useEffect(() => {
    setQuery(initialQuery);
    lastCommittedRef.current = initialQuery;
  }, [initialQuery]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === lastCommittedRef.current) return;

    const timer = setTimeout(() => {
      lastCommittedRef.current = trimmed;
      router.replace(
        buildInventoryQueryHref({
          q: trimmed,
          category: activeCategory,
          stock: activeStock,
        }),
        { scroll: false }
      );
    }, 300);

    return () => clearTimeout(timer);
  }, [query, activeCategory, activeStock, router]);

  const handleStockChange = (nextStock: InventoryStockFilter) => {
    router.replace(
      buildInventoryQueryHref({
        q: query.trim(),
        category: activeCategory,
        stock: nextStock,
      }),
      { scroll: false }
    );
  };

  const handleClearSearch = () => {
    setQuery('');
    lastCommittedRef.current = '';
    router.replace(
      buildInventoryQueryHref({
        q: '',
        category: activeCategory,
        stock: activeStock,
      }),
      { scroll: false }
    );
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-1 items-center gap-2">
        <label htmlFor="inventory-search" className="sr-only">
          Buscar producto por nombre o SKU
        </label>
        <input
          id="inventory-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar por nombre o SKU..."
          className="w-full max-w-md rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={handleClearSearch}
            className="rounded border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
          >
            Limpiar
          </button>
        )}
        <span className="hidden text-[11px] text-slate-500 md:inline">
          {totalMatches} {totalMatches === 1 ? 'producto' : 'productos'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {STOCK_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => handleStockChange(option.value)}
            className={`rounded border px-2.5 py-1 transition ${
              activeStock === option.value
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
