const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const {
  getQuote,
  getCredits,
  updateCredits,
  listCredits,
  purchaseCredits,
  setupCard,
  azulCardPurchase,
  removeCard,
  getAutoRecharge,
  updateAutoRecharge,
  rechargeNow,
  getBalanceExternal,
  getUsageByAgentExternal,
  getCallsExternal,
  getMessagesExternal,
  getCardStatus,
  chargeCardForUser,
} = require('../controllers/creditsController');
const { adjustBalance, listAdjustments, panelList, panelCreate, myList } = require('../controllers/creditAdjustmentController');

// Public, API-key-authenticated (clientId + apiKey) reads for external systems.
// Declared before authMiddleware and before the '/:userId' param route.
router.get('/balance', getBalanceExternal);
// Moving a balance by hand (marketing credit, correction). Authenticated with
// the CALLER's API key — an account may never top itself up.
router.post('/adjust', adjustBalance);
router.get('/adjustments', listAdjustments);
router.get('/usage-by-agent', getUsageByAgentExternal);
router.get('/calls', getCallsExternal);
router.get('/messages', getMessagesExternal);

// All routes below require authentication
router.use(authMiddleware);

// List all users with credits (filtered by role)
router.get('/', listCredits);

// Purchase credits via the account's Stripe checkout
router.post('/purchase', purchaseCredits);

// What an amount will really cost (the tax on top, and the card total).
// NOTE: declared before the '/:userId' routes, or this literal path is
// swallowed by the param route and "quote" is read as an account id.
router.get('/quote', getQuote);

// ── Auto-recharge / saved card (self-service) ──
// NOTE: declared before the '/:userId' routes so these literal paths match first.
router.post('/setup-card', setupCard);
// AZUL keeps a card only from a purchase: the minimum one, credited to the balance.
router.post('/azul-card', azulCardPurchase);
router.delete('/card', removeCard);
router.get('/auto-recharge', getAutoRecharge);
router.put('/auto-recharge', updateAutoRecharge);
router.post('/recharge-now', rechargeNow);

// Every account can read the charges and credits made to itself.
router.get('/my-adjustments', myList);

// "Otros cobros": hand-made balance moves with a concept (OWNER / partner)
router.get('/:userId/adjustments', panelList);
router.post('/:userId/adjustments', panelCreate);

// Collect from an account's saved card (OWNER, or the partner above it)
router.get('/:userId/card', getCardStatus);
router.post('/:userId/charge-card', chargeCardForUser);

// Get credits for a specific user
router.get('/:userId', getCredits);

// Update credits for a user
router.post('/:userId', updateCredits);

module.exports = router;
