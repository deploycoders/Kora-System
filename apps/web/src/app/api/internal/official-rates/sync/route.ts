import { timingSafeEqual } from 'node:crypto';
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import {
  isPlatformAdmin,
  recordOfficialRateSyncFailureRpc,
  reserveOfficialRateSyncAttempt,
  syncOfficialExchangeRatesRpc,
  type AppSupabaseClient,
} from '@kora/db';
import type { OfficialRateChangeClassification } from '@kora/domain';
import { createClient } from '@/lib/supabase/server';
import { BcvTodayRateProvider } from '@/lib/rates/official-rate-provider';
import {
  buildOfficialRateRpcPayload,
  syncOfficialRatesGlobally,
  type OfficialRateSyncPersistResult,
  type OfficialRateSyncStore,
} from '@/lib/rates/official-rate-sync-service';

function constantTimeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function extractRequestSecret(request: Request): string | null {
  const headerSecret = request.headers.get('x-cron-secret')?.trim();
  if (headerSecret) return headerSecret;

  const authHeader = request.headers.get('authorization')?.trim();
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  return null;
}

function parseExtraHolidaysFromEnv(): string[] {
  const raw = process.env.KORA_BCV_EXTRA_HOLIDAYS ?? '';
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(item));
}

function createSupabaseOfficialRateStore(client: AppSupabaseClient): OfficialRateSyncStore {
  return {
    async persistSnapshot(snapshot): Promise<OfficialRateSyncPersistResult> {
      const payload = buildOfficialRateRpcPayload(snapshot);
      const { data, error } = await syncOfficialExchangeRatesRpc(client, payload);
      if (error) {
        throw new Error(error.message || 'Error ejecutando sync_official_exchange_rates');
      }
      const rpcResult = (data ?? {}) as Record<string, unknown>;
      const statusRaw = String(rpcResult.status ?? 'unchanged');
      const status: 'updated' | 'corrected' | 'unchanged' =
        statusRaw === 'updated' || statusRaw === 'corrected' ? statusRaw : 'unchanged';

      const mapClass = (val: unknown): OfficialRateChangeClassification => {
        if (val === 'updated') return 'new_date';
        if (val === 'corrected') return 'same_date_correction';
        if (val === 'older_ignored') return 'older_date_ignored';
        return 'unchanged';
      };

      return {
        status,
        bcvUsdClassification: mapClass(rpcResult.bcv_usd),
        euroClassification: mapClass(rpcResult.euro),
        insertedRows: Number(rpcResult.inserted_rows ?? 0),
        syncedAt: typeof rpcResult.synced_at === 'string' ? rpcResult.synced_at : new Date().toISOString(),
      };
    },
    async recordFailure(input) {
      await recordOfficialRateSyncFailureRpc(client, input);
    },
  };
}

function createScheduledSyncClient(): AppSupabaseClient | null {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return null;

  // Uso estrictamente acotado en servidor a los RPC globales de tasas oficiales (00017),
  // nunca para acceder a tablas de tenants.
  return createSupabaseJsClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  }) as unknown as AppSupabaseClient;
}

/**
 * Endpoint interno protegido para sincronizar las tasas oficiales globales (BCV USD y EUR).
 * Autoriza exclusivamente:
 *  1) Invocación programada con secreto de servidor (`KORA_RATES_SYNC_SECRET` o `CRON_SECRET`), o
 *  2) Sesión autenticada de un administrador de plataforma (`platform_admin`).
 *
 * IMPORTANTE: Este endpoint provee el mecanismo de ejecución centralizado; el scheduler
 * periódico en infraestructura (Vercel Cron / GitHub Actions / cron externo) queda pendiente
 * de configuración en el entorno de despliegue.
 */
function errorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('code' in error)) return null;
  return typeof error.code === 'string' ? error.code : null;
}

async function resolveManualAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { response: Response.json({ ok: false, error: 'Debes iniciar sesión.' }, { status: 401 }) };

  const { data: adminCheck, error } = await isPlatformAdmin(supabase);
  if (error) {
    console.error('[official-rates-sync] platform admin check failed:', error.code);
    return { response: Response.json({ ok: false, error: 'No se pudo verificar el acceso.' }, { status: 503 }) };
  }
  if (adminCheck !== true) {
    return { response: Response.json({ ok: false, error: 'Solo un administrador de plataforma puede actualizar estas tasas.' }, { status: 403 }) };
  }
  return { client: supabase };
}

