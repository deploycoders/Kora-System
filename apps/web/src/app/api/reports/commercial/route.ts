import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { getCommercialReport } from '@kora/db';

const REPORT_ROLES = ['owner', 'admin', 'cajero'] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDateRangeParams(searchParams: URLSearchParams) {
  const fromParam = searchParams.get('from')?.trim() ?? '';
  const toParam = searchParams.get('to')?.trim() ?? '';
  const limitParam = searchParams.get('limit')?.trim() ?? '';

  let fromIso: string | undefined;
  let toIso: string | undefined;

  if (fromParam) {
    if (!DATE_RE.test(fromParam) || Number.isNaN(Date.parse(`${fromParam}T00:00:00.000Z`))) {
      return { error: 'Fecha de inicio inválida (usa formato YYYY-MM-DD).' as const };
    }
    fromIso = `${fromParam}T00:00:00.000Z`;
  }

  if (toParam) {
    const parsedEnd = Date.parse(`${toParam}T00:00:00.000Z`);
    if (!DATE_RE.test(toParam) || Number.isNaN(parsedEnd)) {
      return { error: 'Fecha de fin inválida (usa formato YYYY-MM-DD).' as const };
    }
    // Exclusivo al inicio del día siguiente para incluir todo el día `to`.
    toIso = new Date(parsedEnd + 24 * 60 * 60 * 1000).toISOString();
  }

  if (fromIso && toIso && Date.parse(fromIso) >= Date.parse(toIso)) {
    return { error: 'La fecha de inicio no puede ser posterior a la fecha de fin.' as const };
  }

  let topLimit: number | undefined;
  if (limitParam) {
    const parsedLimit = Number.parseInt(limitParam, 10);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      return { error: 'El límite de productos debe estar entre 1 y 50.' as const };
    }
    topLimit = parsedLimit;
  }

  return { fromIso, toIso, topLimit };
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

  let resolvedTenantId: string;
  try {
    const context = await requireTenantRole(supabase, REPORT_ROLES, tenantId, {
      allowInactiveSubscription: true,
    });
    resolvedTenantId = context.tenant.id;
  } catch (error) {
    const backendError = toBackendError(error);
    return NextResponse.json(
      { error: { code: backendError.code, message: backendError.message } },
      { status: backendError.status }
    );
  }

  const parsed = parseDateRangeParams(request.nextUrl.searchParams);
  if ('error' in parsed) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: parsed.error } },
      { status: 400 }
    );
  }

  const { data, error } = await getCommercialReport(supabase, resolvedTenantId, {
    from: parsed.fromIso,
    to: parsed.toIso,
    topLimit: parsed.topLimit,
  });

  if (error || !data) {
    console.error('[api/reports/commercial] Could not load report', error);
    const backendError = toBackendError(error);
    return NextResponse.json(
      { error: { code: backendError.code, message: backendError.message } },
      { status: backendError.status >= 400 ? backendError.status : 500 }
    );
  }

  return NextResponse.json({ data });
}
