import { isItemCategory } from '../shared/categories.js';
import { normalizePromoTag } from '../shared/promo-tag.js';
import { validNewAdminPassword, ADMIN_PASSWORD_HELP } from '../shared/admin-password.js';
import { createHmac, randomBytes } from 'crypto';
import { positiveId, finiteNumber, validOrderItems, validIdempotencyKey, validReservationToken, MAX_PRICE, MAX_STOCK } from './_validation.js';
import { databaseReadiness } from './_database-ready.js';
import express, { Router, Request, Response, NextFunction } from 'express';
import {
  getStoreStatus,
  setStoreStatus,
  getCartReservation,
  setCartReservation,
  getAllCakes,
  getCakeById,
  getCakeImage,
  createCake,
  updateCake,
  updateStock,
  deleteCake,
  createOrder,
  getAllOrders,
  OrderPeriod,
  deleteOrder,
  updateOrderStatus,
  getStats,
  getAnnualSalesStats,
  initDatabase,
  isPostgresActive,
  adminPasswordChangeRequired,
  getPixSettings,
  getEncryptedPixKey,
  savePixKey,
  clearPixKey,
  logMensageriaResult,
  createAdminSession,
  isAdminSessionValid,
  revokeAdminSession,
  changeAdminPassword,
  isLoginBlocked,
  registerLoginFailure,
  clearLoginFailures
} from './_db.js';
import { OrderStatus } from './_types.js';
import { parseImageDataUrl } from './_image.js';
import { createSessionToken, readCookie, verifySessionToken, sessionTokenHash } from './_auth.js';
import { encryptPixKey, decryptPixKey } from './_crypto.js';
import { buildOrderPixPayload } from './_pix.js';
import { notifyOrderCreated, type MensageriaResult } from './_mensageria.js';

export const apiRouter = Router();

const SESSION_TTL_SECONDS = 8 * 60 * 60;
const developmentSessionSecret = randomBytes(32).toString('hex');

function sessionSecret(): string {
  const configured = process.env.ADMIN_SESSION_SECRET || '';
  if (configured.length >= 32) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('ADMIN_SESSION_SECRET deve ter pelo menos 32 caracteres em produção.');
  }
  return developmentSessionSecret;
}

function sessionCookieName(): string {
  return process.env.NODE_ENV === 'production' ? '__Host-delicias_admin' : 'delicias_admin';
}

function requestOrigin(req: Request): string {
  const forwardedHost = (req.header('x-forwarded-host') || '').split(',')[0].trim();
  const forwardedProto = (req.header('x-forwarded-proto') || '').split(',')[0].trim();
  const host = forwardedHost || req.header('host') || '';
  const protocol = forwardedProto || req.protocol;
  return `${protocol}://${host}`;
}

function requireSameOrigin(req: Request, res: Response, next: NextFunction): void {
  const origin = req.header('origin');
  if (!origin || origin !== requestOrigin(req)) {
    res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
    return;
  }
  next();
}

function loginAttemptKeys(req: Request, username: string): { key: string; limit: number }[] {
  const normalizedUser = username.toLocaleLowerCase('pt-BR');
  const hash = (value: string) => createHmac('sha256', sessionSecret()).update(value).digest('hex');
  return [
    { key: hash(`ip-user|${req.ip}|${normalizedUser}`), limit: 5 },
    { key: hash(`user|${normalizedUser}`), limit: 20 }
  ];
}

async function getAdminSession(req: Request) {
  const token = readCookie(req.header('cookie'), sessionCookieName());
  const payload = token ? verifySessionToken(token, sessionSecret()) : null;
  if (!token || !payload || !await isAdminSessionValid(payload.sub, sessionTokenHash(token))) return null;
  return { token, payload };
}

async function isAdminRequest(req: Request) {
  return (await getAdminSession(req)) !== null;
}

