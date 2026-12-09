// The invoice row, shaped the way every renderer reads it: the screen (through
// the API), the server-side PDF (services/invoicePdf.js) and the email
// (services/invoiceEmail.js). One copy, so the three cannot drift apart.
//
// Everything a rendered invoice shows comes from the snapshots frozen on the
// row at issue time — issuerSnapshot and clientSnapshot — and NEVER from the
// live BillingProfile or User. See controllers/invoiceController.js.

/**
 * Parse one of the frozen JSON snapshot columns. A column that cannot be
 * parsed must not take the whole response down with it: the rest of the
 * document (the numbers, the dates, the invoice number) is still readable and
 * still worth showing, so a broken snapshot degrades to the empty shape and is
 * logged instead of thrown.
 */
function parseSnapshot(raw, fallback, label, invoiceId) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch (error) {
    console.error(`[Invoices] Invoice ${invoiceId} has an unreadable ${label}:`, error.message);
    return fallback;
  }
}

/**
 * Everything the document needs, with the three JSON columns parsed into the
 * shapes a renderer reads: `lines` (the DESCRIPCIÓN rows), `issuer` and
 * `client`. Pure and synchronous — it looks nothing up.
 */
function present(invoice) {
  return {
    id: invoice.id,
    number: invoice.number,
    currency: invoice.currency,
    subtotal: invoice.subtotal,
    taxLabel: invoice.taxLabel,
    taxRate: invoice.taxRate,
    taxAmount: invoice.taxAmount,
    retention: invoice.retention,
    // What the RETENCIÓN row is called, frozen at issue time like taxLabel.
    // Null on an invoice issued before the column existed, and on those the
    // document printed the literal 'RETENCIÓN' — so that is what it keeps
    // printing, rather than a blank row header or the issuer's current label.
    retentionLabel: invoice.retentionLabel || 'RETENCIÓN',
    total: invoice.total,
    // What was ACTUALLY collected for this document. Below `total` whenever the
    // issuer shows the tax without charging it to the client - which is the
    // whole reason the column exists, since the document then asks for more
    // than the money that came in and has to say so. Null on an invoice issued
    // before the column existed: that means "unknown", not "nothing paid", and
    // the renderer must not print a shortfall for it.
    amountPaid: invoice.amountPaid ?? null,
    totalInWords: invoice.totalInWords,
    issuedAt: invoice.issuedAt,
    dueAt: invoice.dueAt ?? null,
    // When the client ACTUALLY paid, frozen at issue time off
    // CreditPurchase.settledAt (falling back to that purchase's createdAt — see
    // services/invoiceService.js). Null on an invoice issued before the column
    // existed, and the renderer then omits the line rather than printing an
    // empty label.
    paidAt: invoice.paidAt ?? null,
    // When this document was last REBUILT from current data, keeping its
    // number. Null on a document that still says what it said at issue time,
    // which is almost all of them. It is part of what the document PRINTS, not
    // a panel detail: somebody may be holding the previous copy of this same
    // number, and this line is how the two are told apart.
    regeneratedAt: invoice.regeneratedAt ?? null,
    // The last time this invoice was emailed to the client, and to which
    // address. Panel information only - never printed on the document.
    emailedAt: invoice.emailedAt ?? null,
    emailedTo: invoice.emailedTo ?? null,
    // The payment this invoice was issued for, when it still exists. Null on an
    // invoice whose purchase was deleted (SetNull) — the invoice survives it.
    // Spelled `purchaseId` here and in the payments list, and it is the same id
    // the /by-purchase/:purchaseId route takes: one name for one thing, so the
    // client never translates between two spellings. The COLUMN stays
    // `creditPurchaseId`; only the API shape is normalised.
    purchaseId: invoice.creditPurchaseId ?? null,
    lines: parseSnapshot(invoice.conceptLines, [], 'conceptLines', invoice.id),
    issuer: parseSnapshot(invoice.issuerSnapshot, {}, 'issuerSnapshot', invoice.id),
    client: parseSnapshot(invoice.clientSnapshot, {}, 'clientSnapshot', invoice.id),
  };
}

module.exports = { present, parseSnapshot };
