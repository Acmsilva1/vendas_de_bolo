import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StoreClosed } from '../web/components/StoreClosed';

test('tela de loja fechada anima os elementos decorativos e respeita movimento reduzido', () => {
  const html = renderToStaticMarkup(createElement(StoreClosed));
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(html, /Nosso forninho está descansando!/);
  assert.match(html, /VOLTO JÁ/);
  for (const name of ['oven', 'moon', 'sparkle', 'sleep', 'cupcake', 'heart']) {
    assert.ok(html.includes('store-closed-' + name), name);
    assert.ok(css.includes('.store-closed-card .store-closed-' + name), name);
  }
  const reduced = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /animation: none;/);
  assert.match(reduced, /\.store-closed-sleep \{\s*opacity: 1;/);
});
