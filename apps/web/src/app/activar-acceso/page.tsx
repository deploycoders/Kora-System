import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getAuthenticatedUser } from '@/lib/auth/session';
import ActivateAccessClient from './_components/ActivateAccessClient';

export default async function ActivarAccesoPage({
  searchParams,
}: {
  searchParams?: Promise<{ code?: string; token?: string; tenant?: string }>;
}) {
  const params = (await searchParams) ?? {};
  // Nunca aceptar ni mantener códigos o secretos en parámetros de consulta de la URL.
  if (params.code || params.token || params.tenant) {
    redirect('/activar-acceso');
  }

  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);

  return (
    <main className="min-h-screen bg-slate-50 py-12 px-4">
      <ActivateAccessClient initialSessionEmail={user?.email ?? null} />
    </main>
  );
}
