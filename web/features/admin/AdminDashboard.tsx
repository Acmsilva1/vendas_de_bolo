import { ADMIN_ITEM_CATEGORIES, ITEM_CATEGORY_LABELS, orderCategoriesByItems } from '../../../shared/categories';
import { APP_VERSION } from '../../version';
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChangePasswordModal } from '../../components/ChangePasswordModal';
import { CatalogImage } from '../catalog/CatalogImage';
import { adminStockPulseClass, isCriticalStock } from './criticalStock';
import { PromoTag } from '../catalog/PromoTag';
import { MAX_PROMO_TAG_LENGTH } from '../../../shared/promo-tag';
import { motion, AnimatePresence } from 'motion/react';
import { Cake, Order, AppStats, PixSettingsStatus } from '../../types';
import {
  Package,
  Plus,
  Minus,
  TrendingUp,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  Edit2,
  Sliders,
  DollarSign,
  History,
  Trash2,
  LogOut,
  KeyRound,
  ImagePlus,
  BarChart3,
  Search
} from 'lucide-react';

interface AdminDashboardProps {
  cakes: Cake[];
  onRefreshCakes: () => void | Promise<void>;
  onLogout: () => void;
  onPasswordChanged: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  cakes,
  onRefreshCakes,
  onLogout,
  onPasswordChanged,
  onNotify
}) => {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'estoque' | 'pedidos' | 'historico'>(() => {
    const savedTab = sessionStorage.getItem('delicias-admin-tab');
    return savedTab === 'dashboard' || savedTab === 'pedidos' || savedTab === 'historico' ? savedTab : 'estoque';
  });
  const [selectedStockCategory, setSelectedStockCategory] = useState<'todas' | Cake['category']>('todas');
  const [orders, setOrders] = useState<Order[]>([]);
  const [todayOrders, setTodayOrders] = useState<Order[]>([]);
  const [todaySearchTerm, setTodaySearchTerm] = useState('');
  const [historySearchTerm, setHistorySearchTerm] = useState('');
  const monthOptions = [
    ['1', 'Janeiro'], ['2', 'Fevereiro'], ['3', 'Março'], ['4', 'Abril'],
    ['5', 'Maio'], ['6', 'Junho'], ['7', 'Julho'], ['8', 'Agosto'],
    ['9', 'Setembro'], ['10', 'Outubro'], ['11', 'Novembro'], ['12', 'Dezembro']
  ] as const;
  const currentMonth = String(new Date().getMonth() + 1);
  const [historyPeriod, setHistoryPeriod] = useState<`month-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12}`>(`month-${currentMonth as '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12'}`);
  const [stats, setStats] = useState<AppStats | null>(null);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [pixStatus, setPixStatus] = useState<PixSettingsStatus>({ pixConfigured: false, pixKeyHash: null });
  const [pixKeyInput, setPixKeyInput] = useState('');
  const [savingPix, setSavingPix] = useState(false);
  const [updatingStockId, setUpdatingStockId] = useState<number | null>(null);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);

  const [updatingAvailabilityId, setUpdatingAvailabilityId] = useState<number | null>(null);

  // Modal para Adicionar / Editar Bolo
  const [isCakeModalOpen, setIsCakeModalOpen] = useState(false);
  const [editingCake, setEditingCake] = useState<Cake | null>(null);
  const [formName, setFormName] = useState('');
  const [formIngredients, setFormIngredients] = useState('');
  const [formCategory, setFormCategory] = useState<Cake['category']>('comum');
  const [formBaseCakeId, setFormBaseCakeId] = useState('');
  const [formCoverageId, setFormCoverageId] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formImageDataUrl, setFormImageDataUrl] = useState('');
  const [formPromoTag, setFormPromoTag] = useState('');
  const [showPromoTag, setShowPromoTag] = useState(false);
  const [formError, setFormError] = useState('');
  const [isSavingCake, setIsSavingCake] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{ message: string; action: () => Promise<void> } | null>(null);
  const [dashboardData, setDashboardData] = useState<{
    year: number;
    months: { month: number; total: number; orders: number }[];
    topCakes: { cake_name: string; quantity: number; total: number }[];
  } | null>(null);

  useEffect(() => {
    sessionStorage.setItem('delicias-admin-tab', activeTab);
  }, [activeTab]);

  // Buscar pedidos e stats do backend
  const fetchOrdersAndStats = async (period: 'today' | `month-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12}` | 'all' = 'today') => {
    setLoadingOrders(true);
    try {
      const [ordersRes, statsRes, dashboardRes, pixRes] = await Promise.all([
        fetch(`/api/orders?period=${period}`),
        fetch('/api/stats'),
        fetch(`/api/dashboard?year=${new Date().getFullYear()}`),
        fetch('/api/admin/pix')
      ]);

      if (ordersRes.ok) {
        const ordersData = await ordersRes.json();
        setOrders(ordersData.orders || []);
        if (period === 'today') {
          setTodayOrders(ordersData.orders || []);
        }
      }

      if (statsRes.ok) {
        const statsData = await statsRes.json();
        setStats(statsData.stats || null);
      }
      if (dashboardRes.ok) {
        const dashboardResult = await dashboardRes.json();
        setDashboardData(dashboardResult.dashboard || null);
      }
      if (pixRes.ok) {
        const pixData = await pixRes.json();
        setPixStatus({
          pixConfigured: Boolean(pixData?.pixConfigured),
          pixKeyHash: typeof pixData?.pixKeyHash === 'string' ? pixData.pixKeyHash : null
        });
      }
    } catch (e) {
      console.error('Erro ao buscar dados do admin:', e);
    } finally {
      setLoadingOrders(false);
    }
  };

  const handleSavePixKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pixKeyInput.trim();
    if (!cleaned) {
      onNotify('Digite uma chave PIX para salvar.', 'error');
      return;
    }
    setSavingPix(true);
    try {
      const res = await fetch('/api/admin/pix', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pixKey: cleaned })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(data.error || 'Não foi possível salvar a chave PIX.', 'error');
        return;
      }
      setPixStatus({
        pixConfigured: Boolean(data.pixConfigured),
        pixKeyHash: typeof data.pixKeyHash === 'string' ? data.pixKeyHash : null
      });
      setPixKeyInput('');
      onNotify(data.message || 'Chave PIX salva com criptografia.', 'success');
    } catch {
      onNotify('Erro de conexão ao salvar a chave PIX.', 'error');
    } finally {
      setSavingPix(false);
    }
  };

  const handleClearPixKey = async () => {
    setSavingPix(true);
    try {
      const res = await fetch('/api/admin/pix', { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(data.error || 'Não foi possível remover a chave PIX.', 'error');
        return;
      }
      setPixStatus({ pixConfigured: false, pixKeyHash: null });
      setPixKeyInput('');
      onNotify(data.message || 'Chave PIX removida.', 'success');
    } catch {
      onNotify('Erro de conexão ao remover a chave PIX.', 'error');
    } finally {
      setSavingPix(false);
    }
  };

  const fetchTodayOrders = async () => {
    const response = await fetch('/api/orders?period=today');
    if (!response.ok) throw new Error('Não foi possível atualizar os registros do dia.');
    const data = await response.json();
    setTodayOrders(data.orders || []);
  };

  const handleDeleteOrder = async (order: Order) => {
    setConfirmAction({
      message: `Excluir o registro do pedido de ${order.customer_name}, feito em ${new Date(order.created_at).toLocaleString('pt-BR')}? Essa ação não pode ser desfeita.`,
      action: async () => {
        try {
          const response = await fetch(`/api/orders/${order.id}`, { method: 'DELETE' });
          if (!response.ok) {
            const body = await response.json().catch(() => ({}));
            throw new Error(body.error || 'Não foi possível excluir o pedido.');
          }
          await fetchOrdersAndStats(activeTab === 'historico' ? historyPeriod : 'today');
          if (activeTab === 'historico') await fetchTodayOrders();
          onNotify('Registro da venda excluído.', 'success');
        } catch (error) {
          console.error('Erro ao excluir pedido:', error);
          onNotify(error instanceof Error ? error.message : 'Não foi possível excluir o pedido.', 'error');
        }
      }
    });
  };

  useEffect(() => {
    fetchOrdersAndStats();
  }, []);

  useEffect(() => {
    const refreshInterval = window.setInterval(() => {
      void fetchOrdersAndStats(activeTab === 'historico' ? historyPeriod : 'today');
    }, 60_000);

    return () => window.clearInterval(refreshInterval);
  }, [activeTab, historyPeriod]);

  // Alterar estoque rapidamente
  const handleQuickStockChange = async (cake: Cake, delta: number) => {
    const newStock = Math.max(0, cake.stock_quantity + delta);
    setUpdatingStockId(cake.id);

    try {
      const res = await fetch(`/api/cakes/${cake.id}/stock`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          new_stock: newStock,
          reason: 'ajuste_rapido_admin',
          notes: `Ajuste manual de ${delta > 0 ? '+' : ''}${delta} un`
        })
      });

      if (res.ok) {
        await onRefreshCakes();
        fetchOrdersAndStats();
        onNotify(
          delta > 0
            ? `Estoque de "${cake.name}" aumentado para ${newStock} unidades.`
            : `Estoque de "${cake.name}" reduzido para ${newStock} unidades.`
        );
      }
    } catch (e) {
      console.error('Erro ao atualizar estoque:', e);
      onNotify('Não foi possível atualizar o estoque.', 'error');
    } finally {
      setUpdatingStockId(null);
    }
  };

  const handleToggleAvailability = async (cake: Cake) => {
    if (updatingAvailabilityId !== null) return;
    setUpdatingAvailabilityId(cake.id);
    try {
      const response = await fetch(`/api/cakes/${cake.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: !cake.is_active })
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'Não foi possível alterar a disponibilidade.');
      }
      await onRefreshCakes();
      void fetchOrdersAndStats();
      onNotify(cake.is_active ? `"${cake.name}" está OFF e não aparece na loja.` : `"${cake.name}" está ON na loja.`, 'success');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Não foi possível alterar a disponibilidade.', 'error');
    } finally {
      setUpdatingAvailabilityId(null);
    }
  };

  const handleDeleteCake = async (cake: Cake) => {
    setConfirmAction({
      message: `Excluir "${cake.name}" definitivamente do catálogo? O sabor será removido; pedidos antigos preservam o nome e os valores. Você pode cadastrá-lo novamente depois.`,
      action: async () => {
        try {
          const response = await fetch(`/api/cakes/${cake.id}`, { method: 'DELETE' });
          if (!response.ok) {
            const body = await response.json().catch(() => ({}));
            throw new Error(body.error || 'Não foi possível excluir o item.');
          }
          await onRefreshCakes();
          void fetchOrdersAndStats();
          onNotify(`"${cake.name}" foi excluído definitivamente do catálogo.`);
        } catch (error) {
          console.error('Erro ao excluir item:', error);
          onNotify(error instanceof Error ? error.message : 'Não foi possível excluir o item.', 'error');
        }
      }
    });
  };

  const normalizedTodaySearchTerm = todaySearchTerm.trim().toLocaleLowerCase('pt-BR');
  const filteredTodayOrders = normalizedTodaySearchTerm
    ? orders.filter(order => [
        order.customer_name,
        order.customer_phone,
        order.delivery_block,
        order.delivery_apartment,
        order.payment_method,
        ...order.items.map(item => item.cake_name)
      ].some(value => value.toLocaleLowerCase('pt-BR').includes(normalizedTodaySearchTerm)))
    : orders;
  const normalizedHistorySearchTerm = historySearchTerm.trim().toLocaleLowerCase('pt-BR');
  const filteredHistoryOrders = normalizedHistorySearchTerm
    ? orders.filter(order => [
        order.customer_name,
        order.customer_phone,
        order.delivery_block,
        order.delivery_apartment,
        order.payment_method,
        ...order.items.map(item => item.cake_name)
      ].some(value => value.toLocaleLowerCase('pt-BR').includes(normalizedHistorySearchTerm)))
    : orders;

  const categoryCounts = new Map<string, number>();
  for (const cake of cakes) {
    categoryCounts.set(cake.category, (categoryCounts.get(cake.category) || 0) + 1);
  }
  const orderedAdminCategories = orderCategoriesByItems(ADMIN_ITEM_CATEGORIES, category => categoryCounts.get(category.id) || 0);

  // Salvar Bolo (Criar ou Editar)
  const handleSaveCake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    if (formCategory !== 'bolos_cobertura' && (!formPrice || !Number.isFinite(Number(formPrice)) || Number(formPrice) < 0)) return;

    if (formCategory === 'bolos_cobertura') {
      const base = cakes.find(cake => cake.id === Number(formBaseCakeId) && cake.category === 'comum');
      const coverage = cakes.find(cake => cake.id === Number(formCoverageId) && cake.category === 'coberturas');
      if (!base || !coverage) {
        setFormError('Selecione um bolo comum e uma cobertura cadastrada.');
        return;
      }
    }

    const payload = {
      name: formName.trim(),
      ingredients: formIngredients.split(',').map(item => item.trim()).filter(Boolean),
      category: formCategory,
      ...(formCategory === 'bolos_cobertura' ? { base_cake_id: Number(formBaseCakeId), coverage_id: Number(formCoverageId), promo_tag: formPromoTag.trim() } : { price: parseFloat(formPrice), stock_quantity: editingCake?.stock_quantity ?? 1 }),
      ...(formImageDataUrl ? { image_data_url: formImageDataUrl } : {})
    };

    setIsSavingCake(true);
    setFormError('');
    try {
      let response: Response;
      if (editingCake) {
        response = await fetch(`/api/cakes/${editingCake.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } else {
        response = await fetch('/api/cakes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Não foi possível salvar o item.');
      }

      await onRefreshCakes();
      setIsCakeModalOpen(false);
      setEditingCake(null);
      fetchOrdersAndStats();
      onNotify(editingCake ? 'Item atualizado com sucesso.' : 'Item cadastrado com sucesso.');
    } catch (err) {
      console.error('Erro ao salvar item:', err);
      setFormError(err instanceof Error ? err.message : 'Não foi possível salvar o item.');
      onNotify(err instanceof Error ? err.message : 'Não foi possível salvar o item.', 'error');
    } finally {
      setIsSavingCake(false);
    }
  };

  const handleImageChange = (file?: File) => {
    setFormError('');
    if (!file) {
      setFormImageDataUrl('');
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFormError('Escolha uma imagem PNG, JPG ou WebP.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setFormError('A imagem deve ter no máximo 3 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => setFormImageDataUrl(String(reader.result || ''));
    reader.onerror = () => setFormError('Não foi possível ler a imagem selecionada.');
    reader.readAsDataURL(file);
  };

  const openNewCakeModal = () => {
    setEditingCake(null);
    setFormPromoTag('');
    setShowPromoTag(false);
    setFormName('');
    setFormIngredients('');
    setFormCategory('comum');
    setFormBaseCakeId('');
    setFormCoverageId('');
    setFormPrice('');
    setFormImageDataUrl('');
    setFormError('');
    setIsCakeModalOpen(true);
  };

  const openEditCakeModal = (cake: Cake) => {
    setEditingCake(cake);
    const promoTag = cake.category === 'bolos_cobertura' ? (cake.promo_tag || '') : '';
    setFormPromoTag(promoTag);
    setShowPromoTag(Boolean(promoTag));
    setFormName(cake.name);
    setFormIngredients(cake.ingredients.join(', '));
    setFormCategory(cake.category);
    setFormBaseCakeId(cake.base_cake_id ? String(cake.base_cake_id) : '');
    setFormCoverageId(cake.coverage_id ? String(cake.coverage_id) : '');
    setFormPrice(cake.price.toString());
    setFormImageDataUrl('');
    setFormError('');
    setIsCakeModalOpen(true);
  };

  return (
    <div className="admin-dashboard py-4 px-3 sm:py-8 sm:px-6 lg:px-8 max-w-7xl mx-auto font-sans">
      {/* Cabeçalho do Painel */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-5 sm:mb-8">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl sm:text-3xl font-serif font-bold text-slate-900">
              Controle de Estoque &amp; Pedidos
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-pink-500/20 text-pink-700 border border-pink-400/30">
              Admin
            </span>
            <span className="whitespace-nowrap text-[10px] font-medium text-slate-400">v{APP_VERSION}</span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Gestão de estoque em tempo real para os itens da <span className="text-pink-700 font-medium">Delícias da Jú</span>.
          </p>
        </div>

        <div className="admin-header-actions flex flex-wrap items-center gap-2">
          <button
            type="button"
            id="btn-add-new-cake"
            onClick={openNewCakeModal}
            className="h-8 px-2.5 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-xs font-semibold transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo item</span>
          </button>

          <button type="button" onClick={() => setIsPasswordModalOpen(true)}
            className="h-8 px-2.5 rounded-lg bg-white hover:bg-violet-50 text-slate-700 border border-violet-200 flex items-center gap-1.5 text-xs font-medium">
            <KeyRound className="w-3.5 h-3.5" />
            <span>Trocar senha</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="h-8 px-2.5 rounded-lg bg-white hover:bg-violet-50 text-slate-700 transition-colors border border-violet-200 flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair</span>
          </button>
        </div>
      </div>

      {isPasswordModalOpen && <ChangePasswordModal onClose={() => setIsPasswordModalOpen(false)} onChanged={() => { setIsPasswordModalOpen(false); onPasswordChanged(); }} />}

      {/* Cards de métricas de estoque */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-4 mb-3 sm:mb-6">
        {/* Total de Unidades em Estoque */}
        <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white border border-violet-100 shadow-sm">
          <div className="flex items-center justify-between gap-1 mb-1 sm:mb-2">
            <span className="text-[10px] leading-tight sm:text-xs text-slate-600 font-medium"><span className="sm:hidden">Estoque</span><span className="hidden sm:inline">Estoque Total</span></span>
            <div className="group relative hidden sm:block p-1.5 rounded-lg bg-pink-500/15 text-pink-600">
              <Package className="w-4 h-4" aria-label="Estoque total" />
              <span role="tooltip" className="pointer-events-none absolute right-0 top-full z-10 mt-2 w-44 rounded-lg bg-slate-900 px-2.5 py-2 text-center text-[10px] font-medium text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                Quantidade total em estoque
              </span>
            </div>
          </div>
          <div className="text-base leading-tight sm:text-2xl tabular-nums whitespace-nowrap font-serif font-bold text-slate-900">
            {stats ? stats.totalUnitsInStock : cakes.reduce((s, c) => s + c.stock_quantity, 0)} <span className="text-[9px] sm:text-xs font-sans font-normal text-slate-600">un</span>
          </div>
          <p className="text-[9px] leading-tight sm:text-[11px] text-slate-600 mt-1">
            <span className="hidden sm:inline">Distribuição em </span>{cakes.length} sabores
          </p>
        </div>

        {/* Itens com Baixo Estoque */}
        <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white border border-violet-100 shadow-sm">
          <div className="flex items-center justify-between gap-1 mb-1 sm:mb-2">
            <span className="text-[10px] leading-tight sm:text-xs text-slate-600 font-medium"><span className="sm:hidden">Crítico</span><span className="hidden sm:inline">Estoque Crítico (≤2)</span></span>
            <div className="group relative hidden sm:block p-1.5 rounded-lg bg-pink-600/15 text-pink-600">
              <AlertTriangle className="w-4 h-4" aria-label="Estoque crítico" />
              <span role="tooltip" className="pointer-events-none absolute right-0 top-full z-10 mt-2 w-48 rounded-lg bg-slate-900 px-2.5 py-2 text-center text-[10px] font-medium text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                Sabores com estoque crítico
              </span>
            </div>
          </div>
          <div className="text-base leading-tight sm:text-2xl tabular-nums whitespace-nowrap font-serif font-bold text-pink-700">
            {cakes.filter(c => c.stock_quantity <= 2).length} <span className="text-[9px] sm:text-xs font-sans font-normal text-slate-600 hidden sm:inline">sabores</span>
          </div>
          <p className="text-[9px] leading-tight sm:text-[11px] text-slate-600 mt-1">
            <span className="sm:hidden">Sabores ≤2 un.</span><span className="hidden sm:inline">Requer nova fornada urgente</span>
          </p>
        </div>

        {/* Faturamento Estimado */}
        <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white border border-violet-100 shadow-sm">
          <div className="flex items-center justify-between gap-1 mb-1 sm:mb-2">
            <span className="text-[10px] leading-tight sm:text-xs text-slate-600 font-medium"><span className="sm:hidden">Vendas hoje</span><span className="hidden sm:inline">Faturamento diário</span></span>
            <div className="group relative hidden sm:block p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400">
              <DollarSign className="w-4 h-4" aria-label="Faturamento diário" />
              <span role="tooltip" className="pointer-events-none absolute right-0 top-full z-10 mt-2 w-44 rounded-lg bg-slate-900 px-2.5 py-2 text-center text-[10px] font-medium text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                Faturamento das vendas de hoje
              </span>
            </div>
          </div>
          <div className="text-base leading-tight sm:text-2xl tabular-nums whitespace-nowrap font-serif font-bold text-emerald-400">
            R$ {todayOrders.reduce((total, order) => total + order.total_amount, 0).toFixed(2).replace('.', ',')}
          </div>
          <p className="text-[9px] leading-tight sm:text-[11px] text-slate-600 mt-1">
            <span className="hidden sm:inline">Total de </span>{todayOrders.length} pedidos<span className="hidden sm:inline"> hoje</span>
          </p>
        </div>
      </div>

      {/* Abas do Painel */}
      <div className="mobile-admin-tabs flex items-center space-x-2 overflow-x-auto border-b border-violet-100 pb-3 mb-4 sm:mb-6" role="tablist" aria-label="Seções do painel administrativo">
        <button
          type="button"
          onClick={() => {
            setActiveTab('dashboard');
            void fetchOrdersAndStats();
          }}
          role="tab"
          aria-selected={activeTab === 'dashboard'}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center space-x-2 ${
            activeTab === 'dashboard'
              ? 'bg-pink-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-violet-50'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Dashboard</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('estoque')}
          role="tab"
          aria-selected={activeTab === 'estoque'}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center space-x-2 ${
            activeTab === 'estoque'
              ? 'bg-pink-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-violet-50'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Controle de Estoque ({cakes.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pedidos')}
          role="tab"
          aria-selected={activeTab === 'pedidos'}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center space-x-2 ${
            activeTab === 'pedidos'
              ? 'bg-pink-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-violet-50'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Registros do dia ({todayOrders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('historico');
            fetchOrdersAndStats(historyPeriod);
          }}
          role="tab"
          aria-selected={activeTab === 'historico'}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center space-x-2 ${
            activeTab === 'historico'
              ? 'bg-pink-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-violet-50'
          }`}
        >
          <History className="w-4 h-4" />
          <span>Histórico ({stats?.totalOrdersCount ?? 0})</span>
        </button>
      </div>

      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div>
            <h2 className="text-lg font-serif font-bold text-slate-900">Vendas de {dashboardData?.year || new Date().getFullYear()}</h2>
            <p className="text-xs text-slate-600">Acompanhe o faturamento mensal e os sabores mais vendidos.</p>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-violet-100 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-emerald-600" />
                  Chave PIX (Criptografada)
                </h3>
                <p className="text-xs text-slate-500">
                  Armazenada com criptografia AES-256-GCM no banco. A chave original nunca é exibida no navegador.
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                  pixStatus.pixConfigured
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {pixStatus.pixConfigured ? 'Configurada' : 'Não configurada'}
              </span>
            </div>

            {pixStatus.pixConfigured && pixStatus.pixKeyHash && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Hash protegido (SHA-256):{' '}
                  <code className="font-mono font-semibold text-slate-800">
                    {pixStatus.pixKeyHash.slice(0, 12)}...{pixStatus.pixKeyHash.slice(-8)}
                  </code>
                </span>
                <button
                  type="button"
                  onClick={handleClearPixKey}
                  disabled={savingPix}
                  className="text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:opacity-50"
                >
                  Remover chave
                </button>
              </div>
            )}

            <form onSubmit={handleSavePixKey} className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                autoComplete="off"
                value={pixKeyInput}
                onChange={e => setPixKeyInput(e.target.value)}
                placeholder={pixStatus.pixConfigured ? 'Digite uma nova chave PIX para substituir' : 'Digite a chave PIX (aleatória, e-mail, telefone ou CPF)'}
                className="flex-1 rounded-xl border border-violet-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400"
              />
              <button
                type="submit"
                disabled={savingPix || !pixKeyInput.trim()}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors"
              >
                {savingPix ? 'Salvando...' : pixStatus.pixConfigured ? 'Atualizar chave PIX' : 'Salvar chave PIX'}
              </button>
            </form>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-violet-100 shadow-sm">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">Vendas por mês</h3>
                <p className="text-xs text-slate-500">Total faturado em cada mês</p>
              </div>
              <TrendingUp className="w-5 h-5 text-pink-600" />
            </div>
            <div className="grid grid-cols-6 md:grid-cols-12 gap-2 items-end h-56">
              {(dashboardData?.months || []).map(month => {
                const maxTotal = Math.max(...(dashboardData?.months || []).map(item => item.total), 1);
                const height = month.total > 0 ? Math.max((month.total / maxTotal) * 100, 5) : 2;
                return (
                  <div key={month.month} className="h-full flex flex-col items-center justify-end gap-2">
                    <span className="text-[10px] font-semibold text-slate-600">
                      {month.total > 0 ? `R$ ${month.total.toFixed(0)}` : '-'}
                    </span>
                    <div className="w-full h-36 flex items-end">
                      <div
                        className="w-full rounded-t-lg bg-gradient-to-t from-pink-600 to-violet-400 transition-all"
                        style={{ height: `${height}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-semibold text-slate-500">
                      {monthOptions[month.month - 1][1].slice(0, 3)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-violet-100 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-violet-100">
              <h3 className="text-base font-bold text-slate-900">Bolos mais vendidos no ano</h3>
              <p className="text-xs text-slate-500">Ranking por quantidade vendida</p>
            </div>
            {dashboardData?.topCakes.length ? (
              <div className="divide-y divide-violet-100">
                {dashboardData.topCakes.map((cake, index) => (
                  <div key={cake.cake_name} className="flex items-center justify-between px-5 py-3">
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-full bg-pink-100 text-pink-700 flex items-center justify-center text-xs font-bold">{index + 1}</span>
                      <span className="text-sm font-semibold text-slate-800">{cake.cake_name}</span>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-violet-700">{cake.quantity} unidades</p>
                      <p className="text-[11px] text-slate-500">R$ {cake.total.toFixed(2).replace('.', ',')}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="p-8 text-center text-sm text-slate-500">Ainda não há vendas registradas neste ano.</p>
            )}
          </div>
        </div>
      )}

      {/* ABA 1: CONTROLE DE ESTOQUE */}
      {activeTab === 'estoque' && (
        <div className="bg-white rounded-2xl border border-violet-100 overflow-hidden shadow-sm">
          <nav aria-label="Filtrar itens por categoria" className="sticky top-0 z-10 border-b border-violet-100 bg-white/95 px-3 py-2 backdrop-blur-sm sm:px-4">
            <div className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                aria-pressed={selectedStockCategory === 'todas'}
                onClick={() => { setSelectedStockCategory('todas'); void onRefreshCakes(); }}
                className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors ${selectedStockCategory === 'todas' ? 'border-pink-600 bg-pink-600 text-white shadow-sm' : 'border-violet-200 bg-white text-slate-700 hover:border-pink-300 hover:bg-pink-50'}`}
              >
                Todas <span className={selectedStockCategory === 'todas' ? 'text-pink-100' : 'text-slate-500'}>{cakes.length}</span>
              </button>
              {orderedAdminCategories.map(category => {
                const count = cakes.filter(cake => cake.category === category.id).length;
                return (
                  <button
                    key={category.id}
                    type="button"
                    aria-pressed={selectedStockCategory === category.id}
                    onClick={() => { setSelectedStockCategory(category.id); void onRefreshCakes(); }}
                    className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors ${selectedStockCategory === category.id ? 'border-pink-600 bg-pink-600 text-white shadow-sm' : 'border-violet-200 bg-white text-slate-700 hover:border-pink-300 hover:bg-pink-50'}`}
                  >
                    {category.label} <span className={selectedStockCategory === category.id ? 'text-pink-100' : 'text-slate-500'}>{count}</span>
                  </button>
                );
              })}
            </div>
          </nav>
          <div className="mobile-stock-table overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm text-slate-700">
              <thead className="bg-rose-50/70 border-b border-violet-100 text-[11px] uppercase tracking-wider text-slate-600 font-semibold">
                <tr>
                  <th className="py-3.5 px-4">Item</th>
                  <th className="py-3.5 px-4">Categoria</th>
                  <th className="py-3.5 px-4">Preço</th>
                  <th className={selectedStockCategory === 'bolos_cobertura' ? 'py-3.5 px-4' : 'py-3.5 px-4 text-center'}>
                    {selectedStockCategory === 'bolos_cobertura' ? 'Composição' : 'Estoque disponível'}
                  </th>
                  <th className="py-3.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800">
                {orderedAdminCategories.map(({ id: category }) => selectedStockCategory !== 'todas' && selectedStockCategory !== category ? null : (
                  <React.Fragment key={category}>
                    <tr className="bg-violet-50/70">
                      <th colSpan={5} className="px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wider text-violet-800">
                        {(() => {
                          const categoryCakes = cakes.filter(cake => cake.category === category);
                          const categoryStock = categoryCakes.reduce((total, cake) => total + cake.stock_quantity, 0);
                          const categoryLabel = ITEM_CATEGORY_LABELS[category];
                          return (
                            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span className="font-extrabold text-violet-900">{categoryLabel}</span>
                              <span className="font-extrabold text-pink-700">
                                <span className="hidden sm:inline text-[10px] uppercase tracking-wider text-pink-500">sabores:</span>{' '}
                                {categoryCakes.length}
                                <span className="sm:hidden"> {categoryCakes.length === 1 ? 'sabor' : 'sabores'}</span>
                              </span>
                              {category !== 'bolos_cobertura' && (
                              <span className="font-extrabold text-emerald-700">
                                <span className="hidden sm:inline text-[10px] uppercase tracking-wider text-emerald-500">total de itens:</span>{' '}
                                {categoryStock}
                                <span className="sm:hidden"> un.</span>
                              </span>
                              )}
                            </span>
                          );
                        })()}
                      </th>
                    </tr>
                    {cakes.filter(cake => cake.category === category).map(cake => {
                  const isUpdating = updatingStockId === cake.id;
                  const isOut = cake.stock_quantity <= 0;
                  const isLow = isCriticalStock(cake.stock_quantity);
                  const criticalPulseClass = adminStockPulseClass(cake, cakes);
                  const isCombination = cake.category === 'bolos_cobertura';
                  const comboBase = isCombination ? cakes.find(item => item.id === cake.base_cake_id) : undefined;
                  const comboCoverage = isCombination ? cakes.find(item => item.id === cake.coverage_id) : undefined;
                  const displayedPrice = comboBase && comboCoverage ? Math.round((comboBase.price + comboCoverage.price) * 100) / 100 : cake.price;
                  const displayedActive = comboBase && comboCoverage ? comboBase.is_active && comboCoverage.is_active : cake.is_active;

                  return (
                    <tr key={cake.id} className={`hover:bg-violet-50/40 transition-colors${criticalPulseClass ? ' ' + criticalPulseClass : ''}`}>
                      {/* Nome e Miniatura */}
                      <td className="py-3 px-4" data-label="Bolo">
                        <div className="stock-item-identity flex items-center gap-3">
                          {isCombination && cake.promo_tag?.trim() ? (
                            <div className="relative w-20 h-20 flex-shrink-0 overflow-hidden rounded-xl border border-violet-200">
                              <CatalogImage
                                src={cake.image_url}
                                category={cake.category}
                                alt={cake.name}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                decoding="async"
                              />
                              <PromoTag text={cake.promo_tag} />
                            </div>
                          ) : (
                          <CatalogImage
                            src={cake.image_url}
                            category={cake.category}
                            alt={cake.name}
                            className="w-12 h-12 rounded-xl object-cover border border-violet-200 flex-shrink-0"
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                          />
                          )}
                          <div>
                            <div className="stock-item-name font-semibold text-slate-900">{cake.name}</div>
                            {cake.category === 'bolos_cobertura' ? (
                              <span className={`mt-1 inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2 text-[10px] font-semibold ${displayedActive ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
                                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${displayedActive ? 'bg-emerald-600' : 'bg-red-400'}`} />
                                {displayedActive ? 'Ativo' : 'Indisponível (bolo/cobertura off)'}
                              </span>
                            ) : (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={cake.is_active}
                              aria-label={`Disponibilidade de ${cake.name}`}
                              title="ON: aparece na loja e esgota no zero. OFF: fica oculto, sem apagar o cadastro."
                              disabled={updatingAvailabilityId !== null}
                              onClick={() => void handleToggleAvailability(cake)}
                              className={`mt-1 inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2 text-[10px] font-semibold disabled:opacity-50 ${cake.is_active ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}
                            >
                              <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${cake.is_active ? 'bg-emerald-600' : 'bg-red-400'}`} />
                              {updatingAvailabilityId === cake.id ? 'Salvando…' : cake.is_active ? 'ON • Na loja' : 'OFF • Oculto'}
                            </button>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Categoria */}
                      <td className="py-3 px-4" data-label="Categoria">
                        <span className="capitalize px-2 py-0.5 rounded-full text-[11px] bg-violet-50 border border-violet-200 text-slate-700">
                          {ITEM_CATEGORY_LABELS[cake.category]}
                        </span>
                      </td>

                      {/* Preço */}
                      <td className="py-3 px-4 font-serif font-bold text-pink-700" data-label="Preço">
                        R$ {displayedPrice.toFixed(2).replace('.', ',')}
                      </td>

                      {/* Controle de Estoque com Botões Rápidos */}
                      <td className={isCombination ? 'py-3 px-4 combination-composition' : 'py-3 px-4'} data-label={isCombination ? undefined : 'Estoque'}>
                        {isCombination ? (
                          <p className="text-xs text-slate-500 break-words">
                            {comboBase && comboCoverage ? comboBase.name + ' + ' + comboCoverage.name : 'Combinação automática'}
                          </p>
                        ) : (
                        <div className="flex items-center justify-center space-x-2">
                          <button
                            type="button"
                            disabled={isUpdating || cake.stock_quantity <= 0}
                            onClick={() => handleQuickStockChange(cake, -1)}
                            aria-label={`Diminuir estoque de ${cake.name}`}
                            className="p-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-slate-700 disabled:opacity-30 transition-colors border border-violet-200"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>

                          <span className={`w-12 text-center text-sm font-bold ${
                            isOut ? 'text-red-400' : isLow ? 'text-pink-600' : 'text-emerald-400'
                          }`}>
                            {cake.stock_quantity}
                          </span>

                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleQuickStockChange(cake, 1)}
                            aria-label={`Aumentar estoque de ${cake.name}`}
                            className="p-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-slate-700 disabled:opacity-30 transition-colors border border-violet-200"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        )}
                      </td>

                      {/* Ações */}
                      <td className="py-3 px-4 text-right" data-label="Ações">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditCakeModal(cake)}
                            aria-label={`Editar ${cake.name}`}
                            className="p-2 rounded-lg bg-violet-50 hover:bg-violet-100 text-slate-700 transition-colors border border-violet-200"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCake(cake)}
                            className="p-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 transition-colors border border-red-200"
                            aria-label={`Excluir ${cake.name} do catálogo`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                    })}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'historico' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-lg font-serif font-bold text-slate-900">Histórico</h2>
              <p className="text-xs text-slate-600">
                Total geral: <span className="font-bold text-pink-700">{stats?.totalOrdersCount ?? 0} pedidos</span>.
                Consulte reservas já registradas sem alterar os registros de hoje.
              </p>
            </div>
            <select
              value={historyPeriod}
              onChange={event => {
                const period = event.target.value as `month-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12}`;
                setHistoryPeriod(period);
                fetchOrdersAndStats(period);
              }}
              className="w-full sm:w-auto text-xs font-semibold px-3 py-2 rounded-xl border border-violet-200 bg-white text-slate-700"
            >
              {monthOptions.map(([value, label]) => (
                <option key={value} value={`month-${value}`}>{label}</option>
              ))}
            </select>
          </div>
          <div className="p-5 rounded-2xl bg-white border border-violet-100 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">Saldo total do mês</p>
                <p className="mt-1 text-2xl font-serif font-bold text-emerald-600">
                  R$ {orders.reduce((total, order) => total + order.total_amount, 0).toFixed(2).replace('.', ',')}
                </p>
              </div>
              <DollarSign className="w-8 h-8 text-emerald-500" aria-label="Saldo total das vendas do mês" />
            </div>
          </div>
          {orders.length === 0 ? (
            <div className="p-12 text-center bg-white rounded-2xl border border-violet-100 text-slate-600">
              <History className="w-10 h-10 mx-auto mb-3 text-violet-300" />
              <p className="text-sm font-semibold">Nenhum pedido encontrado nesse período.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row gap-2 rounded-2xl bg-white border border-violet-100 p-3 shadow-sm">
                <div className="flex items-center gap-2 flex-1 rounded-xl bg-violet-50 border border-violet-200 px-3">
                  <Search className="w-4 h-4 text-violet-500 flex-shrink-0" />
                  <input
                    type="search"
                    value={historySearchTerm}
                    onChange={event => setHistorySearchTerm(event.target.value)}
                    placeholder="Buscar por nome, bloco, apt, telefone ou sabor..."
                    aria-label="Buscar no histórico"
                    className="w-full bg-transparent py-2 text-xs text-slate-900 outline-none"
                  />
                </div>
              </div>

              {filteredHistoryOrders.length === 0 ? (
                <div className="p-10 text-center bg-white rounded-2xl border border-violet-100 text-slate-600">
                  <Search className="w-8 h-8 mx-auto mb-2 text-violet-300" />
                  <p className="text-sm font-semibold">Nenhum pedido corresponde à busca.</p>
                </div>
              ) : (
                <div className="mobile-order-list overflow-x-auto rounded-2xl bg-white border border-violet-100 shadow-sm">
                  <div className="min-w-[900px]">
                    <div className="mobile-order-header grid grid-cols-[1.15fr_1.35fr_1.1fr_1fr_1.3fr_1fr_auto] gap-3 border-b border-violet-100 bg-rose-50/70 px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      <span>Data / hora</span>
                      <span>Cliente</span>
                      <span>Entrega</span>
                      <span>Pagamento</span>
                      <span>Itens</span>
                      <span>Total</span>
                      <span>Ação</span>
                    </div>
                    {filteredHistoryOrders.map(order => (
                      <div key={order.id} className="mobile-order-row grid grid-cols-[1.15fr_1.35fr_1.1fr_1fr_1.3fr_1fr_auto] gap-3 items-center border-b border-violet-100 px-4 py-3 text-xs last:border-b-0 hover:bg-violet-50/40">
                        <div>
                          <p className="font-semibold text-slate-800">{new Date(order.created_at).toLocaleString('pt-BR')}</p>
                        </div>
                        <div>
                          <p className="font-bold text-slate-900">{order.customer_name}</p>
                          <p className="mt-1 text-[11px] text-slate-500">{order.customer_phone}</p>
                        </div>
                        <div className="font-semibold text-violet-700">
                          <p>Bloco {order.delivery_block}</p>
                          <p className="mt-1 text-[11px] text-slate-500">APT {order.delivery_apartment}</p>
                        </div>
                        <span className="font-semibold text-emerald-700">{order.payment_method === 'pix' ? 'PIX' : 'Débito/crédito por aproximação'}</span>
                        <div className="text-[11px] text-slate-700">
                          {order.items.map(item => `${item.quantity}x ${item.cake_name}`).join(', ')}
                        </div>
                        <span className="font-bold text-emerald-600">R$ {order.total_amount.toFixed(2).replace('.', ',')}</span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteOrder(order)}
                          className="p-2 rounded-lg text-red-600 hover:bg-red-50 border border-red-200"
                          aria-label={`Excluir pedido de ${order.customer_name}, ${new Date(order.created_at).toLocaleString('pt-BR')}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ABA 2: GESTÃO DE PEDIDOS */}
      {activeTab === 'pedidos' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="p-12 text-center bg-white rounded-2xl border border-violet-100 text-slate-600">
              <Clock className="w-10 h-10 mx-auto mb-3 text-violet-300" />
              <p className="text-sm font-semibold">Nenhum pedido registrado ainda.</p>
              <p className="text-xs text-slate-500 mt-1">
                Quando os clientes finalizarem pelo catálogo, as reservas aparecerão aqui para atendimento.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row gap-2 rounded-2xl bg-white border border-violet-100 p-3 shadow-sm">
                <div className="flex items-center gap-2 flex-1 rounded-xl bg-violet-50 border border-violet-200 px-3">
                  <Search className="w-4 h-4 text-violet-500 flex-shrink-0" />
                  <input
                    type="search"
                    value={todaySearchTerm}
                    onChange={event => setTodaySearchTerm(event.target.value)}
                    placeholder="Buscar por nome, bloco, apt, telefone ou sabor..."
                    aria-label="Buscar registros do dia"
                    className="w-full bg-transparent py-2 text-xs text-slate-900 outline-none"
                  />
                </div>
              </div>

              {filteredTodayOrders.length === 0 ? (
                <div className="p-10 text-center bg-white rounded-2xl border border-violet-100 text-slate-600">
                  <Search className="w-8 h-8 mx-auto mb-2 text-violet-300" />
                  <p className="text-sm font-semibold">Nenhum registro corresponde à busca.</p>
                </div>
              ) : (
                <div className="mobile-order-list overflow-x-auto rounded-2xl bg-white border border-violet-100 shadow-sm">
                  <div className="min-w-[760px]">
                    <div className="mobile-order-header grid grid-cols-[1.1fr_1.4fr_1.1fr_1fr_1fr_auto] gap-3 border-b border-violet-100 bg-rose-50/70 px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      <span>Hora</span>
                      <span>Cliente</span>
                      <span>Entrega</span>
                      <span>Pagamento</span>
                      <span>Total</span>
                      <span>Ação</span>
                    </div>
                    {filteredTodayOrders.map(order => (
                      <div key={order.id} className="mobile-order-row grid grid-cols-[1.1fr_1.4fr_1.1fr_1fr_1fr_auto] gap-3 items-center border-b border-violet-100 px-4 py-3 text-xs last:border-b-0 hover:bg-violet-50/40">
                        <div>
                          <p className="font-semibold text-slate-800">{new Date(order.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
                        </div>
                        <div>
                          <p className="font-bold text-slate-900">{order.customer_name}</p>
                          <p className="mt-1 text-[11px] text-slate-500">{order.customer_phone}</p>
                        </div>
                        <div className="font-semibold text-violet-700">
                          <p>Bloco {order.delivery_block}</p>
                          <p className="mt-1 text-[11px] text-slate-500">APT {order.delivery_apartment}</p>
                        </div>
                        <span className="font-semibold text-emerald-700">{order.payment_method === 'pix' ? 'PIX' : 'Débito/crédito por aproximação'}</span>
                        <div>
                          <p className="font-bold text-emerald-600">R$ {order.total_amount.toFixed(2).replace('.', ',')}</p>
                          <p className="mt-1 text-[11px] text-slate-500">{order.items.map(item => `${item.quantity}x ${item.cake_name}`).join(', ')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteOrder(order)}
                          className="p-2 rounded-lg text-red-600 hover:bg-red-50 border border-red-200"
                          aria-label={`Excluir pedido de ${order.customer_name}, ${new Date(order.created_at).toLocaleString('pt-BR')}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <AnimatePresence>
        {confirmAction && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/35 sm:backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm rounded-2xl bg-white border border-violet-100 p-4 sm:p-6 shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-title"
            >
              <h2 id="confirm-title" className="text-lg font-serif font-bold text-slate-900">Confirmar exclusão</h2>
              <p className="mt-2 text-sm text-slate-600">{confirmAction.message}</p>
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="px-4 py-2 rounded-xl border border-violet-200 text-sm font-semibold text-slate-700 hover:bg-violet-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const action = confirmAction.action;
                    setConfirmAction(null);
                    await action();
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 text-sm font-semibold text-white hover:bg-red-500"
                >
                  Excluir
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal para Adicionar ou Editar Bolo */}
      {createPortal(
        <AnimatePresence>
        {isCakeModalOpen && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-0 sm:p-4 bg-violet-950/35 sm:backdrop-blur-sm overflow-y-auto pointer-events-auto touch-manipulation">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="cake-editor-title"
              className="cake-editor flex h-[100dvh] w-full flex-col overflow-hidden bg-white text-slate-900 sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:max-w-lg sm:border sm:border-violet-100 sm:rounded-2xl sm:shadow-2xl"
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-violet-100 px-4 py-3">
                <h3 id="cake-editor-title" className="text-lg font-serif font-bold text-pink-800">
                  {editingCake ? 'Editar item' : 'Cadastrar novo item'}
                </h3>
                <button
                  type="button"
                  aria-label="Fechar formulário de item"
                  onClick={() => setIsCakeModalOpen(false)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-violet-50 hover:text-slate-900"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveCake} className="cake-editor-form min-h-0 overflow-y-auto space-y-3 p-4">
                <div>
                  <label htmlFor="cake-item-category" className="block text-xs font-semibold text-slate-700 mb-1">Tipo de item *</label>
                  <select
                    id="cake-item-category"
                    value={formCategory}
                    onChange={e => setFormCategory(e.target.value as Cake['category'])}
                    className="min-h-11 w-full px-3 py-2 rounded-xl bg-violet-50 border border-violet-200 text-slate-900 text-sm focus:outline-none focus:border-pink-400"
                  >
                    {ADMIN_ITEM_CATEGORIES.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {formCategory === 'coberturas'
                      ? 'Cadastre o nome, os ingredientes e o valor unitário. A cobertura ficará apenas no painel admin por enquanto.'
                      : formCategory === 'bolos_cobertura'
                        ? 'Monte uma combinação entre um bolo e uma cobertura já cadastrados. O preço é sempre a soma do bolo com a cobertura.'
                      : formCategory === 'sobremesas'
                        ? 'Sobremesas usam nome, ingredientes e valor unitário; a foto é opcional.'
                        : 'Este item terá nome, ingredientes, valor unitário e foto opcional.'}
                  </p>
                </div>

                {formCategory === 'bolos_cobertura' && (
                  <div className="grid gap-3 rounded-xl border border-pink-100 bg-rose-50/50 p-3">
                    <div>
                      <label htmlFor="cake-combo-base" className="mb-1 block text-xs font-semibold text-slate-700">Bolo base *</label>
                      <select id="cake-combo-base" required value={formBaseCakeId} onChange={event => setFormBaseCakeId(event.target.value)} className="min-h-11 w-full rounded-xl border border-violet-200 bg-white px-3 text-sm text-slate-900">
                        <option value="">Selecione um bolo</option>
                        {cakes.filter(cake => cake.category === 'comum').map(cake => <option key={cake.id} value={cake.id}>{cake.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="cake-combo-coverage" className="mb-1 block text-xs font-semibold text-slate-700">Cobertura *</label>
                      <select id="cake-combo-coverage" required value={formCoverageId} onChange={event => setFormCoverageId(event.target.value)} className="min-h-11 w-full rounded-xl border border-violet-200 bg-white px-3 text-sm text-slate-900">
                        <option value="">Selecione uma cobertura</option>
                        {cakes.filter(cake => cake.category === 'coberturas').map(cake => <option key={cake.id} value={cake.id}>{cake.name} · R$ {cake.price.toFixed(2).replace('.', ',')}</option>)}
                      </select>
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="cake-item-name" className="block text-xs text-slate-700 mb-1">{formCategory === 'coberturas' ? 'Nome da cobertura *' : formCategory === 'bolos_cobertura' ? 'Nome da combinação *' : 'Nome do item *'}</label>
                  <input
                    id="cake-item-name"
                    type="text"
                    required
                    value={formName}
                    onChange={e => setFormName(e.target.value)}
                    placeholder={formCategory === 'coberturas' ? 'Ex: Brigadeiro, ninho ou limão' : formCategory === 'bolos_cobertura' ? 'Ex: Bolo de chocolate com cobertura de brigadeiro' : 'Ex: Bolo de cenoura, empadão ou pudim'}
                    className="min-h-11 w-full px-3 py-2 rounded-xl bg-violet-50 border border-violet-200 text-slate-900 text-sm focus:outline-none focus:border-pink-400"
                  />
                </div>

                {formCategory !== 'bolos_cobertura' && <div>
                  <label htmlFor="cake-item-ingredients" className="block text-xs text-slate-700 mb-1">Ingredientes</label>
                  <input
                    id="cake-item-ingredients"
                    type="text"
                    value={formIngredients}
                    onChange={e => setFormIngredients(e.target.value)}
                    placeholder={formCategory === 'coberturas' ? 'Ex: leite condensado, chocolate e manteiga' : 'Ex: farinha, ovos, açúcar, leite'}
                    className="min-h-11 w-full px-3 py-2 rounded-xl bg-violet-50 border border-violet-200 text-slate-900 text-sm focus:outline-none focus:border-pink-400"
                  />
                  <p className="mt-1 text-[10px] text-slate-500">Separe os ingredientes por vírgula.</p>
                </div>}

                {formCategory === 'bolos_cobertura' && formBaseCakeId && formCoverageId && (() => {
                  const base = cakes.find(cake => cake.id === Number(formBaseCakeId) && cake.category === 'comum');
                  const coverage = cakes.find(cake => cake.id === Number(formCoverageId) && cake.category === 'coberturas');
                  if (!base || !coverage) return null;
                  const price = base.price + coverage.price;
                  const active = base.is_active && coverage.is_active;
                  const money = (value: number) => value.toFixed(2).replace('.', ',');
                  return (
                    <div className="rounded-xl border border-pink-100 bg-rose-50/60 p-3 text-xs text-slate-700">
                      <p className="font-semibold text-slate-900">Receita automática</p>
                      <p className="mt-1">O preço é a soma automática do bolo com a cobertura e acompanha qualquer alteração nesses itens.</p>
                      <p className="mt-2">Preço: R$ {money(price)} = bolo R$ {money(base.price)} + cobertura R$ {money(coverage.price)}</p>
                      <p>Status: {active ? 'Ativo' : 'Indisponível (bolo/cobertura off)'}</p>
                    </div>
                  );
                })()}

                {formCategory !== 'bolos_cobertura' && <div>
                  <label htmlFor="cake-item-price" className="block text-xs text-slate-700 mb-1">Valor unitário (R$) *</label>
                  <input
                    id="cake-item-price"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formPrice}
                    onChange={e => setFormPrice(e.target.value)}
                    placeholder="Ex: 30,00"
                    className="min-h-11 w-full px-3 py-2 rounded-xl bg-violet-50 border border-violet-200 text-slate-900 text-sm focus:outline-none focus:border-pink-400"
                  />
                </div>}

                {formCategory === 'bolos_cobertura' && (
                  <div>
                    {showPromoTag ? (
                      <>
                        <label htmlFor="cake-promo-tag" className="mb-1 block text-xs text-slate-700">Tag promocional (opcional)</label>
                        <div className="flex items-center gap-2">
                          <input
                            id="cake-promo-tag"
                            type="text"
                            maxLength={MAX_PROMO_TAG_LENGTH}
                            value={formPromoTag}
                            onChange={event => setFormPromoTag(event.target.value)}
                            placeholder="Ex: Raspas de limão"
                            className="min-h-11 min-w-0 flex-1 rounded-xl border border-violet-200 bg-violet-50 px-3 text-sm text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => { setFormPromoTag(''); setShowPromoTag(false); }}
                            aria-label="Remover tag promocional"
                            className="min-h-11 rounded-xl px-3 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                          >
                            Remover
                          </button>
                        </div>
                        <p className="mt-1 text-[10px] text-slate-500">{formPromoTag.length}/{MAX_PROMO_TAG_LENGTH} caracteres</p>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowPromoTag(true)}
                        className="min-h-9 rounded-xl border border-dashed border-pink-300 bg-pink-50 px-3 text-xs font-semibold text-pink-800 hover:bg-pink-100"
                      >
                        + Adicionar tag
                      </button>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs text-slate-700 mb-1">
                    Foto do item (opcional)
                  </label>
                  <label className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-pink-300 bg-pink-50/70 p-3 transition-colors hover:bg-pink-100/70">
                    <ImagePlus className="h-6 w-6 flex-shrink-0 text-pink-600" />
                    <span className="min-w-0 text-xs text-slate-700">
                      {formImageDataUrl ? 'Imagem selecionada — clique para trocar' : 'Escolher foto do dispositivo'}
                      <span className="mt-0.5 block text-[10px] text-slate-500">PNG, JPG ou WebP • máximo 3 MB</span>
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={event => handleImageChange(event.target.files?.[0])}
                      className="sr-only"
                    />
                  </label>
                  <CatalogImage
                    src={formImageDataUrl || editingCake?.image_url}
                    category={formCategory}
                    alt="Prévia do item"
                    className="mt-2 h-20 w-full rounded-xl border border-violet-200 object-cover"
                  />
                </div>

                {formError && (
                  <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                    {formError}
                  </p>
                )}

                <div className="cake-editor-actions sticky bottom-0 grid grid-cols-2 gap-2 border-t border-violet-100 bg-white py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                  <button
                    type="button"
                    onClick={() => setIsCakeModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-violet-50 text-slate-700 text-xs hover:bg-violet-100"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingCake}
                    className="px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 disabled:cursor-wait disabled:opacity-60 text-white text-xs font-semibold shadow-md"
                  >
                    {isSavingCake ? 'Salvando...' : 'Salvar item'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
};
