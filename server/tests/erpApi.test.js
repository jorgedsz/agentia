// The ERP's server-to-server API over auto-recharge (routes/erp.js).
const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const { cuentas, prismaFake, azulFake } = require('./helpers/fakeCuentas');
const { crearRouterErp } = require('../src/routes/erp');

const CLAVE = 'k'.repeat(40);
const cardsOnFile = async (_p, user, { provider }) => ({
  card: provider === 'azul'
    ? (user.azulTarjetaId ? { brand: 'visa', last4: '0026', expMonth: 12, expYear: 2028 } : null)
    : (user.stripePaymentMethodId ? { brand: 'mastercard', last4: '4444', expMonth: 1, expYear: 2030 } : null),
  backupCard: null,
});

async function servidor({ env = { ERP_API_CLAVE: CLAVE }, prisma = prismaFake(), azul = azulFake(), limit } = {}) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.prisma = prisma; next(); });
  app.use('/api/erp', crearRouterErp({ env, azul, cardsOnFile, ...(limit ? { limit } : {}) }));
  const srv = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  const base = `http://127.0.0.1:${srv.address().port}/api/erp`;
  const pedir = async (method, path, { body, headers = { 'X-Erp-Clave': CLAVE } } = {}) => {
    const r = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  return { pedir, prisma, azul, cerrar: () => new Promise((ok) => srv.close(ok)) };
}

test('the API is off without a secret, or with one too short', async () => {
  for (const env of [{}, { ERP_API_CLAVE: '' }, { ERP_API_CLAVE: 'corta' }]) {
    const s = await servidor({ env });
    for (const [m, p] of [['GET', '/clients'], ['GET', '/clients/19/auto-recharge'], ['PUT', '/clients/19/auto-recharge'], ['POST', '/clients/19/azul-card-link']]) {
      const r = await s.pedir(m, p, { body: m === 'GET' ? undefined : { enabled: false }, headers: { 'X-Erp-Clave': env.ERP_API_CLAVE || 'x' } });
      assert.strictEqual(r.status, 404, `${m} ${p}`);
    }
    assert.strictEqual(s.prisma.auditorias.length + s.prisma.compras.length, 0);
    await s.cerrar();
  }
});

test('a missing or wrong secret is refused; the header or a Bearer token is accepted', async () => {
  const s = await servidor();
  assert.strictEqual((await s.pedir('GET', '/clients', { headers: {} })).status, 401);
  assert.strictEqual((await s.pedir('GET', '/clients', { headers: { 'X-Erp-Clave': `${CLAVE}x` } })).status, 401);
  assert.strictEqual((await s.pedir('GET', '/clients', { headers: { Authorization: 'Bearer nope' } })).status, 401);
  assert.strictEqual((await s.pedir('GET', '/clients')).status, 200);
  assert.strictEqual((await s.pedir('GET', '/clients', { headers: { Authorization: `Bearer ${CLAVE}` } })).status, 200);
  await s.cerrar();
});

test('it is rate-limited', async () => {
  const s = await servidor({ limit: 2 });
  assert.strictEqual((await s.pedir('GET', '/clients')).status, 200);
  assert.strictEqual((await s.pedir('GET', '/clients')).status, 200);
  assert.strictEqual((await s.pedir('GET', '/clients')).status, 429);
  await s.cerrar();
});

test('lists the accounts, without the OWNER', async () => {
  const s = await servidor();
  const r = await s.pedir('GET', '/clients');
  assert.strictEqual(r.status, 200);
  assert.ok(!r.json.clients.some((c) => c.id === 1));
  assert.deepStrictEqual(r.json.clients.find((c) => c.id === 19), { id: 19, name: 'Cliente 19', email: 'c19@jh.do', company: 'JH', role: 'CLIENT' });
  assert.strictEqual(r.json.total, r.json.clients.length);
  await s.cerrar();
});

test('reads a client\'s auto-recharge with cards as brand and last four only', async () => {
  const s = await servidor({ prisma: prismaFake(cuentas({ 19: { azulTarjetaId: 'tj_secret', stripePaymentMethodIdBackup: 'pm_backup_secret' } })) });
  const r = await s.pedir('GET', '/clients/19/auto-recharge');
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.json.allowedProviders, ['stripe', 'azul']);
  assert.strictEqual(r.json.provider, null);
  assert.strictEqual(r.json.chargeProvider, 'stripe');
  assert.deepStrictEqual(r.json.cards.azul, { primary: { brand: 'visa', last4: '0026' }, backup: null });
  // A saved slot whose digits are unknown still reads as saved.
  assert.deepStrictEqual(r.json.cards.stripe, { primary: { brand: 'mastercard', last4: '4444' }, backup: { brand: null, last4: null } });
  assert.strictEqual(r.json.balance, 2);
  assert.deepStrictEqual(r.json.azulCardPurchase, { amount: 1 });
  const texto = JSON.stringify(r.json);
  for (const token of ['tj_secret', 'pm_19', 'pm_backup_secret', 'expMonth', 'expYear']) assert.ok(!texto.includes(token), token);
  await s.cerrar();
});

