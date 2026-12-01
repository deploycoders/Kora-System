'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import {
  createDeliveryNote,
  registerDeliveryNoteRefund,
  SQL_PAYMENT_CURRENCIES,
  SQL_PAYMENT_METHOD_CURRENCY,
  SQL_PAYMENT_METHODS,
  voidDeliveryNote,
  type AppRole,
  type DeliveryNoteItemInput,
  type DeliveryNotePaymentInput,
  type SqlPaymentCurrency,
  type SqlPaymentMethod,
} from '@kora/db';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';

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
    return { supabase, tenantId: context.tenant.id };
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) {
      console.error('[sales-action] Could not validate tenant context', error);
    }
    return { error: backendError.message };
  }
}

function parsePositiveNumber(raw: FormDataEntryValue | null, label: string) {
  const value = parseFloat(String(raw ?? ''));
  if (!Number.isFinite(value) || value <= 0) {
    return { error: `${label} debe ser un número positivo` as const };
  }
  return { value };
}

export async function createDeliveryNoteAction(
  _prevState: SalesActionState | null,
  formData: FormData
): Promise<SalesActionState> {
  const customerId = String(formData.get('customer_id') ?? '').trim() || null;
  const notes = String(formData.get('notes') ?? '').trim() || null;
  const productIds = formData.getAll('item_product_id').map((value) => String(value).trim());
  const qtys = formData.getAll('item_qty').map((value) => String(value).trim());
  const prices = formData.getAll('item_unit_price_usd').map((value) => String(value).trim());

  const items: DeliveryNoteItemInput[] = [];
  for (let index = 0; index < productIds.length; index += 1) {
    const productId = productIds[index];
    if (!productId) continue;
    const qty = parseFloat(qtys[index] ?? '');
    if (!Number.isFinite(qty) || qty <= 0) {
      return { error: 'Cada línea debe tener una cantidad positiva' };
    }
    const item: DeliveryNoteItemInput = { productId, qty };
    const priceRaw = prices[index];
    if (priceRaw) {
      const price = parseFloat(priceRaw);
      if (!Number.isFinite(price) || price < 0) {
        return { error: 'El precio de línea no es válido' };
      }
      item.unitPriceUsd = price;
    }
    items.push(item);
  }

  if (items.length === 0) {
    return { error: 'Debes agregar al menos un producto a la nota' };
  }

  const methodRaw = String(formData.get('payment_method') ?? '').trim();
  const currency = String(formData.get('payment_currency') ?? '').trim().toUpperCase();
  const amountRaw = String(formData.get('payment_amount') ?? '').trim();
  const rateRaw = String(formData.get('payment_exchange_rate') ?? '').trim();
  const referenceCode = String(formData.get('payment_reference') ?? '').trim() || null;

  const payments: DeliveryNotePaymentInput[] = [];
  if (methodRaw || amountRaw) {
    if (!isSqlPaymentMethod(methodRaw)) {
      return {
        error:
          'El método de pago no es válido. Usa cash_usd, cash_bs, pago_movil, transfer_bs o usdt.',
      };
    }
    if (!isSqlPaymentCurrency(currency)) {
      return { error: 'La moneda del pago no es válida. Usa USD, BS o USDT.' };
    }
    if (SQL_PAYMENT_METHOD_CURRENCY[methodRaw] !== currency) {
      return { error: 'La moneda no corresponde al método de pago seleccionado' };
    }
    const amount = parsePositiveNumber(amountRaw, 'El monto del pago');
    if ('error' in amount) return { error: amount.error };

    const payment: DeliveryNotePaymentInput = {
      method: methodRaw,
      currency,
      amountOriginal: amount.value,
      referenceCode,
    };
    if (rateRaw) {
      const rate = parsePositiveNumber(rateRaw, 'La tasa del pago');
      if ('error' in rate) return { error: rate.error };
      payment.exchangeRateUsed = rate.value;
    } else if (currency === 'BS') {
      return { error: 'La tasa del pago en BS es obligatoria y debe ser mayor a cero' };
    }
    payments.push(payment);
  }

  const ivaRaw = String(formData.get('iva_rate') ?? '').trim();
  let ivaRate: number | undefined;
  if (ivaRaw) {
    const parsed = parseFloat(ivaRaw);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      return { error: 'La alícuota de IVA debe estar entre 0 y 100' };
    }
    ivaRate = parsed;
  }

  const resolved = await resolveSalesContext(CREATE_SALE_ROLES);
  if ('error' in resolved) return { error: resolved.error };

  const { error } = await createDeliveryNote(resolved.supabase, resolved.tenantId, {
    customerId,
    items,
    payments,
    ivaRate,
    notes,
  });

  if (error) {
    console.error('[sales-action] Could not create delivery note', error);
    return { error: 'No se pudo emitir la nota de entrega. Intenta nuevamente.' };
  }

  revalidatePath('/ventas');
  revalidatePath('/inventario');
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

  const { error } = await voidDeliveryNote(resolved.supabase, deliveryNoteId, voidReason);
  if (error) {
    console.error('[sales-action] Could not void delivery note', error);
    return { error: 'No se pudo anular la nota de entrega.' };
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
        'El método de devolución no es válido. Usa cash_usd, cash_bs, pago_movil, transfer_bs o usdt.',
    };
  }
  if (!isSqlPaymentCurrency(currency)) {
    return { error: 'La moneda de devolución no es válida. Usa USD, BS o USDT.' };
  }
  if (SQL_PAYMENT_METHOD_CURRENCY[methodRaw] !== currency) {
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
    return { error: 'No se pudo registrar el reembolso.' };
  }

  revalidatePath('/ventas');
  return { success: true };
}
