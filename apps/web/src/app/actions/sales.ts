'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import {
  createDeliveryNote,
  getProductsByIds,
  isAllowedSqlPaymentCurrency,
  registerDeliveryNoteRefund,
  SQL_PAYMENT_CURRENCIES,
  SQL_PAYMENT_METHODS,
  voidDeliveryNote,
  type AppRole,
  type DeliveryNoteItemInput,
  type DeliveryNotePaymentInput,
  type SqlPaymentCurrency,
  type SqlPaymentMethod,
} from '@kora/db';
import {
  convertToUsd,
  reconcileCanonicalPayments,
  roundMoney,
  validateQuantityPrecision,
} from '@kora/domain';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { mapSupabaseError, toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { loadTenantEffectiveRates } from '@/lib/rates/tenant-rates-resolver';

export type SalesActionState = {
  success?: boolean;
  error?: string;
};

const CREATE_SALE_ROLES = ['owner', 'admin', 'cajero'] as const;
const CORRECTIVE_SALE_ROLES = ['owner', 'admin'] as const;
const uuidSchema = z.string().uuid();

function isSqlPaymentMethod(value: string): value is SqlPaymentMethod {
  return (SQL_PAYMENT_METHODS as readonly string[]).includes(value);
}

function isSqlPaymentCurrency(value: string): value is SqlPaymentCurrency {
  return (SQL_PAYMENT_CURRENCIES as readonly string[]).includes(value);
}

async function resolveSalesContext(
  roles: readonly AppRole[],
  options: { allowInactiveSubscription?: boolean } = {}
) {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) {
    return { error: 'No se encontró una empresa activa seleccionada' as const };
  }

  const supabase = await createClient();
  try {
    const context = await requireTenantRole(supabase, roles, tenantId, options);
    return { supabase, tenantId: context.tenant.id, role: context.role };
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) {
      console.error('[sales-action] Could not validate tenant context', error);
    }
    return { error: backendError.message };
  }
}

const STRICT_DECIMAL_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

function parseStrictNumber(raw: FormDataEntryValue | string | number | null | undefined) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !STRICT_DECIMAL_RE.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function parsePositiveNumber(
  raw: FormDataEntryValue | string | number | null | undefined,
  label: string
): { value: number } | { error: string } {
  const value = parseStrictNumber(raw);
  if (value === null || value <= 0) {
    return { error: `${label} debe ser un número positivo` };
  }
  return { value };
}

function validateAndBuildPayment(raw: {
  method: string;
  currency: string;
  amount: FormDataEntryValue | string | number | null | undefined;
  reference: string | null;
  effectiveBcvUsdRate: number | null;
}): { payment: DeliveryNotePaymentInput } | { error: string } {
  const methodRaw = raw.method.trim();
  const currencyRaw = raw.currency.trim().toUpperCase();

  if (!isSqlPaymentMethod(methodRaw)) {
    return {
      error:
        'El método de pago no es válido. Usa cash_usd, cash_bs, pago_movil, transfer_bs, usdt o card.',
    };
  }
  if (!isSqlPaymentCurrency(currencyRaw)) {
    return { error: 'La moneda del pago no es válida. Usa USD, BS o USDT.' };
  }
  if (!isAllowedSqlPaymentCurrency(methodRaw, currencyRaw)) {
    return { error: 'La moneda no corresponde al método de pago seleccionado' };
  }

  const amount = parsePositiveNumber(raw.amount, 'El monto del pago');
  if ('error' in amount) return { error: amount.error };

  const payment: DeliveryNotePaymentInput = {
    method: methodRaw,
    currency: currencyRaw,
    amountOriginal: amount.value,
    exchangeRateUsed: 1,
    referenceCode: raw.reference,
  };

  let effectiveRate = 1;
  if (currencyRaw === 'BS') {
    const resolvedRate = raw.effectiveBcvUsdRate;
    if (resolvedRate === null || !Number.isFinite(resolvedRate) || resolvedRate <= 0) {
      return {
        error: 'No hay una tasa operativa válida para convertir pagos en bolívares. Actualiza las tasas o solicita un ajuste autorizado.',
      };
    }
    payment.exchangeRateUsed = resolvedRate;
    effectiveRate = resolvedRate;
  }

  const usdEquivalent =
    currencyRaw === 'USD' || currencyRaw === 'USDT'
      ? roundMoney(amount.value)
      : convertToUsd(amount.value, effectiveRate);

  if (!Number.isFinite(usdEquivalent) || usdEquivalent <= 0) {
    return { error: 'El equivalente en USD de cada pago debe ser mayor a cero' };
  }

  return { payment };
}

