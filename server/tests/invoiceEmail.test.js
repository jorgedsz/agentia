const test = require('node:test');
const assert = require('node:assert');

const gmailService = require('../src/services/gmailService');
const paymentReport = require('../src/services/paymentReport');
const { sendInvoiceEmail, afterSettlement } = require('../src/services/invoiceEmail');

// ---------------------------------------------------------------------------
// Emailing an invoice: one message with the PDF and the usage report, from the
// ISSUER's own Google account, to the client's receipt address with the
// issuer's copy.
//
// Gmail and the usage report are replaced for every test (the module objects
// are patched, which is how invoiceEmail.js reaches them), so nothing leaves
// the machine and the report needs no call or message tables.
// ---------------------------------------------------------------------------

const realSend = gmailService.sendEmail;
const realBuild = paymentReport.buildPaymentReport;
const realBrand = paymentReport.brandOf;

let sent;
function stubGmail(result = { sent: true, senderEmail: 'admin@nebo.test' }) {
  sent = [];
  gmailService.sendEmail = async (prisma, forUser, args) => {
    sent.push({ forUser, ...args });
    return typeof result === 'function' ? result(args) : result;
  };
}

test.beforeEach(() => {
  stubGmail();
  paymentReport.buildPaymentReport = async () => ({
    period: { start: new Date('2026-11-12'), end: new Date('2026-11-25') },
    totals: {
      paid: 1600, calls: 0, messages: 0, callsCost: 0, messagesCost: 0, usage: 0,
      otherCharges: 0, credits: 0, total: 0, taxLabel: 'ITBIS', taxRate: 0, taxAmount: 0, charged: 1600,
    },
    days: [],
    otherCharges: [],
    detailed: true,
    timezone: 'America/Bogota',
  });
  paymentReport.brandOf = async () => ({ partnerBrandName: 'Nebo AI' });
});

test.after(() => {
  gmailService.sendEmail = realSend;
  paymentReport.buildPaymentReport = realBuild;
  paymentReport.brandOf = realBrand;
});

const INVOICE = {
  id: 16,
  number: 'FAC-000007',
  profileId: 1,
  userId: 16,
  creditPurchaseId: 82,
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
  conceptLines: JSON.stringify([{ description: 'Recarga de Saldo', total: 2191.78 }]),
  issuerSnapshot: JSON.stringify({ issuerName: 'LM CONSULTING GROUP USA LLC' }),
  clientSnapshot: JSON.stringify({ company: 'JH ELECTROALAMBRES' }),
  issuedAt: new Date('2026-11-26T12:49:27Z'),
  paidAt: new Date('2026-11-25T14:00:00Z'),
  emailedAt: null,
  emailedTo: null,
};

const PURCHASE = { id: 82, userId: 16, amount: 1600, credits: 1600, reportSentAt: null, createdAt: new Date('2026-11-25T14:00:00Z') };

function makePrisma({ profile = {}, client = {}, invoice = INVOICE } = {}) {
  const writes = { invoice: [], purchase: [] };
  return {
    _writes: writes,
    billingProfile: {
      findUnique: async () => ({ id: 1, ownerId: 14, invoiceEmailEnabled: true, invoiceEmailCc: 'admin@nebo.test', ...profile }),
    },
    user: {
      findUnique: async ({ where }) => (where.id === 16
        ? { id: 16, role: 'CLIENT', email: 'proyecto@jh.test', receiptEmail: null, agencyId: 14, companyName: null, ...client }
        : { id: where.id, receiptEmail: null, companyName: 'Nebo AI' }),
    },
    creditPurchase: {
      findUnique: async () => PURCHASE,
      update: async (args) => { writes.purchase.push(args); return {}; },
    },
    invoice: {
      findUnique: async () => invoice,
      update: async (args) => { writes.invoice.push(args); return { ...invoice, ...args.data }; },
    },
  };
}

