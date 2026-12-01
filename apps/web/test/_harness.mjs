import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(TEST_DIR, '..');
const WEB_SRC = path.join(WEB_ROOT, 'src');
const DB_SRC = path.resolve(WEB_ROOT, '../../packages/db/src');

export const testState = {
  supabaseClient: null,
  cookieStore: null,
};

export function createMemoryCookieStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  const setCalls = [];
  const deleteCalls = [];
  return {
    get(name) {
      return map.has(name) ? { name, value: map.get(name) } : undefined;
    },
    getAll() {
      return Array.from(map.entries(), ([name, value]) => ({ name, value }));
    },
    set(name, value, options) {
      map.set(name, value);
      setCalls.push({ name, value, options });
    },
    delete(name) {
      map.delete(name);
      deleteCalls.push(name);
    },
    setCalls,
    deleteCalls,
  };
}

globalThis.__KORA_TEST_STATE__ = testState;

function resolveWithExtension(basePath) {
  if (fs.existsSync(basePath) && fs.statSync(basePath).isFile()) {
    return basePath;
  }
  for (const ext of ['.ts', '.tsx', '.mjs', '.js']) {
    if (fs.existsSync(basePath + ext)) {
      return basePath + ext;
    }
  }
  for (const idx of ['index.ts', 'index.tsx', 'index.mjs', 'index.js']) {
    const candidate = path.join(basePath, idx);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

const VIRTUAL_SUPABASE_SERVER = 'virtual:kora-supabase-server';
const VIRTUAL_NEXT_HEADERS = 'virtual:kora-next-headers';
const VIRTUAL_NEXT_SERVER = 'virtual:kora-next-server';

let hooksInstalled = false;

export function installWebTestHooks() {
  if (hooksInstalled) return;
  hooksInstalled = true;

  module.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === '@/lib/supabase/server') {
        return { url: VIRTUAL_SUPABASE_SERVER, shortCircuit: true };
      }
      if (specifier === 'next/headers') {
        return { url: VIRTUAL_NEXT_HEADERS, shortCircuit: true };
      }
      if (specifier === 'next/server') {
        return { url: VIRTUAL_NEXT_SERVER, shortCircuit: true };
      }
      if (specifier === '@kora/db') {
        return { url: pathToFileURL(path.join(DB_SRC, 'index.ts')).href, shortCircuit: true };
      }
      if (specifier.startsWith('@/')) {
        const resolved = resolveWithExtension(path.join(WEB_SRC, specifier.slice(2)));
        if (resolved) {
          return { url: pathToFileURL(resolved).href, shortCircuit: true };
        }
      }
      if (
        (specifier.startsWith('./') || specifier.startsWith('../')) &&
        context.parentURL &&
        context.parentURL.startsWith('file://')
      ) {
        const parentDir = path.dirname(fileURLToPath(context.parentURL));
        const resolved = resolveWithExtension(path.resolve(parentDir, specifier));
        if (resolved) {
          return { url: pathToFileURL(resolved).href, shortCircuit: true };
        }
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === VIRTUAL_SUPABASE_SERVER) {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export async function createClient() {
              const client = globalThis.__KORA_TEST_STATE__?.supabaseClient;
              if (!client) throw new Error('Mock supabaseClient not configured');
              return client;
            }
          `,
        };
      }
      if (url === VIRTUAL_NEXT_HEADERS) {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export async function cookies() {
              const store = globalThis.__KORA_TEST_STATE__?.cookieStore;
              if (!store) throw new Error('Mock cookieStore not configured');
              return store;
            }
          `,
        };
      }
      if (url === VIRTUAL_NEXT_SERVER) {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export class NextRequest extends Request {}
            export class NextResponse extends Response {
              constructor(body, init) {
                super(body, init);
                const cookieOps = [];
                this._cookieOps = cookieOps;
                this.cookies = {
                  set(name, value, options) {
                    cookieOps.push({ name, value, options });
                  },
                };
              }
              static redirect(url, status = 307) {
                return new NextResponse(null, {
                  status,
                  headers: { Location: typeof url === 'string' ? url : url.toString() },
                });
              }
            }
          `,
        };
      }
      return nextLoad(url, context);
    },
  });
}

export function createMockSupabase({
  user = null,
  authError = null,
  isPlatformAdmin = false,
  platformAdminError = null,
  memberships = [],
  membershipByTenant = {},
  subscriptionByTenant = {},
  rpcResponses = {},
} = {}) {
  const rpcCalls = [];

  return {
    rpcCalls,
    auth: {
      async getUser() {
        if (authError) {
          return { data: { user: null }, error: authError };
        }
        if (!user) {
          return {
            data: { user: null },
            error: { name: 'AuthSessionMissingError', status: 400, message: 'Auth session missing!' },
          };
        }
        return { data: { user }, error: null };
      },
      async getSession() {
        return { data: { session: user ? { user } : null }, error: null };
      },
    },
    async rpc(fn, args) {
      rpcCalls.push({ fn, args });
      if (fn === 'is_platform_admin') {
        if (platformAdminError) return { data: null, error: platformAdminError };
        return { data: isPlatformAdmin, error: null };
      }
      if (fn in rpcResponses) {
        return rpcResponses[fn];
      }
      return { data: '00000000-0000-4000-8000-000000000099', error: null };
    },
    from(table) {
      const filters = {};
      const builder = {
        select() {
          return builder;
        },
        eq(col, val) {
          filters[col] = val;
          return builder;
        },
        order() {
          if (table === 'tenant_memberships') {
            return Promise.resolve({ data: memberships, error: null });
          }
          return Promise.resolve({ data: [], error: null });
        },
        single() {
          if (table === 'tenant_memberships') {
            const entry = membershipByTenant[filters.tenant_id] ?? null;
            if (!entry) {
              return Promise.resolve({ data: null, error: { code: 'PGRST116', message: 'Not found' } });
            }
            return Promise.resolve({ data: entry, error: null });
          }
          return Promise.resolve({ data: null, error: { code: 'PGRST116', message: 'Not found' } });
        },
        maybeSingle() {
          if (table === 'tenant_subscriptions') {
            const sub = subscriptionByTenant[filters.tenant_id] ?? null;
            return Promise.resolve({ data: sub, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
      };
      return builder;
    },
  };
}
