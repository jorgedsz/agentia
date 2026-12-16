const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const controller = require('../controllers/invoiceController');

// Every invoice belongs to somebody; nothing here is public.
router.use(authMiddleware);

router.get('/', controller.listMine);

// Literal path first, or '/:id' swallows it and "by-purchase" is parsed as an
// invoice id.
router.get('/by-purchase/:purchaseId', controller.getByPurchase);
// The AZUL voucher of that payment (pagos-azul keeps it; AZUL does not).
router.get('/by-purchase/:purchaseId/voucher', controller.getVoucher);

// Raise one BY HAND, for a typed amount and no payment at all. A literal
// path, and POSTed before '/:id/regenerate' is declared for the same reason
// 'by-purchase' is declared before '/:id': nothing below may parse "manual" as
// an invoice id. The narrow rule of an ISSUER, never the client (see
// createManual).
router.post('/manual', controller.createManual);
// Every invoice of one account, and which of the issuer's companies issues for
// it. Declared before '/:id' for the same reason as 'by-purchase'.
router.get('/history', controller.listHistory);
router.put('/accounts/:userId/company', controller.setAccountCompany);
// Where this client's invoices are emailed. Same rule as its company.
router.put('/accounts/:userId/invoice-email', controller.setAccountInvoiceEmail);

// Where one client's own numbering stands, for that form to prefill. Literal
// first segment, declared before '/:id' for the same reason.
router.get('/next-number/:userId', controller.nextNumber);

router.get('/:id', controller.getOne);
// The PDF the client receives by email, made on the server.
router.get('/:id/pdf', controller.getPdf);

// Rebuilds the document from today's profile and account, KEEPING its number.
// A write, and a narrower rule than the reads above: the OWNER or the partner
// that issues it, never the client it is addressed to (see
// canRegenerateInvoice).
router.post('/:id/regenerate', controller.regenerate);

// Emails the invoice now: to the client with the issuer's copy, or with
// { to } only to that address, as a test. The issuer's rule, like regenerate.
router.post('/:id/email', controller.sendByEmail);

module.exports = router;
