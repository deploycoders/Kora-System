import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(TEST_DIR, '..');
const WEB_SRC = path.join(WEB_ROOT, 'src');
const DB_SRC = path.resolve(WEB_ROOT, '../../packages/db/src');
const DOMAIN_SRC = path.resolve(WEB_ROOT, '../../packages/domain/src');

export const testState = {
  supabaseClient: null,
  cookieStore: null,
  headersMap: new Map(),
  authAdminGateway: null,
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
const VIRTUAL_AUTH_ADMIN = 'virtual:kora-auth-admin';
const VIRTUAL_NEXT_HEADERS = 'virtual:kora-next-headers';
const VIRTUAL_NEXT_SERVER = 'virtual:kora-next-server';
const VIRTUAL_NEXT_CACHE = 'virtual:kora-next-cache';
const VIRTUAL_NEXT_NAVIGATION = 'virtual:kora-next-navigation';

let hooksInstalled = false;

export function installWebTestHooks() {
  if (hooksInstalled) return;
  hooksInstalled = true;

  module.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === '@/lib/supabase/server') {
        return { url: VIRTUAL_SUPABASE_SERVER, shortCircuit: true };
      }
      if (specifier === '@/lib/supabase/auth-admin') {
        return { url: VIRTUAL_AUTH_ADMIN, shortCircuit: true };
      }
      if (specifier === 'next/headers') {
        return { url: VIRTUAL_NEXT_HEADERS, shortCircuit: true };
      }
      if (specifier === 'next/server') {
        return { url: VIRTUAL_NEXT_SERVER, shortCircuit: true };
      }
      if (specifier === 'next/cache') {
        return { url: VIRTUAL_NEXT_CACHE, shortCircuit: true };
      }
      if (specifier === 'next/navigation') {
        return { url: VIRTUAL_NEXT_NAVIGATION, shortCircuit: true };
      }
      if (specifier === '@kora/db') {
        return { url: pathToFileURL(path.join(DB_SRC, 'index.ts')).href, shortCircuit: true };
      }
      if (specifier === '@kora/domain') {
        return { url: pathToFileURL(path.join(DOMAIN_SRC, 'index.ts')).href, shortCircuit: true };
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
      if (url === VIRTUAL_AUTH_ADMIN) {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export const defaultAuthAdminGateway = {
              async findAuthUsersByEmail(email) {
                const gw = globalThis.__KORA_TEST_STATE__?.authAdminGateway;
                if (!gw) throw new Error('Mock authAdminGateway not configured');
                return gw.findAuthUsersByEmail(email);
              },
              async createConfirmedAuthUser(input) {
                const gw = globalThis.__KORA_TEST_STATE__?.authAdminGateway;
                if (!gw) throw new Error('Mock authAdminGateway not configured');
                return gw.createConfirmedAuthUser(input);
              },
              async createProvisionedOwnerAuthUser(input) {
                const gw = globalThis.__KORA_TEST_STATE__?.authAdminGateway;
                if (!gw) throw new Error('Mock authAdminGateway not configured');
                return gw.createProvisionedOwnerAuthUser(input);
              },
              async completePendingOwnerActivation(input) {
                const gw = globalThis.__KORA_TEST_STATE__?.authAdminGateway;
                if (!gw) throw new Error('Mock authAdminGateway not configured');
                return gw.completePendingOwnerActivation(input);
              },
              async revertPendingOwnerActivation(userId) {
                const gw = globalThis.__KORA_TEST_STATE__?.authAdminGateway;
                if (!gw) throw new Error('Mock authAdminGateway not configured');
                return gw.revertPendingOwnerActivation(userId);
              },
              async deleteAuthUserForCompensation(userId) {
                const gw = globalThis.__KORA_TEST_STATE__?.authAdminGateway;
                if (!gw) throw new Error('Mock authAdminGateway not configured');
                return gw.deleteAuthUserForCompensation(userId);
              },
            };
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
            export async function headers() {
              const map = globalThis.__KORA_TEST_STATE__?.headersMap ?? new Map();
              return {
                get(name) {
                  return map.get(String(name).toLowerCase()) ?? null;
                },
              };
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
      if (url === VIRTUAL_NEXT_CACHE) {
        return {
          format: 'module',
          shortCircuit: true,
          source: `export function revalidatePath() {}`,
        };
      }
      if (url === VIRTUAL_NEXT_NAVIGATION) {
        return {
          format: 'module',
          shortCircuit: true,
          source: `export function redirect(dest) { const e = new Error('NEXT_REDIRECT:' + dest); e.destination = dest; throw e; }`,
        };
      }
      return nextLoad(url, context);
    },
  });
}

