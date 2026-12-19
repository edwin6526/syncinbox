// Small HTTP helpers: escaping, cookies, signed sessions, body parsing.
import { hmacHex, safeEqual } from './util.js';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function cookie(name, value, { maxAge, secure } = {}) {
  let c = `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax`;
  if (maxAge !== undefined) c += `; Max-Age=${maxAge}`;
  if (secure) c += '; Secure';
  return c;
}

export const sign = (secret, value) => `${value}.${hmacHex(secret, 'session:' + value)}`;
export function unsign(secret, signed) {
  if (!signed) return null;
  const i = signed.lastIndexOf('.');
  if (i < 0) return null;
  const value = signed.slice(0, i);
  return safeEqual(sign(secret, value), signed) ? value : null;
}

export function readBody(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('Body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Cookies set earlier with res.setHeader (e.g. the language cookie) are kept, not overwritten.
function mergeCookies(res, headers) {
  const before = res.getHeader('Set-Cookie');
  if (!before || !headers['Set-Cookie']) return headers;
  return { ...headers, 'Set-Cookie': [].concat(before, headers['Set-Cookie']) };
}

// Pages may be framed only by the Shopify admin of the store they belong to (res.embedShop).
export function csp(res) {
  const frame = res.embedShop ? `https://${res.embedShop} https://admin.shopify.com` : "'none'";
  return "default-src 'self'; script-src 'self' https://cdn.shopify.com; connect-src 'self' https://*.shopify.com https://*.shopifycloud.com; "
    + "style-src 'self' 'unsafe-inline'; img-src 'self' data: https://cdn.shopify.com; "
    + `form-action 'self' https://*.myshopify.com https://appcenter.intuit.com https://admin.shopify.com; frame-ancestors ${frame}`;
}

export function send(res, status, body, headers = {}) {
  headers = mergeCookies(res, headers);
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': csp(res),
    ...headers,
  });
  res.end(body);
}

// Inside the Shopify admin, a redirect to one of our own pages keeps ?host=&shop= (res.embedQuery)
// so App Bridge can start on the next page.
export function withEmbed(res, location) {
  if (!res.embedQuery || !location.startsWith('/') || location.startsWith('//')) return location;
  const u = new URL(location, 'http://x');
  for (const [k, v] of new URLSearchParams(res.embedQuery)) if (!u.searchParams.has(k)) u.searchParams.set(k, v);
  return u.pathname + u.search + u.hash;
}

export const redirect = (res, location, headers = {}) => { res.writeHead(302, { Location: withEmbed(res, location), ...mergeCookies(res, headers) }); res.end(); };
