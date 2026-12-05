import ExcelJS from 'exceljs';
import { hasHomogeneousUnits } from '@kora/domain';
import { formatDashboardPaymentMethod } from '@/app/(dashboard)/_lib/dashboard-helpers';
import type { ReportSectionKey, TenantReportBundle } from './report-bundle';

const BRAND_DARK = 'FF18181B';
const BRAND_SUBTLE_BG = 'FFF4F4F5';
const HEADER_TEXT = 'FFFFFFFF';
const BORDER_COLOR = 'FFE4E4E7';
const MUTED_TEXT = 'FF52525B';
const SUCCESS_TEXT = 'FF15803D';
const DANGER_TEXT = 'FFB91C1C';

const USD_FMT = '"$"#,##0.00';
const BS_FMT = '#,##0.00" Bs."';
const USDT_FMT = '#,##0.00" USDT"';
const INT_FMT = '#,##0';
const QTY_FMT = '#,##0.####';
const PCT_FMT = '0.0%';

function currencyFormatFor(currency: string): string {
  const c = currency.toUpperCase();
  if (c === 'BS' || c === 'VES') return BS_FMT;
  if (c === 'USDT') return USDT_FMT;
  return USD_FMT;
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

function applySheetBanner(
  sheet: ExcelJS.Worksheet,
  bundle: TenantReportBundle,
  sheetTitle: string,
  colCount: number
): number {
  const endCol = Math.max(colCount, 4);
  const businessLine = bundle.business.rif
    ? `${bundle.business.name}  ·  RIF: ${bundle.business.rif}`
    : bundle.business.name;

  sheet.mergeCells(1, 1, 1, endCol);
  const r1 = sheet.getCell(1, 1);
  r1.value = businessLine;
  r1.font = { name: 'Calibri', size: 13, bold: true, color: { argb: HEADER_TEXT } };
  r1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_DARK } };
  r1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(1).height = 28;

  sheet.mergeCells(2, 1, 2, endCol);
  const r2 = sheet.getCell(2, 1);
  r2.value = `${sheetTitle}  —  ${bundle.filters.activeFiltersSummary}`;
  r2.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF27272A' } };
  r2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_SUBTLE_BG } };
  r2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(2).height = 20;

  sheet.mergeCells(3, 1, 3, endCol);
  const r3 = sheet.getCell(3, 1);
  r3.value = `Generado el ${formatDateTimeEs(bundle.generatedAt)} (America/Caracas) · Kora POS`;
  r3.font = { name: 'Calibri', size: 9, italic: true, color: { argb: MUTED_TEXT } };
  r3.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(3).height = 18;

  sheet.getRow(4).height = 8;
  return 5;
}

function styleTableHeader(row: ExcelJS.Row) {
  row.height = 22;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: HEADER_TEXT } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_DARK } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: BRAND_DARK } },
      bottom: { style: 'thin', color: { argb: BRAND_DARK } },
    };
  });
}

function styleDataRow(row: ExcelJS.Row, zebra: boolean) {
  row.height = 20;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF18181B' } };
    if (zebra) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } };
    }
    cell.border = {
      bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
    };
  });
}

function styleTotalsRow(row: ExcelJS.Row) {
  row.height = 22;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF18181B' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_SUBTLE_BG } };
    cell.border = {
      top: { style: 'medium', color: { argb: BRAND_DARK } },
      bottom: { style: 'double', color: { argb: BRAND_DARK } },
    };
  });
}

