import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatProductQuantityValue, hasHomogeneousUnits } from '@kora/domain';
import { formatDashboardPaymentMethod } from '@/app/(dashboard)/_lib/dashboard-helpers';
import type { ReportSectionKey, TenantReportBundle } from './report-bundle';

export type PdfOrientation = 'portrait' | 'landscape';

const COLOR_DARK: [number, number, number] = [24, 24, 27];
const COLOR_MUTED: [number, number, number] = [113, 113, 122];
const COLOR_TEXT: [number, number, number] = [39, 39, 42];
const COLOR_BORDER: [number, number, number] = [228, 228, 231];
const COLOR_SUBTLE_BG: [number, number, number] = [244, 244, 245];
const COLOR_BAR_PRIMARY: [number, number, number] = [39, 39, 42];
const COLOR_BAR_ACCENT: [number, number, number] = [82, 82, 91];
const COLOR_SUCCESS: [number, number, number] = [21, 128, 61];
const COLOR_DANGER: [number, number, number] = [185, 28, 28];

function formatNum(value: number): string {
  return Number(value || 0).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatUsd(value: number): string {
  return `$${formatNum(value)}`;
}

function formatCurrencyValue(value: number, currency: string): string {
  const c = String(currency || '').toUpperCase();
  if (c === 'BS' || c === 'VES') return `${formatNum(value)} Bs.`;
  if (c === 'USDT') return `${formatNum(value)} USDT`;
  return formatUsd(value);
}

function formatDateTimeEs(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Caracas',
  }).format(date);
}

function getMonogram(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'K';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

function ensureSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 20) {
    doc.addPage();
    return 18;
  }
  return currentY;
}

function drawSectionHeading(doc: jsPDF, title: string, subtitle: string | null, y: number): number {
  let nextY = ensureSpace(doc, y, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLOR_DARK);
  doc.text(title, 14, nextY);
  nextY += 4.5;
  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(subtitle, 14, nextY);
    nextY += 4;
  }
  return nextY + 1;
}

function drawDailySalesBarChart(doc: jsPDF, bundle: TenantReportBundle, startY: number): number {
  const points = bundle.dailySeries;
  const maxUsd = Math.max(...points.map((p) => p.completedUsd), 0);
  if (points.length === 0 || maxUsd <= 0) return startY;

  const y = ensureSpace(doc, startY, 56);
  const pageWidth = doc.internal.pageSize.getWidth();
  const chartX = 14;
  const chartW = pageWidth - 28;
  const chartH = 44;

  // Contenedor del gráfico
  doc.setDrawColor(...COLOR_BORDER);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(chartX, y, chartW, chartH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_DARK);
  doc.text('Evolución diaria de ventas completadas (USD)', chartX + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...COLOR_MUTED);
  doc.text(`Máximo diario: ${formatUsd(maxUsd)}`, chartX + chartW - 4, y + 6, { align: 'right' });

  const plotX = chartX + 16;
  const plotY = y + 11;
  const plotW = chartW - 21;
  const plotH = 24;

  // Líneas guía horizontales (0%, 50%, 100%)
  doc.setDrawColor(235, 235, 238);
  doc.setFontSize(6.5);
  for (const ratio of [0, 0.5, 1]) {
    const lineY = plotY + plotH - plotH * ratio;
    doc.line(plotX, lineY, plotX + plotW, lineY);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(formatUsd(maxUsd * ratio), plotX - 2, lineY + 1, { align: 'right' });
  }

  // Barras (si hay > 45 días, muestreamos/agrupamos visualmente manteniendo legibilidad)
  const visiblePoints = points.length <= 45 ? points : points.slice(-45);
  const step = plotW / visiblePoints.length;
  const barW = Math.max(1.2, Math.min(7, step * 0.65));

  visiblePoints.forEach((pt, idx) => {
    const barH = pt.completedUsd > 0 ? Math.max(1, (pt.completedUsd / maxUsd) * plotH) : 0;
    const bx = plotX + idx * step + (step - barW) / 2;
    const by = plotY + plotH - barH;
    if (barH > 0) {
      doc.setFillColor(...COLOR_BAR_PRIMARY);
      doc.rect(bx, by, barW, barH, 'F');
    }
  });

  // Etiquetas de eje X (inicio, medio, fin)
  doc.setFontSize(6.5);
  doc.setTextColor(...COLOR_MUTED);
  const firstLabel = visiblePoints[0]?.shortLabel ?? '';
  const midLabel = visiblePoints[Math.floor(visiblePoints.length / 2)]?.shortLabel ?? '';
  const lastLabel = visiblePoints[visiblePoints.length - 1]?.shortLabel ?? '';
  doc.text(firstLabel, plotX, plotY + plotH + 4.5);
  if (visiblePoints.length > 2) {
    doc.text(midLabel, plotX + plotW / 2, plotY + plotH + 4.5, { align: 'center' });
  }
  if (visiblePoints.length > 1) {
    doc.text(lastLabel, plotX + plotW, plotY + plotH + 4.5, { align: 'right' });
  }

  return y + chartH + 6;
}

