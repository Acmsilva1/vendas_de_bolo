import { normalizePixKey } from './_crypto.js';

function crc16Ccitt(value: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(value, 'utf8')) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function pixField(id: string, value: string): string {
  const byteLength = Buffer.byteLength(value, 'utf8');
  return `${id}${byteLength.toString().padStart(2, '0')}${value}`;
}

export function createPixTransactionId(orderId: number): string {
  const stableId = Number.isSafeInteger(orderId) && orderId > 0 ? orderId : 1;
  return `DJ${stableId.toString(36).toUpperCase()}`.slice(0, 25);
}

export function createPixCopyPaste(pixKey: string, total: number, transactionId: string): string {
  const normalizedKey = normalizePixKey(pixKey);
  if (!Number.isFinite(total) || total <= 0) {
    throw new Error('Valor inválido para geração do PIX.');
  }
  const cleanTxId = transactionId.trim().slice(0, 25) || 'DJ1';
  const merchantAccount = pixField('00', 'BR.GOV.BCB.PIX') + pixField('01', normalizedKey);
  const payload = [
    pixField('00', '01'),
    pixField('26', merchantAccount),
    pixField('52', '0000'),
    pixField('53', '986'),
    pixField('54', total.toFixed(2)),
    pixField('58', 'BR'),
    pixField('59', 'DELICIAS DA JU'),
    pixField('60', 'VITORIA'),
    pixField('62', pixField('05', cleanTxId))
  ].join('');
  return `${payload}6304${crc16Ccitt(`${payload}6304`)}`;
}

export function buildOrderPixPayload(
  pixKey: string,
  orderId: number,
  totalAmount: number
): { pix_payload: string; pix_txid: string } {
  const pix_txid = createPixTransactionId(orderId);
  const pix_payload = createPixCopyPaste(pixKey, totalAmount, pix_txid);
  return { pix_payload, pix_txid };
}
