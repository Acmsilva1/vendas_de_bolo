import { PromoTag } from '../web/features/catalog/PromoTag';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CakeCatalog } from '../web/features/catalog/CakeCatalog';
import type { Cake } from '../web/types';

const catalog = readFileSync(new URL('../web/features/catalog/CakeCatalog.tsx', import.meta.url), 'utf8');

test('imagem do bolo não exibe selo interno quando uma cobertura é selecionada', () => {
  assert.doesNotMatch(catalog, /Cobertura selecionada/);
  const start = catalog.indexOf('<div className="mobile-cake-image');
  const end = catalog.indexOf('{/* Indicador de estoque */}', start);
  assert.ok(start >= 0 && end > start);
  const image = catalog.slice(start, end);
  assert.match(image, /<PromoTag text=\{selectedCoverage \? selectedCoverage\.promo_tag : cake\.category === 'bolos_cobertura' \? cake\.promo_tag : ''\} \/>/);
  assert.equal((image.match(/<PromoTag/g) || []).length, 1);
  assert.doesNotMatch(image, /<span/);
});


test('tag promocional da vitrine aparece somente quando cadastrada', () => {
  for (const promo_tag of ['', '   ', null, undefined]) {
    assert.equal(renderToStaticMarkup(createElement(PromoTag, { text: promo_tag })), '');
  }
  const html = renderToStaticMarkup(createElement(PromoTag, { text: 'Raspas de limão' }));
  assert.match(html, /Raspas de limão/);
  assert.doesNotMatch(html, /Cobertura/);

  for (const image_url of ['', '/api/cakes/1/image']) {
    const cake: Cake = {
      id: 1, name: 'Limão', ingredients: [], category: 'comum',
      price: 20, stock_quantity: 3, image_url, is_active: true,
      coverage_options: [{ id: 2, name: 'Limão com ninho', image_url, price: 30 }]
    };
    const regular = renderToStaticMarkup(createElement(CakeCatalog, {
      cakes: [cake], cart: [], onAddToCart: async () => true, onOpenCheckout: () => {}
    }));
    assert.match(regular, /Limão/);
    assert.doesNotMatch(regular, /Cobertura selecionada|data-product-promo-tag/);
  }
});
