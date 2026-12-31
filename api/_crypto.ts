import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const PIX_ENVELOPE_VERSION = 'v1';
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const MIN_SECRET_LENGTH = 32;
const MIN_PIX_KEY_LENGTH = 5;
const MAX_PIX_KEY_LENGTH = 77;

const ephemeralDevKey = randomBytes(32);

function resolveEncryptionKey(): Buffer {
  const configured = (process.env.PIX_ENCRYPTION_KEY || '').trim();
  if (/^[a-f0-9]{64}$/i.test(configured)) {
    return Buffer.from(configured, 'hex');
  }
  if (configured.length >= MIN_SECRET_LENGTH) {
    return createHash('sha256').update(configured, 'utf8').digest();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('PIX_ENCRYPTION_KEY deve ser configurada com pelo menos 32 caracteres (ou 64 hex) em produção.');
  }
  return ephemeralDevKey;
}

export function normalizePixKey(rawKey: string): string {
  if (typeof rawKey !== 'string') {
    throw new Error('Chave PIX inválida.');
  }
  const normalized = rawKey.trim();
  if (
    normalized.length < MIN_PIX_KEY_LENGTH ||
    normalized.length > MAX_PIX_KEY_LENGTH ||
    /[\u0000-\u001f\u007f]/.test(normalized)
  ) {
    throw new Error('Informe uma chave PIX válida (entre 5 e 77 caracteres).');
  }
  return normalized;
}

export function hashPixKey(normalizedKey: string): string {
  return createHash('sha256').update(normalizedKey, 'utf8').digest('hex');
}

export function encryptPixKey(rawKey: string): { encrypted: string; hash: string } {
  const normalized = normalizePixKey(rawKey);
  const key = resolveEncryptionKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: AUTH_TAG_BYTES });
  const ciphertext = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const encrypted = [
    PIX_ENVELOPE_VERSION,
    iv.toString('base64'),
    authTag.toString('base64'),
    ciphertext.toString('base64')
  ].join(':');
  return {
    encrypted,
    hash: hashPixKey(normalized)
  };
}

export function decryptPixKey(encrypted: string): string {
  if (typeof encrypted !== 'string' || !encrypted.trim()) {
    throw new Error('Chave PIX criptografada ausente.');
  }
  const parts = encrypted.trim().split(':');
  if (parts.length !== 4 || parts[0] !== PIX_ENVELOPE_VERSION) {
    throw new Error('Formato de chave PIX criptografada inválido.');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(dataB64, 'base64');
  if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES || ciphertext.length === 0) {
    throw new Error('Envelope criptográfico da chave PIX inválido.');
  }
  const key = resolveEncryptionKey();
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: AUTH_TAG_BYTES });
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return normalizePixKey(plaintext);
}
