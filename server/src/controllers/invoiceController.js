// Reading the invoices a settled payment produced.
//
// Everything a rendered invoice shows comes from the snapshots frozen on the
// row at issue time — issuerSnapshot and clientSnapshot — and NEVER from the
// live BillingProfile or User. That is the whole point of freezing them: an
// invoice issued in March must keep saying what it said in March, after the
// issuer changes its RNC, after the client moves office, and after the
// client's account is deleted altogether (Invoice.userId is nullable + SetNull
// for exactly that reason). Any renderer added later must read `issuer` and
// `client` from here and look nothing up.

const {
  issueInvoiceForPurchase, issueManualInvoice, resolveManualIssuerProfile,
  buildRegeneratedInvoiceData, conceptFor, formatNumber, readClientSequence,
  InvoiceNumberTakenError, MAX_CORRELATIVE,
} = require('../services/invoiceService');
const { resolveTaxConfig } = require('../utils/taxes');
const { getAncestorPartners } = require('../utils/billingMode');
const { canConfigureBillingProfile } = require('../utils/accountAccess');
const { findOwnedProfile } = require('../utils/issuerProfile');
const { logAudit } = require('../utils/auditLog');
const { present, parseSnapshot } = require('../utils/invoicePresenter');
const { renderInvoicePdf } = require('../services/invoicePdf');
const { sendInvoiceEmail, isEmail } = require('../services/invoiceEmail');
const { resolveReceiptEmail } = require('../services/creditCheckout');

// A client's own invoice list is a side panel, not an accounting export: a cap
// keeps one account with years of auto-recharges from returning thousands of
// rows to a browser.
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

// The ceiling on a HAND-TYPED invoice amount.
//
// Not a policy about how much anyone may bill - a guard against a typo and
// against a document that cannot legally be completed. amountToSpanishWords
// throws at and above 1,000,000 (a fiscal document must carry its TOTAL EN
// LETRAS), and the figure typed here is the TOTAL A PAGAR, which the tax raises
// above itself: at this ceiling with a 27% tax on a 27% grossed-up net the total
// is ~684,932, comfortably inside that limit. So a slipped keystroke is refused
// with a sentence instead of a 500 from deep inside the words helper.
const MAX_MANUAL_AMOUNT = 500000;

/**
 * May this requester read what belongs to that account? The account itself, the
 * OWNER, or a partner above it — the same rule every other money-facing read in
 * the panel applies, walked with the same helper (getAncestorPartners).
 */
async function canReadAccount(prisma, requester, accountId) {
  if (!requester || !accountId) return false;
  if (requester.role === 'OWNER') return true;
  if (requester.id === accountId) return true;
  const account = await prisma.user.findUnique({ where: { id: accountId } });
  if (!account) return false;
  const ancestors = await getAncestorPartners(prisma, account);
  return ancestors.some((a) => a.id === requester.id);
}

/**
 * May this requester read this invoice?
 *
 * ORPHANED INVOICES (userId null, because the account it was issued to was
 * deleted) need their own answer: there is no account left to own the document
 * and no ancestor chain left to walk, so the normal rule would decide nothing.
 * The choice here is the OWNER, plus the partner that ISSUED it — the account
 * that owns the invoice's BillingProfile, which is the legal issuer of the
 * document and whose numbering sequence produced its number. It is a bounded
 * identity check against a column on the row, so it cannot become a way for an
 * unrelated account to read an orphan: every other requester, partner or not,
 * is refused. The alternative (falling back to "nobody but the OWNER") would
 * lock a partner out of its own fiscal history the moment it deletes a client,
 * which is precisely the history Dominican bookkeeping requires it to keep.
 */
async function canReadInvoice(prisma, requester, invoice) {
  if (!requester || !invoice) return false;
  if (requester.role === 'OWNER') return true;
  if (invoice.userId) return canReadAccount(prisma, requester, invoice.userId);

  const profile = await prisma.billingProfile.findUnique({ where: { id: invoice.profileId } });
  return !!profile && profile.ownerId === requester.id;
}

/**
 * May this requester REBUILD this invoice from current data?
 *
 * A much narrower question than canReadInvoice above, and answered with a
 * different helper on purpose. canReadAccount (which canReadInvoice leans on)
 * allows the account itself and every partner ABOVE it, because reading is what
 * it decides. Reused here it would let the CLIENT the invoice is addressed to
 * rewrite a fiscal document its provider issued, and it would let a whitelabel
 * rewrite one issued by an agency hosted under it — neither is its document.
 *
 * The rule is: the OWNER, or the account that ISSUES — the one that owns the
 * invoice's BillingProfile, whose RNC is printed on it and whose numbering
 * sequence produced its number. That is exactly the question
 * canConfigureBillingProfile already answers, asked about the profile's owner
 * rather than about a URL parameter: OWNER anything, a WHITELABEL or an AGENCY
 * only its own, a CLIENT nothing. So it is REUSED rather than extended or
 * copied — "who may change what this issuer's documents say" and "who may
 * change this issuer's data" must stay one answer, because regenerating is how
 * a change to that data reaches a document already issued. A CLIENT that somehow
 * owns a profile is refused by role there, which is also right: a client issues
 * nothing.
 *
 * Note it never consults invoice.userId. An orphaned invoice (its account
 * deleted) is regenerable by its issuer exactly like any other, and an invoice
 * whose issuing profile is gone — impossible today, Invoice.profileId is
 * Restrict — is regenerable by nobody but the OWNER.
 */
