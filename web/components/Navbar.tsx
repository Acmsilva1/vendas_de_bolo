import React, { useEffect, useState } from 'react';
import { ShoppingCart, ShieldCheck, BookOpen } from 'lucide-react';
import { InstallAppPrompt } from './InstallAppPrompt';
import { SoundToggle } from './SoundToggle';
import type { StoreStatus } from '../../shared/store';

interface NavbarProps {
  currentView: 'catalog' | 'admin';
  onViewChange: (view: 'catalog' | 'admin') => void;
  cartCount: number;
  onOpenCart: () => void;
  storeStatus?: StoreStatus | null;
  onToggleStore?: () => void;
  storeUpdating?: boolean;
  storeError?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onViewChange,
  cartCount,
  onOpenCart, storeStatus, onToggleStore, storeUpdating = false, storeError = false
}) => {
  const [brasiliaTime, setBrasiliaTime] = useState(() => new Date());

  useEffect(() => {
    if (!window.matchMedia('(min-width: 1024px)').matches) return;
    const clockInterval = window.setInterval(() => setBrasiliaTime(new Date()), 1000);
    return () => window.clearInterval(clockInterval);
  }, []);

  const formattedBrasiliaTime = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'medium'
  }).format(brasiliaTime);

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-violet-100 text-slate-900 shadow-sm">
      <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14 sm:h-18 gap-2">
          {/* Logo & Marca Delícias da Jú */}
          <button type="button" className="flex min-w-0 items-center space-x-1.5 sm:space-x-3 cursor-pointer text-left" onClick={() => onViewChange('catalog')} aria-label="Ir para o cardápio">
            <img
              src="/assets/delicias-da-ju-logo.png"
              alt="Logo Delícias da Jú — Bolos e Sobremesas"
              className="h-10 w-10 shrink-0 rounded-full border border-pink-200 object-cover shadow-sm sm:h-12 sm:w-12"
            />
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <span className="font-serif text-[13px] min-[400px]:text-base sm:text-2xl font-bold tracking-tight text-pink-800 whitespace-nowrap">
                  Delícias da Jú
                </span>
                <span className="hidden sm:inline text-xs uppercase tracking-wider px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-700 border border-pink-400/30">
                  Caseiro
                </span>
              </div>
              <p className="hidden sm:block text-xs text-slate-600 font-sans">
                Bolos • Tortas • Doces
              </p>
            </div>
          </button>

          {/* Navegação entre Visão de Cliente e Admin */}
          <div className="flex flex-shrink-0 items-center space-x-1 sm:space-x-3">
            <time
              dateTime={brasiliaTime.toISOString()}
              className="hidden lg:block px-3 py-2 rounded-xl bg-pink-50 border border-pink-200 text-sm font-bold text-pink-700 whitespace-nowrap shadow-sm"
            >
              {formattedBrasiliaTime}
            </time>
            {currentView === 'admin' && onToggleStore && (
              <button
                type="button"
                role="switch"
                aria-label="Loja aberta"
                aria-checked={storeStatus?.is_open ?? false}
                disabled={!storeStatus || storeUpdating}
                onClick={onToggleStore}
                title={storeError ? 'Status da loja indisponível. Consulte o aviso abaixo do cabeçalho.' : !storeStatus ? 'Carregando status da loja' : storeStatus.is_open ? 'Fechar loja para novas compras' : 'Abrir loja com os sabores e estoques preparados'}
                className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border px-2 py-1.5 text-[10px] font-bold whitespace-nowrap disabled:opacity-50 sm:px-3 sm:text-xs ${storeStatus?.is_open ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}
              >
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${storeStatus?.is_open ? 'bg-emerald-600' : 'bg-red-400'}`} />
                {storeUpdating ? 'Salvando…' : !storeStatus ? (storeError ? 'Loja: erro' : 'Loja…') : storeStatus.is_open ? 'ON • Aberta' : 'OFF • Fechada'}
              </button>
            )}
            {currentView === 'catalog' && <InstallAppPrompt />}
            {currentView === 'catalog' && <SoundToggle />}
            <div className="flex bg-violet-50/90 p-0.5 sm:p-1 rounded-xl border border-violet-200/80">
              <button
                type="button"
                id="btn-nav-catalog"
                onClick={() => onViewChange('catalog')}
                aria-current={currentView === 'catalog' ? 'page' : undefined}
                aria-label="Cardápio"
                className={`min-h-9 min-w-9 justify-center px-2 sm:min-h-0 sm:min-w-0 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all flex items-center sm:space-x-1.5 ${
                  currentView === 'catalog'
                    ? 'bg-pink-600 text-white shadow-md'
                    : 'text-slate-700 hover:text-slate-900 hover:bg-violet-100/60'
                }`}
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Cardápio</span>
              </button>

              <button
                type="button"
                id="btn-nav-admin"
                onClick={() => onViewChange('admin')}
                aria-current={currentView === 'admin' ? 'page' : undefined}
                aria-label="Painel administrativo"
                className={`min-h-9 min-w-9 justify-center px-2 sm:min-h-0 sm:min-w-0 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all flex items-center sm:space-x-1.5 ${
                  currentView === 'admin'
                    ? 'bg-pink-600 text-white shadow-md'
                    : 'text-slate-700 hover:text-slate-900 hover:bg-violet-100/60'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span className="sr-only sm:not-sr-only">Painel Admin</span>
              </button>
            </div>

            {/* Botão do carrinho (Apenas visível no catálogo) */}
            {currentView === 'catalog' && storeStatus?.is_open && (
              <button
                type="button"
                id="btn-nav-cart"
                onClick={onOpenCart}
                aria-label={cartCount > 0 ? `Abrir carrinho com ${cartCount} itens` : 'Abrir carrinho'}
                className="relative min-h-9 min-w-9 sm:min-h-0 sm:min-w-0 justify-center p-2 sm:p-2.5 rounded-xl bg-pink-500/15 border border-pink-400/30 text-pink-700 hover:bg-pink-500/25 transition-colors flex items-center space-x-2"
              >
                <ShoppingCart className="w-5 h-5" />
                <span className="hidden md:inline text-xs font-semibold">Carrinho</span>
                {cartCount > 0 && (
                  <span className="absolute -right-1 -top-1 sm:static inline-flex min-w-5 items-center justify-center px-1.5 sm:px-2 py-0.5 text-[11px] sm:text-xs font-bold leading-none text-slate-900 bg-pink-400 rounded-full">
                    {cartCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
