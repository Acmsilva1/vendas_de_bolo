import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CatalogImage } from '../web/features/catalog/CatalogImage';
import { ADMIN_ITEM_CATEGORIES } from '../shared/categories';

const png = 'data:image/png;base64,iVBORw0KGgo=';

test('API permite cadastrar e editar todas as categorias sem imagem e rejeita imagens inválidas', async () => {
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
    if (op === 'cakes') return Response.json([...cakes.values()]);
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

    const emptyValues: Record<string, unknown>[] = [{}, { image_data_url: '' }, { image_data_url: null }];
    for (const { id: category } of ADMIN_ITEM_CATEGORIES) {
      for (const empty of emptyValues) {
        const body: Record<string, unknown> = { name: 'Item ' + category, ingredients: [], category, price: 10, stock_quantity: 2, ...empty };
        if (category === 'bolos_cobertura') {
          const baseCake = await request('POST', '/cakes', { name: 'Base', ingredients: [], category: 'comum', price: 10, stock_quantity: 2 });
          const coverage = await request('POST', '/cakes', { name: 'Cobertura', ingredients: [], category: 'coberturas', price: 5, stock_quantity: 2 });
          assert.equal(baseCake.status, 201, JSON.stringify(baseCake.data));
          assert.equal(coverage.status, 201, JSON.stringify(coverage.data));
          body.base_cake_id = baseCake.data.cake.id;
          body.coverage_id = coverage.data.cake.id;
        }
        const created = await request('POST', '/cakes', body);
        assert.equal(created.status, 201, category + ': ' + JSON.stringify(created.data));
        assert.equal(created.data.cake.image_url, '');
        assert.equal(writes.at(-1)!.op, 'cake_create');
        assert.equal(writes.at(-1)!.data.image, null);
        assert.equal(writes.at(-1)!.data.image_url, '');

        const id = created.data.cake.id;
        const editedEmpty = await request('PUT', '/cakes/' + id, { name: 'Editado', ...empty });
        assert.equal(editedEmpty.status, 200, JSON.stringify(editedEmpty.data));
        assert.equal(editedEmpty.data.cake.image_url, '');

        const added = await request('PUT', '/cakes/' + id, { image_data_url: png });
        assert.equal(added.status, 200, JSON.stringify(added.data));
        assert.equal(added.data.cake.image_url, '/api/cakes/' + id + '/image');

        const preserved = await request('PUT', '/cakes/' + id, { name: 'Editado novamente', ...empty });
        assert.equal(preserved.status, 200, JSON.stringify(preserved.data));
        assert.equal(preserved.data.cake.image_url, '/api/cakes/' + id + '/image');
        assert.equal(writes.at(-1)!.data.image, null);
      }
    }

    const withImage = await request('POST', '/cakes', { name: 'Com foto', ingredients: [], category: 'comum', price: 10, stock_quantity: 1, image_data_url: png });
    assert.equal(withImage.status, 201, JSON.stringify(withImage.data));
    assert.equal(writes.at(-1)!.data.image.mimeType, 'image/png');

    const oversized = 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(3 * 1024 * 1024)]).toString('base64');
    console.error = () => {};
    for (const invalid of ['arquivo-invalido', 'data:image/png;base64,dGV4dG8=', 123, oversized]) {
      const before = writes.length;
      const created = await request('POST', '/cakes', { name: 'Inválido', ingredients: [], category: 'comum', price: 10, stock_quantity: 1, image_data_url: invalid });
      assert.equal(created.status, 400, JSON.stringify(created.data));
      const updated = await request('PUT', '/cakes/' + withImage.data.cake.id, { image_data_url: invalid });
      assert.equal(updated.status, 400, JSON.stringify(updated.data));
      assert.equal(writes.length, before);
    }
  } finally {
    console.error = originalError;
    globalThis.fetch = nativeFetch;
    server.close();
    server.closeAllConnections();
  }
});

test('produtos sem imagem exibem diretamente a imagem alternativa', () => {
  for (const src of ['', '   ', null, undefined]) {
    const html = renderToStaticMarkup(createElement(CatalogImage, { src, alt: 'Produto' }));
    assert.match(html, /data-product-placeholder="true"/);
    assert.match(html, /🍰/);
    assert.doesNotMatch(html, /<img|src=""/);
  }
  const html = renderToStaticMarkup(createElement(CatalogImage, { src: '/api/cakes/1/image', alt: 'Produto' }));
  assert.match(html, /src="\/api\/cakes\/1\/image"/);
});

test('placeholder animado varia conforme a categoria e respeita movimento reduzido', () => {
  const categories: [string, string][] = [
    ['comum', '🍰'],
    ['sobremesas', '🧁'],
    ['com_cobertura', '🥧'],
    ['bolos_cobertura', '🎂'],
    ['coberturas', '🍫']
  ];
  for (const [category, emoji] of categories) {
    const html = renderToStaticMarkup(createElement(CatalogImage, { src: '', category, alt: '' }));
    assert.ok(html.includes(emoji), category);
    assert.match(html, /aria-hidden="true"/);
    assert.doesNotMatch(html, /<img/);
  }
  const component = readFileSync(new URL('../web/features/catalog/CatalogImage.tsx', import.meta.url), 'utf8');
  assert.match(component, /onError=\{\(\) => setFailedSrc\(current\)\}/);
  assert.match(component, /if \(!current \|\| failedSrc === current\)/);
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(css, /animation: product-image-float/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.product-image-placeholder-emoji \{\s*animation: none;/);
});

test('formulário administrativo não exige foto e todas as telas de produto usam o fallback', () => {
  const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const admin = read('web/features/admin/AdminDashboard.tsx');
  const fileInput = admin.match(/<input\s+type="file"[\s\S]*?\/>/)?.[0];
  assert.ok(fileInput);
  assert.doesNotMatch(fileInput, /\brequired\b/);
  assert.match(admin, /Foto do item \(opcional\)/);
  assert.doesNotMatch(admin, /Selecione uma foto para este item|needsImage|formNeedsImage/);

  const displays: [string, RegExp][] = [
    ['web/features/admin/AdminDashboard.tsx', /<CatalogImage\s+src=\{cake\.image_url\}/],
    ['web/features/checkout/OrderModal.tsx', /<CatalogImage\s+src=\{item\.cake\.image_url\}/],
    ['web/features/catalog/CakeCatalog.tsx', /<CatalogImage\s+src=\{selectedCoverage\?\.image_url \|\| cake\.image_url\}/],
    ['web/features/catalog/CakeCatalog.tsx', /<CatalogImage\s+src=\{option\.image_url\}/]
  ];
  for (const [path, pattern] of displays) {
    const source = read(path);
    assert.match(source, pattern);
    assert.doesNotMatch(source, /<img\b/);
  }
});