async function canRegenerateInvoice(prisma, requester, invoice) {
  if (!requester || !invoice) return false;
  if (requester.role === 'OWNER') return true;
  const profile = await prisma.billingProfile.findUnique({ where: { id: invoice.profileId } });
  if (!profile) return false;
  return canConfigureBillingProfile(requester, profile.ownerId);
}

/**
 * One settled payment, with its invoice attached when there is one.
 *
 * `invoiceExpected` is the difference between a document that FAILED to be
 * issued and one that was never due, and it keys on `billsWithTax` - whether
 * THE ACCOUNT bills with tax at all, which is exactly the gate
 * issueInvoiceForPurchase applies.
 *
 * It used to key on `taxAmount > 0` on the payment itself, on the reasoning
 * that a payment carrying tax was charged under the tax and so was due a
 * document. That reasoning died with BillingProfile.chargeTaxToClient: a
 * partner can now show the tax on its invoices without charging it, so every
 * payment carries taxAmount 0 and every row would read "predates the tax" while
 * the account is in fact invoicing all of them. The account-level flag is the
 * honest question: if this account bills with tax, each of its settled payments
 * is due an invoice, and a null one is a failed emission to repair.
 *
 * `billsWithTax` false keeps the quiet third state for a caller that lists
 * payments for an account that does not invoice at all - nothing went wrong
 * there, so an invoice can be offered rather than flagged.
 */
function presentPayment(purchase, billsWithTax = false) {
  const taxAmount = purchase.taxAmount || 0;
  return {
    purchaseId: purchase.id,
    // CreditPurchase has no settlement timestamp - `updatedAt` moves on any
    // later write (the report being emailed, for one), so the payment's own
    // createdAt is the stable date. Off-session charges settle within seconds
    // of it; a hosted checkout within the minutes the client spent on the page.
    paidAt: purchase.createdAt,
    // The same Spanish text the invoice's DESCRIPCIÓN row carries, from the same
    // helper, so the list and the document cannot describe one payment two ways.
    concept: conceptFor(purchase),
    // What the card paid. With the tax shown but not charged this equals
    // `credits`, and the invoice's own `total` below is HIGHER than it - the two
    // are reported side by side on purpose so that gap is visible in the list.
    amount: purchase.amount,
    // The pre-tax subtotal - what actually reached the balance.
    credits: purchase.credits,
    // The rate and the tax the CARD paid, which is 0 unless the partner charges
    // the tax on top. The tax the DOCUMENT shows is on the invoice, computed
    // from the issuer's profile at issue time.
    taxRate: purchase.taxRate || 0,
    taxAmount,
    invoiceExpected: !!billsWithTax,
    // 'azul' when the card was charged through AZUL: its voucher is kept by
    // pagos-azul (AZUL does not keep it) and opened with getVoucher.
    processor: purchase.processor || null,
    invoice: purchase.invoice
      ? {
        id: purchase.invoice.id,
        number: purchase.invoice.number,
        // What the DOCUMENT asks for, which may exceed `amount` above.
        total: purchase.invoice.total,
        issuedAt: purchase.invoice.issuedAt,
      }
      : null,
  };
}

/**
 * The settled PAYMENTS of one account, newest first, each with its invoice
 * attached or null.
 * GET /api/invoices?limit=50[&forUserId=42]
 *
 * Payments rather than invoices because an invoice that was never issued is
 * exactly the one that needs issuing, and it cannot appear in a list of
 * invoices. Emission after a settlement is fire-and-forget - it must never undo
 * a payment that already went through - so a payment can end up settled with no
 * document. Listed this way, that payment is visible with `invoice: null` and
 * its `purchaseId` is what GET /api/invoices/by-purchase/:purchaseId needs to
 * repair it. There is no other surface in the app that carries a purchase id.
 *
 * `forUserId` lists ANOTHER account's payments instead of the caller's, which
 * is what the Facturas page needs the moment the person opening it is the one
 * who ISSUES: the platform OWNER has no payments of his own and a partner's
 * clients are the ones who paid, so for both of them their own list is empty
 * and there is nothing to invoice from. Allowed only for the OWNER or a partner
 * above that account - the same rule, from the same helper, that
 * /by-purchase/:purchaseId already applies before it issues, so what can be
 * listed and what can be issued cannot drift apart. A refusal is 403 and not an
 * empty list: an empty list reads as "this client never paid", which is a lie
 * that would have a manager hunting for payments that are simply not his to
 * see.
 *
 * Every answer ECHOES the account it is about, as `accountId`. The response is
 * then self-describing: a client switching accounts twice has two requests in
 * flight and no way, from the payload alone, to tell which pick the slower
 * answer belongs to. Rows shown under the wrong account's name are how a
 * manager issues a fiscal document for the wrong client, and that needs no bad
 * write to happen - the server would allow the click, because the manager may
 * legitimately read both accounts. The echo is what lets the page refuse to
 * pair them.
 */
