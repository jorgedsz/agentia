const test = require('node:test');
const assert = require('node:assert');

const monitorAvisos = require('../src/services/monitorAvisos');
const { recordAutoRechargeFailure, AUTO_RECHARGE_MAX_FAILS } = require('../src/utils/autoRecharge');

// Priority tickets to the monitor's webhook, and the auto-recharge streak that raises one.

function env(t, url = 'https://monitor.test/hooks/tickets', key = 'k'.repeat(48)) {
  const before = { url: process.env.MONITOR_TICKETS_URL, key: process.env.MONITOR_TICKETS_CLAVE };
  if (url === null) delete process.env.MONITOR_TICKETS_URL; else process.env.MONITOR_TICKETS_URL = url;
  if (key === null) delete process.env.MONITOR_TICKETS_CLAVE; else process.env.MONITOR_TICKETS_CLAVE = key;
  t.after(() => {
    if (before.url === undefined) delete process.env.MONITOR_TICKETS_URL; else process.env.MONITOR_TICKETS_URL = before.url;
    if (before.key === undefined) delete process.env.MONITOR_TICKETS_CLAVE; else process.env.MONITOR_TICKETS_CLAVE = before.key;
  });
}

const reply = (status, body = {}) => async () => ({ ok: status < 300, status, json: async () => body });

test('without URL and token nothing is sent', async (t) => {
  env(t, null, null);
  let called = false;
  const r = await monitorAvisos.sendTicket({ title: 'y' }, { fetchImpl: async () => { called = true; } });
  assert.deepStrictEqual(r, { sent: false, reason: 'not-configured' });
  assert.strictEqual(called, false);
});

test('sendTicket posts to the webhook with the key in x-api-key; errors never throw', async (t) => {
  env(t);
  let req;
  const ok = await monitorAvisos.sendTicket(
    { title: 'T', description: 'B', priority: 'urgent', category: 'C', email: 'a@b.test' },
    { fetchImpl: async (url, init) => { req = { url, init }; return reply(200, { ok: true, id: 41 })(); } },
  );
  assert.deepStrictEqual(ok, { sent: true, id: 41 });
  assert.strictEqual(req.url, 'https://monitor.test/hooks/tickets');
  assert.strictEqual(req.init.headers['x-api-key'], 'k'.repeat(48));
  assert.deepStrictEqual(JSON.parse(req.init.body),
    { title: 'T', description: 'B', priority: 'urgent', category: 'C', app: 'Sword', reportedBy: 'Sword', email: 'a@b.test' });

  assert.deepStrictEqual(await monitorAvisos.sendTicket({ title: 'T' }, { fetchImpl: reply(401) }), { sent: false, reason: 'HTTP 401' });
  const boom = await monitorAvisos.sendTicket({ title: 'T' }, { fetchImpl: async () => { throw new Error('ECONNREFUSED'); } });
  assert.strictEqual(boom.sent, false);
});

test('autoRechargeFailing builds an urgent ticket naming the client and the bank reason', async (t) => {
  env(t);
  let body;
  await monitorAvisos.autoRechargeFailing({
    user: { id: 16, companyName: 'JH Electro Alambres', email: 'cxc@jh.test', vapiCredits: 3.456 },
    fails: 3, reason: 'Your card has insufficient funds.', switchedOff: true,
  }, { fetchImpl: async (_u, init) => { body = JSON.parse(init.body); return reply(200)(); } });

  assert.strictEqual(body.priority, 'urgent');
  assert.strictEqual(body.email, 'cxc@jh.test');
  assert.strictEqual(body.category, 'Sword · Pagos');
  assert.strictEqual(body.title, 'Auto-recarga desactivada: JH Electro Alambres, tarjeta rechazada');
  assert.match(body.description, /Cliente: JH Electro Alambres \(cxc@jh\.test\)/);
  assert.match(body.description, /insufficient funds/);
  assert.match(body.description, /Saldo actual: 3\.46/);
  assert.match(body.description, /se apagó sola/);

  await monitorAvisos.autoRechargeFailing({ user: { id: 19, email: 'x@y.test' }, fails: 3, reason: 'r' },
    { fetchImpl: async (_u, init) => { body = JSON.parse(init.body); return reply(200)(); } });
  assert.strictEqual(body.title, 'Cobro automático rechazado 3 veces: x@y.test');
});

// A tiny prisma double: one user row, updates merged in.
function fakePrisma(row) {
  return {
    user: {
      findUnique: async () => ({ ...row }),
      update: async ({ data }) => { Object.assign(row, data); return row; },
    },
  };
}

test('only the failure that completes the streak raises the alarm', async (t) => {
  const calls = [];
  t.mock.method(monitorAvisos, 'autoRechargeFailing', async (args) => { calls.push(args); return { sent: true }; });

  const row = { autoRechargeFailCount: 0, autoRechargeEnabled: true, companyName: 'JH', email: 'a@b.test', vapiCredits: 1 };
  const prisma = fakePrisma(row);
  const results = [];
  for (let i = 0; i < AUTO_RECHARGE_MAX_FAILS + 2; i++) {
    results.push(await recordAutoRechargeFailure(prisma, 16, 'Your card has insufficient funds.'));
  }

  assert.deepStrictEqual(results.map((r) => r.alarm), [false, false, true, false, false]);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].user.id, 16);
  assert.strictEqual(calls[0].fails, AUTO_RECHARGE_MAX_FAILS);
  assert.strictEqual(calls[0].switchedOff, true);
  assert.strictEqual(row.autoRechargeEnabled, false);
});

test('an account charged by cut (switch off) is alerted too, without claiming it switched off', async (t) => {
  const calls = [];
  t.mock.method(monitorAvisos, 'autoRechargeFailing', async (args) => { calls.push(args); return { sent: true }; });
  const prisma = fakePrisma({ autoRechargeFailCount: AUTO_RECHARGE_MAX_FAILS - 1, autoRechargeEnabled: false });
  const r = await recordAutoRechargeFailure(prisma, 7, 'declined');
  assert.strictEqual(r.alarm, true);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].switchedOff, false);
});

test('a stale saved card does not count and raises no alarm', async (t) => {
  const calls = [];
  t.mock.method(monitorAvisos, 'autoRechargeFailing', async (args) => { calls.push(args); });
  const prisma = fakePrisma({ autoRechargeFailCount: AUTO_RECHARGE_MAX_FAILS - 1, autoRechargeEnabled: true });
  const r = await recordAutoRechargeFailure(prisma, 7, 'No such payment_method');
  assert.strictEqual(r.staleCard, true);
  assert.strictEqual(calls.length, 0);
});
