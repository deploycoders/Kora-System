'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ReceiptText } from 'lucide-react';
import {
  Badge,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  SearchBox,
} from '@/components/ui';
import { filterItemsByNormalizedQuery } from '@/lib/search/normalize-search';

export type DashboardRecentNote = {
  id: string;
  correlative_number: number;
  created_at_label: string;
  customer_name: string;
  status: string;
  total_usd: number;
  paid_usd: number;
};

function formatUsd(value: number) {
  return `$${Number(value).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function DashboardActivitySection({
  notes,
  canViewCommercial,
  hasError = false,
}: {
  notes: DashboardRecentNote[];
  canViewCommercial: boolean;
  hasError?: boolean;
}) {
  const [query, setQuery] = useState('');

  const filteredNotes = useMemo(
    () =>
      filterItemsByNormalizedQuery(
        notes,
        query,
        (note) =>
          `#${note.correlative_number} ${note.customer_name} ${note.status === 'voided' ? 'anulada' : 'completada'
          }`
      ),
    [notes, query]
  );

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex-col items-stretch gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>Actividad comercial reciente</CardTitle>
            <p className="mt-0.5 text-xs text-(--fg-muted)">
              Últimas notas de entrega registradas
            </p>
          </div>
          {canViewCommercial && (
            <Link
              href="/ventas"
              className="inline-flex sm:hidden shrink-0 whitespace-nowrap items-center gap-1 text-xs font-medium text-(--fg-secondary) hover:text-(--fg-primary)"
            >
              Ver todas
              <ArrowUpRight className="size-3.5 shrink-0" />
            </Link>
          )}
        </div>

        {canViewCommercial && (
          <div className="flex w-full sm:w-auto items-center gap-2 sm:ml-auto">
            {notes.length > 0 && (
              <SearchBox
                value={query}
                onChange={setQuery}
                placeholder="Buscar nota o cliente..."
                ariaLabel="Buscar actividad comercial reciente"
                className="flex-1 sm:w-44 2xl:w-56"
              />
            )}
            <Link
              href="/ventas"
              className="kora-pressable hidden sm:inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-2.5 py-1.5 text-xs font-medium text-(--fg-secondary) hover:border-(--border-strong) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)"
            >
              Ver ventas
              <ArrowUpRight className="size-3.5 shrink-0" />
            </Link>
          </div>
        )}
      </CardHeader>

      {!canViewCommercial ? (
        <EmptyState
          icon={<ReceiptText className="size-4" />}
          title="Vista reservada para roles comerciales"
          description="El historial de notas de entrega está disponible para propietario, administrador y cajero."
        />
      ) : hasError ? (
        <div className="p-4">
          <ErrorState
            title="No se pudo consultar la actividad comercial"
            description="Verifica tu conexión o vuelve a intentar desde el módulo de Ventas."
          />
        </div>
      ) : notes.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="size-4" />}
          title="Aún no hay ventas registradas"
          description="Cuando emitas tu primera nota de entrega aparecerá aquí con su correlativo, estado y monto total."
          action={
            <Link
              href="/ventas"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary) hover:bg-(--bg-primary-hover) transition-colors"
            >
              Ir a Ventas
              <ArrowUpRight className="size-3.5" />
            </Link>
          }
        />
      ) : filteredNotes.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="size-4" />}
          title="Sin coincidencias en notas recientes"
          description={`No se encontraron notas recientes para "${query.trim()}".`}
          action={
            <button
              type="button"
              onClick={() => setQuery('')}
              className="inline-flex h-8 items-center rounded-lg border border-(--border-strong) bg-(--bg-surface) px-3 text-xs font-medium text-(--fg-primary) hover:bg-(--bg-surface-subtle)"
            >
              Limpiar filtro
            </button>
          }
        />
      ) : (
        <>
          {/* Tabla compacta para tablet y escritorio */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-(--border-subtle) bg-(--bg-surface-subtle)/70 font-medium text-(--fg-muted)">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Nota</th>
                  <th className="px-4 py-2.5 font-medium">Cliente</th>
                  <th className="px-4 py-2.5 font-medium">Estado</th>
                  <th className="px-5 py-2.5 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border-subtle)">
                {filteredNotes.map((note) => {
                  const isVoided = note.status === 'voided';
                  return (
                    <tr
                      key={note.id}
                      className="transition-colors hover:bg-(--bg-surface-subtle)/50"
                    >
                      <td className="px-5 py-3 whitespace-nowrap">
                        <div className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                          #{note.correlative_number}
                        </div>
                        <div className="text-[11px] text-(--fg-muted)">
                          {note.created_at_label}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-(--fg-secondary) max-w-50 truncate">
                        {note.customer_name}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={isVoided ? 'danger' : 'success'} dot>
                          {isVoided ? 'Anulada' : 'Completada'}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-(--fg-primary)">
                        {formatUsd(note.total_usd)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Lista estructurada para móvil (< sm) sin scroll horizontal */}
          <ul className="divide-y divide-(--border-subtle) sm:hidden">
            {filteredNotes.map((note) => {
              const isVoided = note.status === 'voided';
              return (
                <li key={note.id} className="px-4 py-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold tabular-nums text-(--fg-primary)">
                      Nota #{note.correlative_number}
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-(--fg-primary)">
                      {formatUsd(note.total_usd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-(--fg-secondary)">
                      {note.customer_name}
                    </span>
                    <Badge variant={isVoided ? 'danger' : 'success'} dot>
                      {isVoided ? 'Anulada' : 'Completada'}
                    </Badge>
                  </div>
                  <div className="text-[11px] text-(--fg-muted)">
                    {note.created_at_label}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}

