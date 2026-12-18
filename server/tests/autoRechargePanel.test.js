// The credits panel's own endpoints with a chosen processor, wired to a
// pagos-azul double (env + fetch), the way the app runs.
const test = require('node:test');
const assert = require('node:assert');

process.env.PAGOS_AZUL_URL = 'http://pagos.test';
process.env.PAGOS_AZUL_CLAVE = 'clave';
process.env.PAGOS_AZUL_SECRETO = 'secreto';
const pedidosAzul = [];
globalThis.fetch = async (url, init = {}) => {
  pedidosAzul.push({ url: String(url), method: init.method, body: init.body ? JSON.parse(init.body) : null });
  const json = String(url).includes('/cobrar-tarjeta')
    ? { id: 'o1', estado: 'aprobada' }
    : { marca: 'VISA', mascara: '****0026', vence: '202812', activa: true };
  return { ok: true, status: 200, json: async () => json };
};
// Settling is covered elsewhere; here only which card is charged matters.
const settled = [];
require.cache[require.resolve('../src/utils/creditSettlement')] = {
  exports: { settleCreditPurchase: async (_p, purchase) => { settled.push(purchase.id); return true; } },
};

const { cuentas, prismaFake } = require('./helpers/fakeCuentas');
const { rechargeNow, getAutoRecharge, updateAutoRecharge } = require('../src/controllers/creditsController');

function llamar(handler, prisma, userId, body) {
  return new Promise((ok) => {
    const res = {
      statusCode: 200,
      status(c) { this.statusCode = c; return this; },
      json(j) { ok({ status: this.statusCode, json: j }); return this; },
    };
    handler({ prisma, user: { id: userId }, body, query: {}, headers: {}, socket: {} }, res);
  });
}

test('"Recargar ahora" charges the chosen AZUL card of a Stripe partner\'s client', async () => {
  pedidosAzul.length = 0;
  const prisma = prismaFake(cuentas({ 19: { azulTarjetaId: 'tj_19', autoRechargeProvider: 'azul' } }));
  const r = await llamar(rechargeNow, prisma, 19, { amount: 15 });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.settled, true);
  const cobro = pedidosAzul.find((p) => p.url.endsWith('/api/pagos/cobrar-tarjeta'));
  assert.strictEqual(cobro.body.tarjetaId, 'tj_19');
  assert.strictEqual(cobro.body.monto, 15);
  assert.strictEqual(prisma.compras[0].processor, 'azul');
});

test('"Recargar ahora" refuses a processor the account may not use, or one without a card', async () => {
  const prisma = prismaFake();
  assert.strictEqual((await llamar(rechargeNow, prisma, 21, { amount: 15, provider: 'azul' })).status, 400);
  const sinAzul = await llamar(rechargeNow, prisma, 19, { amount: 15, provider: 'azul' });
  assert.strictEqual(sinAzul.status, 400);
  assert.match(sinAzul.json.error, /No saved payment method/);
  assert.strictEqual(prisma.compras.length, 0);
});

test('the panel reads every processor\'s card and offers the AZUL minimum purchase', async () => {
  const prisma = prismaFake(cuentas({ 19: { azulTarjetaId: 'tj_19' } }));
  const r = await llamar(getAutoRecharge, prisma, 19);
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.deepStrictEqual(r.json.allowedProviders, ['stripe', 'azul']);
  assert.strictEqual(r.json.provider, 'stripe');
  assert.strictEqual(r.json.autoRechargeProvider, null);
  assert.strictEqual(r.json.cards.azul.hasCard, true);
  assert.strictEqual(r.json.cards.azul.card.last4, '0026');
  assert.strictEqual(r.json.cardSetupSupported, true);
  assert.deepStrictEqual(r.json.azulCardPurchase, { amount: 1 });
  assert.ok(!JSON.stringify(r.json).includes('tj_19'));
});

test('the panel saves the choice, and refuses an invalid one', async () => {
  const prisma = prismaFake(cuentas({ 19: { azulTarjetaId: 'tj_19' } }));
  assert.strictEqual((await llamar(updateAutoRecharge, prisma, 19, { enabled: true, threshold: 5, amount: 20, provider: 'azul' })).status, 200);
  assert.strictEqual(prisma.users[19].autoRechargeProvider, 'azul');
  assert.strictEqual(prisma.auditorias[0].action, 'credits.auto_recharge_update');
  const mal = await llamar(updateAutoRecharge, prisma, 6, { provider: 'stripe' });
  assert.strictEqual(mal.status, 400);
});
