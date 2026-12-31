import type { ItemCategory } from '../shared/categories.js';

export interface Cake {
  id: number;
  name: string;
  ingredients: string[];
  category: ItemCategory;
  price: number;
  stock_quantity: number;
  image_url: string;
  promo_tag?: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  coverage_options?: CakeCoverageOption[];
  selected_coverage?: CakeCoverageOption;
  base_cake_id?: number;
  coverage_id?: number;
}

export interface CakeCoverageOption {
  id: number;
  name: string;
  image_url: string;
  promo_tag?: string;
  price: number;
  stock_quantity?: number;
  ingredients?: string[];
  base_cake_id?: number;
  coverage_id?: number;
  coverage_name?: string;
}

export interface OrderItem {
  id?: number;
  order_id?: number;
  cake_id: number | null;
  cake_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export type OrderStatus = 'pendente' | 'confirmado' | 'preparando' | 'pronto' | 'entregue' | 'cancelado';
export interface Order {
  id: number;
  order_code: string;
  customer_name: string;
  customer_phone: string;
  delivery_block: string;
  delivery_apartment: string;
  notes?: string;
  payment_method: 'pix' | 'credito';
  total_amount: number;
  status: OrderStatus;
  pix_payload?: string | null;
  pix_txid?: string | null;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
}

export interface AppStats {
  totalCakes: number;
  activeCakes: number;
  totalUnitsInStock: number;
  lowStockCount: number;
  pendingOrdersCount: number;
  totalOrdersCount: number;
  estimatedRevenue: number;
}

export interface CartItem {
  expires_at?: string;
  status?: 'active' | 'expired';
  cake: Cake;
  quantity: number;
}

export interface PixSettingsStatus {
  pixConfigured: boolean;
  pixKeyHash: string | null;
}