test('the automatic send goes to the receipt address, copies the issuer and attaches the PDF', async () => {
  const prisma = makePrisma();
  const result = await sendInvoiceEmail(prisma, INVOICE, { purchase: PURCHASE, auto: true });

  assert.strictEqual(result.sent, true);
  assert.strictEqual(sent.length, 1);
  const mail = sent[0];
  assert.strictEqual(mail.to, 'proyecto@jh.test');
  assert.deepStrictEqual(mail.cc, ['admin@nebo.test']);
  // From the ISSUER's own account (the profile's owner), never walked or defaulted.
  assert.strictEqual(mail.senderUserId, 14);
  // No amount in the subject: it is in the invoice.
  assert.strictEqual(mail.subject, 'Factura FAC-000007 · JH ELECTROALAMBRES');
  assert.match(mail.html, /Adjuntamos la factura <strong>FAC-000007<\/strong>/);
  // The report goes as far as the payment and the period it covers, and stops.
  assert.match(mail.html, /Reporte de consumo pagado/);
  assert.match(mail.html, /Pago recibido/);
  assert.match(mail.html, /Período cubierto/);
  assert.doesNotMatch(mail.html, /Total del período|Detalle por día|Consumo del período|Otros cobros|recibo del pago lo envía Stripe/);
  assert.strictEqual(mail.attachments.length, 1);
  assert.strictEqual(mail.attachments[0].filename, 'FAC-000007.pdf');
  assert.strictEqual(mail.attachments[0].contentType, 'application/pdf');
  assert.strictEqual(mail.attachments[0].content.slice(0, 5).toString(), '%PDF-');

  // Recorded on the invoice, and the report counts as sent: it travelled inside.
  assert.strictEqual(prisma._writes.invoice.length, 1);
  assert.strictEqual(prisma._writes.invoice[0].data.emailedTo, 'proyecto@jh.test');
  assert.ok(prisma._writes.invoice[0].data.emailedAt instanceof Date);
  assert.strictEqual(prisma._writes.purchase.length, 1);
  assert.ok(prisma._writes.purchase[0].data.reportSentAt instanceof Date);
});

test('the client\'s own receipt address wins over its login email', async () => {
  const prisma = makePrisma({ client: { receiptEmail: 'contabilidad@jh.test' } });
  await sendInvoiceEmail(prisma, INVOICE, { purchase: PURCHASE, auto: true });
  assert.strictEqual(sent[0].to, 'contabilidad@jh.test');
});

test('the address typed for the client wins over its receipt address', async () => {
  const prisma = makePrisma({ client: { receiptEmail: 'contabilidad@jh.test', invoiceEmail: 'facturas@jh.test' } });
  await sendInvoiceEmail(prisma, INVOICE, { purchase: PURCHASE, auto: true });
  assert.strictEqual(sent[0].to, 'facturas@jh.test');
  assert.strictEqual(prisma._writes.invoice[0].data.emailedTo, 'facturas@jh.test');
});

test('«Enviar desde» is handed to Gmail as the one address to send from', async () => {
  await sendInvoiceEmail(makePrisma({ profile: { invoiceEmailFrom: 'admin@nebo.test' } }), INVOICE, { purchase: PURCHASE, auto: true });
  assert.strictEqual(sent[0].senderUserId, 14);
  assert.strictEqual(sent[0].senderEmail, 'admin@nebo.test');

  await sendInvoiceEmail(makePrisma(), INVOICE, { purchase: PURCHASE, auto: true });
  assert.strictEqual(sent[1].senderEmail, null);
});

test('a typed sender that is not connected: not sent, code no-sender', async () => {
  stubGmail({ sent: false, reason: 'otra@nebo.test is not a Google account connected on the issuing account (no Google account connected to send from)' });
  const result = await sendInvoiceEmail(makePrisma({ profile: { invoiceEmailFrom: 'otra@nebo.test' } }), INVOICE, { purchase: PURCHASE, auto: true });
  assert.strictEqual(result.code, 'no-sender');
});

test('with emailing switched off, the automatic send does nothing', async () => {
  const prisma = makePrisma({ profile: { invoiceEmailEnabled: false } });
  const result = await sendInvoiceEmail(prisma, INVOICE, { purchase: PURCHASE, auto: true });
  assert.strictEqual(result.sent, false);
  assert.strictEqual(result.code, 'disabled');
  assert.strictEqual(sent.length, 0);
});

test('an invoice already emailed is not sent again automatically', async () => {
  const done = { ...INVOICE, emailedAt: new Date() };
  const result = await sendInvoiceEmail(makePrisma({ invoice: done }), done, { purchase: PURCHASE, auto: true });
  assert.strictEqual(result.code, 'already-sent');
  assert.strictEqual(sent.length, 0);
});

