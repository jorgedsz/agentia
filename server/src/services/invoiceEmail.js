// Emailing an invoice: ONE message with the invoice as a PDF attachment and the
// usage report of the payment it was issued for in the body.
//
// WHEN. Right after a payment settles (afterSettlement below, called from
// utils/creditSettlement.js), for an issuer that switched it on
// (BillingProfile.invoiceEmailEnabled), and by hand from the Facturas screen
// (POST /api/invoices/:id/email), which is also how a test copy is sent to an
// address of the issuer's choosing.
//
// FROM. The Google account connected on the ISSUER's own account - the owner of
// the invoice's BillingProfile - and from nowhere else. The usage report on its
// own walks up the chain and falls back to the platform owner's mailbox; an
// invoice must not, because a fiscal document sent from somebody else's
// personal address is worse than one not sent. Without that connection the
// email is not sent, the reason is returned, and the payment still gets its
// usage report the way it always did.
//
// TO. The client's receipt address, the same one the usage report goes to
// (resolveReceiptEmail: the account's own, else a partner's above it, else the
// account's login email). COPY to BillingProfile.invoiceEmailCc, so the issuer
// sees in its own inbox that the message really left.
//
// NEVER THROWS. Everything here runs after money already moved; a failure is a
// `{ sent: false, reason }` and a log line, never an exception into a payment.

const { present } = require('../utils/invoicePresenter');
const { renderInvoicePdf } = require('./invoicePdf');
const { resolveReceiptEmail } = require('./creditCheckout');
const paymentReport = require('./paymentReport');
const gmailService = require('./gmailService');
const correoServicio = require('./correoServicio');
const { isEmail, parseEmailList } = require('../utils/emailAddress');

const money = (n, currency = 'USD') => `${currency} ${(Number(n) || 0).toFixed(2)}`;
const escape = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The opening of the email, above the usage report. */
function renderIntroHtml({ invoice, accountName, issuerName, withReport = true }) {
  return `
  <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:680px;margin:0 auto 24px;color:#111827">
    <p style="font-size:15px;margin:0 0 12px">Hola${accountName ? ` ${escape(accountName)}` : ''},</p>
    <p style="font-size:15px;margin:0 0 12px">
      Adjuntamos la factura <strong>${escape(invoice.number)}</strong> por
      <strong>${escape(money(invoice.total, invoice.currency))}</strong>${issuerName ? `, emitida por ${escape(issuerName)}` : ''}.
    </p>
    ${withReport ? `<p style="font-size:14px;margin:0;color:#4b5563">
      Más abajo está el detalle del consumo que cubre el pago.
    </p>` : ''}
  </div>`;
}

/**
 * Send one invoice by email.
 *
 * `invoiceRow` is the Invoice row as stored. Options:
 *   · purchase  the CreditPurchase it was issued for, when known - its usage
 *               report goes in the body. Looked up from the row when omitted.
 *   · to        send ONLY to this address: a test or a resend to somebody else.
 *               No copy, and the invoice's emailedAt/emailedTo are left alone,
 *               because the client did not receive anything.
 *   · auto      true when called right after a payment: then the issuer's
 *               switch decides, and an invoice already emailed is not sent again.
 *
 * Resolves to { sent, to, cc, senderEmail } or { sent: false, reason, code }.
 * `code` is stable for callers: 'disabled', 'already-sent', 'no-recipient',
 * 'no-sender', 'failed'.
 */
