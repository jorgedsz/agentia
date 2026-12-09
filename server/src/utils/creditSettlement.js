// Turning a paid charge into credits, exactly once.
//
// With Stripe the same payment can reach us twice: the off-session charge
// returns "succeeded" synchronously AND the payment_intent.succeeded webhook
// arrives moments later (plus checkout.session.completed for hosted checkouts).
// Every path funnels through here, and the pending row is claimed with a
// conditional update, so only the first caller adds the balance.

/**
 * Credit a pending CreditPurchase. Returns true if this call is the one that
 * credited it, false if it was already settled by another path.
 */
async function settleCreditPurchase(prisma, purchase, { paymentIntentId, payload } = {}) {
  // WHEN THE PAYMENT WAS COLLECTED, written in the SAME conditional update that
  // claims the row - not in a second update afterwards. This is the moment the
  // money becomes balance, and only one caller ever gets here with count 1, so
  // the timestamp inherits that exactly-once guarantee: a webhook arriving
  // moments after the synchronous charge finds the row no longer pending and
  // cannot move the date. A separate update would have neither property.
  //
  // The row's own `createdAt` is when the checkout or the charge was STARTED,
  // and `updatedAt` moves on any later write (the usage report stamping
  // reportSentAt, for one) - neither is a payment date. See the column's
  // comment in prisma/schema.prisma.
  const settledAt = new Date();
  const claimed = await prisma.creditPurchase.updateMany({
    where: { id: purchase.id, status: 'pending' },
    data: {
      status: 'completed',
      settledAt,
      ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
      ...(payload ? { rawPayload: JSON.stringify(payload).slice(0, 10000) } : {}),
    },
  });

  if (claimed.count !== 1) return false; // another path already credited it

  // The row in the database now carries `settledAt`; the `purchase` OBJECT this
  // was called with does not, because updateMany returns a count and not the
  // row. Everything downstream reads this object, and the invoice issued below
  // snapshots the payment date off it - so hand them the settled view rather
  // than a stale one that would make a brand-new invoice fall back to
  // `createdAt`. A copy, not a mutation of the caller's object.
  const settled = { ...purchase, status: 'completed', settledAt };

  await prisma.user.update({
    where: { id: purchase.userId },
    data: {
      vapiCredits: { increment: purchase.credits },
      // A charge that went through means the saved card works again.
      autoRechargeFailCount: 0,
      autoRechargeLastError: null,
      autoRechargeLastErrorAt: null,
    },
  });

  console.log(`[Credits] Added ${purchase.credits} credits to user ${purchase.userId} (purchase #${purchase.id})`);

  // Paying a specific month settles that statement, not just the running balance.
  //
  // By `credits`, the PRE-TAX subtotal — never `amount`. Where a partner
  // collects a tax the two differ: a client paying $127 for a month of $100
  // consumption paid $100 against that month and $27 of tax that belongs to the
  // issuer, not to the statement. Crediting the taxed total here would mark the
  // month paid while $27 of its consumption was never actually covered (and
  // would leave settledAmount above the month's own total).
  if (purchase.billingPeriodId) {
    await require('../services/billingPeriods')
      .applyPayment(prisma, purchase.billingPeriodId, purchase.credits)
      .catch((err) => console.error('[Credits] Could not settle the billing period:', err.message));
  }

  // What follows a payment, fire-and-forget on purpose: the money is already in
  // and the balance already updated, so neither a mail problem nor a failure to
  // produce the fiscal document may ever turn a good payment into an error.
  //
  // ONE CHAIN, IN ORDER (services/invoiceEmail.js afterSettlement): issue the
  // invoice for the partners that need one, then email it with the usage report
  // in the body when the issuer has that switched on - otherwise, or when that
  // email cannot go out, the usage report on its own exactly as before. It used
  // to be two independent calls; the email now carries the invoice, so the
  // second step needs the first. A payment left without an invoice is still
  // repaired on demand later - issuing is idempotent.
  //
  // Started inside a Promise.resolve().then() so the `require` itself is
  // covered too: a module that fails to load, or an export that is missing,
  // throws SYNCHRONOUSLY, which a trailing .catch() cannot see. That throw
  // would escape past the balance update above - exactly what this comment
  // promises cannot happen - and answer 500 on a charge that succeeded.
  Promise.resolve()
    .then(() => require('../services/invoiceEmail').afterSettlement(prisma, settled))
    .catch((err) => console.error('[Credits] After-payment steps failed:', err.message));

  return true;
}

module.exports = { settleCreditPurchase };