async function requireAdminAccess(req: Request, res: Response, next: NextFunction, allowPasswordChange = false): Promise<void> {
  let session: Awaited<ReturnType<typeof getAdminSession>> = null;
  try { session = await getAdminSession(req); }
  catch {
    res.status(503).json({ error: 'Não foi possível validar a sessão administrativa.' });
    return;
  }
  if (!session) {
    res.status(401).json({ error: 'Acesso administrativo não autorizado.' });
    return;
  }
  if (session.payload.mustChangePassword && !allowPasswordChange && req.path !== '/auth/logout') {
    res.status(428).json({ error: 'Troque a senha temporária antes de acessar a administração.', mustChangePassword: true });
    return;
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.header('origin');
    if (!origin || origin !== requestOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
  }
  res.setHeader('Cache-Control', 'no-store');
  next();
}

async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  return requireAdminAccess(req, res, next);
}

async function requireAdminPasswordChange(req: Request, res: Response, next: NextFunction): Promise<void> {
  return requireAdminAccess(req, res, next, true);
}

// Função auxiliar para sanitizar strings e prevenir XSS/injeção
function sanitize(input: unknown, maxLength = 255): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLength);
}

function sanitizeIngredients(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((item): item is string => typeof item === 'string')
    .map(item => sanitize(item, 100))
    .filter(Boolean)
    .slice(0, 30);
}

// ==============================================================================
// STATUS E SAÚDE DO BACKEND
// ==============================================================================
apiRouter.get('/health', async (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    database: isPostgresActive() ? 'PostgreSQL (Ativo)' : 'Indisponível',
    timestamp: new Date().toISOString()
  });
});

apiRouter.post('/auth/login', requireSameOrigin, async (req: Request, res: Response) => {
  try {
    const username = sanitize(req.body?.username, 60);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password || password.length > 256) {
      res.status(400).json({ error: 'Informe usuário e senha válidos (senha com até 256 caracteres).' });
      return;
    }
    const attemptKeys = loginAttemptKeys(req, username || 'desconhecido');

    if ((await Promise.all(attemptKeys.map(item => isLoginBlocked(item.key)))).some(Boolean)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde 15 minutos.' });
      return;
    }

    const mustChangePassword = await adminPasswordChangeRequired(username);
    const token = createSessionToken(username, sessionSecret(), SESSION_TTL_SECONDS, Date.now(), mustChangePassword);
    const valid = await createAdminSession(username, password, sessionTokenHash(token), SESSION_TTL_SECONDS);
    if (!valid) {
      await Promise.all(attemptKeys.map(item => registerLoginFailure(item.key, item.limit)));
      res.status(401).json({ error: 'Usuário ou senha inválidos.' });
      return;
    }

    await Promise.all(attemptKeys.map(item => clearLoginFailures(item.key)));
    const previousToken = readCookie(req.header('cookie'), sessionCookieName());
    if (previousToken && verifySessionToken(previousToken, sessionSecret())) {
      await revokeAdminSession(sessionTokenHash(previousToken));
    }
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader(
      'Set-Cookie',
      `${sessionCookieName()}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/${secure}`
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({ authenticated: true, expiresIn: SESSION_TTL_SECONDS, mustChangePassword });
  } catch (err) {
    console.error('Erro no login administrativo:', err);
    res.status(503).json({ error: 'Acesso administrativo temporariamente indisponível.' });
  }
});

apiRouter.get('/auth/session', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const session = await getAdminSession(req);
    res.json({ authenticated: Boolean(session), mustChangePassword: Boolean(session?.payload.mustChangePassword) });
  }
  catch { res.status(503).json({ authenticated: false, error: 'Não foi possível validar a sessão administrativa.' }); }
});

