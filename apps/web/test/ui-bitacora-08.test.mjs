import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installWebTestHooks } from './_harness.mjs';

installWebTestHooks();

const translator = await import('../src/app/(dashboard)/bitacora/_lib/audit-translator.ts');
const { getAuditLogs } = await import('../../../packages/db/src/queries/audit-logs.ts');

const NOW_MS = Date.parse('2026-06-10T18:00:00Z'); // 2026-06-10 14:00 America/Caracas
const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_MANUEL = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACTOR_MARIA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PROD_ARROZ = '22222222-2222-4222-8222-222222222222';
const CAT_ALIMENTOS = '33333333-3333-4333-8333-333333333333';
const NOTE_ID = '44444444-4444-4444-8444-444444444444';
const SUPPLIER_ID = '55555555-5555-4555-8555-555555555555';

const LOOKUP = {
  membersById: new Map([
    [ACTOR_MANUEL, { full_name: 'Manuel', email: 'manuel@kora.test', role: 'owner' }],
    [ACTOR_MARIA, { full_name: 'María López', email: 'maria@kora.test', role: 'cajero' }],
  ]),
  productsById: new Map([[PROD_ARROZ, 'Arroz Mary']]),
  categoriesById: new Map([[CAT_ALIMENTOS, 'Alimentos']]),
  deliveryNotesById: new Map([[NOTE_ID, 'venta #1042']]),
  suppliersById: new Map([[SUPPLIER_ID, 'Distribuidora Central']]),
};

function makeLog(overrides) {
  return {
    id: '99999999-9999-4999-8999-999999999999',
    tenant_id: TENANT_ID,
    actor_id: ACTOR_MANUEL,
    action: 'product.created',
    entity_type: 'product',
    entity_id: PROD_ARROZ,
    metadata: {},
    created_at: '2026-06-10T16:30:00Z',
    profiles: { id: ACTOR_MANUEL, full_name: 'Manuel', email: 'manuel@kora.test' },
    ...overrides,
  };
}

test('BIT08-01: traduce eventos reales de todos los módulos a lenguaje natural claro y clasifica severidad', () => {
  const cases = [
    {
      action: 'product.created',
      entity_type: 'product',
      metadata: { name: 'Arroz Mary', price_usd: 2.5 },
      expectHeadline: 'Manuel agregó el producto Arroz Mary',
      expectCategory: 'inventory',
      expectSeverity: 'normal',
    },
    {
      action: 'sale.created',
      entity_type: 'delivery_note',
      metadata: { correlative_number: 1042, total_usd: 25.5, paid_usd: 25.5 },
      expectHeadline: 'Manuel registró la venta #1042',
      expectCategory: 'sales',
      expectSeverity: 'normal',
    },
    {
      action: 'sale.voided',
      entity_type: 'delivery_note',
      metadata: { correlative_number: 1042, total_usd: 25.5, void_reason: 'Error en monto' },
      expectHeadline: 'Manuel anuló la venta #1042',
      expectCategory: 'sales',
      expectSeverity: 'critical',
    },
    {
      action: 'cash_register.opened',
      entity_type: 'cash_register_session',
      metadata: { opening_cash_usd: 50, opening_cash_bs: 2000 },
      expectHeadline: 'Manuel abrió la caja',
      expectCategory: 'cash',
      expectSeverity: 'normal',
    },
    {
      action: 'cash_register_closed',
      entity_type: 'cash_register_session',
      metadata: { total_expected_usd: 120, total_counted_usd: 118.5, total_diff_usd: -1.5 },
      expectHeadline: 'Manuel cerró la caja',
      expectCategory: 'cash',
      expectSeverity: 'important',
    },
    {
      action: 'member.invited',
      entity_type: 'tenant_invitation',
      metadata: { email: 'nuevo@kora.test', role: 'cajero' },
      expectHeadline: 'Manuel invitó a nuevo@kora.test al equipo',
      expectCategory: 'team',
      expectSeverity: 'normal',
    },
    {
      action: 'membership.role_changed',
      entity_type: 'tenant_membership',
      metadata: { user_id: ACTOR_MARIA, previous_role: 'cajero', new_role: 'admin' },
      expectHeadline: 'Manuel cambió el rol de María López',
      expectCategory: 'team',
      expectSeverity: 'important',
    },
    {
      action: 'customer.created',
      entity_type: 'customer',
      metadata: { name: 'Ana Torres', document_id: 'V-18222333' },
      expectHeadline: 'Manuel registró al cliente Ana Torres',
      expectCategory: 'customers',
      expectSeverity: 'normal',
    },
    {
      action: 'supplier.created',
      entity_type: 'supplier',
      metadata: { name: 'Distribuidora Central', rif_or_id: 'J-40123456-7' },
      expectHeadline: 'Manuel registró al proveedor Distribuidora Central',
      expectCategory: 'inventory',
      expectSeverity: 'normal',
    },
  ];

  for (const c of cases) {
    const translated = translator.translateAuditEvent(
      makeLog({ action: c.action, entity_type: c.entity_type, metadata: c.metadata }),
      LOOKUP,
      NOW_MS
    );
    assert.equal(translated.headline, c.expectHeadline);
    assert.equal(translated.category, c.expectCategory);
    assert.equal(translated.severity, c.expectSeverity);
    assert.equal(translated.headline.includes(c.action), false);
    assert.equal(new RegExp(`\\b${c.entity_type}\\b`).test(translated.headline), false);
    assert.doesNotMatch(translated.headline, /[a-z]+_[a-z]+/);
  }
});

