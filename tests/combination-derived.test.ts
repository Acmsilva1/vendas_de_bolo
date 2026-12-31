import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import express from 'express';

test('bolo especial deriva preço, estoque e status do bolo e da cobertura', async () => {
  process.env.LOCAL_DEMO_ADMIN_PASSWORD = 'demo-combo-test-password';
  const { demoRouter } = await import('../api/_demo.js');
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', demoRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  const origin = { Origin: baseUrl, 'Content-Type': 'application/json' };

  try {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: origin,
      body: JSON.stringify({ username: 'Admin', password: 'demo-combo-test-password' })
    });
    assert.equal(login.status, 200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    const admin = { ...origin, Cookie: cookie };

    const create = async (body: Record<string, unknown>) => {
      const response = await fetch(`${baseUrl}/api/cakes`, { method: 'POST', headers: admin, body: JSON.stringify(body) });
      const payload = await response.json();
      assert.equal(response.status, 201, JSON.stringify(payload));
      return payload.cake as { id: number; price: number; stock_quantity: number; is_active: boolean };
    };

    const base = await create({ name: 'Chocolate base teste', category: 'comum', price: 20, stock_quantity: 5, image_data_url: 'data:image/png;base64,iVBORw0KGgo=' });
    const topping = await create({ name: 'Cobertura chocolate teste', category: 'coberturas', price: 7, stock_quantity: 3 });
    const comboResponse = await fetch(`${baseUrl}/api/cakes`, {
      method: 'POST',
      headers: admin,
      body: JSON.stringify({
        name: 'Chocolate com cobertura teste',
        category: 'bolos_cobertura',
        base_cake_id: base.id,
        coverage_id: topping.id,
        image_data_url: 'data:image/png;base64,iVBORw0KGgo='
      })
    });
    const comboPayload = await comboResponse.json();
    assert.equal(comboResponse.status, 201, JSON.stringify(comboPayload));
    const combo = comboPayload.cake as { id: number; price: number; stock_quantity: number; is_active: boolean };
    assert.equal(combo.price, 27);
    assert.equal(combo.stock_quantity, 3);
    assert.equal(combo.is_active, true);

    const adminList = async () => {
      const response = await fetch(`${baseUrl}/api/cakes?all=true`, { headers: { Cookie: cookie } });
      const payload = await response.json();
      return (payload.cakes as Array<{ id: number; price: number; stock_quantity: number; is_active: boolean }>).find(cake => cake.id === combo.id);
    };
    const publicOption = async () => {
      const response = await fetch(`${baseUrl}/api/cakes`);
      const payload = await response.json();
      const cakes = payload.cakes as Array<{ id: number; coverage_options?: Array<{ id: number; price: number; stock_quantity: number }> }>;
      return cakes.flatMap(cake => cake.coverage_options || []).find(option => option.id === combo.id);
    };

    let listed = await adminList();
    assert.equal(listed?.price, 27);
    assert.equal(listed?.stock_quantity, 3);
    assert.equal((await publicOption())?.price, 27);

    const updateBase = await fetch(`${baseUrl}/api/cakes/${base.id}`, { method: 'PUT', headers: admin, body: JSON.stringify({ price: 25 }) });
    assert.equal(updateBase.status, 200);
    listed = await adminList();
    assert.equal(listed?.price, 32);
    assert.equal((await publicOption())?.price, 32);

    const updateToppingPrice = await fetch(`${baseUrl}/api/cakes/${topping.id}`, { method: 'PUT', headers: admin, body: JSON.stringify({ price: 9.5 }) });
    assert.equal(updateToppingPrice.status, 200);
    listed = await adminList();
    assert.equal(listed?.price, 34.5);
    assert.equal((await publicOption())?.price, 34.5);

    const updateToppingStock = await fetch(`${baseUrl}/api/cakes/${topping.id}/stock`, { method: 'PATCH', headers: admin, body: JSON.stringify({ new_stock: 2 }) });
    assert.equal(updateToppingStock.status, 200);
    listed = await adminList();
    assert.equal(listed?.stock_quantity, 2);

    const locked = await fetch(`${baseUrl}/api/cakes/${combo.id}/stock`, { method: 'PATCH', headers: admin, body: JSON.stringify({ new_stock: 9 }) });
    assert.equal(locked.status, 409);

    const manual = await fetch(`${baseUrl}/api/cakes/${combo.id}`, { method: 'PUT', headers: admin, body: JSON.stringify({ price: 1, stock_quantity: 99, is_active: false, base_cake_id: base.id, coverage_id: topping.id, category: 'bolos_cobertura' }) });
    assert.equal(manual.status, 200);
    listed = await adminList();
    assert.equal(listed?.price, 34.5);
    assert.equal(listed?.stock_quantity, 2);
    assert.equal(listed?.is_active, true);

    const token = 'combo-cart-token-0001';
    const reserve = async () => fetch(`${baseUrl}/api/cart/reservation`, {
      method: 'POST',
      headers: { ...origin, 'X-Cart-Token': token },
      body: JSON.stringify({ items: [{ cake_id: combo.id, quantity: 1 }], expected_version: 0 })
    });
    const order = async () => fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { ...origin, 'X-Cart-Token': token },
      body: JSON.stringify({
        customer_name: 'Cliente teste',
        customer_phone: '27999990000',
        delivery_block: 'A',
        delivery_apartment: '1',
        payment_method: 'credito',
        items: [{ cake_id: combo.id, quantity: 1 }]
      })
    });

    assert.equal((await reserve()).status, 200);
    const placed = await order();
    const placedPayload = await placed.json();
    assert.equal(placed.status, 201, JSON.stringify(placedPayload));
    assert.equal(placedPayload.order.items[0].unit_price, 34.5);
    assert.equal(placedPayload.order.total_amount, 34.5);

    const offBase = await fetch(`${baseUrl}/api/cakes/${base.id}`, { method: 'PUT', headers: admin, body: JSON.stringify({ is_active: false }) });
    assert.equal(offBase.status, 200);
    listed = await adminList();
    assert.equal(listed?.is_active, false);
    assert.equal(await publicOption(), undefined);
    assert.equal((await reserve()).status, 400);

    const onBase = await fetch(`${baseUrl}/api/cakes/${base.id}`, { method: 'PUT', headers: admin, body: JSON.stringify({ is_active: true }) });
    assert.equal(onBase.status, 200);
    const offTopping = await fetch(`${baseUrl}/api/cakes/${topping.id}`, { method: 'PUT', headers: admin, body: JSON.stringify({ is_active: false }) });
    assert.equal(offTopping.status, 200);
    listed = await adminList();
    assert.equal(listed?.is_active, false);

    const onTopping = await fetch(`${baseUrl}/api/cakes/${topping.id}`, { method: 'PUT', headers: admin, body: JSON.stringify({ is_active: true }) });
    assert.equal(onTopping.status, 200);
    listed = await adminList();
    assert.equal(listed?.is_active, true);
    assert.equal((await publicOption())?.id, combo.id);
  } finally {
    server.close();
  }
});
