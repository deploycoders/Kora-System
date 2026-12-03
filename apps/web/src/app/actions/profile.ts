'use server';

import { revalidatePath } from 'next/cache';
import { updateMyProfile } from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { mapSupabaseError, toBackendError } from '@/lib/errors/backend-error';
import { validateNewPasswordPolicy } from '@/lib/invitations/activation-code';

export type ProfileActionState = {
  success?: boolean;
  error?: string;
  message?: string;
};

export async function updateMyProfileAction(
  _previous: ProfileActionState | null,
  formData: FormData
): Promise<ProfileActionState> {
  const supabase = await createClient();
  try {
    await requireAuthenticatedUser(supabase);
  } catch (error) {
    return { error: toBackendError(error).message };
  }

  const fullName = String(formData.get('full_name') ?? '').trim();
  if (fullName.length < 2 || fullName.length > 120) {
    return { error: 'El nombre completo debe tener entre 2 y 120 caracteres.' };
  }

  const { error } = await updateMyProfile(supabase, fullName);
  if (error) {
    console.error('[profile-action] updateMyProfile failed', error);
    return {
      error: mapSupabaseError(error, 'No se pudo actualizar tu nombre.').message,
    };
  }

  // Sincronización best-effort con metadatos de Supabase Auth
  try {
    await supabase.auth.updateUser({ data: { full_name: fullName } });
  } catch {
    // El perfil en PostgreSQL ya quedó actualizado
  }

  revalidatePath('/perfil');
  revalidatePath('/equipo');
  return { success: true, message: 'Nombre actualizado correctamente.' };
}

export async function changeMyPasswordAction(
  _previous: ProfileActionState | null,
  formData: FormData
): Promise<ProfileActionState> {
  const supabase = await createClient();
  let user;
  try {
    user = await requireAuthenticatedUser(supabase);
  } catch (error) {
    return { error: toBackendError(error).message };
  }

  if (!user.email) {
    return { error: 'No se pudo verificar el correo de tu cuenta.' };
  }

  const currentPassword = String(formData.get('current_password') ?? '');
  const newPassword = String(formData.get('new_password') ?? '');
  const confirmPassword = String(formData.get('confirm_password') ?? '');

  if (!currentPassword) {
    return { error: 'Debes ingresar tu contraseña actual.' };
  }

  const policyError = validateNewPasswordPolicy(newPassword, confirmPassword);
  if (policyError) {
    return { error: policyError };
  }

  if (currentPassword === newPassword) {
    return { error: 'La nueva contraseña debe ser diferente a la actual.' };
  }

  // Verificar contraseña actual antes de permitir el cambio
  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  });

  if (verifyError) {
    return { error: 'La contraseña actual no es correcta.' };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (updateError) {
    console.error('[profile-action] updateUser password failed', {
      status: updateError.status,
      code: updateError.code,
    });
    return { error: 'No se pudo actualizar la contraseña. Intenta nuevamente.' };
  }

  revalidatePath('/perfil');
  return { success: true, message: 'Contraseña actualizada correctamente.' };
}
