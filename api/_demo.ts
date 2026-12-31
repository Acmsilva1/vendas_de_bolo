import { Router, Request, Response, NextFunction } from 'express';
import { randomBytes } from 'crypto';
import { parseImageDataUrl } from './_image.js';
import { normalizePromoTag } from '../shared/promo-tag.js';
import { encryptPixKey, decryptPixKey } from './_crypto.js';
import { buildOrderPixPayload } from './_pix.js';
import { notifyOrderCreated } from './_mensageria.js';

type CoverageOption = { id: number; name: string; image_url: string; promo_tag?: string; price: number; stock_quantity: number; ingredients: string[]; base_cake_id: number; coverage_id: number; coverage_name: string };
type Cake = { id: number; name: string; ingredients: string[]; category: string; price: number; stock_quantity: number; image_url: string; promo_tag?: string; is_active: boolean; created_at: string; updated_at: string; coverage_options?: CoverageOption[]; selected_coverage?: CoverageOption; base_cake_id?: number; coverage_id?: number };
type DemoOrder = { id: number; order_code: string; customer_name: string; customer_phone: string; delivery_block: string; delivery_apartment: string; notes: string; payment_method: 'pix' | 'credito'; total_amount: number; status: string; created_at: string; updated_at: string; items: { id: number; cake_id: number; cake_name: string; quantity: number; unit_price: number; subtotal: number }[] };

