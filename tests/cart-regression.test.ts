import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import express from 'express';
import pg from 'pg';

const migration = readFileSync(new URL('../migrations/002_backend_functions_vps.sql', import.meta.url), 'utf8');

test('aliases das tabelas SQL não conflitam com variáveis da função', () => {
  const declarations = migration.split(/\bDECLARE\b/i)[1]?.split(/\bBEGIN\b/i)[0] || '';
  const variables = new Set(
    [...declarations.matchAll(/^\s*([a-z_][a-z0-9_]*)\s+\S/gim)].map(match => match[1].toLowerCase())
  );
  assert.ok(variables.has('hold'));
  const conflicts: string[] = [];
  const aliases = migration.matchAll(/\b(?:FROM|JOIN)\s+vendas_de_bolo\.[a-z_]+\s+(?:AS\s+)?([a-z_][a-z0-9_]*)/gi);
  for (const match of aliases) {
    if (variables.has(match[1].toLowerCase())) conflicts.push(match[0]);
  }
  assert.deepEqual(conflicts, []);
});

test('adiciona bolo normal e bolo especial à sacola', async () => {
  process.env.LOCAL_DEMO_ADMIN_PASSWORD = 'demo-cart-test-password';
  const { demoRouter } = await import('../api/_demo.js');
  const app = express();
  app.use(express.json());
  app.use('/api', demoRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  const headers = { Origin: base, 'Content-Type': 'application/json' };
  try {
    const login = await fetch(base + '/api/auth/login', {
      method: 'POST', headers,
      body: JSON.stringify({ username: 'Admin', password: 'demo-cart-test-password' })
    });
    assert.equal(login.status, 200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    const create = async (body: Record<string, unknown>) => {
      const response = await fetch(base + '/api/cakes', {
        method: 'POST', headers: { ...headers, Cookie: cookie }, body: JSON.stringify(body)
      });
      const data = await response.json();
      assert.equal(response.status, 201, JSON.stringify(data));
      return data.cake as { id: number };
    };
    const cake = await create({ name: 'Bolo carrinho', category: 'comum', price: 20, stock_quantity: 5 });
    const topping = await create({ name: 'Cobertura carrinho', category: 'coberturas', price: 7, stock_quantity: 3 });
    const combo = await create({ name: 'Especial carrinho', category: 'bolos_cobertura', base_cake_id: cake.id, coverage_id: topping.id });

    for (const [id, price] of [[cake.id, 20], [combo.id, 27]]) {
      const response = await fetch(base + '/api/cart/reservation', {
        method: 'POST',
        headers: { ...headers, 'X-Cart-Token': 'cart-regression-' + id },
        body: JSON.stringify({ items: [{ cake_id: id, quantity: 1 }], expected_version: 0 })
      });
      const data = await response.json();
      assert.equal(response.status, 200, JSON.stringify(data));
      assert.equal(data.success, true);
      assert.equal(data.cart.items.length, 1);
      assert.equal(data.cart.items[0].cake.id, id);
      assert.equal(data.cart.items[0].cake.price, price);
      assert.equal(data.cart.items[0].status, 'active');
    }
  } finally {
    server.close();
  }
});

test('PostgreSQL reserva bolo normal e bolo especial e calcula o pedido', {
  skip: process.env.TEST_POSTGRES_URL ? false : 'Defina TEST_POSTGRES_URL para usar um PostgreSQL de teste.'
}, async () => {
  const client = new pg.Client({ connectionString: process.env.TEST_POSTGRES_URL });
  await client.connect();
  try {
    await client.query(readFileSync(new URL('./sql/cart-postgres.sql', import.meta.url), 'utf8'));
  } finally {
    await client.end();
  }
});
