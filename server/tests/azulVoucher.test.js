const test = require('node:test');
const assert = require('node:assert');
const { makeGetVoucher, presentPayment } = require('../src/controllers/invoiceController');

// AZUL does not keep the voucher of our e-commerce sales; pagos-azul does and
// hands back `urlVoucher`. These cover the panel's «Voucher» button.
const URL = 'https://www.neboaiconsulting.com/api/pagos/voucher/ab12cd34ef56ab78/0123456789abcdef0123456789abcdef';

function res() {
  const r = { code: 200, body: null, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } };
  return r;
}
const compras = {
  7: { id: 7, userId: 6, processor: 'azul', azulOrdenId: 'ab12cd34ef56ab78' },
  8: { id: 8, userId: 6, processor: null, azulOrdenId: null }, // Stripe
  9: { id: 9, userId: 6, processor: 'azul', azulOrdenId: null }, // never reached pagos-azul
};
const prisma = {
  creditPurchase: { findUnique: async ({ where }) => compras[where.id] || null },
  // Account 6 hangs off partner 14 (as LM's clients do).
  user: { findUnique: async ({ where }) => (where.id === 6 ? { id: 6, role: 'CLIENT', agencyId: 14 } : { id: where.id, role: 'AGENCY' }) },
};
function azulCon(orden, llamadas = []) {
  return () => ({ obtenerOrden: async (id) => { llamadas.push(id); if (orden instanceof Error) throw orden; return orden; } });
}
async function pedir(getVoucher, purchaseId, user = { id: 6, role: 'CLIENT' }) {
  const r = res();
  await getVoucher({ prisma, user, params: { purchaseId: String(purchaseId) } }, r);
  return r;
}

test('an AZUL payment answers the voucher link pagos-azul keeps for its order', async () => {
  const llamadas = [];
  const getVoucher = makeGetVoucher({ azul: azulCon({ id: 'ab12cd34ef56ab78', estado: 'aprobada', urlVoucher: URL }, llamadas) });
  const r = await pedir(getVoucher, 7);
  assert.strictEqual(r.code, 200);
  assert.deepStrictEqual(r.body, { url: URL });
  assert.deepStrictEqual(llamadas, ['ab12cd34ef56ab78']);
});

test('the OWNER and the partner above may open it too; another account may not, and pagos-azul is not even asked', async () => {
  const llamadas = [];
  const getVoucher = makeGetVoucher({ azul: azulCon({ urlVoucher: URL }, llamadas) });
  assert.strictEqual((await pedir(getVoucher, 7, { id: 1, role: 'OWNER' })).code, 200);
  assert.strictEqual((await pedir(getVoucher, 7, { id: 14, role: 'AGENCY' })).code, 200);
  const ajeno = await pedir(getVoucher, 7, { id: 99, role: 'AGENCY' });
  assert.strictEqual(ajeno.code, 403);
  assert.strictEqual(llamadas.length, 2);
});

test('a Stripe payment, one that never reached pagos-azul, an unknown or a malformed id: no voucher', async () => {
  const llamadas = [];
  const getVoucher = makeGetVoucher({ azul: azulCon({ urlVoucher: URL }, llamadas) });
  assert.strictEqual((await pedir(getVoucher, 8)).code, 404);
  assert.strictEqual((await pedir(getVoucher, 9)).code, 404);
  assert.strictEqual((await pedir(getVoucher, 12345)).code, 404);
  assert.strictEqual((await pedir(getVoucher, 'abc')).code, 400);
  assert.deepStrictEqual(llamadas, []);
});

test('an order without a voucher yet, or with a link that is not https, answers 404', async () => {
  for (const orden of [{ estado: 'pendiente', urlVoucher: '' }, { estado: 'aprobada' }, { estado: 'aprobada', urlVoucher: 'javascript:alert(1)' }]) {
    const r = await pedir(makeGetVoucher({ azul: azulCon(orden) }), 7);
    assert.strictEqual(r.code, 404, JSON.stringify(orden));
  }
});

test('pagos-azul down answers 502 with a sentence, not a 500', async () => {
  const r = await pedir(makeGetVoucher({ azul: azulCon(new Error('ECONNREFUSED')) }), 7);
  assert.strictEqual(r.code, 502);
  assert.match(r.body.error, /voucher/);
});

test('the payments list says which payments went through AZUL', () => {
  const base = { id: 1, amount: 10, credits: 10, createdAt: new Date('2026-12-16T12:00:00Z'), kind: 'manual' };
  assert.strictEqual(presentPayment({ ...base, processor: 'azul' }, true).processor, 'azul');
  assert.strictEqual(presentPayment({ ...base, processor: null }, true).processor, null);
  assert.strictEqual(presentPayment(base, true).processor, null);
});
