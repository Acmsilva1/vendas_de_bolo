import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import express from 'express';

test('modo demo salva, edita, limpa e expõe tags promocionais', async () => {
  process.env.LOCAL_DEMO_ADMIN_PASSWORD = 'demo-optional-image-password';
  const { demoRouter } = await import('../api/_demo.js');
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', demoRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  try {
    const login = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { Origin: base, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Admin', password: 'demo-optional-image-password' })
    });
    assert.equal(login.status, 200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    const request = async (method: string, path: string, body: unknown) => {
      const response = await fetch(base + '/api' + path, {
        method,
        headers: { Origin: base, 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify(body)
      });
      return { status: response.status, data: await response.json() as any };
    };

    const ok = async (method: string, path: string, body: unknown) => {
      const result = await request(method, path, body);
      assert.ok(result.status >= 200 && result.status < 300, JSON.stringify(result));
      return result.data.cake;
    };
    const baseCake = await ok('POST', '/cakes', { name: 'Base tag', ingredients: [], category: 'comum', price: 20, stock_quantity: 3, promo_tag: 'Ignorar' });
    const coverage = await ok('POST', '/cakes', { name: 'Ninho tag', ingredients: [], category: 'coberturas', price: 10, stock_quantity: 3 });
    assert.equal(baseCake.promo_tag, '');
    const specialBody = { name: 'Especial tag', category: 'bolos_cobertura', base_cake_id: baseCake.id, coverage_id: coverage.id };
    const special = await ok('POST', '/cakes', { ...specialBody, promo_tag: ' Raspas de limão ' });
    assert.equal(special.promo_tag, 'Raspas de limão');
    const path = '/cakes/' + special.id;

    const listing = await (await fetch(base + '/api/cakes')).json() as any;
    const option = listing.cakes.find((c: any) => c.id === baseCake.id).coverage_options.find((c: any) => c.id === special.id);
    assert.equal(option.promo_tag, 'Raspas de limão');

    assert.equal((await ok('PUT', path, { promo_tag: 'Nova tag' })).promo_tag, 'Nova tag');
    assert.equal((await ok('PUT', path, { name: 'Editado' })).promo_tag, 'Nova tag');
    assert.equal((await request('PUT', path, { promo_tag: 'x'.repeat(41) })).status, 400);
    assert.equal((await ok('PUT', path, { promo_tag: '' })).promo_tag, '');
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
