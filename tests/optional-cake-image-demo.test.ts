import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import express from 'express';

test('modo demo cadastra sem imagem, preserva foto na edição vazia e rejeita imagem inválida', async () => {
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

    const png = 'data:image/png;base64,iVBORw0KGgo=';
    for (const category of ['comum', 'com_cobertura', 'sobremesas', 'coberturas']) {
      const created = await request('POST', '/cakes', { name: 'Sem foto', ingredients: [], category, price: 10, stock_quantity: 2 });
      assert.equal(created.status, 201, JSON.stringify(created.data));
      assert.equal(created.data.cake.image_url, '');
      const path = '/cakes/' + created.data.cake.id;
      assert.equal((await request('PUT', path, { image_data_url: '' })).status, 200);
      const added = await request('PUT', path, { image_data_url: png });
      assert.equal(added.status, 200);
      for (const body of [{ name: 'Editado' }, { image_data_url: '' }, { image_data_url: null }]) {
        const edited = await request('PUT', path, body);
        assert.equal(edited.status, 200);
        assert.equal(edited.data.cake.image_url, png);
      }
      assert.equal((await request('PUT', path, { image_data_url: 'inválido' })).status, 400);
    }
    const invalid = await request('POST', '/cakes', { name: 'Inválido', category: 'comum', price: 10, stock_quantity: 1, image_data_url: 'inválido' });
    assert.equal(invalid.status, 400);

    const baseCake = await request('POST', '/cakes', { name: 'Base', category: 'comum', price: 10, stock_quantity: 2, image_data_url: '' });
    const coverage = await request('POST', '/cakes', { name: 'Cobertura', category: 'coberturas', price: 5, stock_quantity: 2, image_data_url: null });
    const special = await request('POST', '/cakes', { name: 'Especial', category: 'bolos_cobertura', base_cake_id: baseCake.data.cake.id, coverage_id: coverage.data.cake.id });
    assert.equal(special.status, 201, JSON.stringify(special.data));
    assert.equal(special.data.cake.image_url, '');
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
