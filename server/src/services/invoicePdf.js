// The invoice as a PDF, made on the server.
//
// The panel already produces a PDF, in the browser: client/src/components/
// Dashboard/InvoiceDocument.jsx prints its own rendered node with html2pdf.js.
// That needs somebody to open the invoice and click. An invoice EMAILED the
// moment a payment settles has nobody in front of a browser, so this draws the
// same document here, with pdfkit (plain JavaScript, no headless browser - the
// server runs on a small machine, and a Chromium per payment is not worth it).
//
// THIS IS A SECOND RENDERER OF THE SAME DOCUMENT, so it follows the same rule
// as the first: everything comes off the presented invoice row
// (utils/invoicePresenter.js) - the frozen issuer and client snapshots, the
// frozen amounts. Nothing is looked up, so an invoice issued in March prints
// what it said in March. The one thing fetched is the logo's image bytes, from
// the URL frozen on the snapshot.
//
// Same layout, same rows, same rules as InvoiceDocument.jsx: the tax row only
// when a tax was charged, the RETENCIÓN row always (blank when there is none,
// signed when there is), the shortfall box only when money is genuinely
// missing, the payment date as the only date. A change to what that component
// prints belongs here too.

const PDFDocument = require('pdfkit');

const INK = '#111827';
const MUTED = '#4b5563';
const RULE = '#d1d5db';
const ACCENT = INK;

// The printed format is a spreadsheet: one line still has a page of rows.
const TABLE_ROWS = 8;
const CENT = 0.01;

// A4 in points, with the margins the browser version prints with (~8 mm plus
// the document's own padding).
const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 40;
const WIDTH = PAGE.width - MARGIN * 2;

// The logo is fetched once per PDF. Bounded both ways: a slow or huge image
// must not hold up an invoice email, which goes out without the logo instead.
const LOGO_TIMEOUT_MS = 5000;
const LOGO_MAX_BYTES = 2 * 1024 * 1024;

const money = (n, currency) => `${currency || 'USD'} ${(Number(n) || 0).toFixed(2)}`;
const toCent = (n) => Math.round((Number(n) || 0) * 100) / 100;
const rateOf = (n) => String(Number(n) || 0);

// DD/MM/AAAA in the platform's billing zone, the date the client reads on the
// screen version for the same instant.
const TIMEZONE = process.env.PAYMENT_REPORT_TIMEZONE || 'America/Bogota';
function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE, day: '2-digit', month: '2-digit', year: 'numeric',
  }).formatToParts(d);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return `${get('day')}/${get('month')}/${get('year')}`;
}

// The rate behind a RETENCIÓN amount - the same function, and the same
// reasoning, as rateFromAmount in InvoiceDocument.jsx: the invoice stores the
// amount, not the rate, and the fewest decimals that reproduce the amount to
// the cent is the rate that was typed. 0 means "too small to tell", and then
// no rate is printed rather than a wrong one.
function rateFromAmount(amount, subtotal) {
  const net = Number(subtotal) || 0;
  const amt = Number(amount) || 0;
  if (net < 10 || amt <= 0) return 0;
  const rounded = (n) => Math.round(Number((n * 100).toPrecision(15))) / 100;
  const raw = (amt / net) * 100;
  for (const step of [1, 10, 100]) {
    const candidate = Math.round(raw * step) / step;
    if (rounded((net * candidate) / 100) === amt) return candidate;
  }
  return Math.round(raw * 100) / 100;
}

// pdfkit's built-in Helvetica speaks WinAnsi: every Spanish letter is there,
// but a character outside it (an emoji in a company name, the true minus sign)
// prints as garbage. The minus becomes a hyphen; anything else unprintable
// is dropped rather than printed as a wrong glyph.
const WINANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
function clean(value) {
  return String(value ?? '')
    .replace(/−/g, '-')
    .replace(/[^\n\x20-\x7e\xa0-\xff]/g, (ch) => (WINANSI_EXTRA.has(ch) ? ch : ''));
}