export function createMockSupabase({
  user = null,
  authError = null,
  signInResult = null,
  updateUserResult = null,
  isPlatformAdmin = false,
  platformAdminError = null,
  memberships = [],
  membershipsError = null,
  membershipByTenant = {},
  subscriptionByTenant = {},
  productsByTenant = {},
  auditLogsByTenant = {},
  plansById = {},
  billingOptions = [],
  platformAuditLogs = [],
  platformAuditError = null,
  tenants = [],
  tenantsError = null,
  cashSessions = [],
  cashSessionsError = null,
  cashClosures = [],
  tableRows = {},
  rpcResponses = {},
} = {}) {
  const rpcCalls = [];
  const fromCalls = [];
  const authCalls = [];
  let activeUser = user;

  return {
    rpcCalls,
    fromCalls,
    authCalls,
    auth: {
      async getUser() {
        if (authError) {
          return { data: { user: null }, error: authError };
        }
        if (!activeUser) {
          return {
            data: { user: null },
            error: { name: 'AuthSessionMissingError', status: 400, message: 'Auth session missing!' },
          };
        }
        return { data: { user: activeUser }, error: null };
      },
      async getSession() {
        return { data: { session: activeUser ? { user: activeUser } : null }, error: null };
      },
      async signInWithPassword(credentials) {
        authCalls.push({ method: 'signInWithPassword', email: credentials?.email });
        if (typeof signInResult === 'function') {
          const res = await signInResult(credentials);
          if (res?.data?.user) activeUser = res.data.user;
          return res;
        }
        if (signInResult) {
          if (signInResult?.data?.user) activeUser = signInResult.data.user;
          return signInResult;
        }
        const signedUser = activeUser ?? {
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          email: credentials?.email ?? '',
          user_metadata: {},
        };
        activeUser = signedUser;
        return { data: { user: signedUser, session: { user: signedUser } }, error: null };
      },
      async signOut() {
        authCalls.push({ method: 'signOut' });
        activeUser = null;
        return { error: null };
      },
      async updateUser(payload) {
        authCalls.push({ method: 'updateUser', hasPassword: Boolean(payload?.password), data: payload?.data });
        if (updateUserResult) return updateUserResult;
        return { data: { user: activeUser }, error: null };
      },
    },
    async rpc(fn, args) {
      rpcCalls.push({ fn, args });
      if (fn === 'is_platform_admin') {
        if (platformAdminError) return { data: null, error: platformAdminError };
        return { data: isPlatformAdmin, error: null };
      }
      if (fn in rpcResponses) {
        const resp = rpcResponses[fn];
        return typeof resp === 'function' ? await resp(args) : resp;
      }
      return { data: '00000000-0000-4000-8000-000000000099', error: null };
    },
    from(table) {
      fromCalls.push(table);
      const filters = {};
      const inFilters = {};
      let limitCount = null;
      const builder = {
        select() {
          return builder;
        },
        eq(col, val) {
          filters[col] = val;
          return builder;
        },
        gte(col, val) {
          filters[`gte:${col}`] = val;
          return builder;
        },
        lt(col, val) {
          filters[`lt:${col}`] = val;
          return builder;
        },
        is(col, val) {
          filters[`is:${col}`] = val;
          return builder;
        },
        in(col, values) {
          inFilters[col] = values;
          if (table === 'products') {
            const tenantProducts = productsByTenant[filters.tenant_id] ?? [];
            const set = new Set(values);
            const matched = tenantProducts.filter((product) => set.has(product[col]));
            return Promise.resolve({ data: matched, error: null });
          }
          return Promise.resolve({ data: [], error: null });
        },
        range(fromIdx, toIdx) {
          if (table === 'audit_logs') {
            const all = auditLogsByTenant[filters.tenant_id] ?? [];
            const filtered = all.filter((row) => {
              if (filters.actor_id && row.actor_id !== filters.actor_id) return false;
              if (filters.action && row.action !== filters.action) return false;
              if (filters.entity_type && row.entity_type !== filters.entity_type) return false;
              if (filters['gte:created_at'] && row.created_at < filters['gte:created_at']) return false;
              if (filters['lt:created_at'] && row.created_at >= filters['lt:created_at']) return false;
              return true;
            });
            return Promise.resolve({
              data: filtered.slice(fromIdx, toIdx + 1),
              count: filtered.length,
              error: null,
            });
          }
          return Promise.resolve({ data: [], count: 0, error: null });
        },
        order() {
          if (table === 'tenant_memberships') {
            return Promise.resolve({ data: memberships, error: null });
          }
          return builder;
        },
        limit(count) {
          if (typeof count === 'number' && Number.isFinite(count)) {
            limitCount = count;
          }
          return builder;
        },
        or() {
          return builder;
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
          if (table === 'plans') {
            const plan = plansById[filters.id] ?? null;
            return Promise.resolve({ data: plan, error: null });
          }
          if (table === 'plan_billing_options') {
            const opt = billingOptions.find((item) => item.id === filters.id) ?? null;
            return Promise.resolve({ data: opt, error: null });
          }
          if (table === 'tenants') {
            if (tenantsError) {
              return Promise.resolve({ data: null, error: tenantsError });
            }
            const tenant =
              tenants.find((item) => {
                if (filters.id && item.id !== filters.id) return false;
                if (
                  filters.provisioning_idempotency_key &&
                  item.provisioning_idempotency_key !== filters.provisioning_idempotency_key
                ) {
                  return false;
                }
                return true;
              }) ?? null;
            return Promise.resolve({ data: tenant, error: null });
          }
          if (table === 'cash_register_sessions') {
            if (cashSessionsError) {
              return Promise.resolve({ data: null, error: cashSessionsError });
            }
            const session =
              cashSessions.find((item) => {
                if (filters.tenant_id && item.tenant_id !== filters.tenant_id) return false;
                if (filters.id && item.id !== filters.id) return false;
                if ('is:closed_at' in filters && filters['is:closed_at'] === null && item.closed_at !== null) {
                  return false;
                }
                return true;
              }) ?? null;
            return Promise.resolve({ data: session, error: null });
          }
          if (table === 'cash_closures') {
            const closure =
              cashClosures.find((item) => {
                if (filters.tenant_id && item.tenant_id !== filters.tenant_id) return false;
                if (filters.session_id && item.session_id !== filters.session_id) return false;
                return true;
              }) ?? null;
            return Promise.resolve({ data: closure, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
        then(resolve, reject) {
          if (Array.isArray(tableRows[table])) {
            const filtered = tableRows[table].filter((row) => {
              for (const [column, value] of Object.entries(filters)) {
                if (column.startsWith('gte:')) {
                  if (row[column.slice(4)] < value) return false;
                } else if (column.startsWith('lt:')) {
                  if (row[column.slice(3)] >= value) return false;
                } else if (column.startsWith('is:')) {
                  if (row[column.slice(3)] !== value) return false;
                } else if (row[column] !== value) {
                  return false;
                }
              }
              for (const [column, values] of Object.entries(inFilters)) {
                if (!values.includes(row[column])) return false;
              }
              return true;
            });
            const sliced = limitCount === null ? filtered : filtered.slice(0, limitCount);
            return Promise.resolve({ data: sliced, error: null }).then(resolve, reject);
          }
          if (table === 'tenant_memberships') {
            if (membershipsError) {
              return Promise.resolve({ data: null, error: membershipsError }).then(resolve, reject);
            }
            const filtered = memberships.filter((m) => {
              if (filters.user_id && m.user_id !== filters.user_id) return false;
              if (filters.tenant_id && m.tenant_id !== filters.tenant_id) return false;
              return true;
            });
            return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
          }
          if (table === 'plan_billing_options') {
            const filtered = billingOptions.filter((opt) => {
              if (filters.plan_id && opt.plan_id !== filters.plan_id) return false;
              if (filters.is_active !== undefined && opt.is_active !== filters.is_active) return false;
              return true;
            });
            return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
          }
          if (table === 'plans') {
            const allPlans = Object.values(plansById);
            const filtered = allPlans.filter((plan) => {
              if (filters.is_active !== undefined && plan.is_active !== filters.is_active) return false;
              return true;
            });
            return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
          }
          if (table === 'platform_audit_logs') {
            if (platformAuditError) {
              return Promise.resolve({ data: null, error: platformAuditError }).then(resolve, reject);
            }
            const filtered = platformAuditLogs.filter((log) => {
              if (filters.action && log.action !== filters.action) return false;
              if (filters.tenant_id && log.tenant_id !== filters.tenant_id) return false;
              return true;
            });
            const sliced = limitCount !== null ? filtered.slice(0, limitCount) : filtered;
            return Promise.resolve({ data: sliced, error: null }).then(resolve, reject);
          }
          if (table === 'tenants') {
            if (tenantsError) {
              return Promise.resolve({ data: null, error: tenantsError }).then(resolve, reject);
            }
            const filtered = tenants.filter((tenant) => {
              if (filters.is_active !== undefined && tenant.is_active !== filters.is_active) return false;
              return true;
            });
            return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
  };
}
