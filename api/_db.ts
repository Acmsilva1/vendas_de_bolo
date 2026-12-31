import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'crypto';
import { Pool } from 'pg';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ReservationResult as SharedReservationResult } from '../shared/reservations.js';
import type { StoreStatus } from '../shared/store.js';
import { AppStats, Cake, Order, OrderItem, PixSettingsStatus } from './_types.js';
import { getSupabaseConfig, supabaseRpc, type SupabaseConfig } from './_supabase.js';
import { validOrderItems, validIdempotencyKey } from './_validation.js';

let pgPool: Pool | null = null;
let usePostgres = false;
let supabaseConfig: SupabaseConfig | null = null;

const cakeColumns = `
  id,
  nome AS name,
  ingredientes AS ingredients,
  categoria AS category,
  bolo_base_id AS base_cake_id,
  cobertura_id AS coverage_id,
  preco AS price,
  quantidade_disponivel AS stock_quantity,
  CASE
    WHEN imagem_dados IS NOT NULL THEN '/api/cakes/' || id::text || '/image?v=' || floor(EXTRACT(EPOCH FROM atualizado_em))::bigint::text
    ELSE imagem_url
  END AS image_url,
  ativo AS is_active,
  criado_em AS created_at,
  atualizado_em AS updated_at
`;

const orderColumns = `
  id,
  codigo AS order_code,
  nome_cliente AS customer_name,
  whatsapp_cliente AS customer_phone,
  bloco AS delivery_block,
  apartamento AS delivery_apartment,
  observacoes AS notes,
  forma_pagamento AS payment_method,
  valor_total AS total_amount,
  status,
  criado_em AS created_at,
  atualizado_em AS updated_at
`;

function requirePool(): Pool {
  if (!usePostgres || !pgPool) {
    throw new Error('PostgreSQL indisponível. Operações persistentes foram bloqueadas.');
  }
  return pgPool;
}

function mapCake(row: Record<string, unknown>): Cake {
  return {
    ...(row as unknown as Cake),
    price: Number(row.price),
    stock_quantity: Number(row.stock_quantity)
  };
}

function mapOrder(row: Record<string, unknown>, items: OrderItem[] = []): Order {
  return {
    ...(row as unknown as Order),
    total_amount: Number(row.total_amount),
    items
  };
}

