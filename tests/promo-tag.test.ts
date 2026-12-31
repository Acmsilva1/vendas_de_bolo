import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PromoTag } from '../web/features/catalog/PromoTag';
import { ADMIN_ITEM_CATEGORIES } from '../shared/categories';


test('API cria, edita, limpa e expõe tags promocionais somente em bolos especiais', async () => {
  process.env.NODE_ENV = 'production';
  process.env.URL_SUPABASE = 'https://optional-image.supabase.co';
  process.env.SERVICE_ROLE_SUPABASE = 'sb_secret_optional_image_fixture';
  process.env.ADMIN_SESSION_SECRET = 'optional-image-local-test-secret-more-than-32';
  delete process.env.ADMIN_INITIAL_PASSWORD;

  const nativeFetch = globalThis.fetch;
  const originalError = console.error;
  const { hashPassword } = await import('../api/_db.js');
  const fixtureHash = hashPassword('fixture-password');
  const cakes = new Map<number, any>();
  const sessions = new Set<string>();
  const writes: { op: string; data: any }[] = [];
  let nextId = 1;

  globalThis.fetch = (async (input: any, options: any) => {
    if (String(input).startsWith('http://127.0.0.1:')) return nativeFetch(input, options);
    if (!String(input).startsWith(process.env.URL_SUPABASE!)) throw new Error('External request blocked');
    const { p_operation: op, p_data: data } = JSON.parse(options.body);
    if (op === 'health') return Response.json({ ok: true, version: 20 });
    if (op === 'store_get') return Response.json({ is_open: true, updated_at: new Date().toISOString() });
    if (op === 'admin_hash') return Response.json(data.username.toLowerCase() === 'admin' ? fixtureHash : null);
    if (op === 'session_create') { sessions.add(data.token_hash); return Response.json(true); }
    if (op === 'session_valid') return Response.json(sessions.has(data.token_hash));
    if (op === 'login_blocked') return Response.json(false);
    if (op === 'cake') return Response.json(cakes.get(data.id) ?? null);
    if (op === 'cakes') return Response.json([...cakes.values()].map(c => c.category === 'bolos_cobertura' ? { ...c, stock_quantity: 3 } : c));
    if (op === 'cake_create') {
      writes.push({ op, data });
      const id = nextId++;
      const cake = { ...data, id, image_url: data.image ? '/api/cakes/' + id + '/image' : data.image_url };
      cakes.set(id, cake);
      return Response.json(cake);
    }
    if (op === 'cake_update') {
      writes.push({ op, data });
      const current = cakes.get(data.id);
      if (!current) return Response.json(null);
      const { image, ...changes } = data;
      const updated = { ...current, ...changes, image_url: image ? '/api/cakes/' + data.id + '/image' : current.image_url };
      cakes.set(data.id, updated);
      return Response.json(updated);
    }
    return Response.json(null);
  }) as typeof fetch;

  const { default: app } = await import('../api/index.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;

  try {
    const login = await nativeFetch(base + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin: base },
      body: JSON.stringify({ username: 'Admin', password: 'fixture-password' })
    });
    assert.equal(login.status, 200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    const request = async (method: string, path: string, body: unknown) => {
      const response = await nativeFetch(base + path, {
        method,
        headers: { 'Content-Type': 'application/json', origin: base, cookie },
        body: JSON.stringify(body)
      });
      return { status: response.status, data: await response.json() as any };
    };

    const create = async (body: Record<string, unknown>) => request('POST', '/cakes', body);
    const baseCake = await create({ name: 'Limão', ingredients: [], category: 'comum', price: 20, stock_quantity: 3, promo_tag: 'Ignorar' });
    const coverage = await create({ name: 'Ninho', ingredients: [], category: 'coberturas', price: 10, stock_quantity: 3, promo_tag: 'Ignorar' });
    assert.equal(baseCake.status, 201, JSON.stringify(baseCake.data));
    assert.equal(coverage.status, 201, JSON.stringify(coverage.data));
    assert.equal(baseCake.data.cake.promo_tag, '');
    assert.equal(coverage.data.cake.promo_tag, '');

    const specialBody = { name: 'Limão com ninho', ingredients: [], category: 'bolos_cobertura', base_cake_id: baseCake.data.cake.id, coverage_id: coverage.data.cake.id };
    const special = await create({ ...specialBody, promo_tag: '  Raspas de limão  ' });
    assert.equal(special.status, 201, JSON.stringify(special.data));
    assert.equal(special.data.cake.promo_tag, 'Raspas de limão');
    const path = '/cakes/' + special.data.cake.id;

    const publicTag = async () => {
      const response = await nativeFetch(base + '/cakes');
      const data = await response.json() as any;
      assert.equal(response.status, 200, JSON.stringify(data));
      return (data.cakes as any[]).find(c => c.id === baseCake.data.cake.id)?.coverage_options?.[0]?.promo_tag;
    };
    assert.equal(await publicTag(), 'Raspas de limão');

    let edited = await request('PUT', path, { promo_tag: '  Raspas de laranja ' });
    assert.equal(edited.status, 200, JSON.stringify(edited.data));
    assert.equal(edited.data.cake.promo_tag, 'Raspas de laranja');
    assert.equal(await publicTag(), 'Raspas de laranja');

    edited = await request('PUT', path, { name: 'Novo nome' });
    assert.equal(edited.data.cake.promo_tag, 'Raspas de laranja');

    edited = await request('PUT', path, { promo_tag: 'a'.repeat(40) });
    assert.equal(edited.status, 200);
    assert.equal(edited.data.cake.promo_tag, 'a'.repeat(40));

    for (const invalid of ['a'.repeat(41), 123, {}]) {
      const before = writes.length;
      assert.equal((await request('PUT', path, { promo_tag: invalid })).status, 400);
      assert.equal((await create({ ...specialBody, promo_tag: invalid })).status, 400);
      assert.equal(writes.length, before);
    }

    edited = await request('PUT', path, { promo_tag: '   ' });
    assert.equal(edited.status, 200);
    assert.equal(edited.data.cake.promo_tag, '');
    assert.equal(await publicTag(), '');

    assert.equal((await request('PUT', path, { promo_tag: 'Nova' })).data.cake.promo_tag, 'Nova');
    assert.equal((await request('PUT', path, { promo_tag: null })).data.cake.promo_tag, '');

    for (const category of ['comum', 'com_cobertura', 'sobremesas', 'coberturas']) {
      const updated = await request('PUT', '/cakes/' + baseCake.data.cake.id, { promo_tag: 'Ignorar', category });
      assert.equal(updated.status, 200, JSON.stringify(updated.data));
      assert.equal(updated.data.cake.promo_tag, '');
    }

    await request('PUT', path, { promo_tag: 'Antes da troca' });
    edited = await request('PUT', path, { category: 'comum', price: 20, stock_quantity: 1 });
    assert.equal(edited.status, 200, JSON.stringify(edited.data));
    assert.equal(edited.data.cake.promo_tag, '');

  } finally {
    console.error = originalError;
    globalThis.fetch = nativeFetch;
    server.close();
    server.closeAllConnections();
  }
});