async function sendInvoiceEmail(prisma, invoiceRow, { purchase = null, to = null, auto = false } = {}) {
  try {
    if (!invoiceRow) return { sent: false, code: 'failed', reason: 'invoice not found' };

    const profile = await prisma.billingProfile.findUnique({ where: { id: invoiceRow.profileId } });
    if (!profile) return { sent: false, code: 'failed', reason: 'the invoice has no issuing company' };

    if (auto && !profile.invoiceEmailEnabled) return { sent: false, code: 'disabled', reason: 'emailing invoices is off for this company' };
    if (auto && invoiceRow.emailedAt) return { sent: false, code: 'already-sent', reason: 'already emailed' };

    const client = invoiceRow.userId
      ? await prisma.user.findUnique({ where: { id: invoiceRow.userId } })
      : null;

    const test = !!to;
    // The address the issuer typed for this client's invoices, else the same
    // receipt address the usage report goes to.
    const recipient = test
      ? String(to).trim()
      : (client ? (client.invoiceEmail || await resolveReceiptEmail(prisma, client)) : null);
    if (!recipient || !isEmail(recipient)) {
      return { sent: false, code: 'no-recipient', reason: 'the client has no email address to send the invoice to' };
    }
    const cc = test ? [] : parseEmailList(profile.invoiceEmailCc).filter((a) => a.toLowerCase() !== recipient.toLowerCase());

    const invoice = present(invoiceRow);
    const accountName = invoice.client?.company || client?.companyName || client?.name || '';
    const issuerName = invoice.issuer?.issuerName || invoice.issuer?.brandName || '';

    // The payment behind it, for the usage report. An invoice made by hand has
    // none, and goes out with the opening alone.
    let paid = purchase;
    if (!paid && invoiceRow.creditPurchaseId) {
      paid = await prisma.creditPurchase.findUnique({ where: { id: invoiceRow.creditPurchaseId } }).catch(() => null);
    }

    let html;
    if (paid) {
      const report = await paymentReport.buildPaymentReport(prisma, paid);
      const { partnerBrandName } = client ? await paymentReport.brandOf(prisma, client) : { partnerBrandName: null };
      html = renderIntroHtml({ invoice, accountName, issuerName })
        + paymentReport.renderPaymentReportHtml(report, {
          brandName: partnerBrandName,
          accountName: client?.companyName || client?.name || client?.email || accountName,
          paidAt: invoice.paidAt ? new Date(invoice.paidAt) : new Date(),
          // Only the payment and the period it covers: the invoice attached
          // already carries the amounts (Ed, 2026-12-22).
          summaryOnly: true,
        });
    } else {
      html = renderIntroHtml({ invoice, accountName, issuerName, withReport: false });
    }

    const pdf = await renderInvoicePdf(invoice);
    // No amount in the subject (Ed, 2026-12-22): it is in the invoice itself.
    const subject = `${test ? '[PRUEBA] ' : ''}Factura ${invoice.number}${accountName ? ` · ${accountName}` : ''}`;

    const attachments = [{ filename: pdf.filename, contentType: 'application/pdf', content: pdf.buffer }];
    let result;
    if (correoServicio.configured()) {
      // Nebo's mail service: it sends from the mailbox connected there. A typed
      // «Enviar desde» that is not that mailbox is refused rather than sent
      // from another address than the issuer asked for.
      const wanted = (profile.invoiceEmailFrom || '').trim().toLowerCase();
      if (wanted) {
        const conn = await correoServicio.connection();
        if (conn && conn.email && conn.email.toLowerCase() !== wanted) {
          result = { sent: false, code: 'no-sender', reason: `${profile.invoiceEmailFrom} is not the mailbox connected in correo-servicio (${conn.email})` };
        }
      }
      if (!result) {
        result = await correoServicio.send({ to: recipient, cc, subject, html, senderName: issuerName, attachments });
      }
    } else {
      result = await gmailService.sendEmail(prisma, client, {
        to: recipient,
        cc,
        subject,
        html,
        attachments,
        senderUserId: profile.ownerId,
        senderEmail: profile.invoiceEmailFrom || null,
      });
      if (!result.sent) result.code = /no Google account/.test(result.reason || '') ? 'no-sender' : 'failed';
    }

    if (!result.sent) {
      console.warn(`[InvoiceEmail] ${invoice.number} not sent: ${result.reason}`);
      return { sent: false, code: result.code || 'failed', reason: result.reason };
    }

    if (!test) {
      const now = new Date();
      await prisma.invoice.update({
        where: { id: invoiceRow.id },
        data: { emailedAt: now, emailedTo: recipient },
      }).catch((err) => console.error('[InvoiceEmail] Could not record the send:', err.message));
      // The report travelled inside this email, so the report on its own must
      // not go out again for the same payment.
      if (paid && !paid.reportSentAt) {
        await prisma.creditPurchase.update({
          where: { id: paid.id },
          data: { reportSentAt: now },
        }).catch(() => {});
      }
    }

    console.log(`[InvoiceEmail] ${invoice.number} sent to ${recipient}${cc.length ? ` (cc ${cc.join(', ')})` : ''}${test ? ' [test]' : ''}`);
    return { sent: true, to: recipient, cc, senderEmail: result.senderEmail || null, logoMissing: pdf.logoMissing };
  } catch (error) {
    console.error('[InvoiceEmail] Failed:', error.message);
    return { sent: false, code: 'failed', reason: error.message };
  }
}

/**
 * Everything that follows a settled payment, IN ORDER: issue its invoice, then
 * email the invoice with the usage report inside - or, when that does not
 * happen for any reason (no invoice for this account, the issuer has emailing
 * off, no Google connected on the issuer's account, Gmail refused), the usage
 * report on its own exactly as before. So the client always gets the report,
 * and never gets it twice.
 *
 * In order rather than in parallel because the second step depends on the
 * first: the email carries the invoice. Issuing takes milliseconds.
 */
async function afterSettlement(prisma, purchase, deps = {}) {
  const issue = deps.issueInvoiceForPurchase || require('./invoiceService').issueInvoiceForPurchase;
  const sendReport = deps.sendPaymentReport || paymentReport.sendPaymentReport;
  const sendInvoice = deps.sendInvoiceEmail || sendInvoiceEmail;

  let invoice = null;
  try {
    invoice = await issue(prisma, purchase);
  } catch (err) {
    console.error('[Credits] Could not issue the invoice:', err.message);
  }

  if (invoice) {
    const emailed = await sendInvoice(prisma, invoice, { purchase, auto: true });
    if (emailed.sent || emailed.code === 'already-sent') return { invoice, email: emailed, report: null };
    const report = await sendReport(prisma, purchase);
    return { invoice, email: emailed, report };
  }

  const report = await sendReport(prisma, purchase);
  return { invoice: null, email: null, report };
}

module.exports = { sendInvoiceEmail, afterSettlement, isEmail };