test('BIT08-02: formatea cambios antes/después reales y hechos contextuales comprensibles', () => {
  const productUpdated = translator.translateAuditEvent(
    makeLog({
      action: 'product.updated',
      entity_type: 'product',
      metadata: {
        before: {
          name: 'Arroz Mary',
          price_usd: 2.5,
          min_stock_alert: 5,
          category_id: null,
        },
        after: {
          name: 'Arroz Mary',
          price_usd: 2.8,
          min_stock_alert: 10,
          category_id: CAT_ALIMENTOS,
        },
      },
    }),
    LOOKUP,
    NOW_MS
  );

  assert.equal(productUpdated.headline, 'Manuel actualizó el producto Arroz Mary');
  assert.equal(productUpdated.entityName, 'Arroz Mary');
  assert.equal(productUpdated.changes.length, 3);
  const priceChange = productUpdated.changes.find((c) => c.label === 'Precio');
  const stockChange = productUpdated.changes.find((c) => c.label === 'Stock mínimo');
  const catChange = productUpdated.changes.find((c) => c.label === 'Categoría');
  assert.ok(priceChange);
  assert.match(priceChange.before, /2[,.]50/);
  assert.match(priceChange.after, /2[,.]80/);
  assert.deepEqual(stockChange, {
    label: 'Stock mínimo',
    before: '5 unidades',
    after: '10 unidades',
  });
  assert.deepEqual(catChange, {
    label: 'Categoría',
    before: 'Sin definir',
    after: 'Alimentos',
  });

  // Ajuste de inventario con stock_before/stock_after y lookup de producto + proveedor
  const invMove = translator.translateAuditEvent(
    makeLog({
      action: 'inventory.purchase_in',
      entity_type: 'product',
      entity_id: PROD_ARROZ,
      metadata: {
        movement_id: '77777777-7777-4777-8777-777777777777',
        qty_delta: 20,
        stock_before: 10,
        stock_after: 30,
        unit_cost_usd: 1.85,
        supplier_id: SUPPLIER_ID,
        notes: 'Reposición semanal',
      },
    }),
    LOOKUP,
    NOW_MS
  );
  assert.equal(invMove.headline, 'Manuel registró entrada de stock para Arroz Mary');
  assert.deepEqual(invMove.changes, [
    { label: 'Existencia', before: '10 unidades', after: '30 unidades' },
  ]);
  assert.ok(invMove.facts.some((f) => f.label === 'Proveedor' && f.value === 'Distribuidora Central'));
  assert.ok(invMove.facts.some((f) => f.label === 'Observaciones' && f.value === 'Reposición semanal'));

  // Devolución con tarjeta en bolívares + lookup de correlativo
  const refund = translator.translateAuditEvent(
    makeLog({
      action: 'sale.refund_registered',
      entity_type: 'delivery_note_refund',
      metadata: {
        delivery_note_id: NOTE_ID,
        method: 'card',
        currency: 'BS',
        amount_original: 180,
        amount_usd_equivalent: 3.5,
        reason: 'Producto dañado',
      },
    }),
    LOOKUP,
    NOW_MS
  );
  assert.equal(refund.headline, 'Manuel registró una devolución en la venta #1042');
  assert.ok(refund.facts.some((f) => f.label === 'Medio de devolución' && f.value === 'Tarjeta'));
  assert.ok(refund.facts.some((f) => f.label === 'Motivo de devolución' && f.value === 'Producto dañado'));
});

