import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../migrations/002_backend_functions_vps.sql', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
const api = readFileSync(new URL('../api/index.ts', import.meta.url), 'utf8');
const demo = readFileSync(new URL('../api/_demo.ts', import.meta.url), 'utf8');
const checkout = readFileSync(new URL('../web/features/checkout/OrderModal.tsx', import.meta.url), 'utf8');

test('reserva da sacola dura 5 minutos', () => {
  assert.match(migration, /moment \+ INTERVAL '5 minutes'/);
  assert.doesNotMatch(migration, /INTERVAL '10 minutes'/);
  assert.match(demo, /reservationTtlMs = 5 \* 60_000/);
  assert.match(checkout, /reservado por 5 minutos/);
  assert.doesNotMatch(checkout, /reservado por 10 minutos/);
});

test('cancelamento e exclusao devolvem estoque sem duplicar', () => {
  assert.match(migration, /Pedido cancelado não pode voltar a ficar ativo/);
  assert.match(migration, /quantidade_disponivel = quantidade_disponivel \+ agg\.qty/);
  assert.match(migration, /c\.bolo_base_id/);
  assert.match(migration, /c\.cobertura_id/);
  assert.match(demo, /restoreOrderStock/);
});

test('pedido com item indisponivel e recusado por inteiro', () => {
  assert.match(migration, /Um dos itens da sacola não está mais disponível/);
  assert.doesNotMatch(migration, /NOT vendas_de_bolo\.cake_is_active\(c\) THEN CONTINUE/);
});

test('reducao de estoque considera reservas de bolos especiais', () => {
  const matches = migration.match(/b\.categoria = 'bolos_cobertura' AND \(b\.bolo_base_id = c\.id OR b\.cobertura_id = c\.id\)/g) || [];
  assert.ok(matches.length >= 2);
  assert.match(demo, /reservedUnits/);
});

test('limite de pedidos e por IP e por sacola e so conta pedido criado', () => {
  assert.match(migration, /attempts >= 60/);
  assert.match(migration, /previous >= 10/);
  const createdAt = migration.indexOf('RETURNING id INTO order_id');
  const countedAt = migration.indexOf('tentativas + 1 END');
  assert.ok(createdAt > 0 && countedAt > createdAt);
});

test('status publico do PIX nao expoe hash e falha de descriptografia acontece antes de criar pedido', () => {
  assert.match(api, /res\.json\(\{ pixConfigured: Boolean\(settings\.pixConfigured\) \}\)/);
  const decryptAt = api.indexOf('decryptedPixKey = decryptPixKey');
  const createAt = api.indexOf('const result = await createOrder');
  assert.ok(decryptAt > 0 && createAt > decryptAt);
});

test('servidor bloqueia server.cjs e sourcemaps', () => {
  assert.match(server, /requested === '\/server\.cjs'/);
  assert.match(server, /requested\.endsWith\('\.map'\)/);
});