export async function generateExcelReportBuffer(
  bundle: TenantReportBundle,
  includedSections?: readonly ReportSectionKey[]
): Promise<Buffer> {
  const sections = new Set<ReportSectionKey>(
    includedSections && includedSections.length > 0
      ? includedSections
      : ['summary', 'sales', 'payments', 'products', 'cash', 'customers']
  );

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Kora POS';
  workbook.company = bundle.business.name;
  workbook.created = new Date(bundle.generatedAt);

  // ---------------------------------------------------------------------------
  // Hoja 1: Resumen general (siempre presente si se seleccionó o si no hay otras hojas)
  // ---------------------------------------------------------------------------
  const summarySheet = workbook.addWorksheet('Resumen general');
  const startRow = applySheetBanner(summarySheet, bundle, 'Resumen Ejecutivo Comercial', 5);

  const kpiHeaders = bundle.filters.compare
    ? ['Indicador', 'Período actual', 'Período anterior', 'Variación', 'Detalle']
    : ['Indicador', 'Valor', 'Unidad / Moneda', 'Detalle'];

  const headerRow = summarySheet.getRow(startRow);
  headerRow.values = kpiHeaders;
  styleTableHeader(headerRow);

  const s = bundle.commercial.summary;
  const prev = bundle.previousCommercial?.summary ?? null;
  const comp = bundle.comparison;

  const kpiRows: Array<Array<string | number | null>> = bundle.filters.compare
    ? [
        [
          'Ventas completadas',
          s.gross_completed_sales_usd,
          prev?.gross_completed_sales_usd ?? 0,
          comp?.salesDeltaPct !== null && comp?.salesDeltaPct !== undefined
            ? comp.salesDeltaPct / 100
            : null,
          `${s.completed_count} notas completadas`,
        ],
        [
          'Ticket promedio',
          bundle.averageTicketUsd ?? 0,
          bundle.previousAverageTicketUsd ?? 0,
          comp?.avgTicketDeltaPct !== null && comp?.avgTicketDeltaPct !== undefined
            ? comp.avgTicketDeltaPct / 100
            : null,
          'Promedio sobre notas completadas',
        ],
        [
          'Flujo neto de caja (USD eq.)',
          s.cash_net_inflow_usd,
          prev?.cash_net_inflow_usd ?? 0,
          comp?.cashNetDeltaPct !== null && comp?.cashNetDeltaPct !== undefined
            ? comp.cashNetDeltaPct / 100
            : null,
          'Cobrado − vuelto − reembolsos',
        ],
        [
          'Pagos cobrados (USD eq.)',
          s.payments_collected_usd,
          prev?.payments_collected_usd ?? 0,
          null,
          'Equivalente USD al momento del cobro',
        ],
        [
          'Vuelto entregado (USD eq.)',
          s.change_delivered_usd,
          prev?.change_delivered_usd ?? 0,
          null,
          'Cambio entregado en efectivo',
        ],
        [
          'Devoluciones / Reembolsos (USD eq.)',
          s.refunds_usd,
          prev?.refunds_usd ?? 0,
          comp?.refundsDeltaPct !== null && comp?.refundsDeltaPct !== undefined
            ? comp.refundsDeltaPct / 100
            : null,
          `${s.refunds_count} reembolsos`,
        ],
        [
          'Ventas anuladas (USD)',
          s.voided_sales_usd,
          prev?.voided_sales_usd ?? 0,
          null,
          `${s.voided_count} notas anuladas`,
        ],
      ]
    : [
        [
          'Ventas completadas',
          s.gross_completed_sales_usd,
          'USD',
          `${s.completed_count} notas completadas`,
        ],
        [
          'Ticket promedio',
          bundle.averageTicketUsd ?? 0,
          'USD',
          'Promedio sobre notas completadas',
        ],
        [
          'Flujo neto de caja (equivalente)',
          s.cash_net_inflow_usd,
          'USD eq.',
          'Cobrado − vuelto − reembolsos',
        ],
        ['Pagos cobrados (equivalente)', s.payments_collected_usd, 'USD eq.', 'Suma de cobros en USD eq.'],
        ['Vuelto entregado (equivalente)', s.change_delivered_usd, 'USD eq.', 'Cambio entregado'],
        ['Devoluciones / Reembolsos', s.refunds_usd, 'USD eq.', `${s.refunds_count} reembolsos`],
        ['Ventas anuladas', s.voided_sales_usd, 'USD', `${s.voided_count} notas anuladas`],
      ];

  kpiRows.forEach((values, idx) => {
    const row = summarySheet.getRow(startRow + 1 + idx);
    row.values = values;
    styleDataRow(row, idx % 2 === 1);
    row.getCell(2).numFmt = USD_FMT;
    row.getCell(2).alignment = { horizontal: 'right', vertical: 'middle' };
    if (bundle.filters.compare) {
      row.getCell(3).numFmt = USD_FMT;
      row.getCell(3).alignment = { horizontal: 'right', vertical: 'middle' };
      if (typeof values[3] === 'number') {
        row.getCell(4).numFmt = '+0.0%;-0.0%;0.0%';
        row.getCell(4).alignment = { horizontal: 'right', vertical: 'middle' };
        row.getCell(4).font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          color: { argb: values[3] >= 0 ? SUCCESS_TEXT : DANGER_TEXT },
        };
      } else {
        row.getCell(4).value = '—';
        row.getCell(4).alignment = { horizontal: 'right', vertical: 'middle' };
      }
    }
  });

  // Subtabla estrictamente separada por moneda original
  let nextRow = startRow + 1 + kpiRows.length + 2;
  summarySheet.mergeCells(nextRow, 1, nextRow, 5);
  const curTitle = summarySheet.getCell(nextRow, 1);
  curTitle.value = 'Totales por moneda original (sin mezclar monedas)';
  curTitle.font = { name: 'Calibri', size: 11, bold: true, color: { argb: BRAND_DARK } };
  nextRow += 1;

  const curHeader = summarySheet.getRow(nextRow);
  curHeader.values = [
    'Moneda',
    'Cobros (#)',
    'Cobrado (moneda original)',
    'Reembolsado (moneda original)',
    'Neto (moneda original)',
  ];
  styleTableHeader(curHeader);
  nextRow += 1;

  if (bundle.payments.totalsByCurrency.length === 0) {
    summarySheet.getRow(nextRow).values = ['Sin movimientos de cobro en el período', '', '', '', ''];
    nextRow += 1;
  } else {
    bundle.payments.totalsByCurrency.forEach((cur, idx) => {
      const row = summarySheet.getRow(nextRow);
      row.values = [
        cur.currency,
        cur.paymentsCount,
        cur.collectedOriginal,
        cur.refundedOriginal,
        cur.netOriginal,
      ];
      styleDataRow(row, idx % 2 === 1);
      const fmt = currencyFormatFor(cur.currency);
      row.getCell(2).numFmt = INT_FMT;
      row.getCell(2).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(3).numFmt = fmt;
      row.getCell(3).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(4).numFmt = fmt;
      row.getCell(4).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(5).numFmt = fmt;
      row.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(5).font = { name: 'Calibri', size: 10, bold: true };
      nextRow += 1;
    });
  }

  summarySheet.columns = [
    { width: 34 },
    { width: 20 },
    { width: 24 },
    { width: 24 },
    { width: 34 },
  ];
  summarySheet.views = [{ state: 'frozen', ySplit: startRow }];

  // ---------------------------------------------------------------------------
  // Hoja 2: Ventas diarias (solo si hay ventas en el período)
  // ---------------------------------------------------------------------------
  const daysWithActivity = bundle.dailySeries.filter(
    (d) => d.completedCount > 0 || d.voidedCount > 0
  );
  if (sections.has('sales') && daysWithActivity.length > 0) {
    const salesSheet = workbook.addWorksheet('Ventas diarias');
    const hdrRowNum = applySheetBanner(salesSheet, bundle, 'Detalle de Ventas por Día', 6);
    const hdr = salesSheet.getRow(hdrRowNum);
    hdr.values = [
      'Fecha',
      'Notas completadas',
      'Ventas completadas (USD)',
      'Ticket promedio (USD)',
      'Notas anuladas',
      'Anulado (USD)',
    ];
    styleTableHeader(hdr);

    const firstDataRow = hdrRowNum + 1;
    daysWithActivity.forEach((day, idx) => {
      const rNum = firstDataRow + idx;
      const row = salesSheet.getRow(rNum);
      row.values = [
        day.day,
        day.completedCount,
        day.completedUsd,
        { formula: `IF(B${rNum}>0,C${rNum}/B${rNum},0)` },
        day.voidedCount,
        day.voidedUsd,
      ];
      styleDataRow(row, idx % 2 === 1);
      row.getCell(2).numFmt = INT_FMT;
      row.getCell(3).numFmt = USD_FMT;
      row.getCell(4).numFmt = USD_FMT;
      row.getCell(5).numFmt = INT_FMT;
      row.getCell(6).numFmt = USD_FMT;
      for (let c = 2; c <= 6; c += 1) {
        row.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
      }
    });

    const lastDataRow = firstDataRow + daysWithActivity.length - 1;
    const totalRowNum = lastDataRow + 1;
    const tot = salesSheet.getRow(totalRowNum);
    tot.values = [
      'TOTAL PERÍODO',
      { formula: `SUM(B${firstDataRow}:B${lastDataRow})` },
      { formula: `SUM(C${firstDataRow}:C${lastDataRow})` },
      { formula: `IF(B${totalRowNum}>0,C${totalRowNum}/B${totalRowNum},0)` },
      { formula: `SUM(E${firstDataRow}:E${lastDataRow})` },
      { formula: `SUM(F${firstDataRow}:F${lastDataRow})` },
    ];
    styleTotalsRow(tot);
    tot.getCell(2).numFmt = INT_FMT;
    tot.getCell(3).numFmt = USD_FMT;
    tot.getCell(4).numFmt = USD_FMT;
    tot.getCell(5).numFmt = INT_FMT;
    tot.getCell(6).numFmt = USD_FMT;
    for (let c = 2; c <= 6; c += 1) {
      tot.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
    }

    salesSheet.autoFilter = {
      from: { row: hdrRowNum, column: 1 },
      to: { row: lastDataRow, column: 6 },
    };
    salesSheet.views = [{ state: 'frozen', ySplit: hdrRowNum }];
    salesSheet.columns = [
      { width: 16 },
      { width: 20 },
      { width: 24 },
      { width: 22 },
      { width: 16 },
      { width: 18 },
    ];
  }

  // ---------------------------------------------------------------------------
  // Hoja 3: Métodos de pago (solo si hay movimientos)
  // ---------------------------------------------------------------------------
  if (sections.has('payments') && bundle.payments.filteredRows.length > 0) {
    const paySheet = workbook.addWorksheet('Métodos de pago');
    const hdrRowNum = applySheetBanner(
      paySheet,
      bundle,
      'Distribución por Método de Pago y Moneda',
      8
    );
    const hdr = paySheet.getRow(hdrRowNum);
    hdr.values = [
      'Método de pago',
      'Moneda',
      'Cobros (#)',
      'Cobrado (moneda orig.)',
      'Reembolsos (#)',
      'Reembolsado (moneda orig.)',
      'Neto (moneda orig.)',
      'Equivalente neto (USD)',
    ];
    styleTableHeader(hdr);

    const firstDataRow = hdrRowNum + 1;
    bundle.payments.filteredRows.forEach((p, idx) => {
      const row = paySheet.getRow(firstDataRow + idx);
      row.values = [
        formatDashboardPaymentMethod(p.method, p.currency),
        p.currency,
        p.payments_count,
        p.collected_original,
        p.refunds_count,
        p.refunded_original,
        p.net_original,
        p.net_usd,
      ];
      styleDataRow(row, idx % 2 === 1);
      const fmt = currencyFormatFor(p.currency);
      row.getCell(3).numFmt = INT_FMT;
      row.getCell(4).numFmt = fmt;
      row.getCell(5).numFmt = INT_FMT;
      row.getCell(6).numFmt = fmt;
      row.getCell(7).numFmt = fmt;
      row.getCell(8).numFmt = USD_FMT;
      for (let c = 3; c <= 8; c += 1) {
        row.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
      }
    });

    const lastDataRow = firstDataRow + bundle.payments.filteredRows.length - 1;
    const tot = paySheet.getRow(lastDataRow + 1);
    tot.values = [
      'TOTAL EQUIVALENTE (USD)',
      '—',
      { formula: `SUM(C${firstDataRow}:C${lastDataRow})` },
      'No sumar monedas distintas',
      { formula: `SUM(E${firstDataRow}:E${lastDataRow})` },
      'Ver subtotales por moneda',
      '',
      { formula: `SUM(H${firstDataRow}:H${lastDataRow})` },
    ];
    styleTotalsRow(tot);
    tot.getCell(3).numFmt = INT_FMT;
    tot.getCell(5).numFmt = INT_FMT;
    tot.getCell(8).numFmt = USD_FMT;
    tot.getCell(3).alignment = { horizontal: 'right', vertical: 'middle' };
    tot.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };
    tot.getCell(8).alignment = { horizontal: 'right', vertical: 'middle' };

    paySheet.autoFilter = {
      from: { row: hdrRowNum, column: 1 },
      to: { row: lastDataRow, column: 8 },
    };
    paySheet.views = [{ state: 'frozen', ySplit: hdrRowNum }];
    paySheet.columns = [
      { width: 24 },
      { width: 11 },
      { width: 13 },
      { width: 24 },
      { width: 15 },
      { width: 26 },
      { width: 22 },
      { width: 22 },
    ];
  }

  // ---------------------------------------------------------------------------
  // Hoja 4: Productos e inventario (solo si hay productos vendidos o movimientos)
  // ---------------------------------------------------------------------------
  if (
    sections.has('products') &&
    (bundle.products.topSelling.length > 0 || bundle.products.topMovedInPeriod.length > 0)
  ) {
    const prodSheet = workbook.addWorksheet('Productos');
    const hdrRowNum = applySheetBanner(
      prodSheet,
      bundle,
      'Productos Más Vendidos y Movimiento de Inventario',
      7
    );

    let cursor = hdrRowNum;

    if (bundle.products.topSelling.length > 0) {
      const hdr = prodSheet.getRow(cursor);
      hdr.values = [
        '#',
        'Producto',
        'Unidad',
        'Cantidad vendida',
        'Notas con venta',
        'Ingresos (USD)',
        '% Participación',
      ];
      styleTableHeader(hdr);

      const firstRow = cursor + 1;
      const lastRow = firstRow + bundle.products.topSelling.length - 1;
      const totalRowNum = lastRow + 1;

      bundle.products.topSelling.forEach((p, idx) => {
        const rNum = firstRow + idx;
        const row = prodSheet.getRow(rNum);
        row.values = [
          idx + 1,
          p.product_name,
          p.unit,
          p.qty_sold,
          p.sales_count,
          p.revenue_usd,
          { formula: `IF(F$${totalRowNum}>0,F${rNum}/F$${totalRowNum},0)` },
        ];
        styleDataRow(row, idx % 2 === 1);
        row.getCell(1).numFmt = INT_FMT;
        row.getCell(4).numFmt = QTY_FMT;
        row.getCell(5).numFmt = INT_FMT;
        row.getCell(6).numFmt = USD_FMT;
        row.getCell(7).numFmt = PCT_FMT;
        for (const c of [1, 4, 5, 6, 7]) {
          row.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
        }
      });

      const homogeneousUnits = hasHomogeneousUnits(
        bundle.products.topSelling.map((p) => p.unit)
      );
      const tot = prodSheet.getRow(totalRowNum);
      tot.values = [
        '',
        'TOTAL PRODUCTOS LISTADOS',
        homogeneousUnits ? (bundle.products.topSelling[0]?.unit ?? '') : '—',
        homogeneousUnits ? { formula: `SUM(D${firstRow}:D${lastRow})` } : '—',
        { formula: `SUM(E${firstRow}:E${lastRow})` },
        { formula: `SUM(F${firstRow}:F${lastRow})` },
        1,
      ];
      styleTotalsRow(tot);
      if (homogeneousUnits) {
        tot.getCell(4).numFmt = QTY_FMT;
      }
      tot.getCell(5).numFmt = INT_FMT;
      tot.getCell(6).numFmt = USD_FMT;
      tot.getCell(7).numFmt = PCT_FMT;
      for (const c of [4, 5, 6, 7]) {
        tot.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
      }

      prodSheet.autoFilter = {
        from: { row: cursor, column: 1 },
        to: { row: lastRow, column: 7 },
      };
      cursor = totalRowNum + 2;
    }

    if (bundle.products.topMovedInPeriod.length > 0) {
      prodSheet.mergeCells(cursor, 1, cursor, 7);
      const titleCell = prodSheet.getCell(cursor, 1);
      titleCell.value = 'Productos con mayor movimiento de inventario en el período';
      titleCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: BRAND_DARK } };
      cursor += 1;

      const movHdr = prodSheet.getRow(cursor);
      movHdr.values = [
        'SKU',
        'Producto',
        'Unidad',
        'Movimientos (#)',
        'Entradas',
        'Salidas',
        'Variación neta',
      ];
      styleTableHeader(movHdr);
      cursor += 1;

      bundle.products.topMovedInPeriod.forEach((m, idx) => {
        const row = prodSheet.getRow(cursor + idx);
        row.values = [
          m.sku || '—',
          m.productName,
          m.unit,
          m.movementsCount,
          m.totalIn,
          m.totalOut,
          m.netDelta,
        ];
        styleDataRow(row, idx % 2 === 1);
        row.getCell(4).numFmt = INT_FMT;
        row.getCell(5).numFmt = QTY_FMT;
        row.getCell(6).numFmt = QTY_FMT;
        row.getCell(7).numFmt = '+0.##;-0.##;0';
        for (const c of [4, 5, 6, 7]) {
          row.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
        }
      });
    }

    prodSheet.views = [{ state: 'frozen', ySplit: hdrRowNum }];
    prodSheet.columns = [
      { width: 12 },
      { width: 34 },
      { width: 11 },
      { width: 18 },
      { width: 16 },
      { width: 18 },
      { width: 16 },
    ];
  }

  // ---------------------------------------------------------------------------
  // Hoja 5: Caja y cierres (solo si el módulo está activo y hay sesiones)
  // ---------------------------------------------------------------------------
  if (
    sections.has('cash') &&
    bundle.capabilities.cashEnabled &&
    bundle.cash.sessions.length > 0
  ) {
    const cashSheet = workbook.addWorksheet('Caja');
    const hdrRowNum = applySheetBanner(cashSheet, bundle, 'Sesiones y Cierres de Caja', 9);
    const hdr = cashSheet.getRow(hdrRowNum);
    hdr.values = [
      'Apertura',
      'Cierre',
      'Estado',
      'Fondo USD',
      'Fondo Bs.',
      'Esperado (USD eq.)',
      'Contado (USD eq.)',
      'Diferencia (USD)',
      'Notas',
    ];
    styleTableHeader(hdr);

    const firstRow = hdrRowNum + 1;
    bundle.cash.sessions.forEach((sess, idx) => {
      const row = cashSheet.getRow(firstRow + idx);
      row.values = [
        formatDateTimeEs(sess.openedAt),
        sess.closedAt ? formatDateTimeEs(sess.closedAt) : 'En curso',
        sess.status === 'open' ? 'Abierta' : 'Cerrada',
        sess.openingCashUsd,
        sess.openingCashBs,
        sess.expectedUsd ?? '',
        sess.countedUsd ?? '',
        sess.diffUsd ?? '',
        sess.notes ?? '',
      ];
      styleDataRow(row, idx % 2 === 1);
      row.getCell(4).numFmt = USD_FMT;
      row.getCell(5).numFmt = BS_FMT;
      if (sess.expectedUsd !== null) row.getCell(6).numFmt = USD_FMT;
      if (sess.countedUsd !== null) row.getCell(7).numFmt = USD_FMT;
      if (sess.diffUsd !== null) {
        row.getCell(8).numFmt = USD_FMT;
        row.getCell(8).font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          color: {
            argb:
              Math.abs(sess.diffUsd) < 0.01
                ? SUCCESS_TEXT
                : sess.diffUsd < 0
                  ? DANGER_TEXT
                  : 'FFB45309',
          },
        };
      }
      for (let c = 4; c <= 8; c += 1) {
        row.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
      }
    });

    const lastRow = firstRow + bundle.cash.sessions.length - 1;
    const tot = cashSheet.getRow(lastRow + 1);
    tot.values = [
      `TOTALES (${bundle.cash.summary.sessionsCount} sesiones)`,
      `${bundle.cash.summary.closuresCount} cierres`,
      '',
      { formula: `SUM(D${firstRow}:D${lastRow})` },
      { formula: `SUM(E${firstRow}:E${lastRow})` },
      { formula: `SUM(F${firstRow}:F${lastRow})` },
      { formula: `SUM(G${firstRow}:G${lastRow})` },
      { formula: `SUM(H${firstRow}:H${lastRow})` },
      '',
    ];
    styleTotalsRow(tot);
    tot.getCell(4).numFmt = USD_FMT;
    tot.getCell(5).numFmt = BS_FMT;
    tot.getCell(6).numFmt = USD_FMT;
    tot.getCell(7).numFmt = USD_FMT;
    tot.getCell(8).numFmt = USD_FMT;
    for (let c = 4; c <= 8; c += 1) {
      tot.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
    }

    cashSheet.autoFilter = {
      from: { row: hdrRowNum, column: 1 },
      to: { row: lastRow, column: 9 },
    };
    cashSheet.views = [{ state: 'frozen', ySplit: hdrRowNum }];
    cashSheet.columns = [
      { width: 20 },
      { width: 20 },
      { width: 12 },
      { width: 15 },
      { width: 16 },
      { width: 20 },
      { width: 20 },
      { width: 18 },
      { width: 28 },
    ];
  }

  // ---------------------------------------------------------------------------
  // Hoja 6: Clientes (solo si el módulo está activo y hay clientes con compras)
  // ---------------------------------------------------------------------------
  if (
    sections.has('customers') &&
    bundle.capabilities.customersEnabled &&
    bundle.customers.topCustomers.length > 0
  ) {
    const custSheet = workbook.addWorksheet('Clientes');
    const hdrRowNum = applySheetBanner(
      custSheet,
      bundle,
      'Clientes por Volumen Histórico de Compras',
      6
    );
    const hdr = custSheet.getRow(hdrRowNum);
    hdr.values = [
      'Cliente',
      'Documento',
      'Compras completadas',
      'Ticket promedio (USD)',
      'Total histórico (USD)',
      'Última compra',
    ];
    styleTableHeader(hdr);

    const firstRow = hdrRowNum + 1;
    bundle.customers.topCustomers.forEach((c, idx) => {
      const row = custSheet.getRow(firstRow + idx);
      row.values = [
        c.name,
        c.documentId || '—',
        c.completedPurchases,
        c.averageTicketUsd,
        c.totalSpentUsd,
        c.lastPurchaseAt ? formatDateTimeEs(c.lastPurchaseAt) : '—',
      ];
      styleDataRow(row, idx % 2 === 1);
      row.getCell(3).numFmt = INT_FMT;
      row.getCell(4).numFmt = USD_FMT;
      row.getCell(5).numFmt = USD_FMT;
      for (const col of [3, 4, 5]) {
        row.getCell(col).alignment = { horizontal: 'right', vertical: 'middle' };
      }
    });

    const lastRow = firstRow + bundle.customers.topCustomers.length - 1;
    const tot = custSheet.getRow(lastRow + 1);
    tot.values = [
      'TOTAL CLIENTES LISTADOS',
      '',
      { formula: `SUM(C${firstRow}:C${lastRow})` },
      { formula: `IF(C${lastRow + 1}>0,E${lastRow + 1}/C${lastRow + 1},0)` },
      { formula: `SUM(E${firstRow}:E${lastRow})` },
      '',
    ];
    styleTotalsRow(tot);
    tot.getCell(3).numFmt = INT_FMT;
    tot.getCell(4).numFmt = USD_FMT;
    tot.getCell(5).numFmt = USD_FMT;
    for (const col of [3, 4, 5]) {
      tot.getCell(col).alignment = { horizontal: 'right', vertical: 'middle' };
    }

    custSheet.autoFilter = {
      from: { row: hdrRowNum, column: 1 },
      to: { row: lastRow, column: 6 },
    };
    custSheet.views = [{ state: 'frozen', ySplit: hdrRowNum }];
    custSheet.columns = [
      { width: 32 },
      { width: 18 },
      { width: 20 },
      { width: 22 },
      { width: 22 },
      { width: 20 },
    ];
  }

  const raw = await workbook.xlsx.writeBuffer();
  return Buffer.from(raw);
}
