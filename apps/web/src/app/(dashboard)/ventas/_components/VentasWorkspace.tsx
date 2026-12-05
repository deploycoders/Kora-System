'use client';

import { useState } from 'react';
import { History, Plus, ShoppingCart } from 'lucide-react';
import type { CustomerRow, ProductCategoryRow, ProductRow } from '@kora/db';
import { Badge, Button, cn } from '@/components/ui';
import type { DeliveryNoteListRow } from '../_lib/sales-helpers';
import DeliveryNoteForm from './DeliveryNoteForm';
import SalesHistoryView from './SalesHistoryView';

export type VentasTabMode = 'historial' | 'nueva';

export default function VentasWorkspace({
  initialMode = 'historial',
  notes,
  products,
  categories,
  customers,
  customersEnabled,
  defaultIva,
  defaultBcvRate,
  defaultBcvRateSource,
  defaultBcvRateDate,
  canOverrideRate,
  canSell,
  canVoid,
  hasOpenCash,
}: {
  initialMode?: VentasTabMode;
  notes: DeliveryNoteListRow[];
  products: ProductRow[];
  categories: ProductCategoryRow[];
  customers: CustomerRow[];
  customersEnabled: boolean;
  defaultIva: number;
  defaultBcvRate?: number;
  defaultBcvRateSource?: string;
  defaultBcvRateDate?: string;
  canOverrideRate: boolean;
  canSell: boolean;
  canVoid: boolean;
  hasOpenCash: boolean;
}) {
  const [mode, setMode] = useState<VentasTabMode>(
    canSell && initialMode === 'nueva' ? 'nueva' : 'historial'
  );

  return (
    <div className="space-y-5">
      {/* Cabecera operativa de Ventas y Notas */}
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary) sm:text-[22px]">
              Ventas y notas de entrega
            </h1>
            <Badge variant={hasOpenCash ? 'success' : 'warning'} dot>
              {hasOpenCash ? 'Caja activa' : 'Caja cerrada'}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-(--fg-secondary)">
            {mode === 'nueva'
              ? 'Punto de venta rápido: selecciona productos del catálogo, define los pagos y emite la nota.'
              : 'Consulta, filtra e inspecciona las notas de entrega emitidas en el negocio.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector limpio entre Historial y Nueva venta POS */}
          {canSell && (
            <div
              role="tablist"
              aria-label="Modo de trabajo en Ventas"
              className="inline-flex items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'historial'}
                onClick={() => setMode('historial')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  mode === 'historial'
                    ? 'bg-(--bg-surface) text-(--fg-primary) shadow-xs'
                    : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                )}
              >
                <History className="size-3.5" />
                Historial
                <span className="font-mono text-[11px] text-(--fg-muted)">({notes.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'nueva'}
                onClick={() => setMode('nueva')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  mode === 'nueva'
                    ? 'bg-(--bg-surface) text-(--fg-primary) shadow-xs'
                    : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                )}
              >
                <ShoppingCart className="size-3.5" />
                Nueva venta
              </button>
            </div>
          )}

          {canSell && mode === 'historial' && (
            <Button variant="primary" size="md" onClick={() => setMode('nueva')}>
              <Plus className="size-3.5" strokeWidth={2.2} />
              Registrar venta
            </Button>
          )}
        </div>
      </div>

      {!canSell && (
        <div
          role="status"
          className="rounded-xl border border-(--warning-border) bg-(--warning-bg) px-4 py-3 text-xs text-(--warning-fg)"
        >
          La emisión de nuevas notas de entrega no está disponible mientras la suscripción del
          negocio no esté activa. Puedes consultar el historial y realizar operaciones correctivas
          autorizadas.
        </div>
      )}

      {mode === 'nueva' && canSell ? (
        <DeliveryNoteForm
          products={products}
          categories={categories}
          customers={customers}
          customersEnabled={customersEnabled}
          defaultIva={defaultIva}
          defaultBcvRate={defaultBcvRate}
          defaultBcvRateSource={defaultBcvRateSource}
          defaultBcvRateDate={defaultBcvRateDate}
          canOverrideRate={canOverrideRate}
          hasOpenCash={hasOpenCash}
          onSuccessComplete={() => setMode('historial')}
        />
      ) : (
        <SalesHistoryView
          notes={notes}
          customers={customers}
          customersEnabled={customersEnabled}
          canSell={canSell}
          canVoid={canVoid}
          hasOpenCash={hasOpenCash}
          onStartNewSale={() => setMode('nueva')}
        />
      )}
    </div>
  );
}
