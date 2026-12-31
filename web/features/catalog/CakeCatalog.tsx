import { ITEM_CATEGORIES } from '../../../shared/categories';
import React, { useRef, useState } from 'react';
import { playBellClick, prepareSound } from '../../lib/soundEffects';
import { motion, AnimatePresence } from 'motion/react';
import { Cake as CakeType, CakeCoverageOption, CartItem } from '../../types';
import { filterCatalogItems } from './model/catalogSearch';
import { CatalogImage } from './CatalogImage';
import { PromoTag } from './PromoTag';
import { ShoppingBag, Plus, Minus, Send, Sparkles, AlertTriangle, CheckCircle2, XCircle, CakeSlice, Banknote, Motorbike, Search, X } from 'lucide-react';

interface CakeCatalogProps {
  cakes: CakeType[];
  cart: CartItem[];
  onAddToCart: (cake: CakeType, quantity: number) => Promise<boolean>;
  onOpenCheckout: () => void;
  reservationBusy?: boolean;
  pendingReservationId?: number | null;
}

export const CakeCatalog: React.FC<CakeCatalogProps> = ({
  cakes,
  cart,
  onAddToCart,
  onOpenCheckout, reservationBusy = false, pendingReservationId
}) => {
  const [selectedCategory, setSelectedCategory] = useState<CakeType['category']>('comum');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedQuantities, setSelectedQuantities] = useState<Record<number, number>>({});
  const [selectedCoverages, setSelectedCoverages] = useState<Record<number, CakeCoverageOption>>({});
  const [coverageDialogCake, setCoverageDialogCake] = useState<CakeType | null>(null);
  const [pendingCoverageId, setPendingCoverageId] = useState<number | null>(null);
  const [pendingAdd, setPendingAdd] = useState<{ cake: CakeType; quantity: number } | null>(null);
  const coverageSoundPlayed = useRef(false);

  const categories = ITEM_CATEGORIES;

  const filteredCakes = filterCatalogItems(cakes, selectedCategory, searchTerm, selectedCoverages);

  const handleQtyChange = (cakeId: number, delta: number, maxStock: number) => {
    const current = selectedQuantities[cakeId] || 1;
    const next = Math.max(1, Math.min(maxStock, current + delta));
    setSelectedQuantities(prev => ({ ...prev, [cakeId]: next }));
    if (next > current) playBellClick();
  };

  const getQty = (cakeId: number) => selectedQuantities[cakeId] || 1;

  const openCoverageDialog = (cake: CakeType) => {
    coverageSoundPlayed.current = false;
    setCoverageDialogCake(cake);
    const selected = selectedCoverages[cake.id];
    setPendingCoverageId(cake.coverage_options?.some(option => option.id === selected?.id) ? selected.id : cake.coverage_options?.[0]?.id ?? null);
  };

  const confirmCoverage = () => {
    if (!coverageDialogCake) return;
    if (pendingCoverageId === null) {
      setSelectedCoverages(current => { const next = { ...current }; delete next[coverageDialogCake.id]; return next; });
      setCoverageDialogCake(null);
      return;
    }
    const coverage = coverageDialogCake.coverage_options?.find(option => option.id === pendingCoverageId);
    if (!coverage) return;
    setSelectedCoverages(current => ({ ...current, [coverageDialogCake.id]: coverage }));
    setCoverageDialogCake(null);
    if (!coverageSoundPlayed.current) playBellClick();
  };

  const confirmAddToCart = async () => {
    if (!pendingAdd) return;
    prepareSound();
    const added = await onAddToCart(pendingAdd.cake, pendingAdd.quantity);
    if (added) playBellClick();
    if (added && pendingAdd.cake.category === 'bolos_cobertura') {
      const baseCakeId = pendingAdd.cake.base_cake_id ?? pendingAdd.cake.id;
      setSelectedCoverages(current => {
        const next = { ...current };
        delete next[baseCakeId];
        return next;
      });
    }
    setPendingAdd(null);
  };

  const totalCartItems = cart.filter(item => item.status !== 'expired').reduce((sum, item) => sum + item.quantity, 0);
  const totalCartValue = cart.filter(item => item.status !== 'expired').reduce((sum, item) => sum + item.cake.price * item.quantity, 0);

  return (
    <div className="catalog-shell min-w-0 py-3 px-3 sm:py-8 sm:px-6 lg:px-8 max-w-7xl mx-auto font-sans">
      {/* Banner de Boas-Vindas e Identidade */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-white via-pink-50 to-violet-50 border border-pink-100 p-3 sm:p-8 text-slate-900 mb-2 sm:mb-8 shadow-sm"
      >
        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-pink-500/15 text-pink-700 text-[10px] sm:text-xs font-semibold mb-2 sm:mb-3 border border-pink-400/30">
            <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            <span>Feito com carinho</span>
          </div>
          <h1 className="max-w-xl text-balance text-[20px] leading-[1.12] sm:text-4xl font-serif font-bold text-pink-900 tracking-tight mb-1.5 sm:mb-3">
            Delícias para todos os momentos
          </h1>
          <p className="text-slate-700 text-xs sm:text-base leading-snug sm:leading-relaxed mb-2 sm:mb-4">
            Escolha seus favoritos e reserve para entrega no condomínio.
          </p>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] sm:text-xs text-slate-600">
            <span className="inline-flex items-center gap-1">
              <Banknote className="w-3.5 h-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              PIX ou cartão
            </span>
            <span aria-hidden="true" className="text-pink-300">•</span>
            <span className="inline-flex items-center gap-1">
              <Motorbike className="w-3.5 h-3.5 shrink-0 text-sky-600" aria-hidden="true" />
              Entrega no condomínio
            </span>
          </div>
        </div>
      </motion.div>

      <div className="mb-2 max-w-md sm:mb-3">
        <label htmlFor="catalog-search" className="sr-only">Buscar por item, ingrediente ou cobertura</label>
        <div className="flex h-9 items-center gap-2 rounded-xl border border-pink-100 bg-white/90 px-3 text-slate-500 shadow-sm focus-within:border-pink-300 focus-within:ring-2 focus-within:ring-pink-100">
          <Search className="h-4 w-4 shrink-0 text-pink-500" aria-hidden="true" />
          <input
            id="catalog-search"
            type="search"
            value={searchTerm}
            onChange={event => setSearchTerm(event.target.value)}
            placeholder="Buscar sabor, ingrediente ou cobertura"
            className="h-full min-w-0 flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
            autoComplete="off"
          />
          {searchTerm && (
            <button type="button" aria-label="Limpar busca" onClick={() => setSearchTerm('')} className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 hover:bg-rose-50 hover:text-pink-700">
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Filtros de Categoria */}
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-3 mb-3 sm:mb-6" role="tablist" aria-label="Categorias de itens">
        {categories.map(cat => {
          const cardCount = cakes.filter(cake => cake.category === cat.id).length;
          return (
          <button
            key={cat.id}
            type="button"
            onClick={() => setSelectedCategory(cat.id)}
            role="tab"
            aria-selected={selectedCategory === cat.id}
            className={`inline-flex items-center justify-center gap-1 min-h-9 sm:min-h-11 border px-2 sm:px-5 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-sm font-semibold transition-colors ${
              selectedCategory === cat.id
                ? 'border-pink-600 bg-pink-600 text-white shadow-sm'
                : 'border-pink-200 bg-white text-slate-600 hover:bg-pink-50 hover:text-pink-800'
            }`}
          >
            <span>{cat.label}</span>
            <span className="tabular-nums">({cardCount})</span>
          </button>
          );
        })}
      </div>

      {/* Lista compacta de itens com Motion */}
      <motion.div
        layout
        className="catalog-grid grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-3"
      >
        {filteredCakes.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="catalog-empty col-span-full min-w-0 rounded-2xl border border-pink-100 bg-white/90 px-4 py-6 sm:px-8 sm:py-14 text-center shadow-sm"
          >
            <div className="mx-auto mb-3 sm:mb-5 flex h-12 w-12 sm:h-16 sm:w-16 items-center justify-center rounded-2xl bg-pink-50 text-pink-600" aria-hidden="true">
              <CakeSlice className="h-6 w-6 sm:h-8 sm:w-8" strokeWidth={1.5} />
            </div>
            <h2 className="mx-auto mb-3 max-w-sm text-balance font-serif text-xl leading-snug sm:text-2xl font-bold text-pink-900">
              {searchTerm.trim() ? 'Nenhum item encontrado' : 'O forninho está descansando!'}
            </h2>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-600">
              {searchTerm.trim() ? 'Tente outro nome, ingrediente ou cobertura nesta categoria.' : 'Ainda não temos itens disponíveis nesta categoria. Confira novamente em breve.'}
            </p>
          </motion.div>
        ) : (
        <AnimatePresence>
          {filteredCakes.map(cake => {
            const savedSelection = selectedCoverages[cake.id];
            const selectedCoverage = savedSelection && cake.coverage_options?.some(option => option.id === savedSelection.id) ? savedSelection : undefined;
            const displayStock = selectedCoverage?.stock_quantity ?? cake.stock_quantity;
            const currentQty = Math.min(getQty(cake.id), Math.max(displayStock, 1));
            const isOutOfStock = displayStock <= 0;
            const isLowStock = displayStock > 0 && displayStock <= 2;
            return (
              <motion.div
                key={cake.id}
                layout
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.25 }}
                className="mobile-cake-card group flex min-w-0 flex-row items-stretch gap-2.5 rounded-xl border border-pink-100 bg-white p-2.5 shadow-sm transition-colors hover:border-pink-300"
              >
                {/* Miniatura e disponibilidade */}
                <div className="mobile-cake-image relative h-[4.5rem] w-[4.5rem] flex-shrink-0 overflow-hidden rounded-lg bg-rose-50 sm:h-20 sm:w-20">
                  <CatalogImage
                    src={selectedCoverage?.image_url || cake.image_url}
                    category={selectedCoverage ? 'bolos_cobertura' : cake.category}
                    alt={selectedCoverage?.name || cake.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                  />
                  <PromoTag text={selectedCoverage ? selectedCoverage.promo_tag : cake.category === 'bolos_cobertura' ? cake.promo_tag : ''} />
                  {/* Indicador de estoque */}
                  <div className="absolute inset-x-0.5 bottom-0.5">
                    {isOutOfStock ? (
                      <span className="flex items-center justify-center rounded-md border border-red-200 bg-red-50/95 px-1 py-0.5 text-[8px] font-bold text-red-700 shadow-sm">
                        <XCircle className="mr-0.5 h-2.5 w-2.5" /><span>Esgotado</span>
                      </span>
                    ) : isLowStock ? (
                      <span className="flex items-center justify-center rounded-md border border-pink-400/80 bg-pink-100/95 px-1 py-0.5 text-[8px] font-bold text-pink-800 shadow-sm">
                        <AlertTriangle className="mr-0.5 h-2.5 w-2.5" /><span>Restam {displayStock}</span>
                      </span>
                    ) : (
                      <span className="flex items-center justify-center rounded-md border border-emerald-200 bg-emerald-50/95 px-1 py-0.5 text-[8px] font-semibold text-emerald-700 shadow-sm">
                        <CheckCircle2 className="mr-0.5 h-2.5 w-2.5" /><span>{displayStock} disp.</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Conteúdo e Informações */}
                <div className="catalog-card-content flex min-w-0 flex-1 flex-col justify-between">
                  <div className="min-w-0">
                    <h3 className="line-clamp-2 break-words text-base font-semibold leading-tight text-slate-900">
                      {selectedCoverage?.name || cake.name}
                    </h3>
                    <p aria-label={`Ingredientes de ${selectedCoverage?.name || cake.name}`} className="mt-1 line-clamp-2 break-words text-xs leading-snug text-slate-600">
                      {(selectedCoverage?.ingredients || cake.ingredients).length > 0 ? (selectedCoverage?.ingredients || cake.ingredients).join(', ') : 'Ingredientes ainda não informados.'}
                    </p>
                    {cake.category === 'comum' && Boolean(cake.coverage_options?.length) && (
                      <button
                        type="button"
                        onClick={() => openCoverageDialog(cake)}
                        className="mt-1 inline-flex min-h-8 w-full items-center justify-center gap-1 rounded-lg border border-pink-200 bg-pink-50 px-2 py-1 text-xs font-semibold text-pink-800 transition-colors hover:bg-pink-100"
                        aria-label={selectedCoverage ? `Trocar cobertura de ${cake.name}, atual ${selectedCoverage.name}` : `Escolher cobertura para ${cake.name}`}
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        {selectedCoverage ? `Combinação: trocar` : 'Adicionar cobertura'}
                      </button>
                    )}
                  </div>

                  <div className="mt-1.5 border-t border-violet-100 pt-1.5">
                    <div className="mb-1 flex flex-row items-baseline justify-between gap-1">
                      <span className="sr-only">Preço unitário:</span>
                      <span className="whitespace-nowrap font-serif text-base font-bold text-pink-600 sm:text-lg">
                        R$ {(selectedCoverage?.price ?? cake.price).toFixed(2).replace('.', ',')}
                      </span>
                    </div>

                    {/* Ações de Quantidade e Adição */}
                    {isOutOfStock ? (
                      <div className="w-full rounded-lg border border-violet-200/50 bg-violet-50/80 px-2 py-2 text-center text-[10px] font-semibold text-slate-500 sm:text-xs">
                        Indisponível no momento
                      </div>
                    ) : (
                       <div className="catalog-card-controls flex flex-row items-stretch gap-1.5">
                        {/* Seletor de Quantidade */}
                        <div className="catalog-quantity-picker flex h-9 w-[4rem] shrink-0 items-center justify-between rounded-lg border border-violet-200 bg-violet-50 p-0.5 sm:w-24">
                          <button
                            type="button"
                            onClick={() => handleQtyChange(cake.id, -1, displayStock)}
                            aria-label={`Diminuir quantidade de ${selectedCoverage?.name || cake.name}`}
                            className="flex min-h-8 w-6 shrink-0 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-violet-100 hover:text-slate-900 disabled:opacity-30 sm:w-8"
                            disabled={currentQty <= 1}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-0 flex-1 text-center text-xs font-bold text-slate-800">
                            {currentQty}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleQtyChange(cake.id, 1, displayStock)}
                            aria-label={`Aumentar quantidade de ${selectedCoverage?.name || cake.name}`}
                            className="flex min-h-8 w-6 shrink-0 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-violet-100 hover:text-slate-900 disabled:opacity-30 sm:w-8"
                            disabled={currentQty >= displayStock}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Botão de adicionar ao carrinho */}
                        <button
                          type="button"
                          id={`btn-add-cake-${cake.id}`}
                          aria-label={`Confirmar adição de ${selectedCoverage?.name || cake.name} ao carrinho`}
                          onClick={() => {
                            const item = selectedCoverage ? {
                              ...cake,
                              id: selectedCoverage.id,
                              name: selectedCoverage.name,
                              ingredients: selectedCoverage.ingredients || cake.ingredients,
                              category: 'bolos_cobertura' as const,
                              price: selectedCoverage.price,
                              stock_quantity: selectedCoverage.stock_quantity ?? cake.stock_quantity,
                              image_url: selectedCoverage.image_url,
                              base_cake_id: cake.id,
                              coverage_id: selectedCoverage.coverage_id
                            } : cake;
                            setPendingAdd({ cake: item, quantity: currentQty });
                          }}
                          disabled={reservationBusy}
                          className="flex min-h-9 min-w-[5.25rem] flex-1 items-center justify-center gap-1 rounded-lg bg-pink-600 px-2 py-1 text-[11px] font-semibold text-white shadow-sm transition-all hover:bg-pink-500 active:scale-98 sm:min-w-24 sm:text-xs"
                        >
                          <ShoppingBag className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                          <span className="whitespace-nowrap">{pendingReservationId === (selectedCoverage?.id ?? cake.id) ? 'Reservando...' : 'Adicionar'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
        )}
      </motion.div>

      {/* Barra Flutuante de Checkout se houver itens no carrinho */}
      <AnimatePresence>
        {totalCartItems > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="fixed bottom-0 sm:bottom-6 left-0 right-0 z-30 px-2 sm:px-4 pb-[env(safe-area-inset-bottom)] sm:pb-0 pointer-events-none"
          >
            <div className="max-w-xl mx-auto bg-white border border-pink-200 rounded-t-2xl sm:rounded-2xl p-3 sm:p-4 shadow-xl flex items-center justify-between gap-3 pointer-events-auto sm:backdrop-blur-md">
              <div className="flex min-w-0 items-center gap-3">
                <div className="hidden sm:flex w-10 h-10 shrink-0 rounded-xl bg-pink-500/20 text-pink-600 items-center justify-center border border-pink-400/40">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs text-slate-600">
                    {totalCartItems} {totalCartItems === 1 ? 'item selecionado' : 'itens selecionados'}
                  </div>
                  <div className="text-lg font-serif font-bold text-pink-700">
                    R$ {totalCartValue.toFixed(2).replace('.', ',')}
                  </div>
                </div>
              </div>

              <button
                type="button"
                id="btn-finalize-order-floating"
                onClick={onOpenCheckout}
                className="min-h-9 sm:min-h-11 shrink-0 py-1.5 sm:py-2.5 px-3 sm:px-5 rounded-xl bg-pink-600 hover:bg-pink-500 active:scale-95 text-white text-sm font-semibold transition-all flex items-center space-x-2 shadow-sm cursor-pointer"
              >
                <Send className="w-4 h-4 text-sky-200" />
                <span className="sm:hidden">Ver pedido</span>
                <span className="hidden sm:inline">Finalizar pedido</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {coverageDialogCake && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-violet-950/40 p-4 sm:backdrop-blur-sm"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onMouseDown={event => { if (event.target === event.currentTarget) setCoverageDialogCake(null); }}
          >
            <motion.div
              role="dialog" aria-modal="true" aria-labelledby="coverage-dialog-title"
              className="w-full max-w-sm rounded-2xl border border-pink-100 bg-white p-4 shadow-2xl"
              initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }}
            >
              <h2 id="coverage-dialog-title" className="font-serif text-lg font-bold text-pink-900">Qual combinação deseja?</h2>
              <p className="mt-1 text-sm text-slate-600">Escolha uma combinação disponível para o {coverageDialogCake.name}. Você confirma a adição à sacola depois.</p>
              <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Combinações com cobertura">
                {coverageDialogCake.coverage_options?.map(option => (
                  <button
                    key={option.id} type="button" role="radio" aria-checked={pendingCoverageId === option.id}
                    onClick={() => { setPendingCoverageId(option.id); coverageSoundPlayed.current = true; playBellClick(); }}
                    className={`overflow-hidden rounded-xl border text-left transition-colors ${pendingCoverageId === option.id ? 'border-pink-600 ring-2 ring-pink-200' : 'border-violet-100 hover:border-pink-300'}`}
                  >
                    <span className="relative block overflow-hidden">
                      <CatalogImage src={option.image_url} category="bolos_cobertura" alt="" className="block h-20 w-full object-cover" />
                      <PromoTag text={option.promo_tag} />
                    </span>
                    <span className="block px-2 pt-2 text-sm font-semibold text-slate-800">{option.name}</span>
                    <span className="block px-2 pb-2 text-xs font-bold text-pink-700">R$ {option.price.toFixed(2).replace('.', ',')}</span>
                  </button>
                ))}
              </div>
              <button type="button" role="radio" aria-checked={pendingCoverageId === null} onClick={() => setPendingCoverageId(null)} className={`mt-2 min-h-9 w-full rounded-lg border px-3 text-left text-xs font-semibold ${pendingCoverageId === null ? 'border-pink-600 bg-pink-50 text-pink-800' : 'border-violet-100 text-slate-600 hover:border-pink-300'}`}>
                Manter bolo comum · R$ {coverageDialogCake.price.toFixed(2).replace('.', ',')}
              </button>
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" onClick={() => setCoverageDialogCake(null)} className="min-h-10 rounded-xl border border-violet-200 px-4 text-sm font-semibold text-slate-700 hover:bg-violet-50">Cancelar</button>
                <button type="button" onClick={confirmCoverage} className="min-h-10 rounded-xl bg-pink-600 px-4 text-sm font-semibold text-white hover:bg-pink-500">OK, escolher</button>
              </div>
            </motion.div>
          </motion.div>
        )}
        {pendingAdd && (
          <motion.div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-violet-950/40 p-4 sm:backdrop-blur-sm"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          >
            <motion.div role="alertdialog" aria-modal="true" aria-labelledby="add-confirm-title" className="w-full max-w-sm rounded-2xl border border-pink-100 bg-white p-5 shadow-2xl" initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }}>
              <h2 id="add-confirm-title" className="font-serif text-lg font-bold text-pink-900">Adicionar à sacola?</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                Confirma {pendingAdd.quantity} {pendingAdd.quantity === 1 ? 'unidade' : 'unidades'} de <strong>{pendingAdd.cake.name}</strong>{pendingAdd.cake.selected_coverage ? ` com cobertura de ${pendingAdd.cake.selected_coverage.name}` : ''}?
              </p>
              <p className="mt-1 text-sm font-bold text-pink-700">Total: R$ {(pendingAdd.cake.price * pendingAdd.quantity).toFixed(2).replace('.', ',')}</p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setPendingAdd(null)} className="min-h-10 rounded-xl border border-violet-200 px-4 text-sm font-semibold text-slate-700 hover:bg-violet-50">Voltar</button>
                <button type="button" disabled={reservationBusy} data-sound="custom" onClick={() => { void confirmAddToCart(); }} className="min-h-10 rounded-xl bg-pink-600 px-4 text-sm font-semibold text-white hover:bg-pink-500 disabled:opacity-50">Confirmar e adicionar</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
