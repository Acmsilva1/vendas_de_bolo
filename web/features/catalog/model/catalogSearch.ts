import { ITEM_CATEGORY_LABELS } from '../../../../shared/categories';
import type { Cake, CakeCoverageOption } from '../../../types';

const IGNORED_TERMS = new Set(['de', 'da', 'do', 'das', 'dos', 'o', 'a', 'os', 'as', 'um', 'uma', 'quero', 'tem', 'para']);

const CATEGORY_SEARCH_TERMS: Record<Cake['category'], string> = {
  comum: 'bolo bolos caseiro caseiros comum sem cobertura com cobertura',
  com_cobertura: 'salgado salgados lanche lanches',
  sobremesas: 'sobremesa sobremesas doce doces docinho docinhos',
  coberturas: 'cobertura coberturas brigadeiro ninho limão',
  bolos_cobertura: 'bolo bolos cobertura brigadeiro ninho limão'
};

function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

export function filterCatalogItems(
  cakes: Cake[],
  selectedCategory: Cake['category'],
  searchTerm: string,
  selectedCoverages: Record<number, CakeCoverageOption> = {}
): Cake[] {
  const searchTerms = normalizeText(searchTerm)
    .trim()
    .split(/\s+/)
    .filter(term => term && !IGNORED_TERMS.has(term));

  return cakes.filter(cake => {
    if (cake.category !== selectedCategory) return false;
    if (!searchTerms.length) return true;

    const searchableText = normalizeText([
      cake.name,
      ...cake.ingredients,
      ITEM_CATEGORY_LABELS[cake.category],
      CATEGORY_SEARCH_TERMS[cake.category],
      ...(cake.coverage_options || []).map(option => option.name),
      selectedCoverages[cake.id]?.name || ''
    ].join(' '));

    return searchTerms.every(term => searchableText.includes(term));
  });
}