test('BIT08-03: maneja eventos desconocidos, actores sin nombre y metadatos vacíos sin inventar ni exponer claves técnicas', () => {
  const unknown = translator.translateAuditEvent(
    makeLog({
      actor_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      profiles: null,
      action: 'internal_rpc.weird_mutation',
      entity_type: 'unknown_table',
      entity_id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      metadata: null,
    }),
    {},
    NOW_MS
  );

  assert.equal(unknown.actorName, 'Un miembro del equipo');
  assert.equal(unknown.headline, 'Un miembro del equipo realizó una actividad en el negocio');
  assert.equal(unknown.category, 'other');
  assert.equal(unknown.changes.length, 0);
  assert.equal(unknown.facts.length, 0);
  assert.equal(unknown.summary, null);
  assert.doesNotMatch(unknown.headline, /internal_rpc|weird_mutation|unknown_table/);
  assert.doesNotMatch(unknown.actionLabel, /internal_rpc|weird_mutation/);

  // Evento conocido pero sin nombre de entidad ni metadatos -> descripción genérica comprensible
  const bareProduct = translator.translateAuditEvent(
    makeLog({
      action: 'product.updated',
      entity_type: 'product',
      entity_id: '00000000-0000-4000-8000-000000000000',
      metadata: {},
    }),
    {},
    NOW_MS
  );
  assert.equal(bareProduct.headline, 'Manuel actualizó un producto');
  assert.equal(bareProduct.changes.length, 0);
});

