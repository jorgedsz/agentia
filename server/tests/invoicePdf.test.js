const test = require('node:test');
const assert = require('node:assert');
const { renderInvoicePdf, fetchLogo, rateFromAmount, clean } = require('../src/services/invoicePdf');

// ---------------------------------------------------------------------------
// The server-side PDF: the copy of the invoice that is emailed. It must print
// what InvoiceDocument.jsx prints, off the same presented row.
// ---------------------------------------------------------------------------

// pdfkit writes each run of text as hex strings inside a TJ array, split where
// kerning applies. Joining the hex runs of each array gives back the line.
function textOf(buffer) {
  const raw = buffer.toString('latin1');
  const lines = [];
  for (const [, inner] of raw.matchAll(/\[((?:<[0-9a-f]*>\s*-?[\d.]*\s*)+)\]\s*TJ/g)) {
    const hex = [...inner.matchAll(/<([0-9a-f]*)>/g)].map((m) => m[1]).join('');
    lines.push(Buffer.from(hex, 'hex').toString('latin1'));
  }
  return lines.join('\n');
}

const INVOICE = {
  id: 16,
  number: 'FAC-000007',
  currency: 'USD',
  subtotal: 2191.78,
  taxLabel: 'ITBIS',
  taxRate: 0,
  taxAmount: 0,
  retention: 591.78,
  retentionLabel: 'RETENCIÓN',
  total: 1600,
  amountPaid: 1600,
  totalInWords: 'MIL SEISCIENTOS DÓLARES CON 00/100',
  paidAt: '2026-11-26T12:49:27.760Z',
  lines: [{ description: 'Recarga de Saldo - Créditos de Consumos para Ecosistema de AI', total: 2191.78 }],
  issuer: {
    issuerName: 'LM CONSULTING GROUP USA LLC',
    issuerRnc: '33-2617889',
    site1: { name: 'Oficina principal', city: 'DORAL, FL' },
    contactEmail: 'facturas@example.com',
  },
  client: { company: 'JH ELECTROALAMBRES', rnc: '130332584', city: 'La Vega' },
};

test('renders a complete PDF with the number, the client, the totals and the words', async () => {
  const { buffer, filename, logoMissing } = await renderInvoicePdf(INVOICE, { compress: false });
  assert.strictEqual(buffer.slice(0, 5).toString(), '%PDF-');
  assert.ok(buffer.toString('latin1').trimEnd().endsWith('%%EOF'));
  assert.strictEqual(filename, 'FAC-000007.pdf');
  assert.strictEqual(logoMissing, false);

  const text = textOf(buffer);
  for (const expected of [
    'NO. FAC-000007',
    'JH ELECTROALAMBRES',
    '130332584',
    'LM CONSULTING GROUP USA LLC',
    'Fecha:',
    'TOTAL NETO',
    'USD 2191.78',
    'RETENCIÓN (27%)',
    '- USD 591.78',
    'TOTAL A PAGAR',
    'USD 1600.00',
    'TOTAL A PAGAR EN LETRAS: MIL SEISCIENTOS DÓLARES CON 00/100',
  ]) {
    assert.ok(text.replace(/\n/g, '').includes(expected) || text.includes(expected), `missing «${expected}»`);
  }
});

test('the tax row only appears when a tax was charged', async () => {
  const without = textOf((await renderInvoicePdf(INVOICE, { compress: false })).buffer);
  assert.ok(!without.includes('ITBIS'));

  const withTax = textOf((await renderInvoicePdf({ ...INVOICE, taxRate: 18, taxAmount: 18, retention: 0 }, { compress: false })).buffer);
  assert.ok(withTax.includes('ITBIS (18%)'));
});

test('a shortfall is printed only when money is genuinely missing', async () => {
  const paid = textOf((await renderInvoicePdf(INVOICE, { compress: false })).buffer);
  assert.ok(!paid.includes('PENDIENTE'));

  const short = textOf((await renderInvoicePdf({ ...INVOICE, retention: 0, subtotal: 100, taxAmount: 27, taxRate: 27, total: 127, amountPaid: 100 }, { compress: false })).buffer);
  assert.ok(short.includes('RECIBIDO: USD 100.00 · PENDIENTE: USD 27.00'));
});

test('an unknown amountPaid (null) never prints a shortfall', async () => {
  const text = textOf((await renderInvoicePdf({ ...INVOICE, amountPaid: null, total: 9999 }, { compress: false })).buffer);
  assert.ok(!text.includes('PENDIENTE'));
});

test('a logo that cannot be fetched leaves a complete PDF and says so', async () => {
  const failing = async () => { throw new Error('offline'); };
  const out = await renderInvoicePdf({ ...INVOICE, issuer: { ...INVOICE.issuer, logoUrl: 'https://x.test/logo.png' } }, { fetch: failing });
  assert.strictEqual(out.buffer.slice(0, 5).toString(), '%PDF-');
  assert.strictEqual(out.logoMissing, true);
});

test('fetchLogo accepts PNG and JPEG bytes only', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const reply = (bytes, ok = true) => async () => ({ ok, arrayBuffer: async () => bytes });
  assert.ok(await fetchLogo('https://x.test/a.png', reply(png)));
  assert.ok(await fetchLogo('https://x.test/a.jpg', reply(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))));
  assert.strictEqual(await fetchLogo('https://x.test/a.svg', reply(Buffer.from('<svg/>'))), null);
  assert.strictEqual(await fetchLogo('https://x.test/a.png', reply(png, false)), null);
  assert.strictEqual(await fetchLogo('ftp://x.test/a.png', reply(png)), null);
  assert.strictEqual(await fetchLogo('', reply(png)), null);
});

test('rateFromAmount recovers the typed rate, as the screen version does', () => {
  assert.strictEqual(rateFromAmount(591.78, 2191.78), 27);
  assert.strictEqual(rateFromAmount(0, 100), 0);
  assert.strictEqual(rateFromAmount(1, 5), 0);
});

test('clean keeps Spanish letters, turns the minus into a hyphen and drops what Helvetica cannot print', () => {
  assert.strictEqual(clean('Descripción ÑAÑA −5'), 'Descripción ÑAÑA -5');
  assert.strictEqual(clean('Empresa 🚀 «uno»'), 'Empresa  «uno»');
  assert.strictEqual(clean(null), '');
});