/** The logo's bytes when they are a PNG or a JPEG pdfkit can draw, else null. */
async function fetchLogo(url, fetchImpl = globalThis.fetch) {
  if (!url || !/^https?:\/\//i.test(url) || typeof fetchImpl !== 'function') return null;
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(LOGO_TIMEOUT_MS) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > LOGO_MAX_BYTES) return null;
    const isPng = buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
    return isPng || isJpeg ? buf : null;
  } catch {
    return null;
  }
}

/** Draw a `Label: value` line, the brick every block is built from. */
function field(doc, x, y, width, label, value) {
  doc.font('Helvetica-Bold').fontSize(9).fillColor(MUTED).text(clean(label), x, y, { continued: true, width });
  doc.font('Helvetica').fontSize(9).fillColor(INK).text(` ${clean(value)}`);
  return doc.y + 2;
}

function site(doc, x, y, width, s) {
  if (!s) return y;
  let cy = y;
  const line = (text, opts = {}) => {
    if (!text) return;
    doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor(INK)
      .text(clean(text), x, cy, { width });
    cy = doc.y;
  };
  line(s.name, { bold: true });
  if (s.phone) line(`Teléfono: ${s.phone}`);
  line(s.city);
  line(s.address);
  return cy;
}

/**
 * Render a presented invoice (utils/invoicePresenter.js) to a PDF.
 * Resolves to { buffer, filename, logoMissing }. `logoMissing` is true when the
 * issuer has a logo URL that could not be drawn - the PDF is still complete.
 *
 * `options.fetch` is injected by tests; `options.compress` false makes the
 * text searchable in the raw bytes, which is how the tests read it.
 */