const listMine = async (req, res) => {
  try {
    const requested = parseInt(req.query.limit);
    const limit = Math.min(Number.isFinite(requested) && requested > 0 ? requested : DEFAULT_LIMIT, MAX_LIMIT);

    // Absent, this lists the caller and behaves exactly as it always did.
    let subjectId = req.user.id;
    if (req.query.forUserId !== undefined) {
      subjectId = parseInt(req.query.forUserId);
      if (!Number.isFinite(subjectId)) return res.status(400).json({ error: 'Cuenta no válida.' });

      if (!(await canReadAccount(req.prisma, req.user, subjectId))) {
        return res.status(403).json({ error: 'No puedes ver las facturas de esta cuenta.' });
      }
    }

    // The same gate issueInvoiceForPurchase applies: a profile AND its
    // automatic invoices switched on (autoInvoiceEnabled - no longer the tax,
    // see BillingProfile in schema.prisma). An account whose issuer does not
    // invoice gets an empty list and stays exactly as it is today rather than
    // growing a payments table it has no use for. resolveTaxConfig never
    // throws - it reads as "no profile" on any failure.
    //
    // The response key keeps its historical name, `billsWithTax`, because the
    // panel and the sidebar read it; it now means "this account's payments are
    // invoiced", with or without a tax row.
    //
    // RESOLVED FOR THE ACCOUNT BEING VIEWED, never for whoever is looking. The
    // flag answers "does THIS account bill with tax", and the manager asking is
    // typically one whose own account does not - LM's own payments carry no tax
    // - so reading it off the caller would tell a partner that its client's
    // payments cannot be invoiced while issuance happily invoices them.
    const { profile } = await resolveTaxConfig(req.prisma, subjectId);
    if (!profile || !profile.autoInvoiceEnabled) return res.json({ accountId: subjectId, billsWithTax: false, payments: [] });

    const purchases = await req.prisma.creditPurchase.findMany({
      where: { userId: subjectId, status: 'completed' },
      // By id, not createdAt: ids are monotonic and two payments in the same
      // second would otherwise come back in an arbitrary order.
      orderBy: { id: 'desc' },
      take: limit,
      select: {
        id: true,
        amount: true,
        credits: true,
        taxRate: true,
        taxAmount: true,
        createdAt: true,
        // conceptFor reads these to describe the payment.
        kind: true,
        billingPeriodId: true,
        periodStart: true,
        periodEnd: true,
        // AZUL payments get a «Voucher» button (see getVoucher).
        processor: true,
        // Just enough to label and link the document; the document itself is
        // one more call, to GET /api/invoices/:id.
        invoice: { select: { id: true, number: true, total: true, issuedAt: true } },
      },
    });

    // `true` here, not a per-payment guess: this account bills with tax, so
    // every settled payment on it is due a document.
    res.json({ accountId: subjectId, billsWithTax: true, payments: purchases.map((p) => presentPayment(p, true)) });
  } catch (error) {
    console.error('Error listing payments:', error.message);
    res.status(500).json({ error: 'No se pudieron cargar los pagos' });
  }
};

/**
 * The invoice for one payment, ISSUING it on the spot when it is missing.
 *
 * Emission after a settlement is fire-and-forget (a failure there must never
 * undo a payment that already went through), so a payment can end up settled
 * with no invoice on file. This endpoint is how that repairs itself: asking for
 * the invoice of a completed purchase issues it if it was never issued.
 * issueInvoiceForPurchase is idempotent and takes its number inside the same
 * transaction that bumps the sequence, so two clients asking at once cannot
 * produce two invoices or burn a number.
 *
 * GET /api/invoices/by-purchase/:purchaseId
 */
const getByPurchase = async (req, res) => {
  try {
    const purchaseId = parseInt(req.params.purchaseId);
    if (!Number.isFinite(purchaseId)) return res.status(400).json({ error: 'Pago no válido.' });

    const purchase = await req.prisma.creditPurchase.findUnique({ where: { id: purchaseId } });
    if (!purchase) return res.status(404).json({ error: 'Pago no encontrado.' });

    // Checked against the PAYMENT's account, before anything is issued: issuing
    // is a write, and nobody may trigger a write on an account they cannot read.
    if (!(await canReadAccount(req.prisma, req.user, purchase.userId))) {
      return res.status(403).json({ error: 'No puedes ver las facturas de esta cuenta.' });
    }

    const existing = await req.prisma.invoice.findUnique({ where: { creditPurchaseId: purchase.id } });
    if (existing) return res.json({ invoice: present(existing), issued: false });

    // Only a settled payment has an invoice to issue: a pending one may still
    // fail, and invoicing a failed payment would put a fiscal document on file
    // for money nobody paid.
    if (purchase.status !== 'completed') {
      return res.status(409).json({ error: 'Este pago todavía no está confirmado, así que no tiene factura.' });
    }

    const invoice = await issueInvoiceForPurchase(req.prisma, purchase);
    // Null means this payment is not one that gets invoiced at all — the
    // account bills with no tax, so there is no issuer and no document.
    if (!invoice) return res.status(404).json({ error: 'Este pago no genera factura.' });

    res.json({ invoice: present(invoice), issued: true });
  } catch (error) {
    console.error('Error reading the invoice for a payment:', error.message);
    res.status(500).json({ error: 'No se pudo cargar la factura' });
  }
};

/**
 * «Ver voucher» of a payment made through AZUL.
 *
 * AZUL does NOT keep the voucher of our e-commerce sales - its portal says the
 * merchant keeps it - so pagos-azul stores one for every approved or declined
 * card result and hands back a link to it (`urlVoucher`). This asks pagos-azul
 * for that link each time; nothing is stored here, so payments made before the
 * vouchers existed get theirs too once pagos-azul has rebuilt them.
 *
 * Same read rule as the payment's invoice (canReadAccount). Stripe payments
 * have no AZUL voucher: 404, an expected answer the page does not offer.
 *
 * GET /api/invoices/by-purchase/:purchaseId/voucher  ->  { url }
 */
