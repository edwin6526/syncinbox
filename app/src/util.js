import { createHmac, timingSafeEqual, createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && timingSafeEqual(x, y);
}

export const hmacHex = (secret, data) => createHmac('sha256', secret).update(data).digest('hex');
export const hmacB64 = (secret, data) => createHmac('sha256', secret).update(data).digest('base64');

// "184.20" → 18420, without floating-point drift.
export function toCents(amount) {
  if (amount === null || amount === undefined || amount === '') return 0;
  const s = String(amount).trim();
  const neg = s.startsWith('-');
  const [whole, frac = ''] = s.replace(/^[-+]/, '').split('.');
  const cents = Number(whole || 0) * 100 + Number((frac + '00').slice(0, 2));
  return neg ? -cents : cents;
}

export function fmtMoney(cents, currency = 'USD') {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

// Tokens are stored encrypted (AES-256-GCM) with a key derived from SESSION_SECRET.
const keyFor = (secret) => createHash('sha256').update('syncinbox-token-key:' + secret).digest();
export function encrypt(secret, text) {
  if (text === null || text === undefined) return null;
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyFor(secret), iv);
  const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), enc.toString('base64')].join('.');
}
export function decrypt(secret, blob) {
  if (!blob) return null;
  const [v, iv, tag, data] = blob.split('.');
  if (v !== 'v1') throw new Error('Unknown token format');
  const d = createDecipheriv('aes-256-gcm', keyFor(secret), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
}

export const nowIso = () => new Date().toISOString();

// Quote a CSV cell; neutralise spreadsheet formulas in text cells.
export function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && !/^-?\d+(\.\d+)?$/.test(s))) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
export const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

/** Parses CSV text (RFC 4180: quoted fields, "" escapes, CRLF or LF). Strips a UTF-8 BOM. */
export function parseCsv(text) {
  const s = String(text ?? '').replace(/^\ufeff/, '');
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}
