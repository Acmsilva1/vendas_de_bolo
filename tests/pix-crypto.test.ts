import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import express from 'express';
import { encryptPixKey, decryptPixKey, hashPixKey, normalizePixKey } from '../api/_crypto.js';
import { createPixCopyPaste, createPixTransactionId, buildOrderPixPayload } from '../api/_pix.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

test('criptografa e descriptografa chave PIX com AES-256-GCM e IV aleatório', () => {
  const prevKey = process.env.PIX_ENCRYPTION_KEY;
  const prevEnv = process.env.NODE_ENV;
  try {
    process.env.PIX_ENCRYPTION_KEY = TEST_SECRET;
    process.env.NODE_ENV = 'production';

    const raw = '  chave-aleatoria-pix-delicias-da-ju-01  ';
    const first = encryptPixKey(raw);
    const second = encryptPixKey(raw);

    assert.equal(first.hash, hashPixKey(normalizePixKey(raw)));
    assert.equal(first.hash, second.hash);
    assert.match(first.hash, /^[a-f0-9]{64}$/);
    assert.notEqual(first.encrypted, second.encrypted);
    assert.ok(first.encrypted.startsWith('v1:'));
    assert.ok(!first.encrypted.includes('chave-aleatoria-pix'));

    assert.equal(decryptPixKey(first.encrypted), normalizePixKey(raw));
    assert.equal(decryptPixKey(second.encrypted), normalizePixKey(raw));
  } finally {
    if (prevKey === undefined) delete process.env.PIX_ENCRYPTION_KEY;
    else process.env.PIX_ENCRYPTION_KEY = prevKey;
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }
});

test('rejeita envelope adulterado, chave inválida e ausência de PIX_ENCRYPTION_KEY em produção', () => {
  const prevKey = process.env.PIX_ENCRYPTION_KEY;
  const prevEnv = process.env.NODE_ENV;
  try {
    process.env.PIX_ENCRYPTION_KEY = TEST_SECRET;
    process.env.NODE_ENV = 'production';

    const { encrypted } = encryptPixKey('pix@deliciasdaju.com.br');
    const parts = encrypted.split(':');
    const tampered = [parts[0], parts[1], parts[2], Buffer.from('adulterado').toString('base64')].join(':');
    assert.throws(() => decryptPixKey(tampered));

    assert.throws(() => encryptPixKey('123'), /válida/);
    assert.throws(() => encryptPixKey('a'.repeat(80)), /válida/);

    process.env.PIX_ENCRYPTION_KEY = 'curta';
    assert.throws(() => encryptPixKey('pix@deliciasdaju.com.br'), /PIX_ENCRYPTION_KEY/);
  } finally {
    if (prevKey === undefined) delete process.env.PIX_ENCRYPTION_KEY;
    else process.env.PIX_ENCRYPTION_KEY = prevKey;
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }
});

test('gera payload EMV PIX Copia-e-Cola no backend com CRC16 válido', () => {
  const txid = createPixTransactionId(42);
  assert.equal(txid, 'DJ16');

  const { pix_payload, pix_txid } = buildOrderPixPayload('vendas@deliciasdaju.com.br', 42, 37.5);
  assert.equal(pix_txid, 'DJ16');
  assert.ok(pix_payload.startsWith('000201'));
  assert.ok(pix_payload.includes('BR.GOV.BCB.PIX'));
  assert.ok(pix_payload.includes('vendas@deliciasdaju.com.br'));
  assert.ok(pix_payload.includes('540537.50'));
  assert.ok(pix_payload.includes('DELICIAS DA JU'));
  assert.ok(pix_payload.includes('VITORIA'));
  assert.match(pix_payload, /6304[0-9A-F]{4}$/);

  assert.throws(() => createPixCopyPaste('vendas@deliciasdaju.com.br', 0, 'DJ1'), /Valor inválido/);
});

test('rotas HTTP de PIX protegem a chave crua e geram EMV no backend ao criar pedido', async () => {
  process.env.LOCAL_DEMO_ADMIN_PASSWORD = 'demo-pix-test-password';
  const { demoRouter } = await import('../api/_demo.js');

  const app = express();
  app.use(express.json());
  app.use('/api', demoRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  const base = `http://127.0.0.1:${port}`;
  const headers = { Origin: base, 'Content-Type': 'application/json' };

  try {
    const st0 = await (await fetch(`${base}/api/pix/status`)).json();
    assert.deepEqual(st0, { pixConfigured: false });

    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ username: 'Admin', password: 'demo-pix-test-password' })
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

    const secretKey = 'chave-secreta-pix-teste@delicias.com.br';
    const putRes = await fetch(`${base}/api/admin/pix`, {
      method: 'PUT',
      headers: { ...headers, Cookie: cookie },
      body: JSON.stringify({ pixKey: secretKey })
    });
    assert.equal(putRes.status, 200);
    const putBody = await putRes.json();
    assert.equal(putBody.pixConfigured, true);
    assert.equal(putBody.pixKeyHash, hashPixKey(secretKey));
    assert.ok(!JSON.stringify(putBody).includes(secretKey));

    const st1Text = await (await fetch(`${base}/api/pix/status`)).text();
    assert.ok(!st1Text.includes(secretKey));
    const st1 = JSON.parse(st1Text);
    assert.equal(st1.pixConfigured, true);
    assert.equal(st1.pixKeyHash, undefined);
    assert.ok(!st1Text.includes(hashPixKey(secretKey)));

    const cartToken = 'a'.repeat(40);
    const cartRes = await fetch(`${base}/api/cart/reservation`, {
      method: 'POST',
      headers: { ...headers, 'X-Cart-Token': cartToken },
      body: JSON.stringify({ items: [{ cake_id: 1, quantity: 1 }], version: 0 })
    });
    assert.equal(cartRes.status, 200);
    const cartData = await cartRes.json();

    const orderRes = await fetch(`${base}/api/orders`, {
      method: 'POST',
      headers: { ...headers, 'X-Cart-Token': cartToken, 'X-Idempotency-Key': 'pix-test-key-000001' },
      body: JSON.stringify({
        customer_name: 'Cliente Teste',
        customer_phone: '27999990000',
        delivery_block: 'A',
        delivery_apartment: '101',
        payment_method: 'pix',
        items: [{ cake_id: 1, quantity: 1 }],
        reservation_version: cartData.cart.version
      })
    });
    assert.equal(orderRes.status, 201);
    const orderData = await orderRes.json();
    assert.ok(orderData.order.pix_payload?.includes(secretKey));
    assert.ok(orderData.order.pix_txid?.startsWith('DJ'));

    const delRes = await fetch(`${base}/api/admin/pix`, {
      method: 'DELETE',
      headers: { ...headers, Cookie: cookie }
    });
    assert.equal(delRes.status, 200);
    const st2 = await (await fetch(`${base}/api/pix/status`)).json();
    assert.deepEqual(st2, { pixConfigured: false });
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
