import assert from 'node:assert/strict';
import test from 'node:test';
import type { Cake } from '../web/types';
import { filterCatalogItems } from '../web/features/catalog/model/catalogSearch';

const cakes: Cake[] = [
  {
    id: 1, name: 'Bolo de chocolate', ingredients: ['Chocolate', 'Farinha', 'Ovos'], category: 'comum',
    price: 20, stock_quantity: 4, image_url: '/chocolate.png', is_active: true,
    coverage_options: [{ id: 11, name: 'Brigadeiro', image_url: '/brigadeiro.png', price: 30 }]
  },
  {
    id: 2, name: 'Empada de frango', ingredients: ['Frango', 'Farinha'], category: 'com_cobertura',
    price: 12, stock_quantity: 5, image_url: '/empada.png', is_active: true
  },
  {
    id: 3, name: 'Pudim', ingredients: ['Leite', 'Ovos', 'Açúcar'], category: 'sobremesas',
    price: 10, stock_quantity: 3, image_url: '/pudim.png', is_active: true
  }
];

test('busca nomes e ingredientes sem diferenciar acentos ou maiúsculas', () => {
  assert.deepEqual(filterCatalogItems(cakes, 'comum', 'CHOCOLATE'), [cakes[0]]);
  assert.deepEqual(filterCatalogItems(cakes, 'sobremesas', 'acucar'), [cakes[2]]);
});

test('busca também cobertura e combina termos', () => {
  assert.deepEqual(filterCatalogItems(cakes, 'comum', 'bolo brigadeiro'), [cakes[0]]);
  assert.deepEqual(filterCatalogItems(cakes, 'comum', 'bolo frango'), []);
});

test('reconhece sinônimos da categoria sem sair da aba selecionada', () => {
  assert.deepEqual(filterCatalogItems(cakes, 'com_cobertura', 'lanche'), [cakes[1]]);
  assert.deepEqual(filterCatalogItems(cakes, 'comum', 'lanche'), []);
});

test('sem termos úteis devolve os itens da categoria atual', () => {
  assert.deepEqual(filterCatalogItems(cakes, 'comum', 'de a'), [cakes[0]]);
});
