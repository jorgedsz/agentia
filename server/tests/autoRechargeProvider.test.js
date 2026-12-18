// Auto-recharge with a chosen processor: an account may hold a Stripe and an
// AZUL card and pick which one is charged when nobody is present.
const test = require('node:test');
const assert = require('node:assert');
const { cuentas, prismaFake, azulFake } = require('./helpers/fakeCuentas');
const { chargeProviderFor, getEffectiveBilling } = require('../src/utils/billingMode');
const { saveAutoRechargeConfig, readAutoRechargeConfig, AutoRechargeConfigError } = require('../src/services/autoRechargeConfig');
const { createAzulCardPurchase, createCardSetupCheckout, applyAzulOrder, CheckoutError } = require('../src/services/creditCheckout');
const { performOffSessionCharge, triggerAutoRecharge, chargeNextCard } = require('../src/controllers/creditsController');

const URLS = { successUrl: 'https://p.do/dashboard?checkout=success', cancelUrl: 'https://p.do/dashboard?checkout=cancelled' };
const sinTarjetas = async () => ({ card: null, backupCard: null });
const settle = async () => true;

// ── Which processor is charged ──

test('without a choice the main processor is charged, exactly as before', async () => {
  const azul = azulFake();
  const prisma = prismaFake();
  for (const [id, esperado] of [[19, 'stripe'], [6, 'azul'], [21, 'stripe']]) {
    const billing = await getEffectiveBilling(prisma, id);
    assert.strictEqual(chargeProviderFor(prisma.users[id], billing, azul), esperado);
  }
});

test('a choice counts only while the processor is still one of the account\'s options', async () => {
  const azul = azulFake();
  const prisma = prismaFake(cuentas({ 19: { autoRechargeProvider: 'azul' }, 21: { autoRechargeProvider: 'azul' }, 6: { autoRechargeProvider: 'stripe' } }));
  assert.strictEqual(chargeProviderFor(prisma.users[19], await getEffectiveBilling(prisma, 19), azul), 'azul');
  // Partner 15 does not accept AZUL; platform has no Stripe.
  assert.strictEqual(chargeProviderFor(prisma.users[21], await getEffectiveBilling(prisma, 21), azul), 'stripe');
  assert.strictEqual(chargeProviderFor(prisma.users[6], await getEffectiveBilling(prisma, 6), azul), 'azul');
  // The LM partner turns AZUL off, or pagos-azul is not configured: back to Stripe.
  prisma.users[14].acceptsAzul = false;
  assert.strictEqual(chargeProviderFor(prisma.users[19], await getEffectiveBilling(prisma, 19), azul), 'stripe');
  prisma.users[14].acceptsAzul = true;
  assert.strictEqual(chargeProviderFor(prisma.users[19], await getEffectiveBilling(prisma, 19), { habilitado: false }), 'stripe');
});

// ── Choosing it, and its validation ──

test('the provider can only be one the account may use and that holds a card', async () => {
  const azul = azulFake();
  const prisma = prismaFake();
  const rechazo = (body, re, id = 19) => assert.rejects(saveAutoRechargeConfig(prisma, id, body, { azul }), (e) => e instanceof AutoRechargeConfigError && e.status === 400 && re.test(e.message));

  await rechazo({ provider: 'azul' }, /No hay una tarjeta AZUL/); // allowed, but no AZUL card yet
  await rechazo({ provider: 'whop' }, /no está disponible/);
  await rechazo({ provider: { $ne: null } }, /no está disponible/);
  await rechazo({ provider: 'azul' }, /no está disponible/, 21); // partner without AZUL
  await rechazo({ provider: 'stripe' }, /no está disponible/, 6); // platform: AZUL only
  assert.strictEqual(prisma.users[19].autoRechargeProvider, null);

  prisma.users[19].azulTarjetaId = 'tj_19';
  await saveAutoRechargeConfig(prisma, 19, { provider: 'azul' }, { azul });
  assert.strictEqual(prisma.users[19].autoRechargeProvider, 'azul');
  await saveAutoRechargeConfig(prisma, 19, { provider: null }, { azul });
  assert.strictEqual(prisma.users[19].autoRechargeProvider, null);
});

