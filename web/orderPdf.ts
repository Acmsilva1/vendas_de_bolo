import type { Order } from './types';

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const CARD_LEFT = 65;
const CARD_WIDTH = 465;
const LEFT = CARD_LEFT + 24;
const RIGHT = CARD_LEFT + CARD_WIDTH - 24;
const BOTTOM = 770;
const PINK = '0.62 0.08 0.29';
const SOFT = '0.99 0.94 0.96';
const INK = '0.16 0.20 0.27';
const MUTED = '0.37 0.41 0.48';
const WIDTHS = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];

function printable(value: string): string {
  return value.normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[\u2010-\u2015]/g, '-').replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"').replace(/\u00a0/g, ' ')
    .replace(/\u2022/g, '\u0095')
    .replace(/[^\u0020-\u007e\u0095\u00a1-\u00ff]/gu, '?');
}

function hex(value: string): string {
  return Array.from(printable(value), char => char.charCodeAt(0).toString(16).padStart(2, '0')).join('');
}

function width(value: string, size: number, bold = false): number {
  return Array.from(printable(value)).reduce((sum, char) => {
    const base = char.normalize('NFD')[0];
    const code = base.charCodeAt(0);
    return sum + (char === '\u0095' ? 350 : (WIDTHS[code - 32] ?? 600));
  }, 0) * size / 1000 * (bold ? 1.08 : 1);
}

