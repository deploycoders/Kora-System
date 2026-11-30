'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  createDeliveryNote,
  registerDeliveryNoteRefund,
  voidDeliveryNote,
  type DeliveryNoteItemInput,
  type DeliveryNotePaymentInput,
  type PaymentMethod,
} from '@kora/db';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';

export type SalesActionState = {
  success?: boolean;
  error?: string;
};

const SALES_ROLES = ['owner', 'admin', 'cajero'] as const;

const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'CASH_USD',
  'CASH_VES',
  'PAGO_MOVIL',
  'TRANSFER_VES',
  'USDT_BINANCE',
];

function isPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value);
}

async function resolveSalesContext() {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) {
    return { error: 'No se encontró una empresa activa seleccionada' as const };
  }

  const supabase = await createClient();
  try {
    const context = await requireTenantRole(supabase, SALES_ROLES, tenantId);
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
    if (!isPaymentMethod(methodRaw)) {
      return { error: 'El método de pago no es válido' };
    }
    if (!currency) {
      return { error: 'La moneda del pago es obligatoria' };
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
    }
    payments.push(payment);
  }

  const ivaRaw = String(formData.get('iva_rate') ?? '').trim();
  let ivaRate: number | undefined;
  if (ivaRaw) {
    const parsed = parseFloat(ivaRaw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return { error: 'La alícuota de IVA no es válida' };
    }
    ivaRate = parsed;
  }

  const resolved = await resolveSalesContext();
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
  if (!deliveryNoteId) {
    return { error: 'Falta la nota de entrega' };
  }
  if (!voidReason) {
    return { error: 'Debes indicar el motivo de anulación' };
  }

  const resolved = await resolveSalesContext();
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

  if (!deliveryNoteId || !reason) {
    return { error: 'La nota y el motivo del reembolso son obligatorios' };
  }
  if (!isPaymentMethod(methodRaw)) {
    return { error: 'El método de reembolso no es válido' };
  }
  if (!currency) {
    return { error: 'La moneda del reembolso es obligatoria' };
  }

  const amount = parsePositiveNumber(formData.get('amount_original'), 'El monto');
  if ('error' in amount) return { error: amount.error };

  const rate = parsePositiveNumber(formData.get('exchange_rate_used'), 'La tasa');
  if ('error' in rate) return { error: rate.error };

  const resolved = await resolveSalesContext();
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
