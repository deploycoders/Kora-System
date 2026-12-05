'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { mapSupabaseError, toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { createCustomer, setCustomerActive, updateCustomer, type CustomerInput } from '@kora/db';

export type CreatedCustomerSummary = {
  id: string;
  name: string;
  document_id: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  is_active: boolean;
};

export type CustomerActionState = {
  success?: boolean;
  error?: string;
  customer?: CreatedCustomerSummary;
};

const CUSTOMER_WRITE_ROLES = ['owner', 'admin', 'cajero'] as const;

async function customerWriteContext() {
  const tenantId = (await cookies()).get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) return { error: 'No se encontró una empresa activa seleccionada' as const };
  const supabase = await createClient();
  try {
    const context = await requireTenantRole(supabase, CUSTOMER_WRITE_ROLES, tenantId, {
      featureKey: 'customers',
    });
    return { supabase, tenantId: context.tenant.id };
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) console.error('[customer-action] Tenant validation failed', error);
    return { error: backendError.message };
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateOptionalEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    return 'El correo electrónico no tiene un formato válido';
  }
  return null;
}

function customerInput(formData: FormData): CustomerInput {
  return {
    name: String(formData.get('name') ?? '').trim(),
    documentId: String(formData.get('document_id') ?? '').trim() || null,
    phone: String(formData.get('phone') ?? '').trim() || null,
    email: String(formData.get('email') ?? '').trim() || null,
    address: String(formData.get('address') ?? '').trim() || null,
    notes: String(formData.get('notes') ?? '').trim() || null,
  };
}

async function finishCustomerWrite(
  result: Promise<{ data?: unknown; error: unknown }>,
  operation: string,
  createdInput?: CustomerInput
): Promise<CustomerActionState> {
  const { data, error } = await result;
  if (error) {
    console.error(`[customer-action] ${operation} failed`, error);
    return {
      error: mapSupabaseError(error, 'No se pudo guardar el cliente. Intenta nuevamente.').message,
    };
  }
  revalidatePath('/clientes');
  revalidatePath('/clientes', 'layout');
  revalidatePath('/ventas');

  if (operation === 'create' && createdInput && typeof data === 'string' && data.trim()) {
    return {
      success: true,
      customer: {
        id: data.trim(),
        name: createdInput.name,
        document_id: createdInput.documentId ?? null,
        phone: createdInput.phone ?? null,
        email: createdInput.email ?? null,
        address: createdInput.address ?? null,
        is_active: true,
      },
    };
  }

  return { success: true };
}

export async function createCustomerAction(
  _previous: CustomerActionState | null,
  formData: FormData
): Promise<CustomerActionState> {
  const input = customerInput(formData);
  if (!input.name) return { error: 'El nombre del cliente es obligatorio' };
  const emailError = validateOptionalEmail(input.email);
  if (emailError) return { error: emailError };
  const context = await customerWriteContext();
  if ('error' in context) return { error: context.error };
  return finishCustomerWrite(
    createCustomer(context.supabase, context.tenantId, input),
    'create',
    input
  );
}

export async function updateCustomerAction(
  _previous: CustomerActionState | null,
  formData: FormData
): Promise<CustomerActionState> {
  const customerId = String(formData.get('customer_id') ?? '').trim();
  const input = customerInput(formData);
  if (!customerId || !UUID_RE.test(customerId) || !input.name) {
    return { error: 'Identificador y nombre del cliente son obligatorios' };
  }
  const emailError = validateOptionalEmail(input.email);
  if (emailError) return { error: emailError };
  const context = await customerWriteContext();
  if ('error' in context) return { error: context.error };
  return finishCustomerWrite(
    updateCustomer(context.supabase, context.tenantId, { ...input, customerId }),
    'update'
  );
}

export async function setCustomerActiveAction(
  _previous: CustomerActionState | null,
  formData: FormData
): Promise<CustomerActionState> {
  const customerId = String(formData.get('customer_id') ?? '').trim();
  const activeValue = String(formData.get('is_active') ?? '');
  if (!customerId || !['true', 'false'].includes(activeValue)) {
    return { error: 'Datos de activación inválidos' };
  }
  const context = await customerWriteContext();
  if ('error' in context) return { error: context.error };
  return finishCustomerWrite(
    setCustomerActive(context.supabase, context.tenantId, customerId, activeValue === 'true'),
    'set-active'
  );
}