test('tag promocional é renderizada como texto e não aparece quando vazia', () => {
  const html = renderToStaticMarkup(createElement(PromoTag, { text: '  Raspas de limão  ' }));
  assert.match(html, /class="product-promo-tag"/);
  assert.match(html, />Raspas de limão<\/span>/);
  for (const text of ['', '   ', null, undefined]) {
    assert.equal(renderToStaticMarkup(createElement(PromoTag, { text })), '');
  }
  const escaped = renderToStaticMarkup(createElement(PromoTag, { text: '<b>Oferta</b>' }));
  assert.match(escaped, /&lt;b&gt;Oferta&lt;\/b&gt;/);

  const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const catalog = read('web/features/catalog/CakeCatalog.tsx');
  assert.match(catalog, /<PromoTag text=\{selectedCoverage \? selectedCoverage\.promo_tag : cake\.category === 'bolos_cobertura' \? cake\.promo_tag : ''\}/);
  assert.match(catalog, /<PromoTag text=\{option\.promo_tag\}/);
  assert.match(read('web/features/admin/AdminDashboard.tsx'), /<PromoTag text=\{cake\.promo_tag\}/);
  assert.match(read('src/index.css'), /@media \(prefers-reduced-motion: reduce\) \{\s*\.product-promo-tag \{\s*animation: none;/);
});