function makeGetVoucher({ azul = () => require('../services/azulPagos').cliente() } = {}) {
  return async function getVoucher(req, res) {
    try {
      const purchaseId = parseInt(req.params.purchaseId);
      if (!Number.isFinite(purchaseId)) return res.status(400).json({ error: 'Pago no válido.' });

      const purchase = await req.prisma.creditPurchase.findUnique({
        where: { id: purchaseId },
        select: { id: true, userId: true, processor: true, azulOrdenId: true },
      });
      if (!purchase) return res.status(404).json({ error: 'Pago no encontrado.' });
      if (!(await canReadAccount(req.prisma, req.user, purchase.userId))) {
        return res.status(403).json({ error: 'No puedes ver los pagos de esta cuenta.' });
      }
      if (purchase.processor !== 'azul' || !purchase.azulOrdenId) {
        return res.status(404).json({ error: 'Este pago no se hizo con AZUL, así que no tiene voucher.' });
      }

      let orden;
      try {
        orden = await azul().obtenerOrden(purchase.azulOrdenId);
      } catch (err) {
        console.error('[AZUL voucher]', err.message);
        return res.status(502).json({ error: 'No se pudo pedir el voucher al servicio de pagos. Intenta de nuevo en unos minutos.' });
      }
      // Only an https link is passed on: the page puts it behind a button.
      const url = typeof orden?.urlVoucher === 'string' && orden.urlVoucher.length <= 400 && /^https:\/\/[^\s"'<>]+$/.test(orden.urlVoucher)
        ? orden.urlVoucher
        : null;
      if (!url) return res.status(404).json({ error: 'Este pago todavía no tiene voucher.' });
      res.json({ url });
    } catch (error) {
      console.error('Error reading the voucher of a payment:', error.message);
      res.status(500).json({ error: 'No se pudo cargar el voucher' });
    }
  };
}
const getVoucher = makeGetVoucher();

/**
 * One invoice, with everything the document needs.
 * GET /api/invoices/:id
 */
const getOne = async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (!Number.isFinite(id)) return res.status(404).json({ error: 'Factura no encontrada.' });

    const invoice = await req.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) return res.status(404).json({ error: 'Factura no encontrada.' });

    if (!(await canReadInvoice(req.prisma, req.user, invoice))) {
      return res.status(403).json({ error: 'No puedes ver esta factura.' });
    }

    res.json({ invoice: present(invoice) });
  } catch (error) {
    console.error('Error reading an invoice:', error.message);
    res.status(500).json({ error: 'No se pudo cargar la factura' });
  }
};

/**
 * REBUILD one invoice from current data, keeping its number.
 * POST /api/invoices/:id/regenerate
 *
 * The snapshots on an invoice are frozen on purpose, and that is right once a
 * partner is set up. While it still is, it bakes a wrong RNC, a missing logo or
 * a typo in the bank line into every document already issued, and the only way
 * out was to issue a second number for the same money. This is the way out the
 * owner asked for, with the cost he accepted: whoever already holds the old
 * copy of this number will find it changed.
 *
 * KEPT, never recomputed: `number`, `profileId`, `userId`, `creditPurchaseId`
 * and `issuedAt`. It is the same document, so its identity is not up for
 * revision and its date least of all — moving `issuedAt` would misdate the
 * whole numbering sequence and make the correction look like a new emission.
 * `dueAt` is recomputed FROM that unchanged `issuedAt`, so a profile that now
 * says 15 days moves the due date without moving the issue date.
 *
 * The amounts come back from buildInvoiceData, through the service, and are
 * never recomputed here — see buildRegeneratedInvoiceData. When the payment is
 * gone the money is left exactly as it was found and `amountsRebuilt` says so,
 * so the caller can tell a full rebuild from a snapshots-only one instead of
 * reporting both as the same thing.
 */
const regenerate = async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (!Number.isFinite(id)) return res.status(404).json({ error: 'Factura no encontrada.' });

    const invoice = await req.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) return res.status(404).json({ error: 'Factura no encontrada.' });

    // The ISSUER's rule, not the reader's: the client this invoice is addressed
    // to may download it and may not rewrite it.
    if (!(await canRegenerateInvoice(req.prisma, req.user, invoice))) {
      return res.status(403).json({ error: 'Solo quien emite esta factura puede regenerarla.' });
    }

    const profile = await req.prisma.billingProfile.findUnique({ where: { id: invoice.profileId } });
    // Impossible today — Invoice.profileId is Restrict, so the issuer cannot be
    // deleted out from under a document it issued. Answered rather than crashed
    // because there is nothing to rebuild FROM, and that is not a server fault.
    if (!profile) {
      return res.status(409).json({ error: 'Esta factura ya no tiene un emisor configurado, así que no se puede regenerar.' });
    }

    // Either may legitimately be gone: both FKs are SetNull precisely so the
    // document outlives a deleted account or a deleted payment.
    const [client, purchase] = await Promise.all([
      invoice.userId
        ? req.prisma.user.findUnique({ where: { id: invoice.userId } })
        : null,
      invoice.creditPurchaseId
        ? req.prisma.creditPurchase.findUnique({ where: { id: invoice.creditPurchaseId } })
        : null,
    ]);

    const data = buildRegeneratedInvoiceData({ invoice, profile, client, purchase });
    const updated = await req.prisma.invoice.update({ where: { id: invoice.id }, data });

    res.json({ invoice: present(updated), amountsRebuilt: !!(purchase && client) });
  } catch (error) {
    console.error('Error regenerating an invoice:', error.message);
    res.status(500).json({ error: 'No se pudo regenerar la factura' });
  }
};