test('switching on needs a card on the processor that will be charged, and valid numbers', async () => {
  const azul = azulFake();
  const prisma = prismaFake(cuentas({ 19: { stripePaymentMethodId: null, azulTarjetaId: 'tj_19' } }));
  const on = { enabled: true, threshold: 5, amount: 20 };
  // Main processor is Stripe and there is no Stripe card.
  await assert.rejects(saveAutoRechargeConfig(prisma, 19, on, { azul }), /Agrega una tarjeta/);
  // Choosing AZUL in the same request makes it valid.
  await saveAutoRechargeConfig(prisma, 19, { ...on, provider: 'azul' }, { azul });
  assert.deepStrictEqual(
    [prisma.users[19].autoRechargeEnabled, prisma.users[19].autoRechargeThreshold, prisma.users[19].autoRechargeAmount, prisma.users[19].autoRechargeProvider],
    [true, 5, 20, 'azul'],
  );

  for (const [body, re] of [
    [{ enabled: true, threshold: -1, amount: 20 }, /umbral/],
    [{ enabled: true, threshold: 5, amount: 0.5 }, /monto/],
    [{ enabled: true, threshold: 5, amount: 20000 }, /monto/],
    [{ enabled: 'yes' }, /enabled/],
  ]) {
    await assert.rejects(saveAutoRechargeConfig(prisma, 19, body, { azul }), re);
  }
  // Fields left out keep their values.
  await saveAutoRechargeConfig(prisma, 19, { amount: 30 }, { azul });
  assert.deepStrictEqual([prisma.users[19].autoRechargeEnabled, prisma.users[19].autoRechargeThreshold, prisma.users[19].autoRechargeAmount], [true, 5, 30]);
  await saveAutoRechargeConfig(prisma, 19, { enabled: false }, { azul });
  assert.strictEqual(prisma.users[19].autoRechargeEnabled, false);
  assert.strictEqual(prisma.users[19].autoRechargeAmount, 30);
});

test('the config lists the saved cards of every allowed processor, never a token', async () => {
  const azul = azulFake();
  const prisma = prismaFake(cuentas({ 19: { azulTarjetaId: 'tj_19' } }));
  const cardsOnFile = async (_p, _u, { provider }) => ({
    card: provider === 'azul' ? { brand: 'visa', last4: '0026', expMonth: 12, expYear: 2028 } : { brand: 'mastercard', last4: '4444' },
    backupCard: null,
  });
  const cfg = await readAutoRechargeConfig(prisma, 19, { azul, cardsOnFile });
  assert.deepStrictEqual(cfg.allowedProviders, ['stripe', 'azul']);
  assert.strictEqual(cfg.chargeProvider, 'stripe');
  assert.strictEqual(cfg.cards.azul.hasCard, true);
  assert.strictEqual(cfg.cards.stripe.card.last4, '4444');
  const { user, billing, ...publico } = cfg;
  assert.ok(!JSON.stringify(publico).includes('tj_19') && !JSON.stringify(publico).includes('pm_19'));
});

// ── Adding a card, per processor ──

test('a Stripe card is still added through Stripe\'s setup page; AZUL refuses it', async () => {
  const azul = azulFake();
  const prisma = prismaFake();
  // No Stripe key in tests: reaching that check proves the Stripe route.
  await assert.rejects(createCardSetupCheckout(prisma, 19, 'primary', { ...URLS, azul }), /Payment processing is not configured/);
  await assert.rejects(createCardSetupCheckout(prisma, 6, 'primary', { ...URLS, azul }), (e) => e.status === 409 && /compra mínima/.test(e.message));
});