apiRouter.post('/auth/logout', requireAdmin, async (req: Request, res: Response) => {
  try {
    await revokeAdminSession(sessionTokenHash(readCookie(req.header('cookie'), sessionCookieName())));
  } catch {
    res.status(503).json({ error: 'Não foi possível encerrar a sessão. Tente novamente.' });
    return;
  }
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${sessionCookieName()}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`
  );
  res.status(204).end();
});

apiRouter.post('/auth/password', requireAdminPasswordChange, async (req: Request, res: Response) => {
  const { currentPassword, newPassword, confirmPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > 256 ||
    !validNewAdminPassword(newPassword) ||
    typeof confirmPassword !== 'string' || newPassword !== confirmPassword || newPassword === currentPassword) {
    res.status(400).json({ error: `Informe a senha atual e confirme uma nova senha diferente. ${ADMIN_PASSWORD_HELP}` });
    return;
  }
  try {
    const token = readCookie(req.header('cookie'), sessionCookieName());
    const payload = verifySessionToken(token, sessionSecret());
    if (!payload) { res.status(401).json({ error: 'Sessão inválida. Entre novamente.' }); return; }
    const attemptKeys = loginAttemptKeys(req, 'password-change|' + payload.sub);
    if ((await Promise.all(attemptKeys.map(item => isLoginBlocked(item.key)))).some(Boolean)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde 15 minutos.' }); return;
    }
    const result = await changeAdminPassword(payload.sub, sessionTokenHash(token), currentPassword, newPassword);
    if (result === 'incorrect') {
      await Promise.all(attemptKeys.map(item => registerLoginFailure(item.key, item.limit)));
      res.status(401).json({ error: 'Senha atual incorreta.' }); return;
    }
    if (result === 'conflict') {
      res.status(409).json({ error: 'A sessão ou a senha foi alterada. Entre novamente.' }); return;
    }
    await Promise.all(attemptKeys.map(item => clearLoginFailures(item.key))).catch(() => {
      console.warn('Senha alterada; limpeza das tentativas de acesso indisponível.');
    });
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${sessionCookieName()}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`);
    res.status(204).end();
  } catch {
    res.status(503).json({ error: 'Não foi possível trocar a senha. Tente novamente.' });
  }
});

// ==============================================================================
// ROTAS DE BOLOS (CATÁLOGO & ESTOQUE)
// ==============================================================================

apiRouter.get('/store/status', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try { res.json({ store: await getStoreStatus() }); }
  catch { res.status(503).json({ error: 'Não foi possível consultar o status da loja.' }); }
});

apiRouter.put('/store/status', requireAdmin, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (typeof req.body?.is_open !== 'boolean') {
    res.status(400).json({ error: 'Informe se a loja está aberta ou fechada.' }); return;
  }
  try { res.json({ store: await setStoreStatus(req.body.is_open) }); }
  catch { res.status(503).json({ error: 'Não foi possível alterar o status da loja.' }); }
});

apiRouter.get('/pix/status', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const settings = await getPixSettings();
    res.json({ pixConfigured: Boolean(settings.pixConfigured) });
  } catch {
    res.status(503).json({ error: 'Não foi possível consultar o status do PIX.' });
  }
});

apiRouter.get('/admin/pix', requireAdmin, async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    res.json(await getPixSettings());
  } catch {
    res.status(503).json({ error: 'Não foi possível consultar a configuração do PIX.' });
  }
});

apiRouter.put('/admin/pix', requireAdmin, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const rawPixKey = typeof req.body?.pixKey === 'string' ? req.body.pixKey : '';
  try {
    const { encrypted, hash } = encryptPixKey(rawPixKey);
    const status = await savePixKey(encrypted, hash);
    res.json({ ...status, message: 'Chave PIX salva com criptografia.' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Não foi possível salvar a chave PIX.';
    const statusCode = /inválid|caracteres/i.test(message) ? 400 : 503;
    res.status(statusCode).json({ error: message });
  }
});

apiRouter.delete('/admin/pix', requireAdmin, async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const status = await clearPixKey();
    res.json({ ...status, message: 'Chave PIX removida.' });
  } catch {
    res.status(503).json({ error: 'Não foi possível remover a chave PIX.' });
  }
});

// Reservas temporárias pertencem ao segredo da sacola, nunca ao IP ou a um ID público.
apiRouter.get('/cart/reservation', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const token = req.header('X-Cart-Token');
  if (!validReservationToken(token)) {
    res.status(400).json({ error: 'Identificação da sacola inválida.' }); return;
  }
  try {
    const result = await getCartReservation(token);
    res.status(result.success ? 200 : result.statusCode || 400).json(result);
  } catch {
    res.status(503).json({ error: 'Não foi possível consultar a reserva. Tente novamente.' });
  }
});