test('BIT08-04: oculta UUIDs, secretos y campos internos en toda la salida traducida', () => {
  const sensitiveLog = makeLog({
    action: 'member.invited',
    entity_type: 'tenant_invitation',
    entity_id: '12345678-1234-4123-8123-123456789abc',
    metadata: {
      tenant_id: TENANT_ID,
      user_id: ACTOR_MARIA,
      invitation_id: '22345678-1234-4123-8123-123456789abc',
      email: 'cajero@kora.test',
      role: 'cajero',
      token_hash: 'deadbeef1234567890',
      activation_code: 'KORA-SECRET-CODE',
      password: 'SuperSecretPassword123',
      secret: 'top-secret',
    },
  });

  const translated = translator.translateAuditEvent(sensitiveLog, LOOKUP, NOW_MS);
  const serialized = JSON.stringify({
    headline: translated.headline,
    summary: translated.summary,
    actionLabel: translated.actionLabel,
    entityName: translated.entityName,
    changes: translated.changes,
    facts: translated.facts,
  });

  assert.doesNotMatch(serialized, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  assert.doesNotMatch(serialized, /tenant_id|user_id|token_hash|KORA-SECRET-CODE|SuperSecretPassword123|top-secret|deadbeef/);
});

test('BIT08-05: agrupa por fecha en Caracas, resuelve períodos y filtra búsqueda sin acentos', () => {
  const todayEvent = translator.translateAuditEvent(
    makeLog({ id: '1', created_at: '2026-06-10T15:00:00Z' }),
    LOOKUP,
    NOW_MS
  );
  const yesterdayEvent = translator.translateAuditEvent(
    makeLog({ id: '2', created_at: '2026-06-09T15:00:00Z' }),
    LOOKUP,
    NOW_MS
  );
  const weekEvent = translator.translateAuditEvent(
    makeLog({ id: '3', created_at: '2026-06-06T15:00:00Z' }),
    LOOKUP,
    NOW_MS
  );
  const olderEvent = translator.translateAuditEvent(
    makeLog({ id: '4', created_at: '2026-05-15T15:00:00Z' }),
    LOOKUP,
    NOW_MS
  );

  const groups = translator.groupEventsByDate([
    todayEvent,
    yesterdayEvent,
    weekEvent,
    olderEvent,
  ]);
  assert.deepEqual(
    groups.map((g) => g.label),
    ['Hoy', 'Ayer', 'Esta semana', groups[3].label]
  );
  assert.match(groups[3].label, /mayo|2026/i);

  const periodToday = translator.resolveAuditPeriodRange('today', '', '', NOW_MS);
  assert.equal(periodToday.from, '2026-06-10');
  assert.equal(periodToday.to, '2026-06-10');
  assert.equal(periodToday.fromIso, '2026-06-10T04:00:00.000Z');

  // Búsqueda insensible a acentos
  const mariaEvent = translator.translateAuditEvent(
    makeLog({
      id: '5',
      actor_id: ACTOR_MARIA,
      profiles: { id: ACTOR_MARIA, full_name: 'María López', email: 'maria@kora.test' },
      action: 'sale.voided',
      entity_type: 'delivery_note',
      metadata: { correlative_number: 55, void_reason: 'Facturación duplicada' },
    }),
    LOOKUP,
    NOW_MS
  );
  const filtered = translator.filterTranslatedEventsByQuery(
    [todayEvent, mariaEvent],
    'maria facturacion'
  );
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, '5');
});

test('BIT08-06: getAuditLogs soporta filtro de acciones por categoría y la UI cumple diseño sin JSON crudo', async () => {
  const calls = [];
  const fakeClient = {
    from(table) {
      calls.push(['from', table]);
      const q = {
        select() { return q; },
        eq(col, val) { calls.push(['eq', col, val]); return q; },
        in(col, vals) { calls.push(['in', col, vals]); return q; },
        gte() { return q; },
        lt() { return q; },
        order() { return q; },
        range() { return Promise.resolve({ data: [], count: 0, error: null }); },
      };
      return q;
    },
  };

  const cashActions = translator.getActionsForCategory('cash');
  await getAuditLogs(fakeClient, TENANT_ID, { actions: cashActions, page: 1, pageSize: 25 });
  assert.ok(
    calls.some(
      (c) =>
        c[0] === 'in' &&
        c[1] === 'action' &&
        Array.isArray(c[2]) &&
        c[2].includes('cash_register_closed')
    )
  );

  // Auditoría estática de UI: sin JSON.stringify, sin metadata crudo en componentes cliente, con loading y error
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const bitacoraDir = path.join(repoRoot, 'apps/web/src/app/(dashboard)/bitacora');
  assert.equal(fs.existsSync(path.join(bitacoraDir, 'page.tsx')), true);
  assert.equal(fs.existsSync(path.join(bitacoraDir, 'loading.tsx')), true);
  assert.equal(fs.existsSync(path.join(bitacoraDir, 'error.tsx')), true);

  for (const rel of [
    '_components/BitacoraWorkspace.tsx',
    '_components/AuditEventDetailDialog.tsx',
    'page.tsx',
  ]) {
    const src = fs.readFileSync(path.join(bitacoraDir, rel), 'utf8');
    assert.doesNotMatch(src, /JSON\.stringify/, `${rel} no debe renderizar JSON.stringify`);
    assert.doesNotMatch(src, /log\.metadata/, `${rel} no debe exponer metadata crudo`);
  }
});