function parsePaymentsFromFormData(
  formData: FormData,
  effectiveBcvUsdRate: number | null
): { payments: DeliveryNotePaymentInput[] } | { error: string } {
  const paymentsJsonRaw = formData.get('payments_json');
  if (paymentsJsonRaw !== null && String(paymentsJsonRaw).trim() !== '') {
    if (typeof paymentsJsonRaw !== 'string') {
      return { error: 'La estructura de pagos enviada no es válida' };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(paymentsJsonRaw);
    } catch {
      return { error: 'La estructura de pagos enviada está malformada' };
    }
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return { error: 'Debes registrar al menos un pago válido para emitir la nota de entrega' };
    }
    const payments: DeliveryNotePaymentInput[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return { error: 'Cada pago debe ser un objeto válido' };
      }
      const record = entry as Record<string, unknown>;
      const method = typeof record.method === 'string' ? record.method : '';
      const currency = typeof record.currency === 'string' ? record.currency : '';
      const amountRaw = record.amountOriginal ?? record.amount_original;
      if (typeof amountRaw !== 'string' && typeof amountRaw !== 'number') {
        return { error: 'El monto del pago debe ser un número positivo' };
      }
      const refRaw = record.referenceCode ?? record.reference_code;
      if (refRaw !== undefined && refRaw !== null && typeof refRaw !== 'string') {
        return { error: 'La referencia del pago no es válida' };
      }
      const reference = typeof refRaw === 'string' ? refRaw.trim() || null : null;

      const built = validateAndBuildPayment({
        method,
        currency,
        amount: amountRaw,
        reference,
        effectiveBcvUsdRate,
      });
      if ('error' in built) return { error: built.error };
      payments.push(built.payment);
    }
    return { payments };
  }

  const methods = formData.getAll('payment_method').map((value) => String(value).trim());
  const currencies = formData
    .getAll('payment_currency')
    .map((value) => String(value).trim().toUpperCase());
  const amounts = formData.getAll('payment_amount').map((value) => String(value).trim());
  const references = formData.getAll('payment_reference').map((value) => String(value).trim());

  const rowCount = Math.max(
    methods.length,
    currencies.length,
    amounts.length,
    references.length
  );

  const payments: DeliveryNotePaymentInput[] = [];
  for (let index = 0; index < rowCount; index += 1) {
    const methodRaw = methods[index] ?? '';
    const currencyRaw = currencies[index] ?? '';
    const amountRaw = amounts[index] ?? '';
    const referenceRaw = references[index] ?? '';

    const hasAnyValue = Boolean(methodRaw || amountRaw || referenceRaw);
    if (!hasAnyValue) {
      if (currencyRaw && !isSqlPaymentCurrency(currencyRaw)) {
        return { error: 'La moneda del pago no es válida. Usa USD, BS o USDT.' };
      }
      continue;
    }

    const built = validateAndBuildPayment({
      method: methodRaw,
      currency: currencyRaw,
      amount: amountRaw,
      reference: referenceRaw || null,
      effectiveBcvUsdRate,
    });
    if ('error' in built) return { error: built.error };
    payments.push(built.payment);
  }

  if (payments.length === 0) {
    return { error: 'Debes registrar al menos un pago para emitir la nota de entrega' };
  }

  return { payments };
}