apiRouter.post('/cart/reservation', requireSameOrigin, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const token = req.header('X-Cart-Token');
  const items = req.body?.items;
  const version = req.body?.version;
  const renewIds = req.body?.renew_ids ?? [];
  if (!validReservationToken(token) || !Array.isArray(items) || (items.length > 0 && !validOrderItems(items))
    || !Number.isInteger(version) || version < 0 || version > 999999999
    || !Array.isArray(renewIds) || renewIds.length > 100 || new Set(renewIds).size !== renewIds.length
    || renewIds.some(id => typeof id !== 'number' || positiveId(id) === null || !items.some(item => item.cake_id === id))) {
    res.status(400).json({ error: 'Dados da reserva inválidos.' }); return;
  }
  const rateKey = createHmac('sha256', sessionSecret()).update('cart-ip|' + req.ip).digest('hex');
  try {
    const result = await setCartReservation(token, items, version, rateKey, renewIds);
    res.status(result.success ? 200 : result.statusCode || 400).json(result);
  } catch {
    res.status(503).json({ error: 'Não foi possível atualizar a reserva. Confira a sacola antes de tentar novamente.' });
  }
});

// Listagem pública para clientes (apenas ativos) ou completa para admin
apiRouter.get('/cakes', async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const onlyActive = req.query.all !== 'true' || !(await isAdminRequest(req));
    const [allCakes, store] = await Promise.all([getAllCakes(onlyActive), getStoreStatus()]);
    let cakes = allCakes;
    if (onlyActive) {
      const byId = new Map(allCakes.map(cake => [cake.id, cake]));
      const combinations = allCakes.filter(cake => cake.category === 'bolos_cobertura' && cake.is_active);
      cakes = allCakes.filter(cake => cake.category !== 'coberturas' && cake.category !== 'bolos_cobertura' && cake.is_active).map(base => {
        const coverageOptions = base.category === 'comum' ? combinations.flatMap(combo => {
          const coverage = combo.coverage_id ? byId.get(combo.coverage_id) : undefined;
          if (combo.base_cake_id !== base.id || !coverage?.is_active) return [];
          const available = Math.max(0, Math.min(combo.stock_quantity, base.stock_quantity, coverage.stock_quantity));
          if (available <= 0) return [];
          return [{
            id: combo.id,
            name: combo.name,
            image_url: combo.image_url,
            promo_tag: combo.promo_tag || '',
            price: Math.round((base.price + coverage.price) * 100) / 100,
            stock_quantity: available,
            ingredients: [...new Set([...base.ingredients, ...coverage.ingredients])],
            base_cake_id: base.id,
            coverage_id: coverage.id,
            coverage_name: coverage.name
          }];
        }) : undefined;
        return { ...base, ...(coverageOptions ? { coverage_options: coverageOptions } : {}) };
      });
    }
    res.json({ cakes, store, isPostgres: isPostgresActive() });
  } catch (err) {
    console.error('Erro ao buscar bolos:', err);
    res.status(500).json({ error: 'Erro ao listar bolos.' });
  }
});

apiRouter.get('/cakes/:id/image', async (req: Request, res: Response) => {
  try {
    const id = positiveId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const isAdmin = await isAdminRequest(req);
    const cake = await getCakeById(id, !isAdmin);
    if (!cake || cake.category === 'coberturas' && !isAdmin || (!cake.is_active && !isAdmin)) {
      res.status(404).json({ error: 'Imagem não encontrada.' });
      return;
    }
    const image = await getCakeImage(id);
    if (!image) {
      res.status(404).json({ error: 'Imagem não encontrada.' });
      return;
    }
    res.setHeader('Content-Type', image.mimeType);
    res.setHeader('Cache-Control', 'no-store');
    res.send(image.data);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao carregar imagem.' });
  }
});

