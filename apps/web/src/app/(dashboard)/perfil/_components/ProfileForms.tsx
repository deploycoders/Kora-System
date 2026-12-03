'use client';

import { useActionState, useEffect, useRef } from 'react';
import {
  changeMyPasswordAction,
  updateMyProfileAction,
  type ProfileActionState,
} from '@/app/actions/profile';

export default function ProfileForms({
  email,
  fullName,
  tenantName,
  role,
}: {
  email: string;
  fullName: string;
  tenantName: string | null;
  role: string | null;
}) {
  const [profileState, profileAction, isUpdatingProfile] = useActionState<
    ProfileActionState,
    FormData
  >(async (_prev, formData) => updateMyProfileAction(_prev, formData), {});

  const [passwordState, passwordAction, isUpdatingPassword] = useActionState<
    ProfileActionState,
    FormData
  >(async (_prev, formData) => changeMyPasswordAction(_prev, formData), {});

  const passwordFormRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (passwordState?.success) {
      passwordFormRef.current?.reset();
    }
  }, [passwordState?.success]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h3 className="text-base font-semibold text-slate-900">Datos personales</h3>
          <p className="mt-1 text-xs text-slate-500">
            Tu identidad global es independiente de cada negocio al que perteneces.
          </p>
        </div>

        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-slate-500">Correo electrónico</span>
            <span className="font-mono font-medium text-slate-900">{email}</span>
          </div>
          {tenantName && (
            <div className="flex justify-between">
              <span className="text-slate-500">Negocio actual</span>
              <span className="font-medium text-slate-900">{tenantName}</span>
            </div>
          )}
          {role && (
            <div className="flex justify-between">
              <span className="text-slate-500">Rol en este negocio</span>
              <span className="font-mono font-medium text-slate-900">{role}</span>
            </div>
          )}
        </div>

        {profileState?.error && (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {profileState.error}
          </div>
        )}
        {profileState?.success && (
          <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            {profileState.message ?? 'Perfil actualizado.'}
          </div>
        )}

        <form action={profileAction} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="profile_full_name">
              Nombre completo
            </label>
            <input
              id="profile_full_name"
              name="full_name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              defaultValue={fullName}
              className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={isUpdatingProfile}
            className="rounded bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {isUpdatingProfile ? 'Guardando...' : 'Guardar nombre'}
          </button>
        </form>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h3 className="text-base font-semibold text-slate-900">Cambiar mi contraseña</h3>
          <p className="mt-1 text-xs text-slate-500">
            Solo tú puedes gestionar tu contraseña. Ningún administrador puede consultar ni modificar contraseñas ajenas.
          </p>
        </div>

        {passwordState?.error && (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {passwordState.error}
          </div>
        )}
        {passwordState?.success && (
          <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            {passwordState.message ?? 'Contraseña actualizada.'}
          </div>
        )}

        <form ref={passwordFormRef} action={passwordAction} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="current_password">
              Contraseña actual
            </label>
            <input
              id="current_password"
              name="current_password"
              type="password"
              required
              autoComplete="current-password"
              className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="new_password">
              Nueva contraseña
            </label>
            <input
              id="new_password"
              name="new_password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              placeholder="Mínimo 8 caracteres, letras y números"
              className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="confirm_password">
              Confirmar nueva contraseña
            </label>
            <input
              id="confirm_password"
              name="confirm_password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={isUpdatingPassword}
            className="rounded bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {isUpdatingPassword ? 'Actualizando...' : 'Actualizar contraseña'}
          </button>
        </form>
      </section>
    </div>
  );
}