/**
 * WHO ISSUES THIS CLIENT'S INVOICES, and whether the caller is that issuer -
 * the two permissions createManual explains, in that order. Shared with
 * nextNumber, because whoever may see a client's next number is exactly whoever
 * may spend it. Returns `{ profile, client }`, or `{ status, error }` to answer
 * with.
 */
async function resolveManualIssuer(req, userId, requestedProfileId = null) {
  const client = await req.prisma.user.findUnique({ where: { id: userId } });
  if (!client) return { status: 404, error: 'Cliente no encontrado.' };

  // WHICH ISSUER GOVERNS THIS CLIENT.
  //
  // Resolved by resolveManualIssuerProfile and NOT by resolveTaxConfig, which
  // is what every automatic emission uses. The difference is one condition and
  // the whole reasoning for it is on that function: resolveTaxConfig refuses
  // any billing mode but `own_stripe`, a gate that exists to protect charging
  // and automatic issuance, and a hand-made invoice does neither. Applied here
  // it would refuse exactly the accounts this feature is for - a partner on
  // `manual` billing produces no CreditPurchase at all, so its clients can be
  // invoiced in no other way. The gate itself is left untouched where it
  // guards the paths it was written for.
  //
  // Either way the profile comes back whether or not `taxEnabled` is on: that
  // flag decides what the totals block SAYS (buildInvoiceData reads it), and
  // gating issuance on it is right for an automatic emission and wrong here,
  // where a human is deliberately asking for this one document.
  const governing = await resolveManualIssuerProfile(req.prisma, userId);
  if (!governing) {
    return {
      status: 409,
      error: 'Este cliente no tiene un emisor de facturas configurado, así que no hay con qué numerarla ni qué imprimir como emisor.',
    };
  }

  // ONE INVOICE FROM ANOTHER OF THE SAME ISSUER'S COMPANIES. Only a company
  // of the issuer that governs this client: a profileId of anyone else is a
  // refusal, not a fallback, because printing another issuer's RNC on this
  // client's document is exactly what must be impossible. Each company keeps
  // its own numbering per client, so the number is read from the one chosen.
  let profile = governing;
  if (requestedProfileId !== undefined && requestedProfileId !== null && requestedProfileId !== '') {
    profile = await findOwnedProfile(req.prisma, governing.ownerId, requestedProfileId);
    if (!profile) return { status: 403, error: 'Esa empresa no emite las facturas de este cliente.' };
  }

  if (!canConfigureBillingProfile(req.user, profile.ownerId)) {
    return { status: 403, error: 'Solo quien emite las facturas de este cliente puede crearle una.' };
  }
  if (!(await canReadAccount(req.prisma, req.user, userId))) {
    return { status: 403, error: 'No puedes ver las facturas de esta cuenta.' };
  }

  return { profile, client };
}

/**
 * RAISE AN INVOICE BY HAND, for an amount the issuer types and a client he
 * picks, with no payment behind it.
 * POST /api/invoices/manual
 *
 * Every invoice until now existed because a Stripe payment settled. This is the
 * other way in the owner asked for: «Permíteme crearla libremente con o sin
 * impuestos con un check y seleccionar el cliente.» The model already allowed it
 * - Invoice.creditPurchaseId is nullable and @unique, which in Postgres permits
 * as many NULLs as there are hand-made invoices.
 *
 * WHAT IS TYPED IS THE TOTAL A PAGAR. Always, in both states of the box, and it
 * is the same thing the automatic path means by the amount it starts from, so
 * neither way in can mean something different by a figure. With the box ticked
 * the issuer's profile is applied exactly as issuance applies it; without it
 * both rates are 0 and the document reads the amount and nothing else. The
 * arithmetic is buildInvoiceData's in both cases - nothing here computes money.
 *
 * TWO PERMISSIONS, IN THIS ORDER.
 *
 * First, MAY YOU ISSUE AT ALL. Creating an invoice spends a number from the
 * issuer's correlative sequence and prints the issuer's RNC, so it is the
 * issuer's act, not the client's and not that of a partner hosting the issuer.
 * That is exactly the rule canRegenerateInvoice applies, and it applies it
 * through canConfigureBillingProfile - so the SAME helper is called here, asked
 * about the resolved profile's owner. canRegenerateInvoice itself cannot be
 * reused literally: it takes an invoice, and there is no invoice yet. A CLIENT
 * is refused by role there, including on its own account: a client issues
 * nothing, least of all to itself.
 *
 * Second, MAY YOU REACH THIS CLIENT. canReadAccount, the same helper the list
 * and the by-purchase route use, so what can be listed and what can be invoiced
 * cannot drift apart. The issuer check alone would let a partner raise an
 * invoice against an account outside its own subtree.
 *
 * Both answered before anything is written - the correlative is spent by the
 * write itself, so a refusal after it would leave a gap in the sequence.
 */
