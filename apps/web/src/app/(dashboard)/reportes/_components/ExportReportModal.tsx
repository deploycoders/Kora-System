'use client';

import { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  RectangleHorizontal,
  RectangleVertical,
} from 'lucide-react';
import { Badge, Button, Checkbox, Dialog, notify } from '@/components/ui';
import type { ReportSectionKey, TenantReportBundle } from '@/lib/reports/report-bundle';

type ExportFormat = 'pdf' | 'xlsx';
type PdfOrientation = 'portrait' | 'landscape';

interface ExportReportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bundle: TenantReportBundle;
}

export default function ExportReportModal({
  open,
  onOpenChange,
  bundle,
}: ExportReportModalProps) {
  const downloadingRef = useRef(false);
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [orientation, setOrientation] = useState<PdfOrientation>('portrait');
  const [isDownloading, setIsDownloading] = useState(false);

  const availableSections = useMemo(
    () => [
      {
        key: 'summary' as ReportSectionKey,
        label: 'Resumen ejecutivo y KPIs',
        available: true,
        hint: 'Indicadores principales, gráficos y totales por moneda.',
      },
      {
        key: 'sales' as ReportSectionKey,
        label: 'Detalle de ventas diarias',
        available: bundle.dailySeries.some((d) => d.completedCount > 0 || d.voidedCount > 0),
        hint: `${bundle.commercial.summary.completed_count} notas completadas en el período.`,
      },
      {
        key: 'payments' as ReportSectionKey,
        label: 'Métodos de pago y monedas',
        available: bundle.payments.filteredRows.length > 0,
        hint: `${bundle.payments.filteredRows.length} canales con actividad.`,
      },
      {
        key: 'products' as ReportSectionKey,
        label: 'Productos más vendidos e inventario',
        available:
          bundle.products.topSelling.length > 0 || bundle.products.topMovedInPeriod.length > 0,
        hint: `${bundle.products.topSelling.length} productos en el ranking.`,
      },
      {
        key: 'cash' as ReportSectionKey,
        label: 'Sesiones y cierres de caja',
        available: bundle.capabilities.cashEnabled && bundle.cash.sessions.length > 0,
        hint: !bundle.capabilities.cashEnabled
          ? 'Módulo no habilitado en el plan actual.'
          : `${bundle.cash.sessions.length} sesiones en el período.`,
      },
      {
        key: 'customers' as ReportSectionKey,
        label: 'Clientes por volumen de compras',
        available:
          bundle.capabilities.customersEnabled && bundle.customers.topCustomers.length > 0,
        hint: !bundle.capabilities.customersEnabled
          ? 'Módulo no habilitado en el plan actual.'
          : `${bundle.customers.topCustomers.length} clientes con compras históricas.`,
      },
    ],
    [bundle]
  );

  const [selectedSections, setSelectedSections] = useState<Record<ReportSectionKey, boolean>>({
    summary: true,
    sales: true,
    payments: true,
    products: true,
    cash: true,
    customers: true,
  });

  const effectiveSelected = useMemo(
    () =>
      availableSections
        .filter((s) => s.available && selectedSections[s.key])
        .map((s) => s.key),
    [availableSections, selectedSections]
  );

  const handleDownload = async () => {
    if (downloadingRef.current) return;
    if (effectiveSelected.length === 0) {
      notify.error('Selecciona al menos una sección para exportar.');
      return;
    }

    downloadingRef.current = true;
    setIsDownloading(true);

    try {
      const qs = new URLSearchParams();
      qs.set('format', format);
      qs.set('preset', bundle.filters.preset);
      qs.set('from', bundle.filters.fromDate);
      qs.set('to', bundle.filters.toDate);
      if (bundle.filters.compare) qs.set('compare', '1');
      if (bundle.filters.currency !== 'all') qs.set('currency', bundle.filters.currency);
      if (bundle.filters.method !== 'all') qs.set('method', bundle.filters.method);
      if (format === 'pdf') qs.set('orientation', orientation);
      qs.set('sections', effectiveSelected.join(','));

      const response = await fetch(`/api/reports/export?${qs.toString()}`, {
        method: 'GET',
        credentials: 'same-origin',
      });

      if (!response.ok) {
        let message = 'No se pudo generar el documento del reporte.';
        try {
          const payload = (await response.json()) as { error?: { message?: string } };
          if (payload?.error?.message) message = payload.error.message;
        } catch {
          // Mantener mensaje por defecto
        }
        notify.error(message);
        return;
      }

      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') ?? '';
      const filenameMatch = /filename="([^"]+)"/.exec(disposition);
      const filename =
        filenameMatch?.[1] ??
        `reporte-kora-${bundle.filters.fromDate}-a-${bundle.filters.toDate}.${format}`;

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);

      notify.success(
        format === 'pdf' ? 'Reporte PDF descargado' : 'Reporte Excel descargado',
        {
          description: `Se generó ${filename} con los filtros y período activos.`,
        }
      );
      onOpenChange(false);
    } catch {
      notify.error('Error de conexión al generar el reporte. Intenta nuevamente.');
    } finally {
      downloadingRef.current = false;
      setIsDownloading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isDownloading) onOpenChange(next);
      }}
      title="Exportar reporte comercial"
      description="Genera un documento corporativo en servidor con los mismos datos, período y filtros visibles en pantalla."
      maxWidthClassName="max-w-xl"
      closeOnEscape={!isDownloading}
      closeOnOverlayClick={!isDownloading}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={isDownloading}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={isDownloading}
            disabled={effectiveSelected.length === 0}
            onClick={() => {
              void handleDownload();
            }}
          >
            <Download className="size-3.5" />
            {isDownloading
              ? 'Generando archivo...'
              : format === 'pdf'
                ? 'Descargar PDF'
                : 'Descargar Excel (.xlsx)'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Resumen del alcance */}
        <div className="flex items-start gap-2.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) px-3.5 py-3 text-xs">
          <Info className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-(--fg-primary)">{bundle.business.name}</p>
            <p className="text-(--fg-secondary)">{bundle.filters.activeFiltersSummary}</p>
          </div>
        </div>

        {/* Selector de formato */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-(--fg-primary)">
            Formato de documento
          </span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={isDownloading}
              aria-pressed={format === 'pdf'}
              onClick={() => setFormat('pdf')}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                format === 'pdf'
                  ? 'border-(--bg-primary) bg-(--bg-surface-active)'
                  : 'border-(--border-subtle) bg-(--bg-surface) hover:border-(--border-strong) hover:bg-(--bg-surface-hover)'
              }`}
            >
              <FileText className="mt-0.5 size-5 shrink-0 text-(--danger-fg)" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-(--fg-primary)">PDF ejecutivo</span>
                  <Badge variant="neutral">Imprimible</Badge>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-(--fg-secondary)">
                  Encabezado corporativo, gráficos, tablas paginadas y pie con numeración.
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={isDownloading}
              aria-pressed={format === 'xlsx'}
              onClick={() => setFormat('xlsx')}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                format === 'xlsx'
                  ? 'border-(--bg-primary) bg-(--bg-surface-active)'
                  : 'border-(--border-subtle) bg-(--bg-surface) hover:border-(--border-strong) hover:bg-(--bg-surface-hover)'
              }`}
            >
              <FileSpreadsheet className="mt-0.5 size-5 shrink-0 text-(--success-fg)" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-(--fg-primary)">Excel (.xlsx)</span>
                  <Badge variant="neutral">Editable</Badge>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-(--fg-secondary)">
                  Hojas separadas por tema, fórmulas de totales, filtros y formatos monetarios.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Orientación solo para PDF */}
        {format === 'pdf' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border-subtle) px-3.5 py-2.5">
            <span className="text-xs font-medium text-(--fg-secondary)">
              Orientación de página PDF
            </span>
            <div className="inline-flex items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) p-0.5">
              <button
                type="button"
                disabled={isDownloading}
                onClick={() => setOrientation('portrait')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  orientation === 'portrait'
                    ? 'bg-(--bg-surface) text-(--fg-primary) shadow-xs'
                    : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                }`}
              >
                <RectangleVertical className="size-3.5" />
                Vertical
              </button>
              <button
                type="button"
                disabled={isDownloading}
                onClick={() => setOrientation('landscape')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  orientation === 'landscape'
                    ? 'bg-(--bg-surface) text-(--fg-primary) shadow-xs'
                    : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                }`}
              >
                <RectangleHorizontal className="size-3.5" />
                Horizontal
              </button>
            </div>
          </div>
        )}

        {/* Secciones incluidas */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-(--fg-primary)">
            Secciones a incluir
          </span>
          <div className="divide-y divide-(--border-subtle) rounded-xl border border-(--border-subtle) bg-(--bg-surface)">
            {availableSections.map((section) => (
              <div
                key={section.key}
                className={`flex items-start justify-between gap-3 px-3.5 py-2.5 ${
                  !section.available ? 'opacity-55' : ''
                }`}
              >
                <Checkbox
                  id={`export-sec-${section.key}`}
                  checked={section.available && selectedSections[section.key]}
                  disabled={!section.available || isDownloading}
                  onChange={(e) =>
                    setSelectedSections((prev) => ({
                      ...prev,
                      [section.key]: e.target.checked,
                    }))
                  }
                  label={
                    <span className="block">
                      <span className="font-medium text-(--fg-primary)">{section.label}</span>
                      <span className="block text-[11px] text-(--fg-muted)">{section.hint}</span>
                    </span>
                  }
                />
                {!section.available && <Badge variant="neutral">Sin datos</Badge>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
