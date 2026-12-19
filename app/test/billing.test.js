// The subscription Shopify creates: price and free-trial length.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { createSubscription } from '../src/shopify.js';

test('subscription asks Shopify for a 30-day free trial at the right price', async () => {
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, opts) => {
    sent.push(JSON.parse(opts.body));
    return new Response(JSON.stringify({ data: { appSubscriptionCreate: { confirmationUrl: 'https://confirm', appSubscription: { id: 'gid://shopify/AppSubscription/1' }, userErrors: [] } } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const cfg = { ...config, appUrl: 'https://app.example.com', billing: { ...config.billing, trialDays: 30, test: true } };
    await createSubscription(cfg, 'shop.myshopify.com', 'token', { price: 29, founding: false });
    await createSubscription(cfg, 'shop.myshopify.com', 'token', { price: 19, founding: true });
    assert.equal(config.billing.trialDays, Number(process.env.TRIAL_DAYS || 30)); // default is 30
    for (const [i, price] of [[0, 29], [1, 19]]) {
      assert.equal(sent[i].variables.trialDays, 30);
      assert.match(JSON.stringify(sent[i].variables.lineItems), new RegExp(`"amount":${price}\\b`));
    }
  } finally {
    globalThis.fetch = realFetch;
  }
});