// Buscar bolo individual
apiRouter.get('/cakes/:id', async (req: Request, res: Response) => {
  try {
    const id = positiveId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const isAdmin = await isAdminRequest(req);
    const cake = await getCakeById(id, !isAdmin);
    if (!cake || (cake.category === 'coberturas' && !isAdmin) || (!cake.is_active && !isAdmin)) {
      res.status(404).json({ error: 'Bolo não encontrado.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ cake });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar bolo.' });
  }
});

// Criar novo bolo (Admin)
apiRouter.post('/cakes', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { name, ingredients, category, price, stock_quantity, image_data_url, base_cake_id, coverage_id, promo_tag } = req.body;

    const sanitizedName = sanitize(name, 100);
    if (!sanitizedName) {
      res.status(400).json({ error: 'O nome do bolo é obrigatório.' });
      return;
    }

    if (category !== undefined && !isItemCategory(category)) {
      res.status(400).json({ error: 'Categoria inválida.' }); return;
    }
    const validCategory = category === undefined ? 'comum' : category;
    let baseCakeId: number | undefined;
    let coverageId: number | undefined;
    let finalIngredients = sanitizeIngredients(ingredients);
    if (validCategory === 'bolos_cobertura') {
      baseCakeId = positiveId(base_cake_id) ?? undefined;
      coverageId = positiveId(coverage_id) ?? undefined;
      if (!baseCakeId || !coverageId) { res.status(400).json({ error: 'Selecione um bolo e uma cobertura válidos.' }); return; }
      const [base, coverage] = await Promise.all([getCakeById(baseCakeId), getCakeById(coverageId)]);
      if (!base || base.category !== 'comum' || !coverage || coverage.category !== 'coberturas') {
        res.status(400).json({ error: 'A combinação precisa usar um bolo comum e uma cobertura cadastrada.' }); return;
      }
      finalIngredients = [...new Set([...base.ingredients, ...coverage.ingredients])];
    }
    const isCombination = validCategory === 'bolos_cobertura';
    const numPrice = isCombination ? 0 : finiteNumber(price, MAX_PRICE);
    const numStock = isCombination ? 0 : stock_quantity === undefined ? 1 : finiteNumber(stock_quantity, MAX_STOCK, true);

    if (numPrice === null || numStock === null) {
      res.status(400).json({ error: 'Preço ou estoque inválido.' });
      return;
    }

    const promoTag = normalizePromoTag(validCategory, promo_tag);
    if (promoTag.error) { res.status(400).json({ error: promoTag.error }); return; }

    const image = parseImageDataUrl(image_data_url);

    const newCake = await createCake({
      name: sanitizedName,
      ingredients: finalIngredients,
      category: validCategory,
      price: numPrice,
      stock_quantity: numStock,
      image_url: '',
      is_active: true,
      base_cake_id: baseCakeId,
      coverage_id: coverageId,
      promo_tag: promoTag.value
    }, image);

    res.status(201).json({ cake: newCake, message: 'Item cadastrado com sucesso!' });
  } catch (err) {
    console.error('Erro ao cadastrar bolo:', err);
    const isImageError = err instanceof Error && /imagem|arquivo/i.test(err.message);
    if (err instanceof Error && 'statusCode' in err && err.statusCode === 409) { res.status(409).json({ error: 'Há unidades reservadas. Aguarde a expiração antes de reduzir o estoque.' }); return; }
    res.status(isImageError ? 400 : 500).json({
      error: isImageError ? err.message : 'Falha ao cadastrar bolo.'
    });
  }
});