test('the AZUL minimum purchase opens AZUL\'s page for the minimum and keeps the card', async () => {
  const azul = azulFake();
  const prisma = prismaFake();
  const r = await createAzulCardPurchase(prisma, 19, { ...URLS, azul });
  assert.strictEqual(r.provider, 'azul');
  assert.strictEqual(r.checkoutUrl, 'https://pagos.azul/ir/o1');
  assert.strictEqual(r.amount, 1);
  const [compra] = prisma.compras;
  assert.deepStrictEqual([compra.processor, compra.kind, compra.credits, compra.saveCardSlot], ['azul', 'manual', 1, 'primary']);
  assert.strictEqual(azul.ordenes[0].guardarTarjeta, true);
  assert.strictEqual(azul.ordenes[0].monto, 1);

  // Approved: the card lands on the client of the Stripe partner.
  await applyAzulOrder(prisma, compra, { id: 'ord1', referencia: `NEBO-${compra.id}`, estado: 'aprobada', tarjetaId: 'tj_new' }, { settle, azul });
  assert.strictEqual(prisma.users[19].azulTarjetaId, 'tj_new');
  assert.strictEqual(prisma.users[19].stripePaymentMethodId, 'pm_19'); // the Stripe card is untouched
});

test('the minimum purchase is refused where AZUL is not accepted', async () => {
  const azul = azulFake();
  const prisma = prismaFake();
  await assert.rejects(createAzulCardPurchase(prisma, 21, { ...URLS, azul }), (e) => e instanceof CheckoutError && e.status === 403);
  assert.strictEqual(prisma.compras.length + azul.ordenes.length, 0);
});

test('an ordinary AZUL purchase also keeps the card of a Stripe partner\'s client', async () => {
  const { createCreditCheckout } = require('../src/services/creditCheckout');
  const azul = azulFake();
  const prisma = prismaFake();
  await createCreditCheckout(prisma, 19, 25, { ...URLS, provider: 'azul', azul });
  const [compra] = prisma.compras;
  assert.strictEqual(compra.saveCardSlot, undefined);
  assert.strictEqual(azul.ordenes[0].guardarTarjeta, true);
  await applyAzulOrder(prisma, compra, { id: 'ord1', referencia: `NEBO-${compra.id}`, estado: 'aprobada', tarjetaId: 'tj_a' }, { settle, azul });
  assert.strictEqual(prisma.users[19].azulTarjetaId, 'tj_a');
  // A later ordinary purchase with another card does not replace it.
  await applyAzulOrder(prisma, { ...compra, id: 2 }, { id: 'ord2', referencia: 'NEBO-2', estado: 'aprobada', tarjetaId: 'tj_b' }, { settle, azul });
  assert.strictEqual(prisma.users[19].azulTarjetaId, 'tj_a');
});

test('adding a card into a taken slot replaces it and retires the old one', async () => {
  const azul = azulFake();
  const prisma = prismaFake(cuentas({ 19: { azulTarjetaId: 'tj_old' } }));
  await createAzulCardPurchase(prisma, 19, { ...URLS, azul });
  const [compra] = prisma.compras;
  await applyAzulOrder(prisma, compra, { id: 'ord1', referencia: `NEBO-${compra.id}`, estado: 'aprobada', tarjetaId: 'tj_new' }, { settle, azul });
  assert.strictEqual(prisma.users[19].azulTarjetaId, 'tj_new');
  assert.deepStrictEqual(azul.retiradas, ['tj_old']);

  // Into the backup slot: the primary stays.
  await createAzulCardPurchase(prisma, 19, { ...URLS, azul, slot: 'backup' });
  const backup = prisma.compras[1];
  assert.strictEqual(backup.saveCardSlot, 'backup');
  await applyAzulOrder(prisma, backup, { id: 'ord2', referencia: `NEBO-${backup.id}`, estado: 'aprobada', tarjetaId: 'tj_b' }, { settle, azul });
  assert.deepStrictEqual([prisma.users[19].azulTarjetaId, prisma.users[19].azulTarjetaIdBackup], ['tj_new', 'tj_b']);
});

// ── Charging through the chosen processor ──

