import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeWhatsappPhone,
  buildCustomerWhatsappLink,
  formatOrderMensageriaMessage,
  notifyOrderCreated,
  type MensageriaOrder,
} from '../api/_mensageria.js';

const order: MensageriaOrder = {
  id: 7,
  order_code: 'DJU-ABC123',
  customer_name: 'Mariana Costa',
  customer_phone: '(27) 99999-0000',
  delivery_block: 'C',
  delivery_apartment: '302',
  notes: 'Sem lactose',
  payment_method: 'pix',
  total_amount: 58.5,
  items: [
    { cake_id: 1, cake_name: 'Bolo de chocolate', quantity: 2, unit_price: 20, subtotal: 40 },
    { cake_id: 3, cake_name: 'Empadão de frango', quantity: 1, unit_price: 18.5, subtotal: 18.5 },
  ],
};

const ENV_KEYS = ['MENSAGERIA_ENABLED', 'MENSAGERIA_URL', 'MENSAGERIA_TOKEN', 'MENSAGERIA_SOURCE', 'MENSAGERIA_EVENT_TYPE', 'MENSAGERIA_AUDIENCE'] as const;

async function withEnv(values: Partial<Record<(typeof ENV_KEYS)[number], string>>, run: () => Promise<void>) {
  const previous = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  for (const key of ENV_KEYS) {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
  try {
    await run();
  } finally {
    for (const key of ENV_KEYS) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

test('normaliza telefones brasileiros com e sem DDI 55', () => {
  assert.equal(normalizeWhatsappPhone('(27) 99999-0000'), '5527999990000');
  assert.equal(normalizeWhatsappPhone('2733334444'), '552733334444');
  assert.equal(normalizeWhatsappPhone('+55 27 99999-0000'), '5527999990000');
  assert.equal(normalizeWhatsappPhone('552733334444'), '552733334444');
  assert.equal(normalizeWhatsappPhone('123'), null);
  assert.equal(normalizeWhatsappPhone(''), null);
  assert.equal(normalizeWhatsappPhone('55123'), null);
});

function decodeLinkText(link: string): string {
  const query = link.split('?text=')[1];
  assert.ok(query);
  return decodeURIComponent(query);
}

test('gera link wa.me com saudação URL-encoded', () => {
  const link = buildCustomerWhatsappLink(order);
  assert.ok(link);
  const url = new URL(link);
  assert.equal(url.origin + url.pathname, 'https://wa.me/5527999990000');
  const expected = [
    'Olá, Mariana! 😊🍰',
    '',
    'Passando aqui da *Delícias da Jú* para confirmar que recebemos seu pedido *#DJU-ABC123*! ✨',
    '',
    '🧁 *Total:* R$ 58,50 (PIX)',
    '📍 *Entrega:* Bloco C, Apto 302',
    '',
    'Já estamos cuidando de tudo com carinho e já te avisamos assim que sair para entrega! 💛',
  ].join('\n');
  assert.equal(decodeLinkText(link), expected);
  assert.equal(url.searchParams.get('text'), expected);
  assert.equal(link, 'https://wa.me/5527999990000?text=' + encodeURIComponent(expected));
  assert.ok(link.includes('%20'));
  assert.ok(link.includes('%0A'));
  assert.ok(!link.includes('Sem lactose'));
  assert.ok(link.length < 2000);
  assert.equal(buildCustomerWhatsappLink({ ...order, customer_phone: '123' }), null);

  const card = buildCustomerWhatsappLink({ ...order, payment_method: 'credito', delivery_block: '', delivery_apartment: '' });
  assert.ok(card);
  const cardText = decodeLinkText(card);
  assert.ok(cardText.includes('🧁 *Total:* R$ 58,50 (Cartão)'));
  assert.ok(!cardText.includes('📍'));

  const partial = buildCustomerWhatsappLink({ ...order, delivery_apartment: ' ', customer_name: 'Ana & Paula' });
  assert.ok(partial);
  assert.ok(decodeLinkText(partial).includes('📍 *Entrega:* Bloco C\n'));
  assert.ok(!decodeLinkText(partial).includes('Apto'));

  const special = buildCustomerWhatsappLink({ ...order, delivery_apartment: '10&1+#?' });
  assert.ok(special);
  assert.ok(decodeLinkText(special).includes('Apto 10&1+#?'));
});

test('formata a mensagem completa sem dados sensíveis', () => {
  const message = formatOrderMensageriaMessage(order);
  const sep = '━━━━━━━━━━━━━━';
  const link = buildCustomerWhatsappLink(order)!;
  assert.equal(message, [
    '🎂✨ *NOVO PEDIDO — DELÍCIAS DA JÚ* ✨🎂',
    '🧾 *Pedido:* #DJU-ABC123',
    sep,
    '👤 *Cliente:* Mariana Costa',
    '📍 *Entrega:* Bloco C • Apto 302',
    sep,
    '🍰 *Itens do pedido:*',
    '▪️ 2× Bolo de chocolate — R$ 40,00',
    '▪️ 1× Empadão de frango — R$ 18,50',
    sep,
    '💰 *Total:* R$ 58,50',
    '💳 *Pagamento:* PIX',
    '📝 *Observações:* Sem lactose',
    sep,
    '💬 *Responder cliente no WhatsApp:*',
    link,
  ].join('\n'));
  assert.ok(message.includes('💬 *Responder cliente no WhatsApp:*\nhttps://wa.me/5527999990000?text='));
  assert.ok(decodeLinkText(message.split('\n').at(-1)!).startsWith('Olá, Mariana! 😊🍰'));

  const sensitive = {
    ...order,
    pix_payload: 'PAYLOAD-PIX-SENSIVEL',
    pix_key: 'CHAVE-PIX-SENSIVEL',
    pixKeyHash: 'HASH-PIX-SENSIVEL',
    pix_txid: 'TXID-SENSIVEL',
    cpf: '123.456.789-09',
    notes: 'Sem lactose, CPF 123.456.789-09',
  } as MensageriaOrder;
  const safe = formatOrderMensageriaMessage(sensitive);
  const safeLink = buildCustomerWhatsappLink(sensitive)!;
  for (const output of [safe, decodeLinkText(safeLink)]) {
    assert.ok(!/pix_payload|pix_key|cpf|PAYLOAD-PIX|CHAVE-PIX|HASH-PIX|TXID-SENSIVEL|123\.456\.789-09/i.test(output));
  }

  const card = formatOrderMensageriaMessage({ ...order, payment_method: 'credito', notes: '', delivery_apartment: '' });
  assert.ok(card.includes('💳 *Pagamento:* Cartão de crédito'));
  assert.ok(!card.includes('📝 *Observações:*'));
  assert.ok(card.includes('📍 *Entrega:* Bloco C\n'));

  const empty = formatOrderMensageriaMessage({ ...order, customer_name: '', notes: '   ', delivery_block: '', delivery_apartment: '' });
  assert.ok(empty.includes('👤 *Cliente:* Não informado'));
  assert.ok(empty.includes('📍 *Entrega:* A combinar'));
  assert.ok(!empty.includes('📝 *Observações:*'));

  const onlyApartment = formatOrderMensageriaMessage({ ...order, delivery_block: '', delivery_apartment: '101' });
  assert.ok(onlyApartment.includes('📍 *Entrega:* Apto 101\n'));

  const invalidPhone = formatOrderMensageriaMessage({ ...order, customer_phone: '123' });
  assert.ok(!invalidPhone.includes('wa.me'));
  assert.ok(invalidPhone.includes('💬 *Responder cliente no WhatsApp:*\n123'));

  const large = formatOrderMensageriaMessage({
    ...order,
    items: Array.from({ length: 100 }, (_, i) => ({ ...order.items[0], cake_name: 'Bolo especial número ' + (i + 1) })),
  });
  assert.ok(large.length <= 3500);
  assert.match(large, /e mais \d+ itens/);
  assert.ok(large.includes('💰 *Total:* R$ 58,50'));
  assert.ok(large.endsWith(link));
});

test('modo desabilitado não faz fetch', async () => {
  const nativeFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls += 1; return new Response('{}', { status: 202 }); }) as typeof fetch;
  try {
    await withEnv({ MENSAGERIA_ENABLED: 'false', MENSAGERIA_URL: 'https://mensageria.example/api/control?action=event', MENSAGERIA_TOKEN: 'token-de-teste' }, async () => {
      assert.deepEqual(await notifyOrderCreated(order), { sent: false, skipped: true });
    });
    await withEnv({}, async () => {
      assert.deepEqual(await notifyOrderCreated(order), { sent: false, skipped: true });
    });
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = nativeFetch;
  }
});

test('modo habilitado envia URL, Bearer e payload esperado pela Mensageria', async () => {
  const nativeFetch = globalThis.fetch;
  const calls: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init || {} });
    return Response.json({ ok: true, duplicate: false, jobs: [] }, { status: 202 });
  }) as typeof fetch;
  try {
    await withEnv({
      MENSAGERIA_ENABLED: 'true',
      MENSAGERIA_URL: 'https://mensageria.example/api/control?action=event',
      MENSAGERIA_TOKEN: 'token-de-teste',
    }, async () => {
      assert.deepEqual(await notifyOrderCreated(order), { sent: true, status: 202 });
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://mensageria.example/api/control?action=event');
    assert.equal(calls[0].init.method, 'POST');
    const headers = calls[0].init.headers as Record<string, string>;
    assert.equal(headers.Authorization, 'Bearer token-de-teste');
    assert.equal(headers['Content-Type'], 'application/json');
    assert.ok(calls[0].init.signal instanceof AbortSignal);
    const body = JSON.parse(String(calls[0].init.body));
    assert.deepEqual(Object.keys(body).sort(), ['audience', 'event_type', 'idempotency_key', 'message', 'source', 'title']);
    assert.equal(body.source, 'delicias-da-ju');
    assert.equal(body.event_type, 'pedido_realizado');
    assert.equal(body.audience, 'loja');
    assert.equal(body.idempotency_key, 'delicias-pedido:DJU-ABC123');
    assert.equal(body.message, formatOrderMensageriaMessage(order));
  } finally {
    globalThis.fetch = nativeFetch;
  }
});

test('erro HTTP e erro de rede não lançam exceção', async () => {
  const nativeFetch = globalThis.fetch;
  try {
    await withEnv({
      MENSAGERIA_ENABLED: 'true',
      MENSAGERIA_URL: 'https://mensageria.example/api/control?action=event',
      MENSAGERIA_TOKEN: 'token-de-teste',
    }, async () => {
      globalThis.fetch = (async () => Response.json({ ok: false, error: 'invalid_input' }, { status: 400 })) as typeof fetch;
      assert.deepEqual(await notifyOrderCreated(order), { sent: false, status: 400, error: 'HTTP 400: invalid_input' });

      globalThis.fetch = (async () => { throw new Error('fetch failed'); }) as typeof fetch;
      assert.deepEqual(await notifyOrderCreated(order), { sent: false, error: 'fetch failed' });
    });
    await withEnv({ MENSAGERIA_ENABLED: 'true' }, async () => {
      const result = await notifyOrderCreated(order);
      assert.equal(result.sent, false);
      assert.match(result.error || '', /não configurados/);
    });
  } finally {
    globalThis.fetch = nativeFetch;
  }
});
