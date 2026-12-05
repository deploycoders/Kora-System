import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import {
  loadTenantReportBundle,
  type ReportSectionKey,
} from '@/lib/reports/report-bundle';
import { generateExcelReportBuffer } from '@/lib/reports/generate-excel-report';
import {
  generatePdfReportBuffer,
  type PdfOrientation,
} from '@/lib/reports/generate-pdf-report';

const REPORT_ROLES = ['owner', 'admin', 'cajero'] as const;
const VALID_SECTIONS = new Set<ReportSectionKey>([
  'summary',
  'sales',
  'payments',
  'products',
  'cash',
  'customers',
]);

function slugifyBusinessName(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'negocio'
  );
}

function parseSectionsParam(raw: string | null): ReportSectionKey[] | undefined {
  if (!raw) return undefined;
  const parsed = raw
    .split(',')
    .map((s) => s.trim().toLowerCase() as ReportSectionKey)
    .filter((s) => VALID_SECTIONS.has(s));
  return parsed.length > 0 ? parsed : undefined;
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  try {
    await requireAuthenticatedUser(supabase);
  } catch (error) {
    const backendError = toBackendError(error);
    return NextResponse.json(
      { error: { code: backendError.code, message: backendError.message } },
      { status: backendError.status }
    );
  }

  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) {
    return NextResponse.json(
      { error: { code: 'TENANT_REQUIRED', message: 'No se encontró una empresa activa seleccionada.' } },
      { status: 400 }
    );
  }

  let context;
  try {
    context = await requireTenantRole(supabase, REPORT_ROLES, tenantId, {
      allowInactiveSubscription: true,
    });
  } catch (error) {
    const backendError = toBackendError(error);
    return NextResponse.json(
      { error: { code: backendError.code, message: backendError.message } },
      { status: backendError.status }
    );
  }

  const searchParams = request.nextUrl?.searchParams ?? new URL(request.url).searchParams;
  const format = (searchParams.get('format') ?? '').trim().toLowerCase();
  if (format !== 'pdf' && format !== 'xlsx') {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: 'Formato de exportación inválido. Usa pdf o xlsx.' } },
      { status: 400 }
    );
  }

  const orientationParam = (searchParams.get('orientation') ?? 'portrait').trim().toLowerCase();
  const orientation: PdfOrientation = orientationParam === 'landscape' ? 'landscape' : 'portrait';
  const sections = parseSectionsParam(searchParams.get('sections'));

  const bundleResult = await loadTenantReportBundle({
    supabase,
    tenant: {
      id: context.tenant.id,
      name: context.tenant.name,
      rif: context.tenant.rif,
      default_iva: Number(context.tenant.default_iva ?? 16),
    },
    featuresSnapshot: context.subscription?.features_snapshot,
    filters: {
      preset: searchParams.get('preset'),
      from: searchParams.get('from'),
      to: searchParams.get('to'),
      compare: searchParams.get('compare') === '1' || searchParams.get('compare') === 'true',
      currency: searchParams.get('currency'),
      method: searchParams.get('method'),
    },
  });

  if (!bundleResult.ok) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: bundleResult.error } },
      { status: 400 }
    );
  }

  const { bundle } = bundleResult;
  const slug = slugifyBusinessName(bundle.business.name);
  const fileBase = `reporte-kora-${slug}-${bundle.filters.fromDate}-a-${bundle.filters.toDate}`;

  try {
    if (format === 'xlsx') {
      const buffer = await generateExcelReportBuffer(bundle, sections);
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${fileBase}.xlsx"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const buffer = generatePdfReportBuffer(bundle, {
      orientation,
      includedSections: sections,
    });
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${fileBase}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('[api/reports/export] Export generation failed', error);
    return NextResponse.json(
      {
        error: {
          code: 'EXPORT_ERROR',
          message: 'No se pudo generar el archivo del reporte. Intenta nuevamente.',
        },
      },
      { status: 500 }
    );
  }
}