async function renderInvoicePdf(invoice, options = {}) {
  const issuer = invoice.issuer || {};
  const client = invoice.client || {};
  const lines = Array.isArray(invoice.lines) ? invoice.lines : [];
  const currency = invoice.currency;

  const logo = issuer.logoUrl ? await fetchLogo(issuer.logoUrl, options.fetch) : null;

  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    compress: options.compress !== false,
    info: {
      Title: clean(`Factura ${invoice.number || ''}`),
      Author: clean(issuer.issuerName || issuer.brandName || ''),
    },
  });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = MARGIN;
  const right = MARGIN + WIDTH;
  let y = MARGIN;

  // ── Header: the brand on the left, the legal issuer on the right ──────────
  const issuerBoxWidth = 190;
  const issuerX = right - issuerBoxWidth;
  let brandX = left;
  const headerTop = y;
  if (logo) {
    try {
      doc.image(logo, left, headerTop, { fit: [110, 44] });
      brandX = left + 120;
    } catch {
      // An image pdfkit cannot decode after all: the header goes on without it.
    }
  }
  const brandWidth = issuerX - 16 - brandX;
  doc.font('Helvetica-Bold').fontSize(20).fillColor(INK)
    .text(clean(issuer.brandName || ''), brandX, headerTop + 4, { width: brandWidth });
  let brandBottom = doc.y;
  if (issuer.slogan) {
    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED)
      .text(clean(issuer.slogan), brandX, brandBottom + 1, { width: brandWidth });
    brandBottom = doc.y;
  }

  doc.font('Helvetica-Bold').fontSize(10).fillColor(INK)
    .text(clean(issuer.issuerName || ''), issuerX + 12, headerTop + 6, { width: issuerBoxWidth - 12, align: 'right' });
  doc.font('Helvetica').fontSize(8.5).fillColor(MUTED)
    .text(clean(`RNC / ID: ${issuer.issuerRnc || ''}`), issuerX + 12, doc.y + 2, { width: issuerBoxWidth - 12, align: 'right' });
  const issuerBottom = doc.y;
  doc.save().lineWidth(2.5).strokeColor(ACCENT)
    .moveTo(issuerX + 2, headerTop + 2).lineTo(issuerX + 2, Math.max(issuerBottom, headerTop + 34)).stroke().restore();

  y = Math.max(brandBottom, issuerBottom, headerTop + (logo ? 44 : 0)) + 14;

  // ── The invoice's own number ──────────────────────────────────────────────
  doc.font('Helvetica-Bold').fontSize(17).fillColor(ACCENT)
    .text(clean(`NO. ${invoice.number || ''}`), left, y, { width: WIDTH });
  y = doc.y + 10;

  // ── Who it is for, and the one date ───────────────────────────────────────
  const colWidth = (WIDTH - 24) / 2;
  let ly = y;
  ly = field(doc, left, ly, colWidth, 'Empresa:', client.company);
  ly = field(doc, left, ly, colWidth, 'RNC:', client.rnc);
  ly = field(doc, left, ly, colWidth, 'Dirección:', client.address);
  ly = field(doc, left, ly, colWidth, 'Ciudad:', client.city);
  ly = field(doc, left, ly, colWidth, 'Teléfono:', client.phone);
  let ry = y;
  if (invoice.paidAt) ry = field(doc, left + colWidth + 24, ry, colWidth, 'Fecha:', fmtDate(invoice.paidAt));
  y = Math.max(ly, ry) + 10;

  // ── What is being charged ─────────────────────────────────────────────────
  const totalColWidth = 110;
  const descWidth = WIDTH - totalColWidth;
  const padX = 6;
  const rowH = 20;
  const hline = (yy, width, color, x0 = left, x1 = right) => {
    doc.save().lineWidth(width).strokeColor(color).moveTo(x0, yy).lineTo(x1, yy).stroke().restore();
  };

  hline(y, 1.5, INK);
  doc.font('Helvetica-Bold').fontSize(9).fillColor(INK)
    .text('DESCRIPCIÓN', left + padX, y + 6, { width: descWidth - padX * 2 })
    .text('TOTAL', left + descWidth + padX, y + 6, { width: totalColWidth - padX * 2, align: 'right' });
  y += rowH;
  hline(y, 1.5, INK);

  for (const line of lines) {
    doc.font('Helvetica').fontSize(9).fillColor(INK);
    const descH = doc.heightOfString(clean(line.description || ''), { width: descWidth - padX * 2 });
    const h = Math.max(rowH, descH + 12);
    doc.text(clean(line.description || ''), left + padX, y + 6, { width: descWidth - padX * 2 });
    doc.text(clean(money(line.total, currency)), left + descWidth + padX, y + 6, { width: totalColWidth - padX * 2, align: 'right' });
    y += h;
    hline(y, 0.75, RULE);
  }
  for (let i = lines.length; i < TABLE_ROWS; i += 1) {
    y += rowH;
    hline(y, 0.75, RULE);
  }

  // ── The totals, right-aligned under the TOTAL column ─────────────────────
  y += 10;
  const totalsWidth = 260;
  const tx = right - totalsWidth;
  const labelW = totalsWidth - totalColWidth;
  const totalRow = (label, value, { band = false } = {}) => {
    if (band) doc.save().rect(tx, y, totalsWidth, rowH).fill(ACCENT).restore();
    const color = band ? '#ffffff' : INK;
    doc.font('Helvetica-Bold').fontSize(9).fillColor(color)
      .text(clean(label), tx + padX, y + 6, { width: labelW - padX * 2 });
    doc.font(band ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor(color)
      .text(clean(value), tx + labelW + padX, y + 6, { width: totalColWidth - padX * 2, align: 'right' });
    y += rowH;
  };

  const hasTax = invoice.taxAmount > 0;
  const hasRetention = invoice.retention > 0;
  const retentionRate = hasRetention ? rateFromAmount(invoice.retention, invoice.subtotal) : 0;

  totalRow('TOTAL NETO', money(invoice.subtotal, currency));
  if (hasTax) totalRow(`${invoice.taxLabel || 'ITBIS'} (${rateOf(invoice.taxRate)}%)`, money(invoice.taxAmount, currency));
  totalRow(
    `${invoice.retentionLabel || 'RETENCIÓN'}${retentionRate > 0 ? ` (${rateOf(retentionRate)}%)` : ''}`,
    hasRetention ? `- ${money(invoice.retention, currency)}` : '',
  );
  totalRow('TOTAL A PAGAR', money(invoice.total, currency), { band: true });

  // ── Some of the TOTAL A PAGAR was never collected ─────────────────────────
  const paid = invoice.amountPaid === null || invoice.amountPaid === undefined ? null : toCent(invoice.amountPaid);
  const outstanding = paid === null ? 0 : toCent(invoice.total - paid);
  if (paid !== null && outstanding >= CENT) {
    y += 8;
    const boxTop = y;
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(INK)
      .text(clean(`RECIBIDO: ${money(paid, currency)} · PENDIENTE: ${money(outstanding, currency)}`), left + 8, y + 6, { width: WIDTH - 16 });
    doc.font('Helvetica').fontSize(8.5)
      .text(clean(`De los ${money(invoice.total, currency)} de esta factura ya se recibieron ${money(paid, currency)}. Quedan ${money(outstanding, currency)} por cobrar.`), left + 8, doc.y + 2, { width: WIDTH - 16 });
    y = doc.y + 6;
    doc.save().lineWidth(1.5).strokeColor(ACCENT).rect(left, boxTop, WIDTH, y - boxTop).stroke().restore();
  }

  // ── The amount spelled out ────────────────────────────────────────────────
  y += 12;
  const wordsText = clean(`TOTAL A PAGAR EN LETRAS: ${invoice.totalInWords || ''}`);
  doc.font('Helvetica-Bold').fontSize(8.5);
  const wordsH = doc.heightOfString(wordsText, { width: WIDTH - 16 }) + 12;
  doc.save().rect(left, y, WIDTH, wordsH).fill(ACCENT).restore();
  doc.fillColor('#ffffff').text(wordsText, left + 8, y + 6, { width: WIDTH - 16 });
  y += wordsH + 12;

  // ── Where to send the money ───────────────────────────────────────────────
  doc.font('Helvetica').fontSize(8.5).fillColor(INK)
    .text(clean(`Consignar en la cuenta ${issuer.bankAccount || ''} SWIFT ${issuer.swift || ''} número de ruta ${issuer.routingNumber || ''} - Banco ${issuer.bankName || ''}`), left, y, { width: WIDTH, align: 'center' });
  if (issuer.paymentMethod) {
    doc.text(clean(`El pago debe realizarse mediante la modalidad ${issuer.paymentMethod}`), left, doc.y + 2, { width: WIDTH, align: 'center' });
  }
  y = doc.y + 14;

  // ── Where the issuer can be found ─────────────────────────────────────────
  hline(y, 1.5, ACCENT);
  y += 8;
  const third = (WIDTH - 36) / 3;
  site(doc, left, y, third, issuer.site1);
  site(doc, left + third + 18, y, third, issuer.site2);
  let cy = y;
  const cx = left + (third + 18) * 2;
  if (issuer.contactEmail) {
    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text('Email: ', cx, cy, { continued: true, width: third })
      .fillColor(INK).text(clean(issuer.contactEmail));
    cy = doc.y;
  }
  if (issuer.contactWeb) {
    doc.font('Helvetica').fontSize(8.5).fillColor(INK).text(clean(issuer.contactWeb), cx, cy, { width: third });
    cy = doc.y;
  }

  doc.end();
  const buffer = await done;
  return {
    buffer,
    filename: `${String(invoice.number || 'factura').replace(/[^\w\s-]/g, '') || 'factura'}.pdf`,
    logoMissing: !!issuer.logoUrl && !logo,
  };
}

module.exports = { renderInvoicePdf, fetchLogo, rateFromAmount, clean, fmtDate };
