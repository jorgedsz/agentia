// The two-minute sweep: a balance that drops without a voice call (chat messages,
// monthly infrastructure cost) must still start its auto-recharge.
const test = require('node:test');
const assert = require('node:assert');
const { cuentas, prismaFake, azulFake } = require('./helpers/fakeCuentas');
const { processAutoRecharges, triggerAutoRecharge } = require('../src/controllers/creditsController');

const settle = async () => ({ settled: true });
const HORA = 60 * 60 * 1000;

function cuenta19(extra) {
  return prismaFake(cuentas({
    19: {
      azulTarjetaId: 'tj_1', autoRechargeProvider: 'azul', cycleBillingEnabled: false,
      autoRechargeEnabled: true, autoRechargeThreshold: 1495, autoRechargeAmount: 2, vapiCredits: 1489.35,
      autoRechargeLastAt: null, autoRechargeLastErrorAt: null, ...extra,
    },
  }));
}

test('a low balance is recharged by the sweep, with no call involved', async () => {
  const azul = azulFake();
  const prisma = cuenta19();
  await processAutoRecharges(prisma, { azul, settle });
  assert.deepStrictEqual(azul.cobros.map((c) => [c.tarjetaId, c.monto]), [['tj_1', 2]]);
  assert.strictEqual(prisma.compras[0].kind, 'auto_recharge');
});

for (const [caso, extra] of [
  ['the balance is above the threshold', { vapiCredits: 1496.35 }],
  ['the balance equals the threshold', { vapiCredits: 1495 }],
  ['auto-recharge is off', { autoRechargeEnabled: false }],
  ['the account is on cut billing', { cycleBillingEnabled: true }],
  ['it has no saved card', { azulTarjetaId: null, azulTarjetaIdBackup: null }],
  ['a charge was attempted less than 5 minutes ago', { autoRechargeLastAt: new Date(Date.now() - 60 * 1000) }],
  ['the last charge was declined less than an hour ago', { autoRechargeLastErrorAt: new Date(Date.now() - HORA / 2) }],
]) {
  test(`the sweep charges nothing when ${caso}`, async () => {
    const azul = azulFake();
    await processAutoRecharges(cuenta19(extra), { azul, settle });
    assert.strictEqual(azul.cobros.length, 0);
  });
}

test('an hour after a decline the sweep tries again', async () => {
  const azul = azulFake();
  await processAutoRecharges(cuenta19({ autoRechargeLastErrorAt: new Date(Date.now() - 2 * HORA) }), { azul, settle });
  assert.strictEqual(azul.cobros.length, 1);
});

test('a decline during the sweep counts one failure and is not retried on the next pass', async () => {
  const azul = azulFake({ cobrar: () => ({ id: 'o', estado: 'declinada', error: 'VALIDATION_ERROR:ForceNo3DS' }) });
  const prisma = cuenta19();
  await processAutoRecharges(prisma, { azul, settle });
  prisma.users[19].autoRechargeLastAt = new Date(Date.now() - 6 * 60 * 1000); // cooldown over
  await processAutoRecharges(prisma, { azul, settle });
  assert.strictEqual(azul.cobros.length, 1);
  assert.strictEqual(prisma.users[19].autoRechargeFailCount, 1);
  assert.strictEqual(prisma.users[19].autoRechargeEnabled, true);
});

test('the sweep and a call ending at the same moment charge once', async () => {
  const azul = azulFake();
  const prisma = cuenta19();
  await Promise.all([processAutoRecharges(prisma, { azul, settle }), triggerAutoRecharge(prisma, 19, { azul, settle })]);
  assert.strictEqual(azul.cobros.length, 1);
});