function drawPaymentChannelsChart(doc: jsPDF, bundle: TenantReportBundle, startY: number): number {
  const positive = bundle.payments.filteredRows
    .filter((r) => Number(r.net_usd) > 0 || Number(r.collected_usd) > 0)
    .sort((a, b) => Number(b.net_usd) - Number(a.net_usd))
    .slice(0, 6);

  if (positive.length === 0) return startY;

  const totalUsd = positive.reduce((acc, r) => acc + Math.max(0, Number(r.net_usd)), 0);
  if (totalUsd <= 0) return startY;

  const boxH = 14 + positive.length * 7.5;
  const y = ensureSpace(doc, startY, boxH + 6);
  const pageWidth = doc.internal.pageSize.getWidth();
  const chartX = 14;
  const chartW = pageWidth - 28;

  doc.setDrawColor(...COLOR_BORDER);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(chartX, y, chartW, boxH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_DARK);
  doc.text('Distribución por canal de cobro (participación en USD eq.)', chartX + 4, y + 6);

  let rowY = y + 12;
  const labelW = 46;
  const valueW = 48;
  const barMaxW = chartW - labelW - valueW - 14;

  for (const item of positive) {
    const netUsd = Math.max(0, Number(item.net_usd));
    const share = totalUsd > 0 ? (netUsd / totalUsd) * 100 : 0;
    const label = formatDashboardPaymentMethod(item.method, item.currency);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_TEXT);
    doc.text(label, chartX + 4, rowY + 1.5);

    // Track
    const barX = chartX + 4 + labelW;
    doc.setFillColor(...COLOR_SUBTLE_BG);
    doc.rect(barX, rowY - 1.5, barMaxW, 3.6, 'F');

    // Fill
    doc.setFillColor(...COLOR_BAR_ACCENT);
    doc.rect(barX, rowY - 1.5, Math.max(1.5, (share / 100) * barMaxW), 3.6, 'F');

    // Original + Share
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...COLOR_DARK);
    doc.text(
      `${formatCurrencyValue(item.net_original, item.currency)} (${Math.round(share)}%)`,
      chartX + chartW - 4,
      rowY + 1.5,
      { align: 'right' }
    );

    rowY += 7.5;
  }

  return y + boxH + 6;
}

