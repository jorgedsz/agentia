const test = require('node:test');
const assert = require('node:assert');
const { buildMime, senderOf, connectedAddresses } = require('../src/services/gmailService');

// ---------------------------------------------------------------------------
// The message Gmail is handed. Without attachments it must stay the plain HTML
// email it always was; with one it becomes multipart/mixed.
// ---------------------------------------------------------------------------

const decodeSubject = (mime) => {
  const m = mime.match(/^Subject: =\?UTF-8\?B\?([^?]+)\?=/m);
  return m ? Buffer.from(m[1], 'base64').toString('utf8') : null;
};

test('a plain email is one text/html part, with no Cc header when there is no copy', () => {
  const mime = buildMime({ to: 'a@x.com', from: 'b@y.com', subject: 'Reporte · ñ', html: '<p>hola</p>' });
  assert.match(mime, /^To: a@x\.com$/m);
  assert.doesNotMatch(mime, /^Cc:/m);
  assert.match(mime, /^Content-Type: text\/html; charset=UTF-8$/m);
  assert.doesNotMatch(mime, /multipart/);
  assert.strictEqual(decodeSubject(mime), 'Reporte · ñ');
  const body = mime.split('\r\n\r\n')[1];
  assert.strictEqual(Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8'), '<p>hola</p>');
});

test('the copy goes in a Cc header, and empty entries are ignored', () => {
  const mime = buildMime({ to: 'a@x.com', cc: ['c@x.com', '', ' d@x.com '], subject: 's', html: 'h' });
  assert.match(mime, /^Cc: c@x\.com, d@x\.com$/m);
});

test('an attachment makes it multipart/mixed with the file intact', () => {
  const pdf = Buffer.alloc(5000, 7);
  pdf.write('%PDF-1.3', 0);
  const mime = buildMime({
    to: 'a@x.com',
    cc: 'admin@x.com',
    subject: 'Factura FAC-000001',
    html: '<p>adjunta</p>',
    attachments: [{ filename: 'FAC-000001.pdf', contentType: 'application/pdf', content: pdf }],
  });
  const boundary = mime.match(/boundary="([^"]+)"/)[1];
  assert.match(mime, /^Cc: admin@x\.com$/m);
  assert.ok(mime.trimEnd().endsWith(`--${boundary}--`));

  const parts = mime.split(`--${boundary}`).slice(1, -1);
  assert.strictEqual(parts.length, 2);
  assert.match(parts[0], /Content-Type: text\/html/);
  assert.match(parts[1], /Content-Type: application\/pdf/);
  assert.match(parts[1], /Content-Disposition: attachment; filename="=\?UTF-8\?B\?/);

  const b64 = parts[1].split('\r\n\r\n')[1];
  // MIME line length: no base64 line over 76 characters.
  assert.ok(b64.split('\r\n').every((line) => line.length <= 76));
  assert.ok(Buffer.from(b64.replace(/\r\n/g, ''), 'base64').equals(pdf));
});

// ---------------------------------------------------------------------------
// Which connected Google account sends.
// ---------------------------------------------------------------------------

function prismaWith(rows) {
  return {
    calendarIntegration: {
      findMany: async ({ where }) => rows.filter((r) => r.userId === where.userId),
      findFirst: async ({ where }) => rows.find((r) => r.userId === where.userId) || null,
    },
  };
}
const ROWS = [
  { id: 2, userId: 14, externalAccountId: 'Admin@Nebo.test', accountLabel: null },
  { id: 1, userId: 14, externalAccountId: null, accountLabel: 'otra@nebo.test' },
  { id: 3, userId: 1, externalAccountId: 'owner@x.test', accountLabel: null },
];

test('senderOf with an address picks that connection, case aside', async () => {
  const s = await senderOf(prismaWith(ROWS), 14, 'admin@nebo.test');
  assert.strictEqual(s.integration.id, 2);
  assert.strictEqual(s.senderEmail, 'Admin@Nebo.test');
  assert.strictEqual((await senderOf(prismaWith(ROWS), 14, 'otra@nebo.test')).integration.id, 1);
});

test('senderOf with an address that is not connected there gives nothing, never another mailbox', async () => {
  assert.strictEqual(await senderOf(prismaWith(ROWS), 14, 'owner@x.test'), null);
  assert.strictEqual(await senderOf(prismaWith([]), 14, 'admin@nebo.test'), null);
});

test('senderOf without an address takes the account\'s connection; connectedAddresses lists them', async () => {
  assert.strictEqual((await senderOf(prismaWith(ROWS), 14)).integration.id, 2);
  assert.strictEqual(await senderOf(prismaWith(ROWS), 99), null);
  assert.deepStrictEqual(await connectedAddresses(prismaWith(ROWS), 14), ['Admin@Nebo.test', 'otra@nebo.test']);
});