export async function createDeliveryNoteAction(
  _prevState: SalesActionState | null,
  formData: FormData
): Promise<SalesActionState> {
  const resolved = await resolveSalesContext(CREATE_SALE_ROLES);
  if ('error' in resolved) return { error: resolved.error };

  const customerId = String(formData.get('customer_id') ?? '').trim() || null;
  if (customerId && !uuidSchema.safeParse(customerId).success) {
    return { error: 'Identificador de cliente inválido' };
  }

  const notes = String(formData.get('notes') ?? '').trim() || null;
  const productIds = formData.getAll('item_product_id').map((value) => String(value).trim());
  const qtys = formData.getAll('item_qty').map((value) => String(value).trim());
  const prices = formData.getAll('item_unit_price_usd').map((value) => String(value).trim());

  const itemRowCount = Math.max(productIds.length, qtys.length, prices.length);
  const items: DeliveryNoteItemInput[] = [];
  const rawQtyByProductId = new Map<string, string>();
  const seenProductIds = new Set<string>();

  for (let index = 0; index < itemRowCount; index += 1) {
    const productId = productIds[index] ?? '';
    const qtyRaw = qtys[index] ?? '';
    const priceRaw = prices[index] ?? '';

    if (!productId) {
      if (qtyRaw || priceRaw) {
        return { error: 'Cada línea con cantidad o precio debe seleccionar un producto' };
      }
      continue;
    }
    if (!uuidSchema.safeParse(productId).success) {
      return { error: 'Identificador de producto inválido' };
    }
    if (seenProductIds.has(productId)) {
      return { error: 'No se permiten productos duplicados en una misma venta' };
    }
    seenProductIds.add(productId);

    const qty = parseStrictNumber(qtyRaw);
    if (qty === null || qty <= 0) {
      return { error: 'Cada línea debe tener una cantidad positiva' };
    }
    rawQtyByProductId.set(productId, qtyRaw);

    const item: DeliveryNoteItemInput = { productId, qty };
    if (priceRaw) {
      const price = parseStrictNumber(priceRaw);
      if (price === null || price < 0) {
        return { error: 'El precio de línea no es válido' };
      }
      item.unitPriceUsd = price;
    }
    items.push(item);
  }

  if (items.length === 0) {
    return { error: 'Debes agregar al menos un producto a la nota' };
  }

  const ivaRaw = String(formData.get('iva_rate') ?? '').trim();
  let ivaRate: number | undefined;
  if (ivaRaw) {
    const parsed = parseStrictNumber(ivaRaw);
    if (parsed === null || parsed < 0 || parsed > 100) {
      return { error: 'La alícuota de IVA debe estar entre 0 y 100' };
    }
    ivaRate = parsed;
  }

  const overrideFlagRaw = formData.get('rate_override_enabled');
  if (
    overrideFlagRaw !== null &&
    overrideFlagRaw !== 'true' &&
    overrideFlagRaw !== 'false'
  ) {
    return { error: 'La opción de ajuste de tasa no es válida.' };
  }
  const rateOverrideEnabled = overrideFlagRaw === 'true';
  if (rateOverrideEnabled && resolved.role !== 'owner' && resolved.role !== 'admin') {
    return { error: 'Solo owner o admin pueden modificar la tasa para esta operación.' };
  }

  let ratesBundle: Awaited<ReturnType<typeof loadTenantEffectiveRates>> | null = null;
  try {
    ratesBundle = await loadTenantEffectiveRates(resolved.supabase, resolved.tenantId);
  } catch (error) {
    console.error('[sales-action] Could not load effective rates for sale validation', error);
  }

  const resolvedBcvUsdRate = ratesBundle?.bcvUsdRate?.rate_value;
  const validResolvedBcvUsdRate =
    typeof resolvedBcvUsdRate === 'number' &&
    Number.isFinite(resolvedBcvUsdRate) &&
    resolvedBcvUsdRate > 0
      ? resolvedBcvUsdRate
      : null;

  let bcvUsdRateForOperation = validResolvedBcvUsdRate;
  if (rateOverrideEnabled) {
    const parsedOverride = parsePositiveNumber(
      formData.get('operation_rate_override'),
      'La tasa excepcional'
    );
    if ('error' in parsedOverride) return { error: parsedOverride.error };
    bcvUsdRateForOperation = parsedOverride.value;
  }

  const parsedPayments = parsePaymentsFromFormData(formData, bcvUsdRateForOperation);
  if ('error' in parsedPayments) {
    return { error: parsedPayments.error };
  }
  const { payments } = parsedPayments;

  const { data: catalogProducts, error: productsError } = await getProductsByIds(
    resolved.supabase,
    resolved.tenantId,
    items.map((item) => item.productId)
  );
  if (productsError || !catalogProducts) {
    console.error('[sales-action] Could not load products for total validation', productsError);
    return { error: 'No se pudieron validar los productos de la venta. Intenta nuevamente.' };
  }

  const activeProductsById = new Map<
    string,
    { name: string; priceUsd: number; quantityDecimals: number | null }
  >();
  for (const product of catalogProducts) {
    if (product.is_active) {
      activeProductsById.set(product.id, {
        name: product.name,
        priceUsd: Number(product.price_usd),
        quantityDecimals:
          typeof product.quantity_decimals === 'number' ? product.quantity_decimals : null,
      });
    }
  }

  let subtotalUsd = 0;
  for (const item of items) {
    const catalogProduct = activeProductsById.get(item.productId);
    if (!catalogProduct || !Number.isFinite(catalogProduct.priceUsd)) {
      return { error: 'Uno o más productos no existen o están inactivos en este negocio' };
    }
    if (catalogProduct.quantityDecimals !== null) {
      const precisionCheck = validateQuantityPrecision(
        rawQtyByProductId.get(item.productId) ?? item.qty,
        catalogProduct.quantityDecimals,
        { allowZero: false, label: `La cantidad de "${catalogProduct.name}"` }
      );
      if (!precisionCheck.ok) {
        return { error: precisionCheck.error };
      }
    }
    const effectiveUnitPrice = item.unitPriceUsd ?? catalogProduct.priceUsd;
    const lineTotal = roundMoney(item.qty * effectiveUnitPrice);
    subtotalUsd = roundMoney(subtotalUsd + lineTotal);
  }

  const effectiveIvaRate = ivaRate ?? 0;
  const ivaUsd = roundMoney(subtotalUsd * (effectiveIvaRate / 100));
  const saleTotalUsd = roundMoney(subtotalUsd + ivaUsd);

  const reconciliation = reconcileCanonicalPayments(saleTotalUsd, payments);
  if (!reconciliation.isValidCombination) {
    return {
      error:
        reconciliation.errorMessage ??
        'La combinación de pagos excede el total permitido de la venta.',
    };
  }
  if (!reconciliation.isFullyPaid) {
    return {
      error: `Pago insuficiente. Total: ${reconciliation.totalUsdRequired.toFixed(2)} USD. Recibido: ${reconciliation.totalUsdPaid.toFixed(2)} USD.`,
    };
  }

  const { error } = await createDeliveryNote(resolved.supabase, resolved.tenantId, {
    customerId,
    items,
    payments,
    ivaRate,
    notes,
    rateBcvUsd: bcvUsdRateForOperation ?? undefined,
    rateEuro: ratesBundle?.euroRate?.rate_value,
    rateUsdt: ratesBundle?.usdtRate?.rate_value,
  });

  if (error) {
    console.error('[sales-action] Could not create delivery note', error);
    return {
      error: mapSupabaseError(error, 'No se pudo emitir la nota de entrega. Intenta nuevamente.').message,
    };
  }

  revalidatePath('/');
  revalidatePath('/ventas');
  revalidatePath('/inventario');
  revalidatePath('/caja');
  return { success: true };
}

