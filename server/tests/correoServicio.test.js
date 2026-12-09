const test = require('node:test');
const assert = require('node:assert');

const correoServicio = require('../src/services/correoServicio');

// The HTTP client of correo-servicio, against a fake fetch.

function env(t, url = 'https://correo.test/', key = 'k'.repeat(24)) {
  const before = { url: process.env.CORREO_URL, key: process.env.CORREO_CLAVE };
  if (url === null) delete process.env.CORREO_URL; else process.env.CORREO_URL = url;
  if (key === null) delete process.env.CORREO_CLAVE; else process.env.CORREO_CLAVE = key;
  correoServicio._resetCache();
  t.after(() => {
    if (before.url === undefined) delete process.env.CORREO_URL; else process.env.CORREO_URL = before.url;
    if (before.key === undefined) delete process.env.CORREO_CLAVE; else process.env.CORREO_CLAVE = before.key;
    correoServicio._resetCache();
  });
}

const reply = (status, body) => async () => ({ ok: status < 300, status, json: async () => body });

test('configured only with both the URL and the key', (t) => {
  env(t, null);
  assert.strictEqual(correoServicio.configured(), false);
  env(t, 'https://correo.test', null);
  assert.strictEqual(correoServicio.configured(), false);
  env(t);
  assert.strictEqual(correoServicio.configured(), true);
});

test('send posts the email with the key, the copy and the PDF in base64', async (t) => {
  env(t);
  let req;
  const fetchImpl = async (url, init) => { req = { url, init }; return reply(200, { ok: true, id: 'abc', de: 'admin@nebo.test', proveedor: 'google' })(); };
  const r = await correoServicio.send({
    to: 'proyecto@jh.test', cc: ['admin@nebo.test', 'otro@nebo.test'], subject: 'Factura FAC-1', html: '<p>hola</p>',
    senderName: 'LM "CONSULTING"', attachments: [{ filename: 'FAC-1.pdf', contentType: 'application/pdf', content: Buffer.from('%PDF-1') }],
  }, { fetchImpl });

  assert.deepStrictEqual(r, { sent: true, senderEmail: 'admin@nebo.test', id: 'abc' });
  assert.strictEqual(req.url, 'https://correo.test/v1/enviar');
  assert.strictEqual(req.init.headers['x-api-key'], 'k'.repeat(24));
  const body = JSON.parse(req.init.body);
  assert.strictEqual(body.para, 'proyecto@jh.test');
  assert.strictEqual(body.cc, 'admin@nebo.test, otro@nebo.test');
  assert.strictEqual(body.asunto, 'Factura FAC-1');
  assert.strictEqual(body.nombreRemitente, 'LM CONSULTING');
  assert.deepStrictEqual(body.adjuntos, [{ nombre: 'FAC-1.pdf', tipo: 'application/pdf', base64: Buffer.from('%PDF-1').toString('base64') }]);
  assert.strictEqual('datos' in body, false);
});

test('send: 409 (nothing connected) is no-sender, other errors are failed, a network error never throws', async (t) => {
  env(t);
  const args = { to: 'a@b.test', subject: 's', html: 'h' };
  const r409 = await correoServicio.send(args, { fetchImpl: reply(409, { error: true, message: 'Este cliente no tiene una cuenta de correo conectada.' }) });
  assert.deepStrictEqual(r409, { sent: false, code: 'no-sender', reason: 'Este cliente no tiene una cuenta de correo conectada.' });
  const r500 = await correoServicio.send(args, { fetchImpl: reply(502, { error: true, message: 'Gmail dijo que no' }) });
  assert.strictEqual(r500.code, 'failed');
  const boom = await correoServicio.send(args, { fetchImpl: async () => { throw new Error('ECONNREFUSED'); } });
  assert.strictEqual(boom.sent, false);
  assert.match(boom.reason, /ECONNREFUSED/);
});

test('connection reads the mailbox, caches it, and is null when the service fails', async (t) => {
  env(t);
  let hits = 0;
  const fetchImpl = async () => { hits++; return reply(200, { conectado: true, proveedor: 'google', email: 'admin@nebo.test' })(); };
  assert.deepStrictEqual(await correoServicio.connection({ fetchImpl }), { connected: true, email: 'admin@nebo.test', provider: 'google' });
  await correoServicio.connection({ fetchImpl });
  assert.strictEqual(hits, 1);

  correoServicio._resetCache();
  assert.deepStrictEqual(await correoServicio.connection({ fetchImpl: reply(200, { conectado: false }) }), { connected: false, email: null, provider: null });
  correoServicio._resetCache();
  assert.strictEqual(await correoServicio.connection({ fetchImpl: reply(401, { message: 'clave' }) }), null);
});