const createManual = async (req, res) => {
  try {
    const userId = parseInt(req.body?.userId);
    if (!Number.isFinite(userId)) return res.status(400).json({ error: 'Elige el cliente de la factura.' });

    // The TOTAL A PAGAR. A blank field is Number('') === 0 and is refused here
    // by the same test that refuses a negative: an invoice for nothing is not a
    // document anyone can use.
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'El monto debe ser un número mayor que cero.' });
    }
    if (amount > MAX_MANUAL_AMOUNT) {
      return res.status(400).json({ error: `El monto no puede pasar de ${MAX_MANUAL_AMOUNT}.` });
    }

    // Trimmed, and blank falls back to the default the form opens with - the
    // same sentence conceptFor gives a plain top-up, so the two ways in describe
    // the same thing with the same words.
    const rawConcept = typeof req.body?.concept === 'string' ? req.body.concept.trim() : '';
    if (rawConcept.length > 300) {
      return res.status(400).json({ error: 'El concepto es demasiado largo (máximo 300 caracteres).' });
    }
    const concept = rawConcept || conceptFor({ kind: 'manual' });

    // What the document prints as `Fecha:` - the paidAt column. Absent means
    // today; present and unparseable is a refusal rather than an Invalid Date
    // frozen onto a fiscal document.
    let paidAt = new Date();
    if (req.body?.paidAt !== undefined && req.body?.paidAt !== null && req.body?.paidAt !== '') {
      paidAt = new Date(req.body.paidAt);
      if (Number.isNaN(paidAt.getTime())) return res.status(400).json({ error: 'La fecha no es válida.' });
    }

    // The box. Absent defaults to APPLYING the profile, which is the safer of
    // the two silences: a caller that forgot the field gets the document its
    // issuer is configured to produce, rather than one quietly missing a tax it
    // is required to show.
    const applyTaxes = req.body?.applyTaxes !== false;

    // THE NUMBER, when the issuer typed one: the correlative only, digits
    // without prefix or padding, which the profile still supplies. Absent or
    // blank takes the client's next number, the same way an automatic invoice
    // does. Lower than the counter is allowed on purpose - returning a number
    // is the point - and one this client already holds is refused below.
    let number = null;
    if (req.body?.number !== undefined && req.body?.number !== null && req.body?.number !== '') {
      number = Number(req.body.number);
      if (!Number.isInteger(number) || number < 1 || number > MAX_CORRELATIVE) {
        return res.status(400).json({ error: `El número de factura debe ser un entero entre 1 y ${MAX_CORRELATIVE}.` });
      }
    }

    const issuer = await resolveManualIssuer(req, userId, req.body?.profileId);
    if (issuer.error) return res.status(issuer.status).json({ error: issuer.error });
    const { profile, client } = issuer;

    let invoice;
    try {
      invoice = await issueManualInvoice(req.prisma, {
        profile, client, amount, concept, applyTaxes, paidAt, number,
      });
    } catch (error) {
      // «No dejar»: the typed number is one this client already holds. Nothing
      // was written - the refusal comes from inside the transaction, before the
      // insert, and rolls back with it.
      if (error instanceof InvoiceNumberTakenError) return res.status(409).json({ error: error.message });
      throw error;
    }

    // Through the same present() every other route uses, so a hand-made invoice
    // reaches the renderer in exactly the shape a settled one does.
    res.status(201).json({ invoice: present(invoice) });
  } catch (error) {
    console.error('Error creating an invoice by hand:', error.message);
    res.status(500).json({ error: 'No se pudo crear la factura' });
  }
};

/**
 * EVERY INVOICE OF ONE ACCOUNT, automatic and manual, newest first.
 * GET /api/invoices/history?forUserId=&limit=
 *
 * Built from Invoice rows, not from payments - that is what lets a hand-made
 * invoice, which has no payment, be found again. Unlike listMine it does not
 * hang on taxEnabled: a manual invoice can exist for a client whose issuer shows
 * no tax. Same reader rule as listMine (canReadAccount).
 *
 * `kind` is 'automatic' while the payment behind the invoice still exists and
 * 'manual' otherwise; an automatic invoice whose payment was deleted reads as
 * manual, which is the only information left about it.
 */
const listHistory = async (req, res) => {
  try {
    const requested = parseInt(req.query.limit);
    const limit = Math.min(Number.isFinite(requested) && requested > 0 ? requested : DEFAULT_LIMIT, MAX_LIMIT);
    let subjectId = req.user.id;
    if (req.query.forUserId !== undefined) {
      subjectId = parseInt(req.query.forUserId);
      if (!Number.isFinite(subjectId)) return res.status(400).json({ error: 'Cuenta no válida.' });
    }
    if (!(await canReadAccount(req.prisma, req.user, subjectId))) {
      return res.status(403).json({ error: 'No puedes ver las facturas de esta cuenta.' });
    }

    const rows = await req.prisma.invoice.findMany({
      where: { userId: subjectId },
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      take: limit,
      include: { profile: { select: { id: true, label: true } } },
    });
    const invoices = rows.map((inv) => {
      const lines = parseSnapshot(inv.conceptLines, [], 'conceptLines', inv.id);
      const issuer = parseSnapshot(inv.issuerSnapshot, {}, 'issuerSnapshot', inv.id);
      return {
        id: inv.id,
        number: inv.number,
        issuedAt: inv.issuedAt,
        paidAt: inv.paidAt ?? null,
        total: inv.total,
        currency: inv.currency,
        concept: (Array.isArray(lines) && lines[0] && lines[0].description) || '',
        profileId: inv.profile ? inv.profile.id : inv.profileId ?? null,
        companyLabel: (inv.profile && inv.profile.label) || issuer.name || '',
        kind: inv.creditPurchaseId ? 'automatic' : 'manual',
      };
    });

    const account = await req.prisma.user.findUnique({ where: { id: subjectId } });
    const effective = await resolveManualIssuerProfile(req.prisma, subjectId).catch(() => null);
    res.json({
      accountId: subjectId,
      invoices,
      company: {
        assignedProfileId: account?.issuerProfileId ?? null,
        effectiveProfileId: effective ? effective.id : null,
        ownerId: effective ? effective.ownerId : null,
      },
      // Where this account's invoices are emailed: the address typed for it
      // (null when none), and where they go meanwhile - its receipt address.
      invoiceEmail: {
        address: account?.invoiceEmail || null,
        fallback: account ? await resolveReceiptEmail(req.prisma, account).catch(() => null) : null,
      },
    });
  } catch (error) {
    console.error('Error listing the invoice history:', error.message);
    res.status(500).json({ error: 'No se pudo cargar el historial de facturas' });
  }
};