export async function voidDeliveryNoteAction(
  _prevState: SalesActionState | null,
  formData: FormData
): Promise<SalesActionState> {
  const deliveryNoteId = String(formData.get('delivery_note_id') ?? '').trim();
  const voidReason = String(formData.get('void_reason') ?? '').trim();
  if (!uuidSchema.safeParse(deliveryNoteId).success) {
    return { error: 'Identificador de nota de entrega inválido' };
  }
  if (voidReason.length < 3) {
    return { error: 'Debes indicar un motivo de anulación válido (mínimo 3 caracteres)' };
  }

  const resolved = await resolveSalesContext(CORRECTIVE_SALE_ROLES, {
    allowInactiveSubscription: true,
  });
  if ('error' in resolved) return { error: resolved.error };

  const { error } = await voidDeliveryNote(
    resolved.supabase,
    resolved.tenantId,
    deliveryNoteId,
    voidReason
  );
  if (error) {
    console.error('[sales-action] Could not void delivery note', error);
    return {
      error: mapSupabaseError(error, 'No se pudo anular la nota de entrega.').message,
    };
  }

  revalidatePath('/ventas');
  revalidatePath('/inventario');
  return { success: true };
}

export async function registerDeliveryNoteRefundAction(
  _prevState: SalesActionState | null,
  formData: FormData
): Promise<SalesActionState> {
  const deliveryNoteId = String(formData.get('delivery_note_id') ?? '').trim();
  const reason = String(formData.get('reason') ?? '').trim();
  const methodRaw = String(formData.get('method') ?? '').trim();
  const currency = String(formData.get('currency') ?? '').trim().toUpperCase();

  if (!uuidSchema.safeParse(deliveryNoteId).success) {
    return { error: 'Identificador de nota de entrega inválido' };
  }
  if (reason.length < 3) {
    return { error: 'Debes indicar un motivo de devolución válido (mínimo 3 caracteres)' };
  }
  if (!isSqlPaymentMethod(methodRaw)) {
    return {
      error:
        'El método de devolución no es válido. Usa cash_usd, cash_bs, pago_movil, transfer_bs, usdt o card.',
    };
  }
  if (!isSqlPaymentCurrency(currency)) {
    return { error: 'La moneda de devolución no es válida. Usa USD, BS o USDT.' };
  }
  if (!isAllowedSqlPaymentCurrency(methodRaw, currency)) {
    return { error: 'La moneda no corresponde al método de devolución seleccionado' };
  }

  const amount = parsePositiveNumber(formData.get('amount_original'), 'El monto');
  if ('error' in amount) return { error: amount.error };

  const rate = parsePositiveNumber(formData.get('exchange_rate_used'), 'La tasa');
  if ('error' in rate) return { error: rate.error };

  const resolved = await resolveSalesContext(CORRECTIVE_SALE_ROLES, {
    allowInactiveSubscription: true,
  });
  if ('error' in resolved) return { error: resolved.error };

  const { error } = await registerDeliveryNoteRefund(resolved.supabase, resolved.tenantId, {
    deliveryNoteId,
    amountOriginal: amount.value,
    currency,
    method: methodRaw,
    exchangeRateUsed: rate.value,
    reason,
  });

  if (error) {
    console.error('[sales-action] Could not register refund', error);
    return {
      error: mapSupabaseError(error, 'No se pudo registrar el reembolso.').message,
    };
  }

  revalidatePath('/ventas');
  revalidatePath('/caja');
  revalidatePath('/reportes');
  return { success: true };
}
