import { Router, Request, Response, NextFunction } from 'express';
import { randomBytes } from 'crypto';

type CoverageOption = { id: number; name: string; image_url: string; price: number };
type Cake = { id: number; name: string; ingredients: string[]; category: string; price: number; stock_quantity: number; image_url: string; is_active: boolean; created_at: string; updated_at: string; coverage_options?: CoverageOption[]; selected_coverage?: CoverageOption };
type DemoOrder = { id: number; order_code: string; customer_name: string; customer_phone: string; delivery_block: string; delivery_apartment: string; notes: string; payment_method: 'pix' | 'credito'; total_amount: number; status: string; telegram_sent: boolean; created_at: string; updated_at: string; items: { id: number; cake_id: number; cake_name: string; quantity: number; unit_price: number; subtotal: number }[] };

const now = new Date().toISOString();
const demoCoverages: CoverageOption[] = [
  { id: 101, name: 'Brigadeiro', image_url: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=900&q=80', price: 30 },
  { id: 102, name: 'Ninho', image_url: 'https://images.unsplash.com/photo-1621303837174-89787a7d4729?auto=format&fit=crop&w=900&q=80', price: 30 }
];
const sampleCakes: Cake[] = [
  { id: 1, name: 'Bolo de chocolate', ingredients: ['Chocolate', 'Farinha', 'Ovos'], category: 'comum', price: 20, stock_quantity: 6, image_url: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now, coverage_options: demoCoverages },
  { id: 2, name: 'Bolo de cenoura', ingredients: ['Cenoura', 'Chocolate', 'Farinha'], category: 'comum', price: 20, stock_quantity: 5, image_url: 'https://images.unsplash.com/photo-1627308595229-7830a5c91f9f?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now, coverage_options: demoCoverages },
  { id: 3, name: 'Empadão de frango', ingredients: ['Frango', 'Requeijão', 'Massa caseira'], category: 'com_cobertura', price: 38, stock_quantity: 3, image_url: 'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 4, name: 'Brownie da Jú', ingredients: ['Chocolate meio amargo', 'Manteiga', 'Ovos'], category: 'sobremesas', price: 12, stock_quantity: 8, image_url: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 5, name: 'Bolo de fubá', ingredients: ['Fubá', 'Leite', 'Ovos'], category: 'comum', price: 18, stock_quantity: 7, image_url: 'https://images.unsplash.com/photo-1571115177098-24ec42ed204d?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now, coverage_options: demoCoverages },
  { id: 6, name: 'Bolo de laranja', ingredients: ['Laranja', 'Farinha', 'Açúcar'], category: 'comum', price: 19, stock_quantity: 4, image_url: 'https://images.unsplash.com/photo-1588195538326-c5b1e9f80a1b?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now, coverage_options: demoCoverages },
  { id: 7, name: 'Bolo de coco', ingredients: ['Coco', 'Leite', 'Farinha'], category: 'comum', price: 22, stock_quantity: 5, image_url: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now, coverage_options: demoCoverages },
  { id: 8, name: 'Coxinha caseira', ingredients: ['Frango', 'Massa de batata', 'Temperos'], category: 'com_cobertura', price: 10, stock_quantity: 12, image_url: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 9, name: 'Quiche de queijo', ingredients: ['Queijo', 'Creme de leite', 'Massa amanteigada'], category: 'com_cobertura', price: 16, stock_quantity: 6, image_url: 'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 10, name: 'Pudim de leite', ingredients: ['Leite condensado', 'Leite', 'Ovos'], category: 'sobremesas', price: 14, stock_quantity: 5, image_url: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now },
  { id: 11, name: 'Brigadeiros (6 unidades)', ingredients: ['Chocolate', 'Leite condensado', 'Granulado'], category: 'sobremesas', price: 18, stock_quantity: 4, image_url: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=900&q=80', is_active: true, created_at: now, updated_at: now }
];
const today = new Date();
const earlier = new Date(today.getTime() - 2 * 60 * 60 * 1000).toISOString();
let cakes = structuredClone(sampleCakes);
let orders: DemoOrder[] = [
  { id: 1, order_code: 'DEMO-1001', customer_name: 'Mariana Costa', customer_phone: '(11) 98888-1111', delivery_block: 'Ipê', delivery_apartment: '12', notes: 'Entregar na portaria', payment_method: 'pix', total_amount: 40, status: 'confirmado', telegram_sent: false, created_at: earlier, updated_at: earlier, items: [{ id: 1, cake_id: 1, cake_name: 'Bolo de chocolate', quantity: 2, unit_price: 20, subtotal: 40 }] },
  { id: 2, order_code: 'DEMO-1002', customer_name: 'Rafael Lima', customer_phone: '(11) 97777-2222', delivery_block: 'Acácia', delivery_apartment: '34', notes: '', payment_method: 'credito', total_amount: 38, status: 'pendente', telegram_sent: false, created_at: now, updated_at: now, items: [{ id: 2, cake_id: 3, cake_name: 'Empadão de frango', quantity: 1, unit_price: 38, subtotal: 38 }] }
];
let isOpen = true;
let nextCakeId = 12;
let nextOrderId = 3;
let nextCoverageOptionId = 103;
const sessions = new Set<string>();
const reservations = new Map<string, { items: { cake_id: number; quantity: number; coverage_id?: number }[]; version: number; expires_at: string }>();
const demoPassword = process.env.LOCAL_DEMO_ADMIN_PASSWORD || 'Demo123!';
const demoUsername = process.env.LOCAL_DEMO_ADMIN_USER || 'Admin';
const reservationTtlMs = 10 * 60_000;

export const demoRouter = Router();
const cookieName = 'delicias_demo_admin';
function isAdmin(req: Request): boolean { const token = (req.header('cookie') || '').split(';').map(v => v.trim()).find(v => v.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1); return Boolean(token && sessions.has(decodeURIComponent(token))); }
function sameOrigin(req: Request, res: Response, next: NextFunction): void { const origin = req.header('origin'); if (!origin || origin !== `${req.protocol}://${req.header('host')}`) { res.status(403).json({ error: 'Origem da solicitação não autorizada.' }); return; } next(); }
function requireAdmin(req: Request, res: Response, next: NextFunction): void { if (!isAdmin(req)) { res.status(401).json({ error: 'Acesso administrativo não autorizado.' }); return; } next(); }
function store() { return { is_open: isOpen, updated_at: now }; }
function stats() { return { totalCakes: cakes.length, activeCakes: cakes.filter(c => c.is_active).length, totalUnitsInStock: cakes.reduce((sum, c) => sum + c.stock_quantity, 0), lowStockCount: cakes.filter(c => c.stock_quantity <= 3).length, pendingOrdersCount: orders.filter(o => o.status === 'pendente').length, totalOrdersCount: orders.length, estimatedRevenue: orders.filter(o => o.status !== 'cancelado').reduce((sum, o) => sum + o.total_amount, 0) }; }
function periodOrders(period: string) { if (period === 'today') return orders.filter(o => new Date(o.created_at).toDateString() === new Date().toDateString()); if (/^month-\d+$/.test(period)) { const month = Number(period.slice(6)) - 1; return orders.filter(o => new Date(o.created_at).getMonth() === month && new Date(o.created_at).getFullYear() === new Date().getFullYear()); } return orders; }
function normalizeCoverageOptions(input: unknown): CoverageOption[] { if (!Array.isArray(input)) return []; return input.slice(0, 12).flatMap(value => { if (!value || typeof value !== 'object') return []; const option = value as Record<string, unknown>; const name = typeof option.name === 'string' ? option.name.trim().slice(0, 80) : ''; const price = Number(option.price); const imageUrl = typeof option.image_data_url === 'string' ? option.image_data_url : typeof option.image_url === 'string' ? option.image_url : ''; if (!name || !Number.isFinite(price) || price <= 0 || !imageUrl) return []; const suppliedId = Number(option.id); const id = Number.isSafeInteger(suppliedId) && suppliedId > 0 ? suppliedId : nextCoverageOptionId++; return [{ id, name, price, image_url: imageUrl }]; }); }
function reservationCart(value: { items: { cake_id: number; quantity: number; coverage_id?: number }[]; version: number; expires_at: string }) { return { version: value.version, server_time: new Date().toISOString(), items: value.items.flatMap(item => { const cake = cakes.find(candidate => candidate.id === item.cake_id); if (!cake) return []; const coverage = cake.coverage_options?.find(option => option.id === item.coverage_id); return [{ cake: { ...cake, price: coverage?.price ?? cake.price, image_url: coverage?.image_url || cake.image_url, ...(coverage ? { selected_coverage: coverage } : {}) }, quantity: item.quantity, expires_at: value.expires_at, status: 'active' as const }]; }) }; }

demoRouter.get('/health', (_req, res) => res.json({ status: 'ok', database: 'Modo demo local (memória)', timestamp: new Date().toISOString() }));
demoRouter.get('/auth/session', (req, res) => res.json({ authenticated: isAdmin(req), mustChangePassword: false }));
demoRouter.post('/auth/login', sameOrigin, (req, res) => { if (req.body?.username !== demoUsername || req.body?.password !== demoPassword) { res.status(401).json({ error: 'Usuário ou senha inválidos.' }); return; } const token = randomBytes(24).toString('hex'); sessions.add(token); res.setHeader('Set-Cookie', `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/`); res.json({ authenticated: true, expiresIn: 28800, mustChangePassword: false }); });
demoRouter.post('/auth/logout', requireAdmin, (req, res) => { const token = (req.header('cookie') || '').split(';').map(v => v.trim()).find(v => v.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1); if (token) sessions.delete(decodeURIComponent(token)); res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`); res.status(204).end(); });
demoRouter.get('/cakes', (req, res) => res.json({ cakes: cakes.filter(c => c.is_active || (req.query.all === 'true' && isAdmin(req))), store: store(), isPostgres: false }));
demoRouter.get('/cakes/:id/image', (req, res) => { const cake = cakes.find(c => c.id === Number(req.params.id)); if (!cake) { res.status(404).end(); return; } res.redirect(cake.image_url); });
demoRouter.get('/store/status', (_req, res) => res.json({ store: store() }));
demoRouter.put('/store/status', requireAdmin, (req, res) => { if (typeof req.body?.is_open !== 'boolean') { res.status(400).json({ error: 'Informe se a loja está aberta ou fechada.' }); return; } isOpen = req.body.is_open; res.json({ store: store() }); });
demoRouter.get('/cart/reservation', (req, res) => { const token = req.header('X-Cart-Token') || ''; const value = reservations.get(token) || { items: [], version: 0, expires_at: new Date(Date.now() + reservationTtlMs).toISOString() }; res.json({ success: true, cart: reservationCart(value) }); });
demoRouter.post('/cart/reservation', sameOrigin, (req, res) => {
  const token = req.header('X-Cart-Token') || '';
  const items = req.body?.items;
  if (!token || !Array.isArray(items) || items.length > 100) { res.status(400).json({ success: false, error: 'Dados da sacola inválidos.' }); return; }
  const normalizedItems: { cake_id: number; quantity: number; coverage_id?: number }[] = [];
  for (const item of items) {
    const cake = cakes.find(candidate => candidate.id === Number(item?.cake_id));
    const quantity = Number(item?.quantity);
    if (!cake || !Number.isInteger(quantity) || quantity < 1 || quantity > cake.stock_quantity) { res.status(400).json({ success: false, error: 'Item ou quantidade indisponível.' }); return; }
    const coverageId = item?.coverage_id === undefined ? undefined : Number(item.coverage_id);
    if (coverageId !== undefined && !cake.coverage_options?.some(option => option.id === coverageId)) { res.status(400).json({ success: false, error: 'A cobertura selecionada não pertence a este bolo.' }); return; }
    normalizedItems.push({ cake_id: cake.id, quantity, ...(coverageId === undefined ? {} : { coverage_id: coverageId }) });
  }
  const prior = reservations.get(token);
  const value = { items: normalizedItems, version: (prior?.version || 0) + 1, expires_at: new Date(Date.now() + reservationTtlMs).toISOString() };
  reservations.set(token, value);
  res.json({ success: true, cart: reservationCart(value) });
});
demoRouter.get('/orders', requireAdmin, (req, res) => res.json({ orders: periodOrders(String(req.query.period || 'today')) }));
demoRouter.get('/stats', requireAdmin, (_req, res) => res.json({ stats: stats() }));
demoRouter.get('/dashboard', requireAdmin, (req, res) => { const year = Number(req.query.year) || new Date().getFullYear(); res.json({ dashboard: { year, months: Array.from({ length: 12 }, (_, i) => { const rows = orders.filter(o => { const d = new Date(o.created_at); return d.getFullYear() === year && d.getMonth() === i && o.status !== 'cancelado'; }); return { month: i + 1, total: rows.reduce((sum, o) => sum + o.total_amount, 0), orders: rows.length }; }), topCakes: cakes.slice(0, 3).map(c => ({ cake_name: c.name, quantity: 2, total: c.price * 2 })) } }); });
demoRouter.post('/cakes', requireAdmin, (req, res) => { const b = req.body || {}; const cake: Cake = { id: nextCakeId++, name: String(b.name || 'Novo item'), ingredients: Array.isArray(b.ingredients) ? b.ingredients : [], category: String(b.category || 'comum'), price: Number(b.price) || 0, stock_quantity: Number(b.stock_quantity) || 0, image_url: String(b.image_data_url || b.image_url || ''), is_active: b.is_active !== false, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), coverage_options: normalizeCoverageOptions(b.coverage_options) }; cakes.push(cake); res.status(201).json({ cake }); });
demoRouter.put('/cakes/:id', requireAdmin, (req, res) => { const cake = cakes.find(c => c.id === Number(req.params.id)); if (!cake) { res.status(404).json({ error: 'Item não encontrado.' }); return; } const body = req.body || {}; const { image_data_url, coverage_options, ...updates } = body; Object.assign(cake, updates, ...(image_data_url ? [{ image_url: String(image_data_url) }] : []), { updated_at: new Date().toISOString() }); if (Array.isArray(coverage_options)) cake.coverage_options = normalizeCoverageOptions(coverage_options); res.json({ cake }); });
demoRouter.patch('/cakes/:id/stock', requireAdmin, (req, res) => { const cake = cakes.find(c => c.id === Number(req.params.id)); if (!cake) { res.status(404).json({ error: 'Item não encontrado.' }); return; } cake.stock_quantity = Number(req.body?.stock_quantity ?? req.body?.quantity) || 0; res.json({ cake }); });
demoRouter.delete('/cakes/:id', requireAdmin, (req, res) => { const before = cakes.length; cakes = cakes.filter(c => c.id !== Number(req.params.id)); if (before === cakes.length) { res.status(404).json({ error: 'Item não encontrado.' }); return; } res.status(204).end(); });
demoRouter.delete('/orders/:id', requireAdmin, (req, res) => { orders = orders.filter(o => o.id !== Number(req.params.id)); res.status(204).end(); });
demoRouter.patch('/orders/:id/status', requireAdmin, (req, res) => { const order = orders.find(o => o.id === Number(req.params.id)); if (!order) { res.status(404).json({ error: 'Pedido não encontrado.' }); return; } order.status = String(req.body?.status || order.status); order.updated_at = new Date().toISOString(); res.json({ order, message: 'Status atualizado.' }); });
demoRouter.post('/orders', sameOrigin, (req, res) => { const b = req.body || {}; const token = req.header('X-Cart-Token') || ''; const reserved = reservations.get(token); const requested = Array.isArray(b.items) ? b.items as { cake_id: number; quantity: number }[] : []; const orderItems = requested.flatMap((item, index) => { const cake = cakes.find(candidate => candidate.id === item.cake_id); if (!cake) return []; const coverageId = reserved?.items.find(value => value.cake_id === item.cake_id)?.coverage_id; const coverage = cake.coverage_options?.find(option => option.id === coverageId); const cakeName = `${cake.name}${coverage ? ` com cobertura de ${coverage.name}` : ''}`; const unitPrice = coverage?.price ?? cake.price; return [{ id: index + 1, cake_id: cake.id, cake_name: cakeName, quantity: item.quantity, unit_price: unitPrice, subtotal: unitPrice * item.quantity }]; }); const order: DemoOrder = { id: nextOrderId++, order_code: `DEMO-${1000 + nextOrderId}`, customer_name: String(b.customer_name || b.customerName || 'Cliente de demonstração'), customer_phone: String(b.customer_phone || b.phone || ''), delivery_block: String(b.delivery_block || ''), delivery_apartment: String(b.delivery_apartment || ''), notes: String(b.notes || ''), payment_method: b.payment_method === 'credito' ? 'credito' : 'pix', total_amount: orderItems.reduce((sum, item) => sum + item.subtotal, 0), status: 'pendente', telegram_sent: false, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), items: orderItems }; orders.unshift(order); reservations.delete(token); res.status(201).json({ order, telegramSent: false, message: 'Reserva fictícia confirmada no modo demo local.' }); });