async function getManualQuota() {
  const admin = await resolveManualAdmin();
  if ('response' in admin) return admin.response;
  const quotaResult = await reserveOfficialRateSyncAttempt(admin.client, false);
  if (quotaResult.error || !quotaResult.data) {
    const code = errorCode(quotaResult.error);
    if (code === '42501') {
      return Response.json({ ok: false, error: 'Solo un administrador de plataforma puede consultar la cuota.' }, { status: 403 });
    }
    if (code === '42883' || code === 'PGRST202') {
      return Response.json({ ok: false, error: 'La cuota manual requiere instalar la actualización del servidor.' }, { status: 503 });
    }
    console.error('[official-rates-sync] quota status failed:', code ?? 'unknown');
    return Response.json({ ok: false, error: 'No se pudo consultar la disponibilidad de sincronización.' }, { status: 503 });
  }
  return Response.json({ ok: true, quota: quotaResult.data });
}

async function handleOfficialRatesSync(request: Request) {
  const expectedSecret =
    process.env.KORA_RATES_SYNC_SECRET?.trim() || process.env.CRON_SECRET?.trim() || '';
  const providedSecret = extractRequestSecret(request);

  let authorizedMode: 'cron_secret' | 'platform_admin' | null = null;
  let dbClient: AppSupabaseClient | null = null;

  if (expectedSecret && providedSecret && constantTimeTokenMatch(providedSecret, expectedSecret)) {
    authorizedMode = 'cron_secret';
    dbClient = createScheduledSyncClient();
    if (!dbClient) {
      return Response.json(
        {
          ok: false,
          error: 'Configuración de servidor incompleta para ejecutar la sincronización programada.',
        },
        { status: 503 }
      );
    }
  } else {
    const admin = await resolveManualAdmin();
    if ('response' in admin) return admin.response;
    authorizedMode = 'platform_admin';
    dbClient = admin.client;
  }

  if (!authorizedMode || !dbClient) {
    return Response.json(
      { ok: false, error: 'No autorizado para sincronizar tasas oficiales globales.' },
      { status: 401 }
    );
  }

  let quota: Awaited<ReturnType<typeof reserveOfficialRateSyncAttempt>>['data'] = null;
  if (authorizedMode === 'platform_admin') {
    // La reserva se hace antes de crear/ejecutar el proveedor. El RPC vuelve a
    // validar platform_admin y serializa las solicitudes en PostgreSQL.
    const reservation = await reserveOfficialRateSyncAttempt(dbClient, true);
    if (reservation.error || !reservation.data) {
      const code = errorCode(reservation.error);
      if (code === '42501') {
        return Response.json({ ok: false, error: 'Solo un administrador de plataforma puede actualizar estas tasas.' }, { status: 403 });
      }
      if (code === '42883' || code === 'PGRST202') {
        return Response.json({ ok: false, error: 'La cuota manual requiere instalar la actualización del servidor.' }, { status: 503 });
      }
      console.error('[official-rates-sync] quota reservation failed:', code ?? 'unknown');
      return Response.json({ ok: false, error: 'No se pudo reservar un intento de sincronización.' }, { status: 503 });
    }
    quota = reservation.data;
    if (!quota.reserved) {
      return Response.json(
        {
          ok: false,
          code: 'RATE_LIMITED',
          error: 'Se alcanzó el límite de tres solicitudes manuales por hora.',
          quota,
        },
        { status: 429 }
      );
    }
  }

  const provider = new BcvTodayRateProvider();
  const store = createSupabaseOfficialRateStore(dbClient);
  const result = await syncOfficialRatesGlobally({
    provider,
    store,
    scheduleConfig: {
      extraHolidays: parseExtraHolidaysFromEnv(),
      // Las acciones manuales siempre solicitan actualización inmediata, pero
      // siguen consumiendo cuota; solo el secreto distingue al cron.
      force: authorizedMode === 'platform_admin',
    },
  });

  if (!result.ok) {
    if (result.outcome === 'store_error') {
      console.error('[official-rates-sync] store_error:', result.error);
    }
    return Response.json(
      {
        ok: false,
        outcome: result.outcome,
        code: result.outcome === 'provider_error' ? 'PROVIDER_ERROR' : 'SYNC_ERROR',
        error: result.outcome === 'store_error'
          ? 'No se pudo guardar la actualización de tasas oficiales.'
          : 'El proveedor no respondió con tasas válidas. Se conserva la última actualización.',
        preservedLastValidRates: result.preservedLastValidRates,
        schedule: result.schedule,
        ...(quota ? { quota } : {}),
      },
      { status: result.outcome === 'provider_error' ? 502 : 500 }
    );
  }

  return Response.json({
    ok: true,
    outcome: result.outcome,
    schedule: result.schedule,
    insertedRows: result.outcome === 'skipped_schedule' ? 0 : result.persist.insertedRows,
    effectiveDate: result.outcome === 'skipped_schedule' ? null : result.snapshot.effectiveDate,
    lastSuccessfulAt: result.outcome === 'skipped_schedule' ? null : result.persist.syncedAt,
    ...(quota ? { quota } : {}),
  });
}

export async function GET() {
  return getManualQuota();
}

export async function POST(request: Request) {
  return handleOfficialRatesSync(request);
}