// Atualizar informações gerais do bolo (Admin)
apiRouter.put('/cakes/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = positiveId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }

    const { name, ingredients, category, price, stock_quantity, image_data_url, is_active, base_cake_id, coverage_id, promo_tag } = req.body;
    const existing = await getCakeById(id);
    if (!existing) {
      res.status(404).json({ error: 'Bolo não encontrado.' });
      return;
    }
    const nextCategory = category ?? existing.category;
    const isCombination = nextCategory === 'bolos_cobertura';
    const updateData: Record<string, unknown> = {};

    if (name !== undefined) {
      const cleanName = sanitize(name, 100);
      if (!cleanName) { res.status(400).json({ error: 'Nome inválido.' }); return; }
      updateData.name = cleanName;
    }
    if (ingredients !== undefined) updateData.ingredients = sanitizeIngredients(ingredients);
    if (category !== undefined) {
      if (!isItemCategory(category)) {
        res.status(400).json({ error: 'Categoria inválida.' });
        return;
      }
      updateData.category = category;
      if (category !== 'bolos_cobertura') {
        updateData.base_cake_id = null;
        updateData.coverage_id = null;
      }
    }
    if (category === 'bolos_cobertura' || base_cake_id !== undefined || coverage_id !== undefined) {
      const nextBaseId = positiveId(base_cake_id) ?? (category === undefined ? undefined : null);
      const nextCoverageId = positiveId(coverage_id) ?? (category === undefined ? undefined : null);
      if (nextBaseId === null || nextCoverageId === null || nextBaseId === undefined || nextCoverageId === undefined) {
        res.status(400).json({ error: 'Selecione um bolo e uma cobertura válidos.' }); return;
      }
      const [base, coverage] = await Promise.all([getCakeById(nextBaseId), getCakeById(nextCoverageId)]);
      if (!base || base.category !== 'comum' || !coverage || coverage.category !== 'coberturas') {
        res.status(400).json({ error: 'A combinação precisa usar um bolo comum e uma cobertura cadastrada.' }); return;
      }
      updateData.base_cake_id = nextBaseId;
      updateData.coverage_id = nextCoverageId;
      updateData.ingredients = [...new Set([...base.ingredients, ...coverage.ingredients])];
    }
    if (isCombination) {
      updateData.price = 0;
      updateData.stock_quantity = 0;
      updateData.is_active = true;
    } else {
      if (price !== undefined) {
        const value = finiteNumber(price, MAX_PRICE);
        if (value === null) { res.status(400).json({ error: 'Preço inválido.' }); return; }
        updateData.price = value;
      }
      if (stock_quantity !== undefined) {
        const value = finiteNumber(stock_quantity, MAX_STOCK, true);
        if (value === null) { res.status(400).json({ error: 'Estoque inválido.' }); return; }
        updateData.stock_quantity = value;
      }
      if (is_active !== undefined) {
        if (typeof is_active !== 'boolean') { res.status(400).json({ error: 'Estado ativo inválido.' }); return; }
        updateData.is_active = is_active;
      }
    }

    if (!isCombination) {
      updateData.promo_tag = '';
    } else if (promo_tag !== undefined || existing.category !== 'bolos_cobertura') {
      const promoTag = normalizePromoTag(nextCategory, promo_tag);
      if (promoTag.error) { res.status(400).json({ error: promoTag.error }); return; }
      updateData.promo_tag = promoTag.value;
    }

    const image = parseImageDataUrl(image_data_url);

    const updated = await updateCake(id, updateData, image);
    if (!updated) {
      res.status(404).json({ error: 'Bolo não encontrado.' });
      return;
    }

    res.json({ cake: updated, message: 'Bolo atualizado com sucesso!' });
  } catch (err) {
    const isImageError = err instanceof Error && /imagem|arquivo/i.test(err.message);
    if (err instanceof Error && 'statusCode' in err && err.statusCode === 409) { res.status(409).json({ error: 'Há unidades reservadas. Aguarde a expiração antes de reduzir o estoque.' }); return; }
    res.status(isImageError ? 400 : 500).json({
      error: isImageError ? err.message : 'Falha ao atualizar bolo.'
    });
  }
});

// Ajuste rápido de estoque (Admin)
apiRouter.patch('/cakes/:id/stock', requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = positiveId(req.params.id);
    const { new_stock, reason, notes } = req.body;

    const stock = finiteNumber(new_stock, MAX_STOCK, true);
    if (id === null || stock === null) {
      res.status(400).json({ error: 'Estoque numérico inválido.' });
      return;
    }

    const current = await getCakeById(id);
    if (current?.category === 'bolos_cobertura') {
      res.status(409).json({ error: 'O estoque do bolo especial é calculado pelo bolo e pela cobertura.' });
      return;
    }

    const updated = await updateStock(
      id,
      stock,
      sanitize(reason, 40) || 'ajuste_manual',
      sanitize(notes, 200) || 'Ajuste rápido pelo painel administrativo'
    );

    if (!updated) {
      res.status(404).json({ error: 'Bolo não encontrado.' });
      return;
    }

    res.json({ cake: updated, message: `Estoque de "${updated.name}" atualizado para ${updated.stock_quantity} unidades.` });
  } catch (err) {
    if (err instanceof Error && 'statusCode' in err && err.statusCode === 409) { res.status(409).json({ error: 'Há unidades reservadas. Aguarde a expiração antes de reduzir o estoque.' }); return; }
    res.status(500).json({ error: 'Falha ao ajustar estoque.' });
  }
});

// Exclusão permanente de sabor (Admin); o histórico dos pedidos fica preservado.
apiRouter.delete('/cakes/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = positiveId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }

    const success = await deleteCake(id);
    if (!success) {
      res.status(404).json({ error: 'Bolo não encontrado.' });
      return;
    }

    res.json({ message: 'Sabor excluído permanentemente do catálogo.' });
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
    if (code === '23503') {
      res.status(409).json({ error: 'Não foi possível excluir este sabor sem preservar os pedidos vinculados.' });
      return;
    }
    res.status(500).json({ error: 'Falha ao excluir sabor permanentemente.' });
  }
});