/**
 * WHICH COMPANY ISSUES THIS CLIENT'S INVOICES.
 * PUT /api/invoices/accounts/:userId/company   { profileId | null }
 *
 * null = the issuer's default. Only whoever issues for this client may change
 * it (the createManual rule: canConfigureBillingProfile on the governing issuer,
 * plus canReadAccount), and only to one of that issuer's own companies. Affects
 * FUTURE invoices only: issued ones keep their profileId and snapshot.
 */
const setAccountCompany = async (req, res) => {
  try {
    const userId = parseInt(req.params.userId);
    if (!Number.isFinite(userId)) return res.status(400).json({ error: 'Cuenta no válida.' });
    if (!(await canReadAccount(req.prisma, req.user, userId))) {
      return res.status(403).json({ error: 'No puedes ver las facturas de esta cuenta.' });
    }
    const current = await resolveManualIssuerProfile(req.prisma, userId);
    if (!current) return res.status(409).json({ error: 'Este cliente no tiene un emisor de facturas configurado.' });
    if (!canConfigureBillingProfile(req.user, current.ownerId)) {
      return res.status(403).json({ error: 'Solo quien emite las facturas de este cliente puede cambiarle la empresa.' });
    }

    let profileId = null;
    if (req.body?.profileId !== undefined && req.body?.profileId !== null && req.body?.profileId !== '') {
      const target = await findOwnedProfile(req.prisma, current.ownerId, req.body.profileId);
      if (!target) return res.status(403).json({ error: 'Esa empresa no emite las facturas de este cliente.' });
      profileId = target.id;
    }
    await req.prisma.user.update({ where: { id: userId }, data: { issuerProfileId: profileId } });
    logAudit(req.prisma, {
      userId,
      actorId: req.user.id,
      actorType: 'user',
      action: 'billing_profile.assign',
      resourceType: 'user',
      resourceId: String(userId),
      details: { issuerProfileId: profileId },
      req,
    });
    res.json({ accountId: userId, assignedProfileId: profileId });
  } catch (error) {
    console.error('Error assigning the issuing company:', error.message);
    res.status(500).json({ error: 'No se pudo cambiar la empresa emisora' });
  }
};

/**
 * Set the address this client's invoices are emailed to.
 * PUT /api/invoices/accounts/:userId/invoice-email  { email }
 *
 * Blank clears it, and the invoices go to the client's receipt address again.
 * The same rule as choosing its issuing company: only whoever issues this
 * client's invoices.
 */
const setAccountInvoiceEmail = async (req, res) => {
  try {
    const userId = parseInt(req.params.userId);
    if (!Number.isFinite(userId)) return res.status(400).json({ error: 'Cuenta no válida.' });
    if (!(await canReadAccount(req.prisma, req.user, userId))) {
      return res.status(403).json({ error: 'No puedes ver las facturas de esta cuenta.' });
    }
    const current = await resolveManualIssuerProfile(req.prisma, userId);
    if (!current) return res.status(409).json({ error: 'Este cliente no tiene un emisor de facturas configurado.' });
    if (!canConfigureBillingProfile(req.user, current.ownerId)) {
      return res.status(403).json({ error: 'Solo quien emite las facturas de este cliente puede cambiar su correo.' });
    }

    const raw = String(req.body?.email ?? '').trim();
    if (raw && !isEmail(raw)) return res.status(400).json({ error: 'Ese correo no es válido.' });
    const email = raw || null;

    const account = await req.prisma.user.update({ where: { id: userId }, data: { invoiceEmail: email } });
    logAudit(req.prisma, {
      userId,
      actorId: req.user.id,
      actorType: 'user',
      action: 'invoice_email.set',
      resourceType: 'user',
      resourceId: String(userId),
      details: { invoiceEmail: email },
      req,
    });
    const fallback = await resolveReceiptEmail(req.prisma, account).catch(() => null);
    res.json({ accountId: userId, invoiceEmail: { address: email, fallback } });
  } catch (error) {
    console.error('Error setting the invoice email:', error.message);
    res.status(500).json({ error: 'No se pudo guardar el correo de facturas' });
  }
};

/**
 * THE NEXT NUMBER OF ONE CLIENT, for the hand-made invoice form to prefill.
 * GET /api/invoices/next-number/:userId?profileId=
 *
 * Each of the issuer's companies numbers each client on its own, so the
 * optional `profileId` says which company's numbering to read (the same one the
 * form will send to createManual); without it, the client's own company.
 *
 * Read-only: nothing is spent until the invoice is created, so two people
 * looking at once see the same number and only the first to create gets it.
 * Same permissions as raising the invoice itself (resolveManualIssuer).
 *
 * `taken` lists the correlatives this client already holds, so the form can
 * say «ya usado» while the issuer types, before asking the server.
 */