const now = new Date().toISOString();
const sampleCakes: Cake[] = [
  { id: 1, name: 'Bolo de chocolate', ingredients: ['Chocolate', 'Farinha', 'Ovos'], category: 'comum', price: 20, stock_quantity: 6, image_url: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 2, name: 'Bolo de cenoura', ingredients: ['Cenoura', 'Chocolate', 'Farinha'], category: 'comum', price: 20, stock_quantity: 5, image_url: 'https://images.unsplash.com/photo-1627308595229-7830a5c91f9f?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 3, name: 'Empadão de frango', ingredients: ['Frango', 'Requeijão', 'Massa caseira'], category: 'com_cobertura', price: 38, stock_quantity: 3, image_url: 'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 4, name: 'Brownie da Jú', ingredients: ['Chocolate meio amargo', 'Manteiga', 'Ovos'], category: 'sobremesas', price: 12, stock_quantity: 8, image_url: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 5, name: 'Bolo de fubá', ingredients: ['Fubá', 'Leite', 'Ovos'], category: 'comum', price: 18, stock_quantity: 7, image_url: 'https://images.unsplash.com/photo-1571115177098-24ec42ed204d?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 6, name: 'Bolo de laranja', ingredients: ['Laranja', 'Farinha', 'Açúcar'], category: 'comum', price: 19, stock_quantity: 4, image_url: 'https://images.unsplash.com/photo-1588195538326-c5b1e9f80a1b?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 7, name: 'Bolo de coco', ingredients: ['Coco', 'Leite', 'Farinha'], category: 'comum', price: 22, stock_quantity: 5, image_url: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 8, name: 'Coxinha caseira', ingredients: ['Frango', 'Massa de batata', 'Temperos'], category: 'com_cobertura', price: 10, stock_quantity: 12, image_url: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 9, name: 'Quiche de queijo', ingredients: ['Queijo', 'Creme de leite', 'Massa amanteigada'], category: 'com_cobertura', price: 16, stock_quantity: 6, image_url: 'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 10, name: 'Pudim de leite', ingredients: ['Leite condensado', 'Leite', 'Ovos'], category: 'sobremesas', price: 14, stock_quantity: 5, image_url: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 11, name: 'Brigadeiros (6 unidades)', ingredients: ['Chocolate', 'Leite condensado', 'Granulado'], category: 'sobremesas', price: 18, stock_quantity: 4, image_url: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 12, name: 'Brigadeiro', ingredients: ['Leite condensado', 'Chocolate em pó', 'Manteiga'], category: 'coberturas', price: 10, stock_quantity: 5, image_url: '', is_active: true, created_at: now, updated_at: now },
  { id: 13, name: 'Ninho', ingredients: ['Leite em pó', 'Leite condensado', 'Creme de leite'], category: 'coberturas', price: 10, stock_quantity: 5, image_url: '', is_active: true, created_at: now, updated_at: now },
  { id: 14, name: 'Limão', ingredients: ['Leite condensado', 'Suco de limão', 'Creme de leite'], category: 'coberturas', price: 8, stock_quantity: 5, image_url: '', is_active: true, created_at: now, updated_at: now },
  { id: 15, name: 'Bolo de chocolate com cobertura de brigadeiro', ingredients: ['Chocolate', 'Farinha', 'Ovos', 'Leite condensado', 'Chocolate em pó', 'Manteiga'], category: 'bolos_cobertura', price: 30, stock_quantity: 5, image_url: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now, base_cake_id: 1, coverage_id: 12 },
  { id: 16, name: 'Bolo de chocolate com cobertura de ninho', ingredients: ['Chocolate', 'Farinha', 'Ovos', 'Leite em pó', 'Leite condensado', 'Creme de leite'], category: 'bolos_cobertura', price: 30, stock_quantity: 5, image_url: 'https://images.unsplash.com/photo-1621303837174-89787a7d4729?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now, base_cake_id: 1, coverage_id: 13 },
  { id: 17, name: 'Bolo de cenoura com cobertura de brigadeiro', ingredients: ['Cenoura', 'Chocolate', 'Farinha', 'Leite condensado', 'Chocolate em pó', 'Manteiga'], category: 'bolos_cobertura', price: 30, stock_quantity: 5, image_url: 'https://images.unsplash.com/photo-1627308595229-7830a5c91f9f?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now, base_cake_id: 2, coverage_id: 12 },
  { id: 18, name: 'Bolo de cenoura com cobertura de limão', ingredients: ['Cenoura', 'Chocolate', 'Farinha', 'Leite condensado', 'Suco de limão', 'Creme de leite'], category: 'bolos_cobertura', price: 28, stock_quantity: 5, image_url: 'https://images.unsplash.com/photo-1588195538326-c5b1e9f80a1b?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now, base_cake_id: 2, coverage_id: 14 }
];
const today = new Date();
const earlier = new Date(today.getTime() - 2 * 60 * 60 * 1000).toISOString();
let cakes = structuredClone(sampleCakes);
let orders: DemoOrder[] = [
  { id: 1, order_code: 'DEMO-1001', customer_name: 'Mariana Costa', customer_phone: '(11) 98888-1111', delivery_block: 'Ipê', delivery_apartment: '12', notes: 'Entregar na portaria', payment_method: 'pix', total_amount: 40, status: 'confirmado', created_at: earlier, updated_at: earlier, items: [{ id: 1, cake_id: 1, cake_name: 'Bolo de chocolate', quantity: 2, unit_price: 20, subtotal: 40 }] },
  { id: 2, order_code: 'DEMO-1002', customer_name: 'Rafael Lima', customer_phone: '(11) 97777-2222', delivery_block: 'Acácia', delivery_apartment: '34', notes: '', payment_method: 'credito', total_amount: 38, status: 'pendente', created_at: now, updated_at: now, items: [{ id: 2, cake_id: 3, cake_name: 'Empadão de frango', quantity: 1, unit_price: 38, subtotal: 38 }] }
];
let isOpen = true;
let demoPixEncrypted: string | null = null;
let demoPixHash: string | null = null;
let nextCakeId = 19;
let nextOrderId = 3;
const sessions = new Set<string>();
const reservations = new Map<string, { items: { cake_id: number; quantity: number; coverage_id?: number }[]; version: number; expires_at: string }>();
const demoPassword = process.env.LOCAL_DEMO_ADMIN_PASSWORD || 'Demo123!';
const demoUsername = process.env.LOCAL_DEMO_ADMIN_USER || 'Admin';
const reservationTtlMs = 5 * 60_000;

export const demoRouter = Router();
const cookieName = 'delicias_demo_admin';
function isAdmin(req: Request): boolean { const token = (req.header('cookie') || '').split(';').map(v => v.trim()).find(v => v.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1); return Boolean(token && sessions.has(decodeURIComponent(token))); }
function sameOrigin(req: Request, res: Response, next: NextFunction): void { const origin = req.header('origin'); if (!origin || origin !== `${req.protocol}://${req.header('host')}`) { res.status(403).json({ error: 'Origem da solicitação não autorizada.' }); return; } next(); }
function requireAdmin(req: Request, res: Response, next: NextFunction): void { if (!isAdmin(req)) { res.status(401).json({ error: 'Acesso administrativo não autorizado.' }); return; } next(); }
function store() { return { is_open: isOpen, updated_at: now }; }
function stats() { return { totalCakes: cakes.length, activeCakes: cakes.filter(c => c.is_active).length, totalUnitsInStock: cakes.reduce((sum, c) => sum + c.stock_quantity, 0), lowStockCount: cakes.filter(c => c.stock_quantity <= 3).length, pendingOrdersCount: orders.filter(o => o.status === 'pendente').length, totalOrdersCount: orders.length, estimatedRevenue: orders.filter(o => o.status !== 'cancelado').reduce((sum, o) => sum + o.total_amount, 0) }; }
function periodOrders(period: string) { if (period === 'today') return orders.filter(o => new Date(o.created_at).toDateString() === new Date().toDateString()); if (/^month-\d+$/.test(period)) { const month = Number(period.slice(6)) - 1; return orders.filter(o => new Date(o.created_at).getMonth() === month && new Date(o.created_at).getFullYear() === new Date().getFullYear()); } return orders; }
function combinationParts(combo: Cake) {
  return {
    base: cakes.find(item => item.id === combo.base_cake_id),
    coverage: cakes.find(item => item.id === combo.coverage_id)
  };
}
function derivedPrice(cake: Cake): number {
  if (cake.category !== 'bolos_cobertura') return cake.price;
  const { base, coverage } = combinationParts(cake);
  return (base?.price || 0) + (coverage?.price || 0);
}
function derivedActive(cake: Cake): boolean {
  if (cake.category !== 'bolos_cobertura') return cake.is_active;
  const { base, coverage } = combinationParts(cake);
  return Boolean(base?.is_active && coverage?.is_active);
}
function presentCake(cake: Cake): Cake {
  if (cake.category !== 'bolos_cobertura') return cake;
  return { ...cake, price: derivedPrice(cake), stock_quantity: combinationStock(cake), is_active: derivedActive(cake) };
}
function combinationStock(combo: Cake): number {
  if (combo.category !== 'bolos_cobertura') return combo.stock_quantity;
  if (!combo.base_cake_id || !combo.coverage_id) return 0;
  const { base, coverage } = combinationParts(combo);
  if (!base?.is_active || !coverage?.is_active) return 0;
  return Math.max(0, Math.min(base.stock_quantity, coverage.stock_quantity));
}
function publicCakeList(): Cake[] {
  return cakes.filter(cake => derivedActive(cake) && cake.category !== 'coberturas' && cake.category !== 'bolos_cobertura')
    .map(cake => cake.category === 'comum' ? {
      ...cake,
      coverage_options: cakes.filter(combo => combo.category === 'bolos_cobertura' && derivedActive(combo) && combo.base_cake_id === cake.id && combinationStock(combo) > 0)
        .map(combo => {
          const coverage = cakes.find(item => item.id === combo.coverage_id);
          return { id: combo.id, name: combo.name, image_url: combo.image_url, promo_tag: combo.promo_tag || '', price: derivedPrice(combo), stock_quantity: combinationStock(combo), ingredients: combo.ingredients, base_cake_id: cake.id, coverage_id: combo.coverage_id || 0, coverage_name: coverage?.name || '' };
        })
    } : cake);
}
function reservationCart(value: { items: { cake_id: number; quantity: number }[]; version: number; expires_at: string }) { return { version: value.version, server_time: new Date().toISOString(), items: value.items.flatMap(item => { const cake = cakes.find(candidate => candidate.id === item.cake_id); if (!cake || cake.category === 'coberturas') return []; const stock = combinationStock(cake); const selectedCoverage = cake.category === 'bolos_cobertura' ? cakes.find(candidate => candidate.id === cake.coverage_id) : undefined; const unavailable = stock <= 0 || !derivedActive(cake); return [{ cake: { ...presentCake(cake), stock_quantity: stock, ...(selectedCoverage ? { selected_coverage: { id: selectedCoverage.id, name: selectedCoverage.name, image_url: selectedCoverage.image_url, price: selectedCoverage.price, stock_quantity: selectedCoverage.stock_quantity, ingredients: selectedCoverage.ingredients, base_cake_id: cake.base_cake_id || 0, coverage_id: selectedCoverage.id, coverage_name: selectedCoverage.name } } : {}) }, quantity: item.quantity, expires_at: unavailable ? new Date(Date.now() - 1000).toISOString() : value.expires_at, status: unavailable ? 'expired' as const : 'active' as const }]; }) }; }

demoRouter.get('/health', (_req, res) => res.json({ status: 'ok', database: 'Modo demo local (memória)', timestamp: new Date().toISOString() }));
demoRouter.get('/auth/session', (req, res) => res.json({ authenticated: isAdmin(req), mustChangePassword: false }));
demoRouter.post('/auth/login', sameOrigin, (req, res) => { if (req.body?.username !== demoUsername || req.body?.password !== demoPassword) { res.status(401).json({ error: 'Usuário ou senha inválidos.' }); return; } const token = randomBytes(24).toString('hex'); sessions.add(token); res.setHeader('Set-Cookie', `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/`); res.json({ authenticated: true, expiresIn: 28800, mustChangePassword: false }); });
demoRouter.post('/auth/logout', requireAdmin, (req, res) => { const token = (req.header('cookie') || '').split(';').map(v => v.trim()).find(v => v.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1); if (token) sessions.delete(decodeURIComponent(token)); res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`); res.status(204).end(); });
demoRouter.get('/cakes', (req, res) => {
  const admin = isAdmin(req);
  const list = admin && req.query.all === 'true'
    ? cakes.map(presentCake)
    : publicCakeList();
  res.json({ cakes: list, store: store(), isPostgres: false });
});
demoRouter.get('/cakes/:id/image', (req, res) => { const cake = cakes.find(c => c.id === Number(req.params.id)); if (!cake || (!isAdmin(req) && (cake.category === 'coberturas' || (cake.category === 'bolos_cobertura' && combinationStock(cake) <= 0)))) { res.status(404).end(); return; } res.redirect(cake.image_url); });
demoRouter.get('/store/status', (_req, res) => res.json({ store: store() }));
demoRouter.get('/pix/status', (_req, res) => res.json({ pixConfigured: Boolean(demoPixEncrypted && demoPixHash) }));
demoRouter.get('/admin/pix', requireAdmin, (_req, res) => res.json({ pixConfigured: Boolean(demoPixEncrypted && demoPixHash), pixKeyHash: demoPixHash }));
demoRouter.put('/admin/pix', requireAdmin, (req, res) => {
  try {
    const { encrypted, hash } = encryptPixKey(typeof req.body?.pixKey === 'string' ? req.body.pixKey : '');
    demoPixEncrypted = encrypted;
    demoPixHash = hash;
    res.json({ pixConfigured: true, pixKeyHash: hash, message: 'Chave PIX salva com criptografia (modo demo).' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Chave PIX inválida.' });
  }
});
demoRouter.delete('/admin/pix', requireAdmin, (_req, res) => {
  demoPixEncrypted = null;
  demoPixHash = null;
  res.json({ pixConfigured: false, pixKeyHash: null, message: 'Chave PIX removida (modo demo).' });
});

demoRouter.put('/store/status', requireAdmin, (req, res) => { if (typeof req.body?.is_open !== 'boolean') { res.status(400).json({ error: 'Informe se a loja está aberta ou fechada.' }); return; } isOpen = req.body.is_open; res.json({ store: store() }); });
demoRouter.get('/cart/reservation', (req, res) => { const token = req.header('X-Cart-Token') || ''; const value = reservations.get(token) || { items: [], version: 0, expires_at: new Date(Date.now() + reservationTtlMs).toISOString() }; res.json({ success: true, cart: reservationCart(value) }); });
demoRouter.post('/cart/reservation', sameOrigin, (req, res) => {
  const token = req.header('X-Cart-Token') || '';
  const items = req.body?.items;
  if (!token || !Array.isArray(items) || items.length > 100) { res.status(400).json({ success: false, error: 'Dados da sacola inválidos.' }); return; }
  const normalizedItems: { cake_id: number; quantity: number }[] = [];
  for (const item of items) {
    const cake = cakes.find(candidate => candidate.id === Number(item?.cake_id));
    const quantity = Number(item?.quantity);
    const availableStock = cake ? combinationStock(cake) : 0;
    if (!cake || cake.category === 'coberturas' || !Number.isInteger(quantity) || quantity < 1 || quantity > availableStock) { res.status(400).json({ success: false, error: 'Item ou quantidade indisponível. Confira o estoque do bolo e da cobertura.' }); return; }
    normalizedItems.push({ cake_id: cake.id, quantity });
  }
  const prior = reservations.get(token);
  const value = { items: normalizedItems, version: (prior?.version || 0) + 1, expires_at: new Date(Date.now() + reservationTtlMs).toISOString() };
  reservations.set(token, value);
  res.json({ success: true, cart: reservationCart(value) });
});
demoRouter.get('/orders', requireAdmin, (req, res) => res.json({ orders: periodOrders(String(req.query.period || 'today')) }));
demoRouter.get('/stats', requireAdmin, (_req, res) => res.json({ stats: stats() }));
demoRouter.get('/dashboard', requireAdmin, (req, res) => { const year = Number(req.query.year) || new Date().getFullYear(); res.json({ dashboard: { year, months: Array.from({ length: 12 }, (_, i) => { const rows = orders.filter(o => { const d = new Date(o.created_at); return d.getFullYear() === year && d.getMonth() === i && o.status !== 'cancelado'; }); return { month: i + 1, total: rows.reduce((sum, o) => sum + o.total_amount, 0), orders: rows.length }; }), topCakes: cakes.slice(0, 3).map(c => ({ cake_name: c.name, quantity: 2, total: c.price * 2 })) } }); });
const demoImageError = (input: unknown): string | null => {
  try {
    parseImageDataUrl(input);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'Imagem inválida.';
  }
};

demoRouter.post('/cakes', requireAdmin, (req, res) => {
  const body = req.body || {};
  const imageError = demoImageError(body.image_data_url);
  if (imageError) { res.status(400).json({ error: imageError }); return; }
  const category = String(body.category || 'comum');
  const promoTag = normalizePromoTag(category, body.promo_tag);
  if (promoTag.error) { res.status(400).json({ error: promoTag.error }); return; }
  const baseCakeId = Number(body.base_cake_id);
  const coverageId = Number(body.coverage_id);
  const baseCake = cakes.find(item => item.id === baseCakeId && item.category === 'comum');
  const coverage = cakes.find(item => item.id === coverageId && item.category === 'coberturas');
  if (category === 'bolos_cobertura' && (!baseCake || !coverage)) { res.status(400).json({ error: 'Escolha um bolo e uma cobertura cadastrados.' }); return; }
  if (category === 'bolos_cobertura' && cakes.some(item => item.category === category && item.base_cake_id === baseCakeId && item.coverage_id === coverageId)) { res.status(409).json({ error: 'Essa combinação já está cadastrada.' }); return; }
  const cake: Cake = {
    id: nextCakeId++, name: String(body.name || 'Novo item'),
    ingredients: category === 'bolos_cobertura' ? [...new Set([...(baseCake?.ingredients || []), ...(coverage?.ingredients || [])])] : Array.isArray(body.ingredients) ? body.ingredients : [],
    category, price: category === 'bolos_cobertura' ? 0 : Number(body.price) || 0, stock_quantity: category === 'bolos_cobertura' ? 0 : Number(body.stock_quantity) || 1,
    image_url: String(body.image_data_url || body.image_url || ''), is_active: category === 'bolos_cobertura' ? true : body.is_active !== false,
    promo_tag: promoTag.value,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    ...(category === 'bolos_cobertura' ? { base_cake_id: baseCakeId, coverage_id: coverageId } : {})
  };
  cakes.push(cake);
  res.status(201).json({ cake: presentCake(cake) });
});
demoRouter.put('/cakes/:id', requireAdmin, (req, res) => {
  const cake = cakes.find(c => c.id === Number(req.params.id));
  if (!cake) { res.status(404).json({ error: 'Item não encontrado.' }); return; }
  const body = req.body || {};
  const imageError = demoImageError(body.image_data_url);
  if (imageError) { res.status(400).json({ error: imageError }); return; }
  const baseCakeId = Number(body.base_cake_id ?? cake.base_cake_id);
  const coverageId = Number(body.coverage_id ?? cake.coverage_id);
  const nextCategory = String(body.category ?? cake.category);
  const promoTag = normalizePromoTag(nextCategory, body.promo_tag !== undefined ? body.promo_tag : cake.category === 'bolos_cobertura' ? cake.promo_tag : '');
  if (promoTag.error) { res.status(400).json({ error: promoTag.error }); return; }
  if (nextCategory === 'bolos_cobertura') {
    const baseCake = cakes.find(item => item.id === baseCakeId && item.category === 'comum');
    const coverage = cakes.find(item => item.id === coverageId && item.category === 'coberturas');
    if (!baseCake || !coverage) { res.status(400).json({ error: 'Escolha um bolo e uma cobertura cadastrados.' }); return; }
    if (cakes.some(item => item.id !== cake.id && item.category === nextCategory && item.base_cake_id === baseCakeId && item.coverage_id === coverageId)) { res.status(409).json({ error: 'Essa combinação já está cadastrada.' }); return; }
    cake.base_cake_id = baseCakeId;
    cake.coverage_id = coverageId;
    cake.ingredients = [...new Set([...baseCake.ingredients, ...coverage.ingredients])];
  } else {
    delete cake.base_cake_id;
    delete cake.coverage_id;
    if (Array.isArray(body.ingredients)) cake.ingredients = body.ingredients;
  }
  if (body.name !== undefined) cake.name = String(body.name);
  if (nextCategory !== 'bolos_cobertura' && body.price !== undefined) cake.price = Number(body.price) || 0;
  if (nextCategory !== 'bolos_cobertura' && body.stock_quantity !== undefined) { const nextStock = Number(body.stock_quantity) || 0; if (nextStock < reservedUnits(cake.id)) { res.status(409).json({ error: 'Há unidades reservadas. Aguarde a expiração antes de reduzir o estoque.' }); return; } cake.stock_quantity = nextStock; }
  cake.category = nextCategory;
  cake.promo_tag = promoTag.value;
  if (nextCategory === 'bolos_cobertura') { cake.price = 0; cake.stock_quantity = 0; cake.is_active = true; }
  else if (body.is_active !== undefined) cake.is_active = body.is_active !== false;
  if (typeof body.image_data_url === 'string' && body.image_data_url !== '') cake.image_url = body.image_data_url;
  cake.updated_at = new Date().toISOString();
  res.json({ cake: presentCake(cake) });
});

function reservedUnits(cakeId: number): number {
  let total = 0;
  const now = Date.now();
  for (const reservation of reservations.values()) {
    if (new Date(reservation.expires_at).getTime() <= now) continue;
    for (const item of reservation.items) {
      const cake = cakes.find(candidate => candidate.id === item.cake_id);
      if (!cake) continue;
      if (cake.id === cakeId || (cake.category === 'bolos_cobertura' && (cake.base_cake_id === cakeId || cake.coverage_id === cakeId))) {
        total += item.quantity;
      }
    }
  }
  return total;
}
function restoreOrderStock(order: DemoOrder): void {
  for (const item of order.items) {
    const cake = cakes.find(candidate => candidate.id === item.cake_id);
    if (!cake) continue;
    if (cake.category === 'bolos_cobertura') {
      const base = cakes.find(candidate => candidate.id === cake.base_cake_id);
      const coverage = cakes.find(candidate => candidate.id === cake.coverage_id);
      if (base) base.stock_quantity += item.quantity;
      if (coverage) coverage.stock_quantity += item.quantity;
    } else {
      cake.stock_quantity += item.quantity;
    }
  }
}
demoRouter.patch('/cakes/:id/stock', requireAdmin, (req, res) => { const cake = cakes.find(c => c.id === Number(req.params.id)); if (!cake) { res.status(404).json({ error: 'Item não encontrado.' }); return; } if (cake.category === 'bolos_cobertura') { res.status(409).json({ error: 'O estoque do bolo especial é calculado pelo bolo e pela cobertura.' }); return; } const nextStock = Number(req.body?.new_stock ?? req.body?.stock_quantity ?? req.body?.quantity) || 0; if (nextStock < reservedUnits(cake.id)) { res.status(409).json({ error: 'Há unidades reservadas. Aguarde a expiração antes de reduzir o estoque.' }); return; } cake.stock_quantity = nextStock; res.json({ cake }); });
demoRouter.delete('/cakes/:id', requireAdmin, (req, res) => {
  const target = cakes.find(cake => cake.id === Number(req.params.id));
  if (!target) { res.status(404).json({ error: 'Item não encontrado.' }); return; }
  const removedIds = new Set([target.id]);
  if (target.category === 'comum') cakes.filter(cake => cake.category === 'bolos_cobertura' && cake.base_cake_id === target.id).forEach(cake => removedIds.add(cake.id));
  if (target.category === 'coberturas') cakes.filter(cake => cake.category === 'bolos_cobertura' && cake.coverage_id === target.id).forEach(cake => removedIds.add(cake.id));
  cakes = cakes.filter(cake => !removedIds.has(cake.id));
  for (const [token, reservation] of reservations) reservations.set(token, { ...reservation, items: reservation.items.filter(item => !removedIds.has(item.cake_id)) });
  res.status(204).end();
});
demoRouter.delete('/orders/:id', requireAdmin, (req, res) => {
  const order = orders.find(o => o.id === Number(req.params.id));
  if (!order) { res.status(404).json({ error: 'Pedido não encontrado.' }); return; }
  if (order.status !== 'cancelado') restoreOrderStock(order);
  orders = orders.filter(o => o.id !== order.id);
  res.status(204).end();
});
demoRouter.patch('/orders/:id/status', requireAdmin, (req, res) => {
  const order = orders.find(o => o.id === Number(req.params.id));
  if (!order) { res.status(404).json({ error: 'Pedido não encontrado.' }); return; }
  const nextStatus = String(req.body?.status || order.status);
  if (order.status === 'cancelado' && nextStatus !== 'cancelado') {
    res.status(409).json({ error: 'Pedido cancelado não pode voltar a ficar ativo.' });
    return;
  }
  if (nextStatus === 'cancelado' && order.status !== 'cancelado') restoreOrderStock(order);
  order.status = nextStatus;
  order.updated_at = new Date().toISOString();
  res.json({ order, message: 'Status atualizado.' });
});
demoRouter.post('/orders', sameOrigin, (req, res) => { const b = req.body || {}; const token = req.header('X-Cart-Token') || ''; const reserved = reservations.get(token); const requested = Array.isArray(b.items) ? b.items as { cake_id: number; quantity: number }[] : []; const orderItems = requested.flatMap((item, index) => { const cake = cakes.find(candidate => candidate.id === item.cake_id); if (!cake || cake.category === 'coberturas' || combinationStock(cake) < item.quantity || !derivedActive(cake) || !reserved || new Date(reserved.expires_at).getTime() <= Date.now() || !reserved.items.some(value => value.cake_id === item.cake_id)) return []; return [{ id: index + 1, cake_id: cake.id, cake_name: cake.name, quantity: item.quantity, unit_price: derivedPrice(cake), subtotal: derivedPrice(cake) * item.quantity }]; }); if (orderItems.length !== requested.length) { res.status(409).json({ error: 'Uma das combinações não está mais disponível. Atualize a sacola.' }); return; } for (const item of orderItems) { const cake = cakes.find(candidate => candidate.id === item.cake_id); if (!cake) continue; if (cake.category === 'bolos_cobertura') { const base = cakes.find(candidate => candidate.id === cake.base_cake_id); const coverage = cakes.find(candidate => candidate.id === cake.coverage_id); if (base) base.stock_quantity = Math.max(0, base.stock_quantity - item.quantity); if (coverage) coverage.stock_quantity = Math.max(0, coverage.stock_quantity - item.quantity); } else { cake.stock_quantity = Math.max(0, cake.stock_quantity - item.quantity); } } const order: DemoOrder = { id: nextOrderId++, order_code: `DEMO-${1000 + nextOrderId}`, customer_name: String(b.customer_name || b.customerName || 'Cliente de demonstração'), customer_phone: String(b.customer_phone || b.phone || ''), delivery_block: String(b.delivery_block || ''), delivery_apartment: String(b.delivery_apartment || ''), notes: String(b.notes || ''), payment_method: b.payment_method === 'credito' ? 'credito' : 'pix', total_amount: orderItems.reduce((sum, item) => sum + item.subtotal, 0), status: 'pendente', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), items: orderItems }; orders.unshift(order); reservations.delete(token); const responseOrder: DemoOrder & { pix_payload?: string | null; pix_txid?: string | null } = { ...order };
  if (responseOrder.payment_method === 'pix') {
    if (demoPixEncrypted) {
      const pix = buildOrderPixPayload(decryptPixKey(demoPixEncrypted), responseOrder.id, responseOrder.total_amount);
      responseOrder.pix_payload = pix.pix_payload;
      responseOrder.pix_txid = pix.pix_txid;
    } else {
      responseOrder.pix_payload = null;
      responseOrder.pix_txid = null;
    }
  }
  res.status(201).json({ order: responseOrder, message: 'Reserva confirmada! Em breve o vendedor entrará em contato pelo WhatsApp para informar o prazo de entrega.' });
  void notifyOrderCreated(responseOrder).then(result => {
    if (result.skipped) return;
    if (result.sent) console.log(`[Mensageria] Pedido #${responseOrder.order_code} enfileirado (demo).`);
    else console.error(`[Mensageria] Pedido #${responseOrder.order_code} não notificado: ${result.error || result.status || 'falha'}`);
  }).catch(() => {
    console.error('[Mensageria] Falha inesperada na notificação demo; pedido preservado.');
  }); });