// ==============================================================================
// ROTAS DE PEDIDOS (ORDERS)
// ==============================================================================

// Criar pedido (Cliente) -> Dedução de estoque e geração do PIX no backend
apiRouter.post('/orders', async (req: Request, res: Response) => {
  try {
    const { customer_name, customer_phone, delivery_block, delivery_apartment, notes, payment_method, items } = req.body;

    const cleanName = sanitize(customer_name, 100);
    const cleanPhone = sanitize(customer_phone, 30).replace(/\D/g, '');

    if (!cleanName || !cleanPhone) {
      res.status(400).json({ error: 'Nome e telefone são obrigatórios para confirmar o pedido.' });
      return;
    }

    if (!/^27\d{8,9}$/.test(cleanPhone)) {
      res.status(400).json({ error: 'Informe um WhatsApp válido do Espírito Santo com DDD 27.' });
      return;
    }

    if (!validOrderItems(items)) {
      res.status(400).json({ error: 'Informe de 1 a 100 itens com IDs e quantidades inteiras positivas.' });
      return;
    }

    if (payment_method !== 'pix' && payment_method !== 'credito') {
      res.status(400).json({ error: 'Selecione PIX ou Débito/crédito por aproximação como forma de pagamento.' });
      return;
    }

    const cleanBlock = sanitize(delivery_block, 30);
    const cleanApartment = sanitize(delivery_apartment, 30);

    if (!cleanBlock || !cleanApartment) {
      res.status(400).json({ error: 'Bloco e apartamento são obrigatórios para a entrega.' });
      return;
    }

    const idempotencyKey = req.header('Idempotency-Key');
    if (!validIdempotencyKey(idempotencyKey)) {
      res.status(400).json({ error: 'Chave de confirmação inválida. Atualize a página e tente novamente.' }); return;
    }
    const reservationToken = req.header('X-Cart-Token');
    const reservationVersion = req.body?.reservation_version;
    if (!validReservationToken(reservationToken) || !Number.isInteger(reservationVersion) || reservationVersion < 0 || reservationVersion > 999999999) {
      res.status(400).json({ error: 'Confira a reserva dos itens na sacola antes de confirmar.' }); return;
    }
    const rateKey = createHmac('sha256', sessionSecret()).update('order-ip|' + req.ip).digest('hex');

    let decryptedPixKey: string | null = null;
    if (payment_method === 'pix') {
      try {
        const encryptedPixKey = await getEncryptedPixKey();
        if (encryptedPixKey) decryptedPixKey = decryptPixKey(encryptedPixKey);
      } catch {
        res.status(503).json({ error: 'Não foi possível preparar o pagamento PIX. Tente novamente em instantes.' });
        return;
      }
    }

    // Criar o pedido (valida estoque internamente e deduz)
    const result = await createOrder({
      customer_name: cleanName,
      customer_phone: cleanPhone,
      delivery_block: cleanBlock,
      delivery_apartment: cleanApartment,
      notes: sanitize(notes, 300),
      payment_method,
      items,
      idempotency_key: idempotencyKey,
      rate_key: rateKey,
      reservation_token: reservationToken,
      reservation_version: reservationVersion
    });

    if (!result.success || !result.order) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Não foi possível processar o pedido.' });
      return;
    }

    const order = result.order;
    if (order.payment_method === 'pix') {
      if (decryptedPixKey) {
        const pix = buildOrderPixPayload(decryptedPixKey, order.id, order.total_amount);
        order.pix_payload = pix.pix_payload;
        order.pix_txid = pix.pix_txid;
      } else {
        order.pix_payload = null;
        order.pix_txid = null;
      }
    }

    if (result.replayed) {
      res.status(200).json({ order, message: 'Reserva já confirmada.' });
      return;
    }

    res.status(201).json({
      order,
      message: 'Reserva confirmada! Em breve o vendedor entrará em contato pelo WhatsApp para informar o prazo de entrega.'
    });
    void notifyOrderCreated(order)
      .then(async (result: MensageriaResult) => {
        if (result.skipped) return;
        if (result.sent) console.log(`[Mensageria] Pedido #${order.order_code} enfileirado.`);
        else console.error(`[Mensageria] Pedido #${order.order_code} não notificado: ${result.error || result.status || 'falha'}`);
        await logMensageriaResult(order.id, result.sent, result.error || (result.status ? `HTTP ${result.status}` : ''));
      })
      .catch(() => {
        console.error('[Mensageria] Falha ao registrar o resultado da notificação; pedido preservado.');
      });
  } catch (err) {
    console.error('Erro ao criar pedido:', err);
    res.status(500).json({ error: 'Erro interno ao registrar pedido.' });
  }
});

