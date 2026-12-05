'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { loginAction } from '@/app/actions/auth';

export default function LoginPage() {
  const [state, formAction, isPending] = useActionState(
    async (_prevState: { error?: string } | null, formData: FormData) => {
      const result = await loginAction(formData);
      return result || null;
    },
    null
  );

  return (
    <main className="flex min-h-dvh items-center justify-center bg-(--bg-canvas) p-4 text-(--fg-primary)">
      <div className="w-full max-w-md rounded-2xl border border-(--border-subtle) bg-(--bg-surface) p-6 shadow-(--shadow-floating) sm:p-8">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-(--fg-primary)">Kora</h1>
          <p className="mt-1 text-sm text-(--fg-secondary)">Gestión Comercial Multitenant</p>
        </div>

        {state?.error && (
          <div role="alert" className="mb-4 rounded-lg border border-(--danger-border) bg-(--danger-bg) p-3 text-sm text-(--danger-fg)">
            {state.error}
          </div>
        )}

        <form action={formAction} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-(--fg-secondary)" htmlFor="email">
              Correo Electrónico
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="tu-correo@empresa.com"
              className="mt-1 min-h-11 w-full rounded-lg border border-(--border-strong) bg-(--bg-surface) px-3 py-2.5 text-base text-(--fg-primary) placeholder:text-(--fg-muted) shadow-(--shadow-card) outline-none transition focus:border-(--focus-ring) focus:ring-2 focus:ring-(--focus-ring-soft) sm:text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-(--fg-secondary)" htmlFor="password">
              Contraseña
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              placeholder="••••••••"
              className="mt-1 min-h-11 w-full rounded-lg border border-(--border-strong) bg-(--bg-surface) px-3 py-2.5 text-base text-(--fg-primary) placeholder:text-(--fg-muted) shadow-(--shadow-card) outline-none transition focus:border-(--focus-ring) focus:ring-2 focus:ring-(--focus-ring-soft) sm:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full rounded-lg bg-(--bg-primary) py-3 text-sm font-semibold text-(--fg-on-primary) transition-colors hover:bg-(--bg-primary-hover) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring) disabled:cursor-wait disabled:opacity-60"
          >
            {isPending ? 'Verificando...' : 'Iniciar Sesión'}
          </button>
        </form>

        <div className="mt-6 border-t border-(--border-subtle) pt-4 text-center text-xs text-(--fg-secondary)">
          ¿Recibiste un código de activación de un negocio?{' '}
          <Link href="/activar-acceso" className="font-medium text-(--fg-primary) underline decoration-(--border-strong) underline-offset-4 hover:decoration-(--fg-primary)">
            Activar acceso
          </Link>
        </div>
      </div>
    </main>
  );
}