export function wrapPdfText(value: string, maxWidth: number, size = 10): string[] {
  const words = printable(value).trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (line && width(`${line} ${word}`, size) <= maxWidth) {
      line += ` ${word}`;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const char of word) {
      if (line && width(line + char, size) > maxWidth) {
        lines.push(line);
        line = '';
      }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

const money = (value: number) => new Intl.NumberFormat('pt-BR', {
  style: 'currency', currency: 'BRL'
}).format(value);
export interface PdfLogo {
  data: Uint8Array;
  width: number;
  height: number;
}

let logoCache: Promise<PdfLogo | null> | null = null;

export function loadOrderPdfLogo(): Promise<PdfLogo | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(null);
  if (!logoCache) {
    logoCache = (async () => {
      try {
        const response = await fetch('/assets/delicias-da-ju-logo.png', { signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error('Logo indisponível.');
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Não foi possível desenhar o logo.');
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.beginPath();
          if (typeof context.roundRect === 'function') {
            context.roundRect(0, 0, canvas.width, canvas.height, Math.min(canvas.width, canvas.height) * 0.12);
            context.clip();
          }
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.94));
          if (!jpeg || jpeg.type !== 'image/jpeg') throw new Error('Logo indisponível.');
          return { data: new Uint8Array(await jpeg.arrayBuffer()), width: canvas.width, height: canvas.height };
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch {
        logoCache = null;
        return null;
      }
    })();
  }
  return logoCache;
}

function formatPhone(value: string): string {
  const digits = (value || '').replace(/\D/g, '');
  if (digits.length === 11) return '(' + digits.slice(0, 2) + ') ' + digits.slice(2, 7) + '-' + digits.slice(7);
  if (digits.length === 10) return '(' + digits.slice(0, 2) + ') ' + digits.slice(2, 6) + '-' + digits.slice(6);
  return value || 'Não informado';
}

export function createOrderPdf(order: Order, logo?: PdfLogo | null): Uint8Array {
  const embeddedLogo = logo && logo.data.length > 0 && logo.width > 0 && logo.height > 0 ? logo : null;
  const pages: { commands: string[]; end: number }[] = [];
  let commands: string[] = [];
  let y = 0;

  const text = (value: string, x: number, top: number, size = 10, bold = false, color = INK) => {
    commands.push('BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + color + ' rg 1 0 0 1 ' + x.toFixed(2) + ' ' + (PAGE_HEIGHT - top).toFixed(2) + ' Tm <' + hex(value) + '> Tj ET');
  };
  const right = (value: string, x: number, top: number, size = 10, bold = false, color = INK) =>
    text(value, x - width(value, size, bold), top, size, bold, color);
  const center = (value: string, top: number, size = 10, bold = false, color = INK) =>
    text(value, (PAGE_WIDTH - width(value, size, bold)) / 2, top, size, bold, color);
  const rect = (x: number, top: number, w: number, h: number, color: string) =>
    commands.push(color + ' rg ' + [x, PAGE_HEIGHT - top - h, w, h].map(n => n.toFixed(2)).join(' ') + ' re f');
  const dashed = (top: number) =>
    commands.push('q ' + '0.85 0.72 0.77' + ' RG 0.8 w [3 3] 0 d ' + LEFT + ' ' + (PAGE_HEIGHT - top).toFixed(2) + ' m ' + RIGHT + ' ' + (PAGE_HEIGHT - top).toFixed(2) + ' l S Q');

  const created = new Date(order.created_at);
  const date = Number.isNaN(created.getTime()) ? 'Data não informada' : new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(created);

  const newPage = () => {
    if (pages.length) pages[pages.length - 1].end = y;
    commands = [];
    const first = pages.length === 0;
    pages.push({ commands, end: 0 });
    if (first) {
      if (embeddedLogo) {
        const max = 108;
        const scale = Math.min(max / embeddedLogo.width, max / embeddedLogo.height);
        const w = embeddedLogo.width * scale;
        const h = embeddedLogo.height * scale;
        const top = 40 + (max - h) / 2;
        commands.push('q ' + w.toFixed(2) + ' 0 0 ' + h.toFixed(2) + ' ' + ((PAGE_WIDTH - w) / 2).toFixed(2) + ' ' + (PAGE_HEIGHT - top - h).toFixed(2) + ' cm /Logo Do Q');
      } else {
        center('Delícias da Jú', 105, 28, true, PINK);
      }
      center('Comprovante de Reserva', 176, 22, true, PINK);
      center('Delícias da Jú • Bolos e Sobremesas', 195, 10, false, MUTED);
      center('Reservado em ' + date + (Number.isNaN(created.getTime()) ? '' : ' (horário de Brasília)'), 211, 9, false, MUTED);
      dashed(227);
      y = 250;
    } else {
      if (embeddedLogo) {
        const scale = Math.min(38 / embeddedLogo.width, 38 / embeddedLogo.height);
        const w = embeddedLogo.width * scale;
        const h = embeddedLogo.height * scale;
        commands.push('q ' + w.toFixed(2) + ' 0 0 ' + h.toFixed(2) + ' ' + LEFT + ' ' + (PAGE_HEIGHT - 38 - h).toFixed(2) + ' cm /Logo Do Q');
      }
      const x = embeddedLogo ? LEFT + 48 : LEFT;
      text('Comprovante de Reserva', x, 54, 14, true, PINK);
      text('Delícias da Jú • Bolos e Sobremesas', x, 69, 9, false, MUTED);
      right('Continuação', RIGHT, 60, 9, false, MUTED);
      dashed(88);
      y = 112;
    }
  };

  const ensure = (height: number) => {
    if (y + height > BOTTOM) newPage();
  };
  const section = (title: string) => {
    text(title.toUpperCase(), LEFT, y, 10, true, PINK);
    y += 21;
  };
  const detail = (label: string, value: string) => {
    const lines = wrapPdfText(value || 'Não informado', RIGHT - LEFT - 120, 10);
    ensure(Math.min(lines.length, 3) * 14 + 2);
    lines.forEach((line, index) => {
      ensure(16);
      if (index === 0) text(label, LEFT, y, 9.5, false, MUTED);
      text(line, LEFT + 120, y, 10, false, INK);
      y += 14;
    });
    y += 3;
  };

  newPage();
  section('Dados da Entrega');
  detail('Cliente', order.customer_name);
  detail('WhatsApp', formatPhone(order.customer_phone));
  detail('Endereço', 'Bloco ' + order.delivery_block + ' - Apartamento ' + order.delivery_apartment);
  detail('Forma de Pagamento', order.payment_method === 'pix' ? 'PIX' : 'Débito/crédito por aproximação');

  y += 5;
  ensure(86);
  dashed(y);
  y += 23;
  section('Itens do Pedido');

  const tableHeader = () => {
    rect(LEFT, y - 13, RIGHT - LEFT, 25, SOFT);
    text('ITEM', LEFT + 10, y + 3, 8.5, true, PINK);
    right('SUBTOTAL', RIGHT - 10, y + 3, 8.5, true, PINK);
    y += 29;
  };
  tableHeader();

  for (const item of order.items) {
    const amount = money(item.subtotal);
    const amountWidth = Math.max(82, width(amount, 10, true) + 18);
    const lines = wrapPdfText(item.quantity + '× ' + item.cake_name, RIGHT - LEFT - 20 - amountWidth, 10);
    if (lines.length * 14 + 16 <= 300 && y + lines.length * 14 + 16 > BOTTOM) {
      newPage();
      section('Itens do Pedido');
      tableHeader();
    }
    let offset = 0;
    while (offset < lines.length) {
      if (y + 18 > BOTTOM) {
        newPage();
        section('Itens do Pedido');
        tableHeader();
      }
      text(lines[offset], LEFT + 10, y, 10);
      if (offset === 0) right(amount, RIGHT - 10, y, 10, true);
      y += 14;
      offset++;
    }
    if (Number(item.quantity) > 1) {
      if (y + 14 > BOTTOM) {
        newPage();
        section('Itens do Pedido');
        tableHeader();
      }
      text('Valor unitário: ' + money(item.unit_price), LEFT + 10, y, 8.5, false, MUTED);
      y += 13;
    }
    rect(LEFT, y - 5, RIGHT - LEFT, 0.5, '0.95 0.90 0.92');
    y += 15;
  }

  if (order.notes?.trim()) {
    y += 7;
    ensure(48);
    section('Observações');
    for (const part of order.notes.trim().split(/\r?\n/)) {
      for (const line of wrapPdfText(part, RIGHT - LEFT, 10)) {
        ensure(15);
        text(line, LEFT, y, 10, false, INK);
        y += 14;
      }
    }
    y += 7;
  }

  y += 5;
  ensure(147);
  rect(LEFT, y - 10, RIGHT - LEFT, 46, PINK);
  text('TOTAL', LEFT + 14, y + 18, 12, true, '1 1 1');
  right(money(order.total_amount), RIGHT - 14, y + 19, 17, true, '1 1 1');
  y += 52;
  center('Este comprovante confirma a reserva e não comprova o pagamento.', y, 8, false, MUTED);
  y += 17;
  dashed(y);
  y += 22;
  center('Obrigado pela preferência!', y, 12, true, PINK);
  y += 17;
  center('Em breve entraremos em contato pelo WhatsApp para combinar a entrega.', y, 9, false, MUTED);
  y += 22;
  pages[pages.length - 1].end = y;

  const finalPages = pages.map((page, index) => {
    commands = [];
    const bottom = page.end;
    rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT, '0.99 0.96 0.97');
    rect(CARD_LEFT - 0.7, 23.3, CARD_WIDTH + 1.4, bottom - 23.3 + 0.7, '0.90 0.80 0.84');
    rect(CARD_LEFT, 24, CARD_WIDTH, bottom - 24, '1 1 1');
    rect(CARD_LEFT, 24, CARD_WIDTH, 5, PINK);
    const background = commands;
    commands = [];
    center((index + 1) + ' / ' + pages.length, bottom + 17, 8, false, MUTED);
    return [...background, ...page.commands, ...commands];
  });

  const logoObject = 5 + finalPages.length * 2;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [' + finalPages.map((_, index) => (5 + index * 2) + ' 0 R').join(' ') + '] /Count ' + finalPages.length + ' >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  ];
  finalPages.forEach((page, index) => {
    const stream = page.join('\n');
    const resources = embeddedLogo ? ' /XObject << /Logo ' + logoObject + ' 0 R >>' : '';
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PAGE_WIDTH + ' ' + PAGE_HEIGHT + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>' + resources + ' >> /Contents ' + (6 + index * 2) + ' 0 R >>');
    objects.push('<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
  });
  if (embeddedLogo) {
    let binary = '';
    for (let i = 0; i < embeddedLogo.data.length; i += 8192) {
      binary += String.fromCharCode(...embeddedLogo.data.subarray(i, i + 8192));
    }
    objects.push('<< /Type /XObject /Subtype /Image /Width ' + Math.round(embeddedLogo.width) + ' /Height ' + Math.round(embeddedLogo.height) + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + binary.length + ' >>\nstream\n' + binary + '\nendstream');
  }

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
  });
  const xref = pdf.length;
  pdf += 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
  pdf += offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('');
  pdf += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}