test('a test send goes only to the typed address, without copy, and records nothing', async () => {
  // Works even with automatic emailing off: this is the button.
  const prisma = makePrisma({ profile: { invoiceEmailEnabled: false } });
  const result = await sendInvoiceEmail(prisma, INVOICE, { to: 'prueba@nebo.test' });
  assert.strictEqual(result.sent, true);
  assert.strictEqual(sent[0].to, 'prueba@nebo.test');
  assert.deepStrictEqual(sent[0].cc, []);
  assert.match(sent[0].subject, /^\[PRUEBA\] Factura FAC-000007/);
  assert.strictEqual(prisma._writes.invoice.length, 0);
  assert.strictEqual(prisma._writes.purchase.length, 0);
});

test('a copy address equal to the recipient is not copied twice', async () => {
  const prisma = makePrisma({ profile: { invoiceEmailCc: 'proyecto@jh.test, otra@nebo.test' } });
  await sendInvoiceEmail(prisma, INVOICE, { purchase: PURCHASE, auto: true });
  assert.deepStrictEqual(sent[0].cc, ['otra@nebo.test']);
});

test('no Google on the issuer\'s account: not sent, code no-sender, nothing recorded', async () => {
  stubGmail({ sent: false, reason: 'the issuing account has no Google account connected to send from' });
  const prisma = makePrisma();
  const result = await sendInvoiceEmail(prisma, INVOICE, { purchase: PURCHASE, auto: true });
  assert.strictEqual(result.sent, false);
  assert.strictEqual(result.code, 'no-sender');
  assert.strictEqual(prisma._writes.invoice.length, 0);
});

test('an invoice made by hand (no payment) goes with the opening alone', async () => {
  const manual = { ...INVOICE, creditPurchaseId: null };
  await sendInvoiceEmail(makePrisma({ invoice: manual }), manual, {});
  assert.doesNotMatch(sent[0].html, /Reporte de consumo pagado/);
  assert.match(sent[0].html, /Adjuntamos la factura/);
});

// ---------------------------------------------------------------------------
// afterSettlement: the order of things after a payment.
// ---------------------------------------------------------------------------

function deps({ invoice = INVOICE, email = { sent: true }, issueThrows = false } = {}) {
  const calls = { issue: 0, email: 0, report: 0 };
  return {
    calls,
    issueInvoiceForPurchase: async () => {
      calls.issue += 1;
      if (issueThrows) throw new Error('boom');
      return invoice;
    },
    sendInvoiceEmail: async () => { calls.email += 1; return email; },
    sendPaymentReport: async () => { calls.report += 1; return { sent: true }; },
  };
}

test('invoice emailed: the report does not go out on its own as well', async () => {
  const d = deps();
  await afterSettlement({}, PURCHASE, d);
  assert.deepStrictEqual(d.calls, { issue: 1, email: 1, report: 0 });
});

test('emailing off or failed: the report goes out on its own, as before', async () => {
  for (const email of [{ sent: false, code: 'disabled' }, { sent: false, code: 'no-sender' }, { sent: false, code: 'failed' }]) {
    const d = deps({ email });
    await afterSettlement({}, PURCHASE, d);
    assert.deepStrictEqual(d.calls, { issue: 1, email: 1, report: 1 }, email.code);
  }
});

test('no invoice for this account (or issuing failed): just the report', async () => {
  const none = deps({ invoice: null });
  await afterSettlement({}, PURCHASE, none);
  assert.deepStrictEqual(none.calls, { issue: 1, email: 0, report: 1 });

  const broken = deps({ issueThrows: true });
  await afterSettlement({}, PURCHASE, broken);
  assert.deepStrictEqual(broken.calls, { issue: 1, email: 0, report: 1 });
});

// ---------------------------------------------------------------------------
// Through correo-servicio (CORREO_URL + CORREO_CLAVE set): the mailbox is the
// one connected there (admin@neboaiconsulting.com for client "nebo"), and
// Gmail inside this platform is not touched.
// ---------------------------------------------------------------------------

const correoServicio = require('../src/services/correoServicio');

