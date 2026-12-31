import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OrderReceiptReveal, ORDER_CELEBRATION_MS } from '../web/features/checkout/OrderReceiptReveal';

test('confirmação exibe celebração antes do comprovante e pula a espera com movimento reduzido', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const render = () => renderToStaticMarkup(createElement(OrderReceiptReveal, null, createElement('p', null, 'Comprovante da reserva')));
  try {
    for (const reduced of [false, true]) {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { matchMedia: (query: string) => {
          assert.equal(query, '(prefers-reduced-motion: reduce)');
          return { matches: reduced };
        } }
      });
      const html = render();
      if (reduced) {
        assert.match(html, /Comprovante da reserva/);
        assert.doesNotMatch(html, /order-celebration|order-receipt-reveal/);
      } else {
        assert.match(html, /Pedido confirmado!/);
        assert.match(html, /role="status"/);
        assert.match(html, /order-celebration-check/);
        assert.equal((html.match(/class="order-celebration-particle/g) || []).length, 10);
        assert.doesNotMatch(html, /Comprovante da reserva/);
      }
    }
    assert.equal(ORDER_CELEBRATION_MS, 1100);
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else delete (globalThis as any).window;
  }
  assert.match(render(), /Comprovante da reserva/);
});

test('celebração preserva o download automático único e o som de confirmação', () => {
  const modal = readFileSync(new URL('../web/features/checkout/OrderModal.tsx', import.meta.url), 'utf8');
  const reveal = readFileSync(new URL('../web/features/checkout/OrderReceiptReveal.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(modal, /<OrderReceiptReveal key=\{submittedOrder\.id\}>[\s\S]*Baixar comprovante[\s\S]*<\/OrderReceiptReveal>/);
  const success = modal.slice(modal.indexOf('setSubmittedOrder(data.order);'), modal.indexOf('onOrderSuccess(data.order);'));
  assert.match(success, /playOrderSuccess\(\);/);
  assert.match(success, /if \(autoDownloadedOrderRef\.current !== confirmedOrder\.id\)/);
  assert.match(success, /void downloadOrderPdf\(confirmedOrder\)/);
  assert.equal((modal.match(/void downloadOrderPdf\(confirmedOrder\)/g) || []).length, 1);
  assert.match(reveal, /window\.clearTimeout\(timer\)/);
  assert.match(css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)')), /\.order-receipt-reveal[\s\S]*animation: none;/);
});
