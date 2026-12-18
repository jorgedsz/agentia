const test = require('node:test');
const assert = require('node:assert');
const { createCreditCheckout, createCardSetupCheckout } = require('../src/services/creditCheckout');
const { getEffectiveBilling, paymentOptionsFor, cardProviderFor } = require('../src/utils/billingMode');

// A client under a partner that collects through its own Stripe. With
// `acceptsAzul` on that partner the client may also pay through AZUL.
const URLS = { successUrl: 'https://p.do/dashboard?checkout=success', cancelUrl: 'https://p.do/dashboard' };
const azulOff = { habilitado: false };

function montar({ acceptsAzul, billingMode = 'own_stripe' }) {
  const compras = [];
  const pedidos = [];
  const users = {
    14: { id: 14, role: 'WHITELABEL', agencyId: null, whitelabelId: null, billingMode, acceptsAzul, stripeSecretKey: null },
    19: { id: 19, role: 'CLIENT', agencyId: 14, whitelabelId: null, billingMode: 'platform', vapiCredits: 10, email: 'a@b.do' },
  };
  const prisma = {
    user: { findUnique: async ({ where }) => users[where.id] || null },
    creditPurchase: {
      findFirst: async () => null,
      create: async ({ data }) => { const row = { id: compras.length + 1, ...data }; compras.push(row); return row; },
      update: async ({ where, data }) => Object.assign(compras.find((c) => c.id === where.id), data),
    },
    billingProfile: { findFirst: async () => null },
  };
  const azul = { habilitado: true, crearOrden: async (p) => { pedidos.push(p); return { id: 'o1', urlPago: 'https://azul/ir/o1' }; } };
  return { prisma, azul, compras, pedidos };
}

test('the partner switch is what adds AZUL, always after Stripe', async () => {
  for (const [acceptsAzul, esperado] of [[true, ['stripe', 'azul']], [false, ['stripe']]]) {
    const { prisma, azul } = montar({ acceptsAzul });
    const billing = await getEffectiveBilling(prisma, 19);
    assert.deepStrictEqual(paymentOptionsFor(billing, azul), esperado);
    assert.deepStrictEqual(paymentOptionsFor(billing, azulOff), ['stripe']);
    // The main processor stays Stripe; AZUL for automatic charges is the client's choice.
    assert.strictEqual(cardProviderFor(billing.mode, azul), 'stripe');
  }
});

test('other billing modes ignore the switch', async () => {
  const on = { habilitado: true };
  assert.deepStrictEqual(paymentOptionsFor({ mode: 'manual', partner: { acceptsAzul: true } }, on), []);
  assert.deepStrictEqual(paymentOptionsFor({ mode: 'platform', partner: null }, on), ['azul']);
  assert.deepStrictEqual(paymentOptionsFor({ mode: 'platform', partner: null }, azulOff), []);
});

test('choosing AZUL opens its page and keeps the card for auto-recharge', async () => {
  const { prisma, azul, compras, pedidos } = montar({ acceptsAzul: true });
  const r = await createCreditCheckout(prisma, 19, 50, { ...URLS, provider: 'azul', azul });
  assert.strictEqual(r.provider, 'azul');
  assert.strictEqual(r.checkoutUrl, 'https://azul/ir/o1');
  assert.strictEqual(compras[0].processor, 'azul');
  assert.strictEqual(pedidos[0].monto, 50);
  // Kept so the client can choose AZUL for auto-recharge (Ed, 2026-12-18).
  assert.strictEqual(pedidos[0].guardarTarjeta, true);
});

test('without a choice, or choosing Stripe, the payment still goes to Stripe', async () => {
  for (const provider of [undefined, 'stripe']) {
    const { prisma, azul, compras } = montar({ acceptsAzul: true });
    // No Stripe key in this test: reaching that check proves the route taken.
    await assert.rejects(createCreditCheckout(prisma, 19, 50, { ...URLS, provider, azul }), /Payment processing is not configured/);
    assert.strictEqual(compras.length, 0);
  }
});

test('AZUL cannot be forced where the partner does not accept it', async () => {
  for (const provider of ['azul', 'whop', { $ne: 1 }]) {
    const { prisma, azul, compras, pedidos } = montar({ acceptsAzul: false });
    await assert.rejects(createCreditCheckout(prisma, 19, 50, { ...URLS, provider, azul }), (e) => e.status === 400);
    assert.strictEqual(compras.length + pedidos.length, 0);
  }
});

test('saving a card stays a Stripe step', async () => {
  const { prisma, azul } = montar({ acceptsAzul: true });
  await assert.rejects(createCardSetupCheckout(prisma, 19, 'primary', { ...URLS, azul }), /Payment processing is not configured/);
});
