'use server';

import { cookies, headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import type { InspectedTenantInvitationValid, InvitationActivationMode } from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { TENANT_COOKIE_NAME, TENANT_COOKIE_OPTIONS } from '@/lib/tenant/cookie';
import {
  activateExistingUserWithCodeService,
  activateNewUserWithCodeService,
  inspectActivationCodeService,
} from '@/lib/invitations/activation-service';

export type InspectActivationActionState = {
  success?: boolean;
  error?: string;
  code?: string;
  tenantId?: string;
  invitation?: InspectedTenantInvitationValid;
  sessionEmail?: string | null;
  emailMatchesSession?: boolean | null;
};

export type CompleteActivationActionState = {
  success?: boolean;
  error?: string;
  suggestExistingAccountLogin?: boolean;
  tenantId?: string;
  tenantName?: string;
  role?: InspectedTenantInvitationValid['role'];
  activationMode?: InvitationActivationMode;
  signedIn?: boolean;
};

async function resolveClientIpKey(): Promise<string> {
  try {
    const headerStore = await headers();
    const forwarded = headerStore.get('x-forwarded-for');
    if (forwarded) {
      const first = forwarded.split(',')[0]?.trim();
      if (first) return first;
    }
    const realIp = headerStore.get('x-real-ip')?.trim();
    if (realIp) return realIp;
  } catch {
    // En tests sin headers() configurado, usar clave por defecto
  }
  return 'local-request';
}

export async function inspectActivationCodeAction(
  _previous: InspectActivationActionState | null,
  formData: FormData
): Promise<InspectActivationActionState> {
  const code = String(formData.get('code') ?? '').trim();
  const tenantId = String(formData.get('tenant_id') ?? '').trim() || null;
  const supabase = await createClient();
  const ipKey = await resolveClientIpKey();

  const result = await inspectActivationCodeService({
    supabase,
    code,
    tenantId,
    ipKey,
  });

  if (!result.ok) {
    return { error: result.error, code, tenantId: tenantId ?? undefined };
  }

  return {
    success: true,
    code,
    tenantId: result.invitation.tenant_id,
    invitation: result.invitation,
    sessionEmail: result.sessionEmail,
    emailMatchesSession: result.emailMatchesSession,
  };
}

export async function activateNewUserAction(
  _previous: CompleteActivationActionState | null,
  formData: FormData
): Promise<CompleteActivationActionState> {
  const code = String(formData.get('code') ?? '').trim();
  const tenantId = String(formData.get('tenant_id') ?? '').trim() || null;
  const fullName = String(formData.get('full_name') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const confirmPassword = String(formData.get('confirm_password') ?? '');

  const supabase = await createClient();
  const ipKey = await resolveClientIpKey();

  const result = await activateNewUserWithCodeService({
    supabase,
    code,
    tenantId,
    fullName,
    password,
    confirmPassword,
    ipKey,
  });

  if (!result.ok) {
    return {
      error: result.error,
      suggestExistingAccountLogin: result.suggestExistingAccountLogin,
    };
  }

  const cookieStore = await cookies();
  cookieStore.set(TENANT_COOKIE_NAME, result.tenantId, TENANT_COOKIE_OPTIONS);
  revalidatePath('/select-tenant');
  revalidatePath('/equipo');

  return {
    success: true,
    tenantId: result.tenantId,
    tenantName: result.tenantName,
    role: result.role,
    activationMode: result.activationMode,
    signedIn: result.signedIn,
  };
}

export async function activateExistingUserAction(
  _previous: CompleteActivationActionState | null,
  formData: FormData
): Promise<CompleteActivationActionState> {
  const code = String(formData.get('code') ?? '').trim();
  const tenantId = String(formData.get('tenant_id') ?? '').trim() || null;
  const password = String(formData.get('password') ?? '');

  const supabase = await createClient();
  const ipKey = await resolveClientIpKey();

  const result = await activateExistingUserWithCodeService({
    supabase,
    code,
    tenantId,
    password: password || null,
    ipKey,
  });

  if (!result.ok) {
    return { error: result.error };
  }

  const cookieStore = await cookies();
  cookieStore.set(TENANT_COOKIE_NAME, result.tenantId, TENANT_COOKIE_OPTIONS);
  revalidatePath('/select-tenant');
  revalidatePath('/equipo');

  return {
    success: true,
    tenantId: result.tenantId,
    tenantName: result.tenantName,
    role: result.role,
    activationMode: result.activationMode,
    signedIn: result.signedIn,
  };
}