const nextNumber = async (req, res) => {
  try {
    const userId = parseInt(req.params.userId);
    if (!Number.isFinite(userId)) return res.status(400).json({ error: 'Elige el cliente de la factura.' });

    const issuer = await resolveManualIssuer(req, userId, req.query?.profileId);
    if (issuer.error) return res.status(issuer.status).json({ error: issuer.error });
    const { profile } = issuer;

    const { taken, next } = await readClientSequence(req.prisma, profile, userId);
    res.json({
      next,
      number: formatNumber(profile, next),
      prefix: profile.invoicePrefix,
      padding: profile.invoicePadding,
      taken: [...taken].sort((a, b) => a - b),
    });
  } catch (error) {
    console.error('Error reading the next invoice number:', error.message);
    res.status(500).json({ error: 'No se pudo leer el próximo número' });
  }
};

/**
 * The invoice as a PDF made on the server - byte for byte what the email
 * attaches. GET /api/invoices/:id/pdf
 *
 * The panel's own «Descargar PDF» still prints the screen in the browser; this
 * is the copy the CLIENT receives by email, so an issuer can look at exactly
 * that file before switching emailing on. Same read rule as the invoice itself.
 */
const getPdf = async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (!Number.isFinite(id)) return res.status(404).json({ error: 'Factura no encontrada.' });

    const invoice = await req.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) return res.status(404).json({ error: 'Factura no encontrada.' });

    if (!(await canReadInvoice(req.prisma, req.user, invoice))) {
      return res.status(403).json({ error: 'No puedes ver esta factura.' });
    }

    const pdf = await renderInvoicePdf(present(invoice));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${pdf.filename}"`);
    res.send(pdf.buffer);
  } catch (error) {
    console.error('Error rendering an invoice PDF:', error.message);
    res.status(500).json({ error: 'No se pudo generar el PDF' });
  }
};

// What each failure of an email means to the person who pressed the button.
const EMAIL_ERRORS = {
  'no-recipient': 'La cuenta no tiene un correo al que mandar la factura. Ponle uno en «Correo para las facturas de…», aquí en Facturas.',
  'no-sender': 'El correo desde el que se envían las facturas no está conectado. Revisa «Enviar desde» en Datos de facturación: ahí dice cuál está conectado.',
  failed: 'No se pudo enviar el correo. Inténtalo de nuevo en un momento.',
};

/**
 * Email this invoice now. POST /api/invoices/:id/email  { to? }
 *
 * Without `to`, it goes where an automatic send goes: the client's receipt
 * address, with the issuer's copy, and the invoice records it (emailedAt,
 * emailedTo). With `to`, it is a TEST or a one-off copy: only to that address,
 * no copy, "[PRUEBA]" in the subject, and nothing is recorded on the invoice -
 * the client received nothing.
 *
 * The ISSUER's rule (canRegenerateInvoice): sending a fiscal document in the
 * issuer's name, from the issuer's mailbox, is the issuer's act. Works whether
 * or not the issuer has automatic emailing switched on - this is the button.
 */
const sendByEmail = async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (!Number.isFinite(id)) return res.status(404).json({ error: 'Factura no encontrada.' });

    const invoice = await req.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) return res.status(404).json({ error: 'Factura no encontrada.' });

    if (!(await canRegenerateInvoice(req.prisma, req.user, invoice))) {
      return res.status(403).json({ error: 'Solo quien emite esta factura puede enviarla.' });
    }

    let to = null;
    if (req.body?.to !== undefined && req.body?.to !== null && String(req.body.to).trim() !== '') {
      to = String(req.body.to).trim();
      if (!isEmail(to)) return res.status(400).json({ error: 'Ese correo no es válido.' });
    }

    const result = await sendInvoiceEmail(req.prisma, invoice, { to });
    if (!result.sent) {
      const status = result.code === 'failed' ? 502 : 409;
      return res.status(status).json({ error: EMAIL_ERRORS[result.code] || EMAIL_ERRORS.failed, code: result.code });
    }

    logAudit(req.prisma, {
      userId: invoice.userId,
      actorId: req.user.id,
      actorType: 'user',
      action: to ? 'invoice.email_test' : 'invoice.email',
      resourceType: 'invoice',
      resourceId: String(invoice.id),
      details: { number: invoice.number, to: result.to, cc: result.cc },
      req,
    });

    const fresh = await req.prisma.invoice.findUnique({ where: { id: invoice.id } });
    res.json({
      invoice: present(fresh || invoice),
      sent: { to: result.to, cc: result.cc, from: result.senderEmail, test: !!to, logoMissing: !!result.logoMissing },
    });
  } catch (error) {
    console.error('Error emailing an invoice:', error.message);
    res.status(500).json({ error: 'No se pudo enviar la factura' });
  }
};

module.exports = {
  listMine,
  listHistory,
  setAccountCompany,
  setAccountInvoiceEmail,
  createManual,
  nextNumber,
  presentPayment,
  getOne,
  getByPurchase,
  getVoucher,
  makeGetVoucher,
  regenerate,
  getPdf,
  sendByEmail,
  present,
  canReadInvoice,
  canReadAccount,
  canRegenerateInvoice,
};
