import { cookies } from 'next/headers';
import { createServerSupabaseClient } from '@kora/db';

export async function createClient() {
  const cookieStore = await cookies();
  return createServerSupabaseClient({
    getAll() {
      return cookieStore.getAll();
    },
    set(name, value, options) {
      try {
        cookieStore.set(name, value, options);
      } catch {
        // En Server Components de solo lectura, set puede ser ignorado
      }
    },
  });
}
