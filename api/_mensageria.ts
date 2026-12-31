import type { Order } from './_types.js';

export interface MensageriaResult {
  sent: boolean;
  skipped?: boolean;
  status?: number;
  error?: string;
}

export type MensageriaOrder = Pick<
  Order,
  'id' | 'order_code' | 'customer_name' | 'customer_phone' | 'delivery_block' | 'delivery_apartment' | 'notes' | 'payment_method' | 'total_amount' | 'items'
>;

const SEND_TIMEOUT_MS = 3000;
const MAX_MESSAGE_LENGTH = 3500;

export function normalizeWhatsappPhone(rawPhone: string): string | null {
  if (typeof rawPhone !== 'string') return null;
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) return digits;
  return null;
}

function formatMoney(value: number): string {
  return Number(value || 0).toFixed(2).replace('.', ',');
}

function cleanText(value: unknown): string {
  return String(value ?? '').replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[dado removido]').replace(/\bcpf\b[\s:.-]*(?:\d{11})?/gi, '[dado removido]').trim();
}

function oneLine(value: unknown): string {
  return cleanText(value).replace(/\s+/g, ' ');
}

function deliveryParts(order: MensageriaOrder): string[] {
  const block = oneLine(order.delivery_block);
  const apartment = oneLine(order.delivery_apartment);
  return [block ? 'Bloco ' + block : '', apartment ? 'Apto ' + apartment : ''].filter(Boolean);
}

function shorten(value: string, max: number): string {
  const chars = Array.from(value);
  if (chars.length <= max) return value;
  return chars.slice(0, Math.max(0, max - 1)).join('').trimEnd() + '…';
}

export function buildCustomerWhatsappLink(order: Pick<MensageriaOrder, 'customer_phone'>): string | null {
  const phone = normalizeWhatsappPhone(order.customer_phone);
  if (!phone) return null;
  return 'https://wa.me/' + phone;
}

const SEPARATOR = '━━━━━━━━━━━━━━';

export function formatOrderMensageriaMessage(order: MensageriaOrder): string {
  const customer = oneLine(order.customer_name) || 'Não informado';
  const delivery = deliveryParts(order).join(' • ') || 'A combinar';
  const items = (order.items || []).map(item => '▪️ ' + item.quantity + '× ' + shorten(oneLine(item.cake_name), 120) + ' — R$ ' + formatMoney(item.subtotal));
  const payment = order.payment_method === 'pix' ? 'PIX' : 'Débito/crédito por aproximação';
  const notes = cleanText(order.notes).replace(/\n{3,}/g, '\n\n');
  const link = buildCustomerWhatsappLink(order);
  const phone = normalizeWhatsappPhone(order.customer_phone);
  const formattedPhone = phone ? '(' + phone.slice(2, 4) + ') ' + phone.slice(4, -4) + '-' + phone.slice(-4) : '';
  const contact = link || formattedPhone || oneLine(order.customer_phone) || 'Não informado';

  const header = '🎂✨ *NOVO PEDIDO — DELÍCIAS DA JÚ* ✨🎂';
  const recipient = [
    '👤 *Cliente:* ' + shorten(customer, 120),
    '📍 *Entrega:* ' + shorten(delivery, 120),
  ].join('\n');
  const paymentLines = [
    '💰 *Total:* R$ ' + formatMoney(order.total_amount),
    '💳 *Pagamento:* ' + payment,
  ];
  if (notes) paymentLines.push('📝 *Observações:* ' + shorten(notes, 500));
  const action = ['💬 *Responder cliente no WhatsApp:*', contact].join('\n');

  const build = (visibleItems: string[]) => [
    header,
    recipient,
    ['🍰 *Itens do pedido:*', ...visibleItems].join('\n'),
    paymentLines.join('\n'),
    action,
  ].join('\n' + SEPARATOR + '\n');

  let message = build(items);
  let count = items.length;
  while (message.length > MAX_MESSAGE_LENGTH && count > 0) {
    count -= 1;
    const remaining = items.length - count;
    message = build([...items.slice(0, count), '▪️ … e mais ' + remaining + (remaining === 1 ? ' item' : ' itens')]);
  }
  return message;
}

function envValue(name: string, fallback: string): string {
  const value = (process.env[name] || '').trim();
  return value || fallback;
}

export async function notifyOrderCreated(order: MensageriaOrder): Promise<MensageriaResult> {
  try {
    if (process.env.MENSAGERIA_ENABLED !== 'true') {
      return { sent: false, skipped: true };
    }
    const url = (process.env.MENSAGERIA_URL || '').trim();
    const token = (process.env.MENSAGERIA_TOKEN || '').trim();
    if (!url || !token) {
      return { sent: false, error: 'MENSAGERIA_URL ou MENSAGERIA_TOKEN não configurados.' };
    }
    const payload = {
      source: envValue('MENSAGERIA_SOURCE', 'delicias-da-ju'),
      event_type: envValue('MENSAGERIA_EVENT_TYPE', 'pedido_realizado'),
      audience: envValue('MENSAGERIA_AUDIENCE', 'loja'),
      idempotency_key: `delicias-pedido:${order.order_code || order.id}`,
      title: 'Novo pedido — Delícias da Jú',
      message: formatOrderMensageriaMessage(order),
    };
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (response.status === 202) return { sent: true, status: response.status };
    let code = '';
    try {
      const body = await response.json() as { error?: unknown };
      if (typeof body?.error === 'string') code = body.error.slice(0, 80);
    } catch {
      code = '';
    }
    return { sent: false, status: response.status, error: code ? `HTTP ${response.status}: ${code}` : `HTTP ${response.status}` };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Falha desconhecida na Mensageria.';
    return { sent: false, error: message.slice(0, 200) };
  }
}
