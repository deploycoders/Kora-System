import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { Database } from '../types/database';

export interface CookieStoreAdapter {
  getAll: () => { name: string; value: string }[] | Promise<{ name: string; value: string }[]>;
  set?: (name: string, value: string, options?: CookieOptions) => void;
}

export async function createServerSupabaseClient(cookieStore: CookieStoreAdapter) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Faltan variables de entorno de Supabase en el servidor');
  }

  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      async getAll() {
        return await cookieStore.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        if (!cookieStore.set) return;
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set?.(name, value, options);
          });
        } catch {
          // Si se llama desde un Server Component de lectura, la asignación de cookies puede fallar
        }
      },
    },
  });
}

export type AppSupabaseClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;