export function hashPassword(password: string, salt = randomBytes(16).toString('hex')): string {
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  if (typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  const [algorithm, salt, expectedHex] = parts;
  // Existing callers may use a custom salt; the hash must always contain 64 bytes.
  if (parts.length !== 3 || algorithm !== 'scrypt' || !salt || salt.length > 128 || !/^[a-f0-9]{128}$/i.test(expectedHex || '')) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function initDatabase(): Promise<{ isPostgres: boolean; message: string }> {
  usePostgres = false;
  supabaseConfig = null;
  try {
    const config = getSupabaseConfig();
    if (config) {
      const health = await supabaseRpc<{ ok: boolean; version?: number }>(config, 'health');
      if (!health?.ok || (health.version ?? 0) < 20) {
        throw new Error('Backend remoto indisponível ou com versão incompatível.');
      }
      if (process.env.ADMIN_INITIAL_PASSWORD) {
        await supabaseRpc(config, 'ensure_admin', {
          username: process.env.ADMIN_INITIAL_USER || 'Admin',
          hash: hashPassword(process.env.ADMIN_INITIAL_PASSWORD)
        });
      }
      supabaseConfig = config;
      usePostgres = true;
      return { isPostgres: true, message: 'Supabase conectado via HTTPS.' };
    }
  } catch (error) {
    return { isPostgres: false, message: error instanceof Error ? error.message : 'Supabase HTTPS indisponível.' };
  }
  const connectionString = process.env.DATABASE_URL;
  const schema = process.env.PGSCHEMA || 'vendas_de_bolo';

  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) {
    throw new Error('PGSCHEMA deve ser um identificador PostgreSQL válido em letras minúsculas.');
  }

  if (!connectionString && !process.env.PGHOST && !process.env.PGDATABASE) {
    return { isPostgres: false, message: 'PostgreSQL não configurado; gravações estão indisponíveis.' };
  }

  if (connectionString && !/^postgres(?:ql)?:\/\//i.test(connectionString)) {
    return {
      isPostgres: false,
      message: 'DATABASE_URL deve conter uma URI postgresql://. Para HTTPS use URL_SUPABASE e SERVICE_ROLE_SUPABASE.'
    };
  }

  try {
    pgPool = new Pool({
      connectionString: connectionString || undefined,
      host: process.env.PGHOST || '127.0.0.1',
      port: Number(process.env.PGPORT) || 5432,
      user: process.env.PGUSER || 'postgres',
      password: process.env.PGPASSWORD || 'postgres',
      database: process.env.PGDATABASE || 'db',
      options: `-c search_path=${schema}`,
      connectionTimeoutMillis: process.env.VERCEL ? 10000 : 3000,
      idleTimeoutMillis: 30000,
      max: process.env.VERCEL ? 2 : 10
    });

    await pgPool.query('SELECT 1');
    usePostgres = true;
    for (const name of ['001_schema_vps.sql', '002_backend_functions_vps.sql']) {
      const sql = (await readFile(resolve(process.cwd(), 'migrations', name), 'utf8'))
        .replaceAll('vendas_de_bolo', schema);
      await pgPool.query(sql);
    }
    await ensureInitialAdmin(pgPool);
    return { isPostgres: true, message: `PostgreSQL conectado no schema ${schema}.` };
  } catch (error) {
    usePostgres = false;
    await pgPool?.end().catch(() => undefined);
    pgPool = null;
    const message = error instanceof Error ? error.message : String(error);
    return { isPostgres: false, message: `PostgreSQL indisponível: ${message}` };
  }
}

async function ensureInitialAdmin(pool: Pool): Promise<void> {
  const password = process.env.ADMIN_INITIAL_PASSWORD;
  if (!password) return;
  const username = process.env.ADMIN_INITIAL_USER || 'Admin';
  await pool.query(
    `INSERT INTO usuarios (nome_usuario, senha_hash)
     VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [username, hashPassword(password)]
  );
}

export function isPostgresActive(): boolean {
  return usePostgres;
}

export async function verifyAdminCredentials(username: string, password: string): Promise<boolean> {
  const hash = await adminPasswordHash(username);
  return hash !== null && verifyPasswordHash(password, hash);
}

export async function adminPasswordChangeRequired(username: string): Promise<boolean> {
  if (supabaseConfig) {
    return (await supabaseRpc<boolean>(supabaseConfig, 'admin_password_change_required', { username })) === true;
  }
  const result = await requirePool().query(
    'SELECT troca_senha_obrigatoria FROM usuarios WHERE lower(nome_usuario) = lower($1) AND ativo = TRUE LIMIT 1',
    [username]
  );
  return result.rows[0]?.troca_senha_obrigatoria === true;
}

async function adminPasswordHash(username: string): Promise<string | null> {
  if (supabaseConfig) {
    return supabaseRpc<string | null>(supabaseConfig, 'admin_hash', { username });
  }
  const result = await requirePool().query(
    'SELECT senha_hash FROM usuarios WHERE lower(nome_usuario) = lower($1) AND ativo = TRUE LIMIT 1',
    [username]
  );
  return result.rows[0]?.senha_hash ?? null;
}

export async function createAdminSession(username: string, password: string, tokenHash: string, ttlSeconds: number): Promise<boolean> {
  const hash = await adminPasswordHash(username);
  if (!hash || !verifyPasswordHash(password, hash)) return false;
  return (await reservationRpc<boolean>('session_create', {
    username, credential_hash: hash, token_hash: tokenHash, ttl_seconds: ttlSeconds
  })) === true;
}

export async function isAdminSessionValid(username: string, tokenHash: string): Promise<boolean> {
  return (await reservationRpc<boolean>('session_valid', { username, token_hash: tokenHash })) === true;
}

export async function revokeAdminSession(tokenHash: string): Promise<void> {
  await reservationRpc('session_revoke', { token_hash: tokenHash });
}

export async function changeAdminPassword(username: string, tokenHash: string, currentPassword: string,
  newPassword: string): Promise<'changed' | 'incorrect' | 'conflict'> {
  const hash = await adminPasswordHash(username);
  if (!hash || !verifyPasswordHash(currentPassword, hash)) return 'incorrect';
  const changed = await reservationRpc<boolean>('password_change', {
    username, token_hash: tokenHash, credential_hash: hash, new_hash: hashPassword(newPassword)
  });
  return changed === true ? 'changed' : 'conflict';
}

export async function isLoginBlocked(key: string): Promise<boolean> {
  if (supabaseConfig) { return supabaseRpc(supabaseConfig, 'login_blocked', { key }); }
  const result = await requirePool().query(
    'SELECT bloqueado_ate > CURRENT_TIMESTAMP AS bloqueado FROM tentativas_login WHERE chave = $1',
    [key]
  );
  return result.rows[0]?.bloqueado === true;
}

export async function registerLoginFailure(key: string, maxAttempts: number): Promise<void> {
  if (supabaseConfig) { await supabaseRpc(supabaseConfig, 'login_failure', { key, maxAttempts }); return; }
  await requirePool().query(
    `INSERT INTO tentativas_login (chave, tentativas, bloqueado_ate)
     VALUES ($1, 1, NULL)
     ON CONFLICT (chave) DO UPDATE SET
       tentativas = CASE
         WHEN tentativas_login.atualizado_em < CURRENT_TIMESTAMP - INTERVAL '15 minutes' THEN 1
         ELSE tentativas_login.tentativas + 1
       END,
       bloqueado_ate = CASE
         WHEN (CASE
           WHEN tentativas_login.atualizado_em < CURRENT_TIMESTAMP - INTERVAL '15 minutes' THEN 1
           ELSE tentativas_login.tentativas + 1
         END) >= $2 THEN CURRENT_TIMESTAMP + INTERVAL '15 minutes'
         ELSE NULL
       END,
       atualizado_em = CURRENT_TIMESTAMP`,
    [key, maxAttempts]
  );
}

export async function clearLoginFailures(key: string): Promise<void> {
  if (supabaseConfig) { await supabaseRpc(supabaseConfig, 'login_clear', { key }); return; }
  await requirePool().query('DELETE FROM tentativas_login WHERE chave = $1', [key]);
}

async function reservationRpc<T>(operation: string, data: Record<string, unknown> = {}): Promise<T> {
  let payload: T;
  if (supabaseConfig) payload = await supabaseRpc<T>(supabaseConfig, operation, data);
  else {
    const schema = process.env.PGSCHEMA || 'vendas_de_bolo';
    const result = await requirePool().query(`SELECT "${schema}".local_backend($1, $2::jsonb) AS result`, [operation, JSON.stringify(data)]);
    payload = result.rows[0].result as T;
  }
  const conflict = payload as { reservation_conflict?: boolean; error?: string } | null;
  if (conflict?.reservation_conflict) {
    throw Object.assign(new Error(conflict.error || 'Há unidades reservadas deste produto.'), { statusCode: 409 });
  }
  const locked = payload as { combination_stock_locked?: boolean; error?: string } | null;
  if (locked?.combination_stock_locked) {
    throw Object.assign(new Error(locked.error || 'O estoque do bolo especial é calculado pelo bolo e pela cobertura.'), { statusCode: 409 });
  }
  return payload;
}

export type ReservationResult = SharedReservationResult<Cake>;

export async function getStoreStatus(): Promise<StoreStatus> {
  return reservationRpc('store_get');
}

export async function setStoreStatus(isOpen: boolean): Promise<StoreStatus> {
  if (typeof isOpen !== 'boolean') throw new Error('Estado da loja inválido.');
  return reservationRpc('store_set', { is_open: isOpen });
}

function reservationHash(token: string): string {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw new Error('Token da sacola inválido.');
  return createHash('sha256').update(token).digest('hex');
}

export async function getCartReservation(token: string): Promise<ReservationResult> {
  return reservationRpc('cart_get', { token_hash: reservationHash(token) });
}

export async function setCartReservation(token: string, items: { cake_id: number; quantity: number }[], expectedVersion: number,
  rateKey: string, renewCakeIds: number[] = []): Promise<ReservationResult> {
  if (!Array.isArray(items) || items.length > 100 || (items.length > 0 && !validOrderItems(items)) ||
    new Set(items.map(item => item.cake_id)).size !== items.length || !Number.isInteger(expectedVersion) || expectedVersion < 0 || expectedVersion > 999999999 ||
    !/^[a-f0-9]{64}$/.test(rateKey) || !Array.isArray(renewCakeIds) || renewCakeIds.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    return { ...(await getCartReservation(token)), success: false, statusCode: 400, error: 'Sacola inválida.' };
  }
  return reservationRpc('cart_set', { token_hash: reservationHash(token), items, expected_version: expectedVersion, rate_key: rateKey, renew_ids: renewCakeIds });
}

export async function getAllCakes(onlyActive = false): Promise<Cake[]> {
  return reservationRpc('cakes', { onlyActive });
}

export async function getCakeById(id: number, onlyActive = false): Promise<Cake | null> {
  return reservationRpc('cake', { id, onlyActive });
}

interface CakeImageInput {
  buffer: Buffer;
  mimeType: string;
}

function encodeImage(image?: CakeImageInput | null) {
  return image ? { hex: image.buffer.toString('hex'), mimeType: image.mimeType } : null;
}

export async function createCake(
  data: Omit<Cake, 'id' | 'created_at' | 'updated_at'>,
  image?: CakeImageInput | null
): Promise<Cake> {
  if (supabaseConfig) return supabaseRpc(supabaseConfig, 'cake_create', { ...data, image: encodeImage(image) });
  const result = await requirePool().query(
    `INSERT INTO bolos (nome, ingredientes, categoria, preco, quantidade_disponivel, imagem_url, ativo, imagem_dados, imagem_tipo, bolo_base_id, cobertura_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING ${cakeColumns}`,
    [
      data.name,
      data.ingredients,
      data.category,
      data.category === 'bolos_cobertura' ? 0 : data.price,
      data.category === 'bolos_cobertura' ? 0 : data.stock_quantity,
      data.image_url,
      data.category === 'bolos_cobertura' ? true : data.is_active,
      image?.buffer || null,
      image?.mimeType || null,
      data.base_cake_id ?? null,
      data.coverage_id ?? null
    ]
  );
  const created = mapCake(result.rows[0]);
  if (created.category !== 'bolos_cobertura') return created;
  return (await getCakeById(created.id)) ?? created;
}

export async function updateCake(id: number, data: Partial<Cake>, image?: CakeImageInput | null): Promise<Cake | null> {
  return reservationRpc('cake_update', { ...data, id, image: encodeImage(image) });
}

export async function getCakeImage(id: number): Promise<{ data: Buffer; mimeType: string } | null> {
  if (supabaseConfig) {
    const image = await supabaseRpc<{ hex: string; mimeType: string } | null>(supabaseConfig, 'cake_image', { id });
    return image ? { data: Buffer.from(image.hex, 'hex'), mimeType: image.mimeType } : null;
  }
  const result = await requirePool().query(
    'SELECT imagem_dados, imagem_tipo FROM bolos WHERE id = $1 AND imagem_dados IS NOT NULL',
    [id]
  );
  if (!result.rows[0]) return null;
  return {
    data: result.rows[0].imagem_dados,
    mimeType: result.rows[0].imagem_tipo
  };
}

export async function updateStock(id: number, newStock: number, reason: string, notes?: string): Promise<Cake | null> {
  return reservationRpc('stock', { id, newStock, reason, notes });
}

export async function deleteCake(id: number): Promise<boolean> {
  if (supabaseConfig) { return supabaseRpc(supabaseConfig, 'cake_delete', { id }); }
  const result = await requirePool().query(
    'DELETE FROM bolos WHERE id = $1',
    [id]
  );
  return (result.rowCount || 0) > 0;
}

export async function createOrder(data: {
  customer_name: string;
  customer_phone: string;
  delivery_block: string;
  delivery_apartment: string;
  notes?: string;
  payment_method: 'pix' | 'credito';
  items: { cake_id: number; quantity: number }[];
  idempotency_key: string;
  rate_key: string;
  reservation_token: string;
  reservation_version: number;
}): Promise<{ order: Order; success: boolean; error?: string; statusCode?: number; replayed?: boolean; cart?: ReservationResult['cart'] }> {
  if (!validOrderItems(data.items) || !validIdempotencyKey(data.idempotency_key) || !/^[a-f0-9]{64}$/.test(data.rate_key) ||
    !/^[A-Za-z0-9_-]{32,128}$/.test(data.reservation_token || '') || !Number.isInteger(data.reservation_version) || data.reservation_version < 0 || data.reservation_version > 999999999) {
    return { order: null as unknown as Order, success: false, error: 'Pedido inválido.', statusCode: 400 };
  }
  const aggregated = new Map<number, number>();
  for (const item of data.items) aggregated.set(item.cake_id, (aggregated.get(item.cake_id) || 0) + item.quantity);
  const fingerprint = createHash('sha256').update(JSON.stringify({
    customer_name: data.customer_name, customer_phone: data.customer_phone,
    delivery_block: data.delivery_block, delivery_apartment: data.delivery_apartment,
    notes: data.notes || '', payment_method: data.payment_method,
    items: [...aggregated].sort((a,b) => a[0] - b[0]),
    reservation_hash: reservationHash(data.reservation_token)
  })).digest('hex');
  const { reservation_token, reservation_version, ...payload } = data;
  return reservationRpc('order_create', { ...payload, token_hash: reservationHash(reservation_token), expected_version: reservation_version, request_hash: fingerprint });
}

export async function getPixSettings(): Promise<PixSettingsStatus> {
  if (supabaseConfig) {
    const result = await supabaseRpc<PixSettingsStatus>(supabaseConfig, 'pix_get');
    return {
      pixConfigured: Boolean(result?.pixConfigured),
      pixKeyHash: typeof result?.pixKeyHash === 'string' && result.pixKeyHash ? result.pixKeyHash : null
    };
  }
  const result = await requirePool().query(
    'SELECT pix_chave_criptografada, pix_chave_hash FROM configuracao_loja WHERE id = TRUE LIMIT 1'
  );
  const row = result.rows[0];
  const configured = Boolean(row?.pix_chave_criptografada && row?.pix_chave_hash);
  return {
    pixConfigured: configured,
    pixKeyHash: configured ? String(row.pix_chave_hash) : null
  };
}

export async function getEncryptedPixKey(): Promise<string | null> {
  if (supabaseConfig) {
    const encrypted = await supabaseRpc<string | null>(supabaseConfig, 'pix_encrypted');
    return typeof encrypted === 'string' && encrypted.trim() ? encrypted : null;
  }
  const result = await requirePool().query(
    'SELECT pix_chave_criptografada FROM configuracao_loja WHERE id = TRUE LIMIT 1'
  );
  const value = result.rows[0]?.pix_chave_criptografada;
  return typeof value === 'string' && value.trim() ? value : null;
}

export async function savePixKey(encrypted: string, hash: string): Promise<PixSettingsStatus> {
  if (supabaseConfig) {
    return supabaseRpc<PixSettingsStatus>(supabaseConfig, 'pix_set', { encrypted, hash });
  }
  await requirePool().query(
    `INSERT INTO configuracao_loja (id, aberta, pix_chave_criptografada, pix_chave_hash, atualizado_em)
     VALUES (TRUE, TRUE, $1, $2, CURRENT_TIMESTAMP)
     ON CONFLICT (id) DO UPDATE SET
       pix_chave_criptografada = EXCLUDED.pix_chave_criptografada,
       pix_chave_hash = EXCLUDED.pix_chave_hash,
       atualizado_em = CURRENT_TIMESTAMP`,
    [encrypted, hash]
  );
  return { pixConfigured: true, pixKeyHash: hash };
}

export async function clearPixKey(): Promise<PixSettingsStatus> {
  if (supabaseConfig) {
    return supabaseRpc<PixSettingsStatus>(supabaseConfig, 'pix_clear');
  }
  await requirePool().query(
    `UPDATE configuracao_loja
     SET pix_chave_criptografada = NULL, pix_chave_hash = NULL, atualizado_em = CURRENT_TIMESTAMP
     WHERE id = TRUE`
  );
  return { pixConfigured: false, pixKeyHash: null };
}

export async function logMensageriaResult(orderId: number, sent: boolean, detail = ''): Promise<void> {
  if (supabaseConfig || !isPostgresActive()) return;
  await requirePool().query(
    `INSERT INTO logs (pedido_id, tipo, descricao)
     VALUES ($1, $2, $3)`,
    [
      orderId,
      sent ? 'mensageria_enviada' : 'mensageria_falhou',
      sent ? 'Notificação do pedido enfileirada na Mensageria.' : `Falha na Mensageria: ${detail.slice(0, 300)}`
    ]
  );
}

export type OrderPeriod = 'today' | `month-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12}` | 'all';

export async function getAllOrders(period: OrderPeriod = 'all'): Promise<Order[]> {
  if (supabaseConfig) { return supabaseRpc(supabaseConfig, 'orders', { period }); }
  const brasiliaToday = `(CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date`;
  const brasiliaDayStart = `(${brasiliaToday} AT TIME ZONE 'America/Sao_Paulo')`;
  const where = period === 'today'
    ? `WHERE criado_em >= ${brasiliaDayStart}
        AND criado_em < ${brasiliaDayStart} + INTERVAL '1 day'`
    : period.startsWith('month-')
      ? `WHERE criado_em >= (
           make_date(EXTRACT(YEAR FROM ${brasiliaToday})::int, ${period.slice(6)}, 1)
           AT TIME ZONE 'America/Sao_Paulo'
         )
         AND criado_em < (
           (
             make_date(EXTRACT(YEAR FROM ${brasiliaToday})::int, ${period.slice(6)}::int, 1)
             + INTERVAL '1 month'
           ) AT TIME ZONE 'America/Sao_Paulo'
         )`
      : period === 'all'
      ? ''
      : '';
  const ordersResult = await requirePool().query(`SELECT ${orderColumns} FROM pedidos ${where} ORDER BY criado_em DESC`);
  if (ordersResult.rows.length === 0) return [];
  const ids = ordersResult.rows.map(row => row.id);
  const itemsResult = await requirePool().query(
    `SELECT id, pedido_id AS order_id, bolo_id AS cake_id, nome_bolo AS cake_name,
      quantidade AS quantity, preco_unitario AS unit_price, subtotal
     FROM itens_pedido WHERE pedido_id = ANY($1::int[]) ORDER BY id`,
    [ids]
  );
  return ordersResult.rows.map(row => mapOrder(
    row,
    itemsResult.rows.filter(item => item.order_id === row.id).map(item => ({
      ...item,
      unit_price: Number(item.unit_price),
      subtotal: Number(item.subtotal)
    }))
  ));
}

export async function deleteOrder(id: number): Promise<boolean> {
  if (supabaseConfig) { return supabaseRpc(supabaseConfig, 'order_delete', { id }); }
  const result = await requirePool().query('DELETE FROM pedidos WHERE id = $1', [id]);
  return (result.rowCount || 0) > 0;
}

export async function updateOrderStatus(id: number, status: Order['status']): Promise<Order | null> {
  if (supabaseConfig) { return supabaseRpc(supabaseConfig, 'order_status', { id, status }); }
  const result = await requirePool().query(
    `UPDATE pedidos SET status = $1, atualizado_em = CURRENT_TIMESTAMP WHERE id = $2 RETURNING ${orderColumns}`,
    [status, id]
  );
  if (!result.rows[0]) return null;
  const orders = await getAllOrders();
  return orders.find(order => order.id === id) || null;
}

export async function getStats(): Promise<AppStats> {
  const cakes = await getAllCakes();
  const orders = await getAllOrders();
  return {
    totalCakes: cakes.length,
    activeCakes: cakes.filter(cake => cake.is_active).length,
    totalUnitsInStock: cakes.reduce((total, cake) => total + (cake.is_active ? cake.stock_quantity : 0), 0),
    lowStockCount: cakes.filter(cake => cake.is_active && cake.stock_quantity <= 2).length,
    pendingOrdersCount: orders.filter(order => order.status === 'pendente').length,
    totalOrdersCount: orders.length,
    estimatedRevenue: orders.filter(order => order.status !== 'cancelado').reduce((total, order) => total + order.total_amount, 0)
  };
}

export interface AnnualSalesStats {
  year: number;
  months: { month: number; total: number; orders: number }[];
  topCakes: { cake_name: string; quantity: number; total: number }[];
}

export async function getAnnualSalesStats(year: number): Promise<AnnualSalesStats> {
  if (supabaseConfig) { return supabaseRpc(supabaseConfig, 'annual', { year }); }
  const pool = requirePool();
  const monthsResult = await pool.query(
    `SELECT EXTRACT(MONTH FROM criado_em)::int AS month,
       COALESCE(SUM(valor_total), 0)::numeric AS total,
       COUNT(*)::int AS orders
     FROM pedidos
     WHERE criado_em >= make_date($1, 1, 1)
       AND criado_em < make_date($1 + 1, 1, 1)
     GROUP BY 1
     ORDER BY 1`,
    [year]
  );
  const topCakesResult = await pool.query(
    `SELECT nome_bolo AS cake_name,
       SUM(quantidade)::int AS quantity,
       COALESCE(SUM(subtotal), 0)::numeric AS total
     FROM itens_pedido
     JOIN pedidos ON pedidos.id = itens_pedido.pedido_id
     WHERE pedidos.criado_em >= make_date($1, 1, 1)
     AND pedidos.criado_em < make_date($1 + 1, 1, 1)
     GROUP BY nome_bolo
     ORDER BY quantity DESC, total DESC
     LIMIT 10`,
    [year]
  );

  const monthMap = new Map(monthsResult.rows.map(row => [
    Number(row.month),
    { month: Number(row.month), total: Number(row.total), orders: Number(row.orders) }
  ]));

  return {
    year,
    months: Array.from({ length: 12 }, (_, index) => monthMap.get(index + 1) || {
      month: index + 1,
      total: 0,
      orders: 0
    }),
    topCakes: topCakesResult.rows.map(row => ({
      cake_name: row.cake_name,
      quantity: Number(row.quantity),
      total: Number(row.total)
    }))
  };
}