// Listar todos os pedidos (Admin)
apiRouter.get('/orders', requireAdmin, async (req: Request, res: Response) => {
  try {
    const requestedPeriod = String(req.query.period || 'today');
    const validMonthPeriod = /^month-(?:[1-9]|1[0-2])$/.test(requestedPeriod);
    const period = requestedPeriod === 'today' || requestedPeriod === 'all' || validMonthPeriod
      ? requestedPeriod as OrderPeriod
      : 'today';
    const orders = await getAllOrders(period);
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar pedidos.' });
  }
});

apiRouter.delete('/orders/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = positiveId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }

    const deleted = await deleteOrder(id);
    if (!deleted) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }

    res.status(204).end();
  } catch (err) {
    if (err instanceof Error && 'statusCode' in err && err.statusCode === 409) {
      res.status(409).json({ error: err.message });
      return;
    }
    console.error('Erro ao excluir pedido:', err);
    res.status(500).json({ error: 'Erro ao excluir pedido.' });
  }
});

// Atualizar status do pedido (Admin)
apiRouter.patch('/orders/:id/status', requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = positiveId(req.params.id);
    const { status } = req.body;
    if (id === null) { res.status(400).json({ error: 'ID inválido.' }); return; }

    const validStatuses: OrderStatus[] = ['pendente', 'confirmado', 'preparando', 'pronto', 'entregue', 'cancelado'];
    if (!validStatuses.includes(status)) {
      res.status(400).json({ error: 'Status de pedido inválido.' });
      return;
    }

    const updated = await updateOrderStatus(id, status);
    if (!updated) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }

    res.json({
      order: updated,
      message: `Status do pedido #${updated.order_code} alterado para ${status}.`
    });
  } catch (err) {
    if (err instanceof Error && 'statusCode' in err && err.statusCode === 409) {
      res.status(409).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Erro ao alterar status do pedido.' });
  }
});

// ==============================================================================
// ESTATÍSTICAS E CONFIGURAÇÃO
// ==============================================================================

apiRouter.get('/stats', requireAdmin, async (req: Request, res: Response) => {
  try {
    const stats = await getStats();
    res.json({ stats });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao calcular estatísticas.' });
  }
});

apiRouter.get('/dashboard', requireAdmin, async (req: Request, res: Response) => {
  try {
    const requestedYear = Number(req.query.year);
    const year = Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 2100
      ? requestedYear
      : new Date().getFullYear();
    res.json({ dashboard: await getAnnualSalesStats(year) });
  } catch (err) {
    console.error('Erro ao buscar dados do dashboard:', err);
    res.status(500).json({ error: 'Erro ao calcular dados do dashboard.' });
  }
});

const app = express();
export const ensureDatabase = databaseReadiness(initDatabase);

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});
export async function requireDatabase(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const database = await ensureDatabase();
    if (!database.isPostgres) {
      res.status(503).json({ error: database.message });
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
}
app.use(requireDatabase);
app.use((req, _res, next) => {
  const route = typeof req.query.route === 'string' ? req.query.route : '';
  if (route) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(req.query)) {
      if (key === 'route') continue;
      if (Array.isArray(value)) value.forEach(item => query.append(key, String(item)));
      else if (value !== undefined) query.set(key, String(value));
    }
    req.url = `/${route}${query.size ? `?${query.toString()}` : ''}`;
  }
  next();
});
app.use('/', apiRouter);
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Falha na função da API:', error);
  res.status(500).json({ error: 'Falha interna na API.' });
});

export default app;