function withService(t, { conn = { connected: true, email: 'admin@nebo.test', provider: 'google' }, result = { sent: true, senderEmail: 'admin@nebo.test', id: 'm1' } } = {}) {
  const real = { send: correoServicio.send, connection: correoServicio.connection };
  const env = { url: process.env.CORREO_URL, key: process.env.CORREO_CLAVE };
  process.env.CORREO_URL = 'https://correo.test';
  process.env.CORREO_CLAVE = 'k'.repeat(24);
  const calls = [];
  correoServicio.send = async (args) => { calls.push(args); return typeof result === 'function' ? result(args) : result; };
  correoServicio.connection = async () => conn;
  t.after(() => {
    Object.assign(correoServicio, real);
    if (env.url === undefined) delete process.env.CORREO_URL; else process.env.CORREO_URL = env.url;
    if (env.key === undefined) delete process.env.CORREO_CLAVE; else process.env.CORREO_CLAVE = env.key;
  });
  return calls;
}

test('with correo-servicio configured the invoice goes through it, not through Gmail', async (t) => {
  const calls = withService(t);
  const prisma = makePrisma();
  const result = await sendInvoiceEmail(prisma, INVOICE, { purchase: PURCHASE, auto: true });

  assert.strictEqual(result.sent, true);
  assert.strictEqual(result.senderEmail, 'admin@nebo.test');
  assert.strictEqual(sent.length, 0);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].to, 'proyecto@jh.test');
  assert.deepStrictEqual(calls[0].cc, ['admin@nebo.test']);
  assert.strictEqual(calls[0].senderName, 'LM CONSULTING GROUP USA LLC');
  assert.strictEqual(calls[0].attachments[0].filename, 'FAC-000007.pdf');
  assert.strictEqual(calls[0].attachments[0].content.slice(0, 5).toString(), '%PDF-');
  assert.strictEqual(prisma._writes.invoice.length, 1);
});

test('correo-servicio: a typed «Enviar desde» that is not the connected mailbox is refused', async (t) => {
  const calls = withService(t);
  const result = await sendInvoiceEmail(makePrisma({ profile: { invoiceEmailFrom: 'otro@nebo.test' } }), INVOICE, { purchase: PURCHASE, auto: true });
  assert.strictEqual(result.sent, false);
  assert.strictEqual(result.code, 'no-sender');
  assert.strictEqual(calls.length, 0);

  // The same address, in other case, is fine.
  const ok = await sendInvoiceEmail(makePrisma({ profile: { invoiceEmailFrom: 'Admin@Nebo.test' } }), INVOICE, { purchase: PURCHASE, auto: true });
  assert.strictEqual(ok.sent, true);
});

test('correo-servicio: no mailbox connected there → no-sender, and the report goes out alone', async (t) => {
  withService(t, { result: { sent: false, code: 'no-sender', reason: 'Este cliente no tiene una cuenta de correo conectada.' } });
  const prisma = makePrisma();
  const result = await sendInvoiceEmail(prisma, INVOICE, { purchase: PURCHASE, auto: true });
  assert.strictEqual(result.sent, false);
  assert.strictEqual(result.code, 'no-sender');
  assert.strictEqual(prisma._writes.invoice.length, 0);
  assert.strictEqual(prisma._writes.purchase.length, 0);
});

test('the usage report on its own still carries the full detail', () => {
  const { renderPaymentReportHtml } = require('../src/services/paymentReport');
  const report = {
    period: { start: new Date('2026-12-10T14:39:00Z'), end: new Date('2026-12-17T13:00:00Z') },
    totals: { paid: 1600, calls: 1, callsCost: 1, messages: 2, messagesCost: 2, usage: 3, total: 3, otherCharges: 0, credits: 0, taxAmount: 0 },
    days: [], detailed: true, otherCharges: [], timezone: 'America/Bogota',
  };
  const full = renderPaymentReportHtml(report, { brandName: 'Nebo AI', accountName: 'JH', paidAt: new Date('2026-12-17T13:00:40Z') });
  assert.match(full, /Total del período/);
  assert.match(full, /Detalle por día/);
  const short = renderPaymentReportHtml(report, { brandName: 'Nebo AI', accountName: 'JH', paidAt: new Date('2026-12-17T13:00:40Z'), summaryOnly: true });
  assert.match(short, /Período cubierto/);
  assert.doesNotMatch(short, /Total del período|Detalle por día/);
  assert.strictEqual((short.match(/<div/g) || []).length, (short.match(/<\/div>/g) || []).length);
});
