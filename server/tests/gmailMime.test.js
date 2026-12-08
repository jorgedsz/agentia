const test = require('node:test');
const assert = require('node:assert');
const { buildMime } = require('../src/services/gmailService');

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
