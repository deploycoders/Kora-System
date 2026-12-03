'use client';

import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import {
  activateExistingUserAction,
  activateNewUserAction,
  inspectActivationCodeAction,
  type CompleteActivationActionState,
  type InspectActivationActionState,
} from '@/app/actions/activation';
import { logoutAction } from '@/app/actions/auth';

const ROLE_LABELS: Record<string, string> = {
  owner: 'Propietario',
  admin: 'Administrador',
  cajero: 'Cajero',
  almacen: 'Almacén',
};

export default function ActivateAccessClient({
  initialSessionEmail,
}: {
  initialSessionEmail: string | null;
}) {
  const [mode, setMode] = useState<'new' | 'existing'>(initialSessionEmail ? 'existing' : 'new');

  const [inspectState, inspectAction, isInspecting] = useActionState<
    InspectActivationActionState,
    FormData
  >(async (_prev, formData) => inspectActivationCodeAction(_prev, formData), {});

  const [newUserState, newUserAction, isCreatingUser] = useActionState<
    CompleteActivationActionState,
    FormData
  >(async (_prev, formData) => activateNewUserAction(_prev, formData), {});

  const [existingUserState, existingUserAction, isLinkingExisting] = useActionState<
    CompleteActivationActionState,
    FormData
  >(async (_prev, formData) => activateExistingUserAction(_prev, formData), {});

  useEffect(() => {
    if (newUserState?.suggestExistingAccountLogin) {
      setMode('existing');
    }
  }, [newUserState?.suggestExistingAccountLogin]);

  const completed = newUserState?.success
    ? newUserState
    : existingUserState?.success
      ? existingUserState
      : null;

  const invitation = inspectState?.success ? inspectState.invitation : null;
  const isOwnerActivation = invitation?.role === 'owner';
  const activeSessionEmail = inspectState?.sessionEmail ?? initialSessionEmail;
  const emailMatchesSession = inspectState?.emailMatchesSession ?? null;

  useEffect(() => {
    if (isOwnerActivation) {
      setMode('new');
    }
  }, [isOwnerActivation]);

  if (completed) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-emerald-200 bg-white p-8 shadow-sm space-y-5">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-slate-900">Acceso activado</h1>
          <p className="text-sm text-slate-600">
            Tu cuenta ya está vinculada a <span className="font-semibold text-slate-900">{completed.tenantName}</span>{' '}
            con el rol <span className="font-mono font-semibold text-slate-900">{ROLE_LABELS[completed.role ?? ''] ?? completed.role}</span>.
          </p>
        </div>

        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
          El código de activación fue consumido correctamente y tu sesión ya está activa.
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/"
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Entrar al negocio
          </Link>
          <Link
            href="/select-tenant"
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Ver mis negocios
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div className="text-center space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Activar acceso en Kora</h1>
        <p className="text-sm text-slate-500">
          Ingresa el código de activación personal que te entregó el administrador del negocio.
        </p>
      </div>

      {/* Paso 1: Validar código */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-sm font-semibold text-slate-900">1. Validar código de activación</h2>
          {activeSessionEmail && (
            <p className="mt-1 text-xs text-slate-500">
              Sesión actual: <span className="font-mono text-slate-700">{activeSessionEmail}</span>
            </p>
          )}
        </div>

        {inspectState?.error && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {inspectState.error}
          </div>
        )}

        <form action={inspectAction} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="activation_code">
              Código de activación
            </label>
            <input
              id="activation_code"
              name="code"
              required
              autoComplete="off"
              defaultValue={inspectState?.code ?? ''}
              placeholder="KORA-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs uppercase tracking-wide"
            />
          </div>
          <button
            type="submit"
            disabled={isInspecting}
            className="w-full rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {isInspecting ? 'Validando código...' : 'Validar código'}
          </button>
        </form>
      </section>

      {/* Paso 2: Completar activación (nuevo usuario o cuenta existente) */}
      {invitation && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Negocio</span>
              <span className="font-semibold text-slate-900">{invitation.tenant_name}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Rol asignado</span>
              <span className="font-mono font-semibold text-slate-900">
                {ROLE_LABELS[invitation.role] ?? invitation.role}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Correo invitado (no editable)</span>
              <span className="font-mono font-medium text-slate-900">{invitation.email}</span>
            </div>
          </div>

          {/* Caso 1: Usuario YA tiene sesión iniciada */}
          {activeSessionEmail ? (
            emailMatchesSession ? (
              <div className="space-y-3">
                {existingUserState?.error && (
                  <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    {existingUserState.error}
                  </div>
                )}
                <p className="text-xs text-slate-600">
                  Tu sesión actual coincide con el correo invitado. Al confirmar se vinculará tu cuenta existente sin modificar tu contraseña.
                </p>
                <form action={existingUserAction}>
                  <input type="hidden" name="code" value={inspectState.code ?? ''} />
                  <input type="hidden" name="tenant_id" value={invitation.tenant_id} />
                  <button
                    type="submit"
                    disabled={isLinkingExisting}
                    className="w-full rounded-md bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {isLinkingExisting ? 'Vinculando cuenta...' : 'Confirmar y vincular mi cuenta'}
                  </button>
                </form>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Tu sesión actual (<span className="font-mono">{activeSessionEmail}</span>) no coincide con el correo de esta invitación (
                  <span className="font-mono">{invitation.email}</span>). Cierra sesión para continuar con la cuenta correcta.
                </div>
                <form action={logoutAction}>
                  <button
                    type="submit"
                    className="w-full rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cerrar sesión actual
                  </button>
                </form>
              </div>
            )
          ) : (
            /* Caso 2: Visitante NO autenticado (no revelamos si existe cuenta previa) */
            <div className="space-y-4">
              {(!isOwnerActivation || newUserState?.suggestExistingAccountLogin) && (
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setMode('new')}
                    className={`rounded-md px-3 py-2 font-medium transition ${
                      mode === 'new'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {isOwnerActivation ? 'Configurar contraseña' : 'Soy nuevo en Kora'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('existing')}
                    className={`rounded-md px-3 py-2 font-medium transition ${
                      mode === 'existing'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Ya tengo cuenta
                  </button>
                </div>
              )}

              {isOwnerActivation && mode === 'new' && (
                <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                  Configura tu nombre completo y tu contraseña personal para activar tu acceso como{' '}
                  <span className="font-semibold">Propietario</span> del negocio.
                </p>
              )}

              {mode === 'new' ? (
                <form action={newUserAction} className="space-y-3">
                  <input type="hidden" name="code" value={inspectState.code ?? ''} />
                  <input type="hidden" name="tenant_id" value={invitation.tenant_id} />

                  {newUserState?.error && (
                    <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                      {newUserState.error}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="readonly_email_new">
                      Correo electrónico
                    </label>
                    <input
                      id="readonly_email_new"
                      type="email"
                      value={invitation.email}
                      readOnly
                      disabled
                      className="w-full rounded-md border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-xs text-slate-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="full_name">
                      Nombre completo
                    </label>
                    <input
                      id="full_name"
                      name="full_name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      placeholder="Ej. María González"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="new_password">
                      Contraseña personal
                    </label>
                    <input
                      id="new_password"
                      name="password"
                      type="password"
                      required
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      placeholder="Mínimo 8 caracteres, letras y números"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="confirm_password">
                      Confirmar contraseña
                    </label>
                    <input
                      id="confirm_password"
                      name="confirm_password"
                      type="password"
                      required
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      placeholder="Repite tu contraseña"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isCreatingUser}
                    className="w-full rounded-md bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {isCreatingUser ? 'Creando acceso...' : 'Crear mi cuenta y activar acceso'}
                  </button>
                </form>
              ) : (
                <form action={existingUserAction} className="space-y-3">
                  <input type="hidden" name="code" value={inspectState.code ?? ''} />
                  <input type="hidden" name="tenant_id" value={invitation.tenant_id} />

                  {existingUserState?.error && (
                    <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                      {existingUserState.error}
                    </div>
                  )}

                  {newUserState?.suggestExistingAccountLogin && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                      Inicia sesión con tu contraseña actual de Kora para vincular tu cuenta a este negocio sin cambiar tus credenciales.
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="readonly_email_existing">
                      Correo electrónico
                    </label>
                    <input
                      id="readonly_email_existing"
                      type="email"
                      value={invitation.email}
                      readOnly
                      disabled
                      className="w-full rounded-md border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-xs text-slate-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="existing_password">
                      Tu contraseña actual de Kora
                    </label>
                    <input
                      id="existing_password"
                      name="password"
                      type="password"
                      required
                      autoComplete="current-password"
                      placeholder="••••••••"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isLinkingExisting}
                    className="w-full rounded-md bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {isLinkingExisting ? 'Autenticando y vinculando...' : 'Iniciar sesión y vincular negocio'}
                  </button>
                </form>
              )}
            </div>
          )}
        </section>
      )}

      <div className="text-center text-xs text-slate-500">
        <Link href="/login" className="font-medium text-slate-700 underline hover:text-slate-900">
          Volver al inicio de sesión
        </Link>
      </div>
    </div>
  );
}