export function generatePdfReportBuffer(
  bundle: TenantReportBundle,
  options: {
    orientation?: PdfOrientation;
    includedSections?: readonly ReportSectionKey[];
  } = {}
): Buffer {
  const orientation: PdfOrientation = options.orientation === 'landscape' ? 'landscape' : 'portrait';
  const sections = new Set<ReportSectionKey>(
    options.includedSections && options.includedSections.length > 0
      ? options.includedSections
      : ['summary', 'sales', 'payments', 'products', 'cash', 'customers']
  );

  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - 28;

  // ---------------------------------------------------------------------------
  // Portada / Encabezado corporativo tipográfico (sin logos ficticios)
  // ---------------------------------------------------------------------------
  doc.setFillColor(...COLOR_DARK);
  doc.rect(0, 0, pageWidth, 28, 'F');

  // Monograma tipográfico elegante del negocio
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(14, 6, 14, 14, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...COLOR_DARK);
  doc.text(getMonogram(bundle.business.name), 21, 14.5, { align: 'center' });

  // Nombre comercial + RIF
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text(bundle.business.name, 32, 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(212, 212, 216);
  const businessMeta = [
    bundle.business.rif ? `RIF: ${bundle.business.rif}` : null,
    `IVA configurado: ${bundle.business.defaultIva}%`,
  ]
    .filter(Boolean)
    .join('  ·  ');
  doc.text(businessMeta, 32, 18);

  // Título del reporte y fecha en derecha
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text('REPORTE COMERCIAL', pageWidth - 14, 12, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(212, 212, 216);
  doc.text(`Generado: ${formatDateTimeEs(bundle.generatedAt)}`, pageWidth - 14, 18, {
    align: 'right',
  });

  // Banda de período y filtros aplicados
  doc.setFillColor(...COLOR_SUBTLE_BG);
  doc.rect(14, 32, contentWidth, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLOR_TEXT);
  doc.text(bundle.filters.activeFiltersSummary, 17, 37.8);

  let y = 46;

  // ---------------------------------------------------------------------------
  // Indicadores principales (4 tarjetas KPI)
  // ---------------------------------------------------------------------------
  if (sections.has('summary')) {
    const s = bundle.commercial.summary;
    const comp = bundle.comparison;
    const gap = 3.5;
    const cardW = (contentWidth - gap * 3) / 4;
    const cardH = 22;

    const kpis = [
      {
        title: 'Ventas completadas',
        value: formatUsd(s.gross_completed_sales_usd),
        sub:
          comp?.salesDeltaPct !== null && comp?.salesDeltaPct !== undefined
            ? `${s.completed_count} notas · ${comp.salesDeltaPct >= 0 ? '+' : ''}${comp.salesDeltaPct}% vs ant.`
            : `${s.completed_count} notas completadas`,
        featured: true,
      },
      {
        title: 'Ticket promedio',
        value: bundle.averageTicketUsd !== null ? formatUsd(bundle.averageTicketUsd) : '—',
        sub:
          comp?.avgTicketDeltaPct !== null && comp?.avgTicketDeltaPct !== undefined
            ? `${comp.avgTicketDeltaPct >= 0 ? '+' : ''}${comp.avgTicketDeltaPct}% vs período ant.`
            : 'Promedio por nota',
        featured: false,
      },
      {
        title: 'Flujo neto caja (USD eq.)',
        value: formatUsd(s.cash_net_inflow_usd),
        sub: `Cobrado ${formatUsd(s.payments_collected_usd)}`,
        featured: false,
      },
      {
        title: 'Anulaciones / Reembolsos',
        value: formatUsd(s.voided_sales_usd + s.refunds_usd),
        sub: `${s.voided_count} anul. · ${s.refunds_count} reemb.`,
        featured: false,
      },
    ];

    kpis.forEach((kpi, idx) => {
      const cx = 14 + idx * (cardW + gap);
      if (kpi.featured) {
        doc.setFillColor(...COLOR_DARK);
        doc.setDrawColor(...COLOR_DARK);
      } else {
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(...COLOR_BORDER);
      }
      doc.roundedRect(cx, y, cardW, cardH, 2, 2, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...(kpi.featured ? ([212, 212, 216] as [number, number, number]) : COLOR_MUTED));
      doc.text(kpi.title, cx + 3, y + 6);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...(kpi.featured ? ([255, 255, 255] as [number, number, number]) : COLOR_DARK));
      doc.text(kpi.value, cx + 3, y + 13.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(...(kpi.featured ? ([161, 161, 170] as [number, number, number]) : COLOR_MUTED));
      doc.text(kpi.sub, cx + 3, y + 18.8);
    });

    y += cardH + 6;

    // Aviso si el período no tiene actividad comercial
    if (
      s.total_notes_count === 0 &&
      bundle.payments.filteredRows.length === 0 &&
      bundle.cash.sessions.length === 0
    ) {
      doc.setFillColor(...COLOR_SUBTLE_BG);
      doc.roundedRect(14, y, contentWidth, 14, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLOR_DARK);
      doc.text('Sin actividad comercial registrada en el período seleccionado.', 18, y + 6.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...COLOR_MUTED);
      doc.text(
        'Ajusta el rango de fechas o los filtros en Kora POS para consultar otros períodos.',
        18,
        y + 11
      );
      y += 18;
    }

    // Gráficos vectoriales
    y = drawDailySalesBarChart(doc, bundle, y);
    y = drawPaymentChannelsChart(doc, bundle, y);
  }

  const getLastAutoTableY = () => {
    const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    return (last?.finalY ?? y) + 7;
  };

  // ---------------------------------------------------------------------------
  // Totales separados por moneda + Métodos de pago
  // ---------------------------------------------------------------------------
  if (sections.has('payments') && bundle.payments.filteredRows.length > 0) {
    y = drawSectionHeading(
      doc,
      'Cobros por moneda y método de pago',
      'Cada moneda se expresa en su importe original real sin sumar monedas distintas.',
      y
    );

    // Tabla de totales estrictamente por moneda
    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14, bottom: 18 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      headStyles: { fillColor: COLOR_DARK, textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 7.5, textColor: COLOR_TEXT },
      alternateRowStyles: { fillColor: [250, 250, 250] },
      head: [['Moneda', 'Cobros', 'Cobrado (orig.)', 'Reembolsado (orig.)', 'Neto (orig.)', 'Neto USD eq.']],
      body: bundle.payments.totalsByCurrency.map((cur) => [
        cur.currency,
        String(cur.paymentsCount),
        formatCurrencyValue(cur.collectedOriginal, cur.currency),
        formatCurrencyValue(cur.refundedOriginal, cur.currency),
        formatCurrencyValue(cur.netOriginal, cur.currency),
        formatUsd(cur.netUsdEquivalent),
      ]),
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right', fontStyle: 'bold' },
        5: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = getLastAutoTableY();

    // Desglose por método
    const totalPayUsd = bundle.payments.filteredRows.reduce((a, r) => a + Number(r.net_usd), 0);
    const totalPayCount = bundle.payments.filteredRows.reduce(
      (a, r) => a + Number(r.payments_count),
      0
    );

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14, bottom: 18 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      headStyles: { fillColor: COLOR_DARK, textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 7.5, textColor: COLOR_TEXT },
      footStyles: { fillColor: COLOR_SUBTLE_BG, textColor: COLOR_DARK, fontSize: 7.5, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 250, 250] },
      head: [['Método', 'Moneda', 'Cobros', 'Cobrado', 'Reembolsado', 'Neto orig.', 'Neto USD eq.']],
      body: bundle.payments.filteredRows.map((row) => [
        formatDashboardPaymentMethod(row.method, row.currency),
        row.currency,
        String(row.payments_count),
        formatCurrencyValue(row.collected_original, row.currency),
        formatCurrencyValue(row.refunded_original, row.currency),
        formatCurrencyValue(row.net_original, row.currency),
        formatUsd(row.net_usd),
      ]),
      foot: [
        [
          'Total equivalente USD',
          '—',
          String(totalPayCount),
          '—',
          '—',
          'Separado por moneda',
          formatUsd(totalPayUsd),
        ],
      ],
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
        6: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = getLastAutoTableY();
  }

  // ---------------------------------------------------------------------------
  // Ventas por día
  // ---------------------------------------------------------------------------
  const activeDays = bundle.dailySeries.filter((d) => d.completedCount > 0 || d.voidedCount > 0);
  if (sections.has('sales') && activeDays.length > 0) {
    y = drawSectionHeading(
      doc,
      'Detalle de ventas por día',
      `${activeDays.length} ${activeDays.length === 1 ? 'día con actividad' : 'días con actividad'} dentro del período.`,
      y
    );

    const totalCompCount = activeDays.reduce((a, d) => a + d.completedCount, 0);
    const totalCompUsd = activeDays.reduce((a, d) => a + d.completedUsd, 0);
    const totalVoidCount = activeDays.reduce((a, d) => a + d.voidedCount, 0);
    const totalVoidUsd = activeDays.reduce((a, d) => a + d.voidedUsd, 0);

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14, bottom: 18 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      headStyles: { fillColor: COLOR_DARK, textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 7.5, textColor: COLOR_TEXT },
      footStyles: { fillColor: COLOR_SUBTLE_BG, textColor: COLOR_DARK, fontSize: 7.5, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 250, 250] },
      head: [['Fecha', 'Completadas', 'Ventas USD', 'Ticket prom.', 'Anuladas', 'Anulado USD']],
      body: activeDays.map((d) => [
        d.day,
        String(d.completedCount),
        formatUsd(d.completedUsd),
        d.completedCount > 0 ? formatUsd(d.completedUsd / d.completedCount) : '—',
        String(d.voidedCount),
        formatUsd(d.voidedUsd),
      ]),
      foot: [
        [
          'Total período',
          String(totalCompCount),
          formatUsd(totalCompUsd),
          totalCompCount > 0 ? formatUsd(totalCompUsd / totalCompCount) : '—',
          String(totalVoidCount),
          formatUsd(totalVoidUsd),
        ],
      ],
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right', fontStyle: 'bold' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
      },
    });
    y = getLastAutoTableY();
  }

  // ---------------------------------------------------------------------------
  // Productos más vendidos e inventario
  // ---------------------------------------------------------------------------
  if (sections.has('products') && bundle.products.topSelling.length > 0) {
    const invSnap = bundle.products.inventorySnapshot;
    y = drawSectionHeading(
      doc,
      'Productos más vendidos',
      invSnap
        ? `Inventario actual: ${invSnap.totalActiveProducts} activos · ${invSnap.lowStockCount} stock bajo · ${invSnap.outOfStockCount} agotados · Valor al costo ${formatUsd(invSnap.inventoryCostValueUsd)}`
        : 'Ranking basado en notas de entrega completadas del período.',
      y
    );

    const topList = bundle.products.topSelling.slice(0, 25);
    const homogeneousUnits = hasHomogeneousUnits(topList.map((p) => p.unit));
    const totalQty = topList.reduce((a, p) => a + Number(p.qty_sold), 0);
    const totalSalesCount = topList.reduce((a, p) => a + Number(p.sales_count), 0);
    const totalRev = topList.reduce((a, p) => a + Number(p.revenue_usd), 0);

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14, bottom: 18 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      headStyles: { fillColor: COLOR_DARK, textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 7.5, textColor: COLOR_TEXT },
      footStyles: { fillColor: COLOR_SUBTLE_BG, textColor: COLOR_DARK, fontSize: 7.5, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 250, 250] },
      head: [['#', 'Producto', 'Unidad', 'Cantidad', 'Ventas', 'Ingresos USD']],
      body: topList.map((p, idx) => [
        String(idx + 1),
        p.product_name,
        p.unit,
        formatProductQuantityValue(Number(p.qty_sold), 4),
        String(p.sales_count),
        formatUsd(p.revenue_usd),
      ]),
      foot: [
        [
          '',
          `Total (Top ${topList.length})`,
          homogeneousUnits ? (topList[0]?.unit ?? '') : '—',
          homogeneousUnits ? formatProductQuantityValue(totalQty, 4) : '—',
          String(totalSalesCount),
          formatUsd(totalRev),
        ],
      ],
      columnStyles: {
        0: { halign: 'right', cellWidth: 9 },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = getLastAutoTableY();
  }

  // ---------------------------------------------------------------------------
  // Caja y cierres
  // ---------------------------------------------------------------------------
  if (sections.has('cash') && bundle.capabilities.cashEnabled && bundle.cash.sessions.length > 0) {
    const cs = bundle.cash.summary;
    y = drawSectionHeading(
      doc,
      'Resumen de sesiones y cierres de caja',
      `${cs.sessionsCount} sesiones (${cs.closedCount} cerradas, ${cs.openCount} abiertas) · Diferencia acumulada: ${formatUsd(cs.totalDiffUsd)}`,
      y
    );

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14, bottom: 18 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      headStyles: { fillColor: COLOR_DARK, textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 7.5, textColor: COLOR_TEXT },
      footStyles: { fillColor: COLOR_SUBTLE_BG, textColor: COLOR_DARK, fontSize: 7.5, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 250, 250] },
      head: [['Apertura', 'Cierre', 'Estado', 'Esperado USD', 'Contado USD', 'Diferencia USD']],
      body: bundle.cash.sessions.slice(0, 30).map((sess) => [
        formatDateTimeEs(sess.openedAt),
        sess.closedAt ? formatDateTimeEs(sess.closedAt) : 'En curso',
        sess.status === 'open' ? 'Abierta' : 'Cerrada',
        sess.expectedUsd !== null ? formatUsd(sess.expectedUsd) : '—',
        sess.countedUsd !== null ? formatUsd(sess.countedUsd) : '—',
        sess.diffUsd !== null ? formatUsd(sess.diffUsd) : '—',
      ]),
      foot: [
        [
          'Totales cierres',
          `${cs.closuresCount} cierres`,
          '',
          formatUsd(cs.totalExpectedUsd),
          formatUsd(cs.totalCountedUsd),
          formatUsd(cs.totalDiffUsd),
        ],
      ],
      columnStyles: {
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
      },
      didParseCell(hookData) {
        if (hookData.section === 'body' && hookData.column.index === 5) {
          const rawSession = bundle.cash.sessions[hookData.row.index];
          if (rawSession && rawSession.diffUsd !== null) {
            hookData.cell.styles.textColor =
              Math.abs(rawSession.diffUsd) < 0.01
                ? COLOR_SUCCESS
                : rawSession.diffUsd < 0
                  ? COLOR_DANGER
                  : [180, 83, 9];
          }
        }
      },
    });
    y = getLastAutoTableY();
  }

  // ---------------------------------------------------------------------------
  // Clientes
  // ---------------------------------------------------------------------------
  if (
    sections.has('customers') &&
    bundle.capabilities.customersEnabled &&
    bundle.customers.topCustomers.length > 0
  ) {
    const custSum = bundle.customers.summary;
    y = drawSectionHeading(
      doc,
      'Clientes por volumen histórico de compras',
      `${custSum.totalCustomers} clientes registrados (${custSum.newInPeriodCount} nuevos en el período) · ${custSum.activeBuyersCount} con compras completadas.`,
      y
    );

    const topCust = bundle.customers.topCustomers.slice(0, 20);
    const totalCustSpent = topCust.reduce((a, c) => a + c.totalSpentUsd, 0);
    const totalCustPurchases = topCust.reduce((a, c) => a + c.completedPurchases, 0);

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14, bottom: 18 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      headStyles: { fillColor: COLOR_DARK, textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 7.5, textColor: COLOR_TEXT },
      footStyles: { fillColor: COLOR_SUBTLE_BG, textColor: COLOR_DARK, fontSize: 7.5, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 250, 250] },
      head: [['Cliente', 'Documento', 'Compras', 'Ticket prom.', 'Total histórico USD']],
      body: topCust.map((c) => [
        c.name,
        c.documentId || '—',
        String(c.completedPurchases),
        formatUsd(c.averageTicketUsd),
        formatUsd(c.totalSpentUsd),
      ]),
      foot: [
        [
          `Total (Top ${topCust.length})`,
          '',
          String(totalCustPurchases),
          totalCustPurchases > 0 ? formatUsd(totalCustSpent / totalCustPurchases) : '—',
          formatUsd(totalCustSpent),
        ],
      ],
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Pie de página y numeración en todas las páginas
  // ---------------------------------------------------------------------------
  const totalPages = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  const footerBusiness = bundle.business.rif
    ? `${bundle.business.name} · RIF: ${bundle.business.rif}`
    : bundle.business.name;

  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(...COLOR_BORDER);
    doc.line(14, pageHeight - 13, pageWidth - 14, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(`${footerBusiness} · Reporte generado con Kora POS`, 14, pageHeight - 8);
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
  }

  const arrayBuffer = doc.output('arraybuffer');
  return Buffer.from(arrayBuffer);
}
