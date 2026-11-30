import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requirePlatformAdmin } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';
import { logoutAction } from '@/app/actions/auth';
import PlatformNavigation from './_components/PlatformNavigation';

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  let admin;
  try {
    admin = await requirePlatformAdmin(supabase);
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status === 401) redirect('/login');
    if (backendError.status === 403) redirect('/select-tenant');
    throw backendError;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 md:flex">
      <aside className="flex w-full shrink-0 flex-col bg-slate-950 text-white md:min-h-screen md:w-64">
        <Link href="/platform" className="flex h-16 items-center gap-3 border-b border-white/10 px-6">
          <span className="grid size-8 place-items-center rounded-md bg-white text-sm font-bold text-slate-950">K</span>
          <span className="text-sm font-semibold tracking-wide">KORA <span className="font-normal text-slate-400">/ GLOBAL</span></span>
        </Link>
        <div className="px-6 pb-2 pt-6 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Administración SaaS</div>
        <PlatformNavigation />
        <div className="mt-auto border-t border-white/10 p-4">
          <p className="truncate px-3 pb-3 text-xs text-slate-400" title={admin.email ?? undefined}>{admin.email}</p>
          <Link href="/select-tenant" className="mb-2 block rounded-md px-3 py-2 text-sm text-slate-300 hover:bg-white/10 hover:text-white">Entrar a un negocio</Link>
          <form action={logoutAction}>
            <button className="w-full rounded-md px-3 py-2 text-left text-sm text-slate-300 hover:bg-white/10 hover:text-white">Cerrar sesión</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
        <div className="mx-auto w-full max-w-7xl">{children}</div>
      </main>
    </div>
  );
}