test('unknown accounts, the OWNER and bad ids are refused', async () => {
  const s = await servidor();
  assert.strictEqual((await s.pedir('GET', '/clients/999/auto-recharge')).status, 404);
  assert.strictEqual((await s.pedir('GET', '/clients/1/auto-recharge')).status, 404);
  assert.strictEqual((await s.pedir('GET', '/clients/abc/auto-recharge')).status, 400);
  await s.cerrar();
});

test('changes go through the same validation as the panel, and are audited', async () => {
  const s = await servidor({ prisma: prismaFake(cuentas({ 19: { azulTarjetaId: 'tj_19' } })) });
  for (const [body, status] of [
    [{}, 400],
    [{ provider: 'whop' }, 400],
    [{ enabled: true, threshold: 5, amount: 0 }, 400],
    [{ enabled: 'si' }, 400],
  ]) {
    assert.strictEqual((await s.pedir('PUT', '/clients/19/auto-recharge', { body })).status, status, JSON.stringify(body));
  }
  assert.strictEqual(s.prisma.auditorias.length, 0);
  // The partner of 21 does not accept AZUL.
  assert.strictEqual((await s.pedir('PUT', '/clients/21/auto-recharge', { body: { provider: 'azul' } })).status, 400);

  const r = await s.pedir('PUT', '/clients/19/auto-recharge', { body: { enabled: true, threshold: 10, amount: 25, provider: 'azul' } });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual([r.json.enabled, r.json.threshold, r.json.amount, r.json.provider, r.json.chargeProvider], [true, 10, 25, 'azul', 'azul']);
  assert.strictEqual(s.prisma.users[19].autoRechargeProvider, 'azul');
  const [audit] = s.prisma.auditorias;
  assert.strictEqual(audit.action, 'erp.auto_recharge.update');
  assert.strictEqual(audit.userId, 19);
  assert.strictEqual(audit.actorEmail, 'erp');
  assert.ok(!audit.details.includes('tj_19'));
  await s.cerrar();
});

test('creates the AZUL minimum-purchase link the client is sent', async () => {
  const s = await servidor();
  const r = await s.pedir('POST', '/clients/19/azul-card-link', { body: {} });
  assert.strictEqual(r.status, 201);
  assert.deepStrictEqual(
    [r.json.clientId, r.json.checkoutUrl, r.json.amount, r.json.slot, r.json.expiresInHours],
    [19, 'https://pagos.azul/ir/o1', 1, 'primary', 24],
  );
  assert.strictEqual(s.azul.ordenes[0].guardarTarjeta, true);
  assert.strictEqual(s.prisma.compras[0].saveCardSlot, 'primary');
  assert.strictEqual(s.prisma.auditorias[0].action, 'erp.azul_card_link');

  // Back to the client's own payment page when it has one.
  await s.pedir('POST', '/clients/6/azul-card-link', { body: { slot: 'backup' } });
  assert.match(s.azul.ordenes[1].retorno, /\/pay\/tok6\?pago=ok&compra=\d+$/);
  assert.strictEqual(s.prisma.compras[1].saveCardSlot, 'backup');

  assert.strictEqual((await s.pedir('POST', '/clients/19/azul-card-link', { body: { slot: 'tercera' } })).status, 400);
  assert.strictEqual((await s.pedir('POST', '/clients/21/azul-card-link', { body: {} })).status, 403);
  await s.cerrar();
});

test('the AZUL card link can charge an amount typed by hand instead of the minimum', async () => {
  const s = await servidor();
  const r = await s.pedir('POST', '/clients/19/azul-card-link', { body: { amount: 250.456 } });
  assert.strictEqual(r.status, 201);
  assert.strictEqual(r.json.amount, 250.46);
  assert.strictEqual(Number(s.prisma.compras[0].amount), 250.46);
  assert.strictEqual(s.azul.ordenes[0].guardarTarjeta, true);
  for (const amount of [0.5, 10001, 'abc']) {
    assert.strictEqual((await s.pedir('POST', '/clients/19/azul-card-link', { body: { amount } })).status, 400, String(amount));
  }
  assert.strictEqual(s.prisma.compras.length, 1);
  await s.cerrar();
});
