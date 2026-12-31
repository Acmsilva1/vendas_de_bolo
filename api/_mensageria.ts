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

function firstName(fullName: string): string {
  const name = String(fullName || '').trim().split(/\s+/)[0] || '';
  return name || 'tudo bem';
}

function formatMoney(value: number): string {
  return Number(value || 0).toFixed(2).replace('.', ',');
}

export function buildCustomerWhatsappLink(order: MensageriaOrder): string | null {
  const phone = normalizeWhatsappPhone(order.customer_phone);
  if (!phone) return null;
  const greeting = `Olá ${firstName(order.customer_name)}! Recebemos seu pedido #${order.order_code} no Delícias da Jú e já estamos confirmando os detalhes da entrega.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(greeting)}`;
}

export function formatOrderMensageriaMessage(order: MensageriaOrder): string {
  const block = String(order.delivery_block || '').trim();
  const apartment = String(order.delivery_apartment || '').trim();
  const delivery = [block ? `Bloco ${block}` : '', apartment ? `Apto ${apartment}` : ''].filter(Boolean).join(', ') || 'Não informada';
  const items = (order.items || []).map(item => `• ${item.quantity}× ${item.cake_name} — R$ ${formatMoney(item.subtotal)}`);
  const payment = order.payment_method === 'pix' ? 'PIX' : 'Cartão';
  const notes = String(order.notes || '').trim();
  const link = buildCustomerWhatsappLink(order);
  const phone = normalizeWhatsappPhone(order.customer_phone);
  const contact = link || (phone ? `+${phone}` : String(order.customer_phone || '').trim() || 'Não informado');

  const lines = [
    `🎂 *Novo pedido #${order.order_code} — Delícias da Jú*`,
    `*Cliente:* ${String(order.customer_name || '').trim()}`,
    `*Entrega:* ${delivery}`,
    '*Itens:*',
    ...items,
    `*Total:* R$ ${formatMoney(order.total_amount)} | *Pagamento:* ${payment}`,
  ];
  if (notes) lines.push(`*Obs:* ${notes}`);
  lines.push('', '📲 *Falar com o cliente:*', contact);
  return lines.join('\n').slice(0, MAX_MESSAGE_LENGTH);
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
      title: `Novo pedido #${order.order_code} — Delícias da Jú`.slice(0, 120),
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