test('a charge goes to the chosen processor\'s card', async () => {
  const azul = azulFake();
  const prisma = prismaFake(cuentas({ 19: { azulTarjetaId: 'tj_19', autoRechargeProvider: 'azul' } }));
  const r = await performOffSessionCharge(prisma, prisma.users[19], 20, 'auto_recharge', null, {}, { azul, settle });
  assert.strictEqual(r.status, 'succeeded');
  assert.strictEqual(azul.cobros[0].tarjetaId, 'tj_19');
  assert.deepStrictEqual([prisma.compras[0].processor, prisma.compras[0].paymentMethodId], ['azul', 'tj_19']);
});

test('a processor the account may not use is never charged, even if asked for', async () => {
  const azul = azulFake();
  const prisma = prismaFake();
  await assert.rejects(
    performOffSessionCharge(prisma, prisma.users[21], 20, 'manual_card', null, { provider: 'azul' }, { azul, settle }),
    (e) => e.code === 'NO_CARD',
  );
  assert.strictEqual(azul.cobros.length + prisma.compras.length, 0);
});

function listoParaRecargar(extra) {
  return cuentas({
    19: {
      azulTarjetaId: 'tj_1', azulTarjetaIdBackup: 'tj_2', autoRechargeProvider: 'azul',
      autoRechargeEnabled: true, autoRechargeThreshold: 10, autoRechargeAmount: 25, vapiCredits: 2, autoRechargeLastAt: null,
      ...extra,
    },
  });
}

test('auto-recharge charges the chosen AZUL card, never the Stripe one', async () => {
  const azul = azulFake();
  const prisma = prismaFake(listoParaRecargar());
  await triggerAutoRecharge(prisma, 19, { azul, settle });
  assert.deepStrictEqual(azul.cobros.map((c) => c.tarjetaId), ['tj_1']);
  assert.strictEqual(azul.cobros[0].monto, 25);
  assert.strictEqual(prisma.compras[0].kind, 'auto_recharge');
});

test('when the chosen primary declines, its backup on the same processor is charged', async () => {
  const azul = azulFake({ cobrar: (a) => (a.tarjetaId === 'tj_1' ? { id: 'o1', estado: 'declinada', error: 'DENEGADA' } : { id: 'o2', estado: 'aprobada' }) });
  const prisma = prismaFake(listoParaRecargar());
  await triggerAutoRecharge(prisma, 19, { azul, settle });
  assert.deepStrictEqual(azul.cobros.map((c) => c.tarjetaId), ['tj_1', 'tj_2']);
  assert.deepStrictEqual(prisma.compras.map((c) => c.status), ['failed', 'pending']);
  assert.strictEqual(prisma.users[19].autoRechargeFailCount, 0);
});

test('every chosen card declining records one failure', async () => {
  const azul = azulFake({ cobrar: () => ({ id: 'o', estado: 'declinada', error: 'DENEGADA' }) });
  const prisma = prismaFake(listoParaRecargar());
  await triggerAutoRecharge(prisma, 19, { azul, settle });
  assert.strictEqual(azul.cobros.length, 2);
  assert.strictEqual(prisma.users[19].autoRechargeFailCount, 1);
  assert.strictEqual(prisma.users[19].autoRechargeLastError, 'DENEGADA');
});

test('the backup fallback stays on the processor of the card that failed', async () => {
  const azul = azulFake();
  const prisma = prismaFake(listoParaRecargar());
  assert.strictEqual(await chargeNextCard(prisma, 19, 25, 'auto_recharge', 'tj_1', { azul, settle }), true);
  assert.deepStrictEqual(azul.cobros.map((c) => c.tarjetaId), ['tj_2']);
  // The Stripe card has no backup: nothing to try, and AZUL is not used instead.
  assert.strictEqual(await chargeNextCard(prisma, 19, 25, 'auto_recharge', 'pm_19', { azul, settle }), false);
  assert.strictEqual(azul.cobros.length, 1);
});
