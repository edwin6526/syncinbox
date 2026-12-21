// Missing email settings are never skipped silently: they are logged at start-up and on every send.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { config, configWarnings } from '../src/config.js';
import { sendEmail } from '../src/email.js';

const live = (over = {}) => ({ ...config, mock: false, ...over, email: { ...config.email, ...(over.email || {}) }, billing: { ...config.billing, ...(over.billing || {}) } });

test('start-up warnings: no Resend key, example sender, test billing', () => {
  const w = configWarnings(live({ email: { resendKey: '', from: 'SyncInbox <alerts@example.com>' }, billing: { test: true } }));
  assert.equal(w.length, 2);
  assert.match(w[0], /RESEND_API_KEY/);
  assert.match(w[1], /BILLING_TEST/);
  const w2 = configWarnings(live({ email: { resendKey: 're_x', from: 'SyncInbox <alerts@example.com>' }, billing: { test: false } }));
  assert.equal(w2.length, 1);
  assert.match(w2[0], /EMAIL_FROM/);
  assert.deepEqual(configWarnings(live({ email: { resendKey: 're_x', from: 'SyncInbox <syncinbox@alerts.example.org>' }, billing: { test: false } })), []);
  assert.deepEqual(configWarnings({ ...config, mock: true }), []);
});

test('sending with no RESEND_API_KEY logs a warning and still saves the email to the outbox', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'syncinbox-mail-'));
  const warned = [], orig = console.warn;
  console.warn = (...a) => warned.push(a.join(' '));
  try {
    const r = await sendEmail(live({ dataDir: dir, email: { resendKey: '' } }), { to: 'a@b.test', subject: 'Hello', text: 'x' });
    assert.ok(r.file);
    assert.equal(warned.length, 1);
    assert.match(warned[0], /RESEND_API_KEY is not set.*NOT sent.*Hello/);
    assert.doesNotMatch(warned[0], /a@b\.test/);
  } finally { console.warn = orig; rmSync(dir, { recursive: true, force: true }); }
});

test('a Resend error keeps its status and reason in the thrown message', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async () => new Response('{"message":"The domain is not verified"}', { status: 403 });
  try {
    await assert.rejects(sendEmail(live({ email: { resendKey: 're_test' } }), { to: 'a@b.test', subject: 's', text: 't' }), /\(403\).*not verified/);
  } finally { globalThis.fetch = orig; }
});
