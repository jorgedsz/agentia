// Server-to-server API for the Nebo ERP: it builds, in each client profile, a
// panel over the account's auto-recharge (settings, which processor is charged,
// the saved cards) and can send the client the link that adds an AZUL card.
//
// Authenticated by one shared secret, ERP_API_CLAVE, sent in the X-Erp-Clave
// header (or as "Authorization: Bearer <secret>"). With the variable unset (or
// shorter than 32 characters) the whole API is OFF: every route answers 404, as
// if it did not exist. Rate-limited, every change is written to the audit log,
// and no card token ever leaves: cards are reported as brand + last four only.
//
// Documented in docs/erp-api-auto-recarga.md.

const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { logAudit } = require('../utils/auditLog');
const { readAutoRechargeConfig, saveAutoRechargeConfig, AutoRechargeConfigError } = require('../services/autoRechargeConfig');
const { createAzulCardPurchase, CheckoutError } = require('../services/creditCheckout');

const MIN_SECRET_LENGTH = 32;
const ACTOR = 'erp';

function sha(v) {
  return crypto.createHash('sha256').update(String(v)).digest();
}

/** The secret the request carries, or ''. */
function presentedSecret(req) {
  const header = req.headers['x-erp-clave'];
  if (typeof header === 'string' && header) return header;
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return '';
}

/** Brand and last four, nothing else: never a token, never the expiry. */
const publicCard = (c) => (c ? { brand: c.brand || null, last4: c.last4 || null } : null);

/** A saved slot whose digits could not be read still shows as saved. */
function slotView(has, card) {
  if (!has) return null;
  return publicCard(card) || { brand: null, last4: null };
}

/** The ERP's view of an account's auto-recharge. */
function view(clientId, cfg) {
  const cards = {};
  for (const [provider, c] of Object.entries(cfg.cards)) {
    cards[provider] = { primary: slotView(c.hasCard, c.card), backup: slotView(c.hasBackupCard, c.backupCard) };
  }
  return {
    clientId,
    enabled: cfg.enabled,
    threshold: cfg.threshold,
    amount: cfg.amount,
    provider: cfg.provider,
    chargeProvider: cfg.chargeProvider,
    allowedProviders: cfg.allowedProviders,
    cards,
    balance: cfg.balance,
    currency: 'USD',
    lastError: cfg.lastError,
    lastErrorAt: cfg.lastErrorAt,
    failCount: cfg.failCount,
    maxFails: cfg.maxFails,
    disabledByFailures: cfg.disabledByFailures,
    billingMode: cfg.billing.mode,
    cycleBillingEnabled: cfg.cycleBillingEnabled,
    limits: { minAmount: cfg.min, maxAmount: cfg.max },
    azulCardPurchase: cfg.allowedProviders.includes('azul') ? { amount: cfg.min } : null,
  };
}

/**
 * Build the router. `env` holds ERP_API_CLAVE; `azul` and `cardsOnFile` are
 * injected by tests; `limit` is the requests allowed per minute and IP.
 */
function crearRouterErp({ env = process.env, azul, cardsOnFile, limit = 120 } = {}) {
  const router = express.Router();

  // Off unless a long enough secret is configured. Read per request, so the
  // API turns off the moment the variable goes away (on the next restart).
  router.use((req, res, next) => {
    const secret = env.ERP_API_CLAVE || '';
    if (secret.length < MIN_SECRET_LENGTH) return res.status(404).json({ error: 'Not found' });
    next();
  });

  router.use(rateLimit({
    windowMs: 60 * 1000,
    max: limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Demasiadas solicitudes. Intenta en un minuto.' },
  }));

  router.use((req, res, next) => {
    const given = presentedSecret(req);
    // Compared as hashes so the length of the secret leaks nothing either.
    if (!given || !crypto.timingSafeEqual(sha(given), sha(env.ERP_API_CLAVE))) {
      return res.status(401).json({ error: 'Clave no válida' });
    }
    next();
  });

  const opts = () => ({ ...(azul ? { azul } : {}), ...(cardsOnFile ? { cardsOnFile } : {}) });

  /** The client account behind :id, or null after answering 400/404. */
  async function account(req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Id de cliente no válido' });
      return null;
    }
    const user = await req.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, name: true, email: true, companyName: true, paymentToken: true, agencyId: true, whitelabelId: true },
    });
    if (!user || user.role === 'OWNER') {
      res.status(404).json({ error: 'Cliente no encontrado' });
      return null;
    }
    return user;
  }

  // GET /clients?search=&limit=&offset= — every account but the OWNER.
  router.get('/clients', async (req, res) => {
    try {
      const take = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
      const skip = Math.max(parseInt(req.query.offset, 10) || 0, 0);
      const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
      const where = {
        role: { not: 'OWNER' },
        ...(search ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { companyName: { contains: search, mode: 'insensitive' } },
          ],
        } : {}),
      };
      const [rows, total] = await Promise.all([
        req.prisma.user.findMany({
          where,
          select: { id: true, name: true, email: true, companyName: true, role: true },
          orderBy: { id: 'asc' },
          take,
          skip,
        }),
        req.prisma.user.count({ where }),
      ]);
      res.json({
        clients: rows.map((u) => ({ id: u.id, name: u.name || null, email: u.email, company: u.companyName || null, role: u.role })),
        total,
        limit: take,
        offset: skip,
      });
    } catch (error) {
      console.error('[ERP API] list clients:', error.message);
      res.status(500).json({ error: 'No se pudo listar los clientes' });
    }
  });

  // GET /clients/:id/auto-recharge
  router.get('/clients/:id/auto-recharge', async (req, res) => {
    try {
      const user = await account(req, res);
      if (!user) return;
      const cfg = await readAutoRechargeConfig(req.prisma, user.id, opts());
      if (!cfg) return res.status(404).json({ error: 'Cliente no encontrado' });
      res.json(view(user.id, cfg));
    } catch (error) {
      console.error('[ERP API] read auto-recharge:', error.message);
      res.status(500).json({ error: 'No se pudo leer la auto-recarga' });
    }
  });

  // PUT /clients/:id/auto-recharge  Body: any of { enabled, threshold, amount, provider }
  router.put('/clients/:id/auto-recharge', async (req, res) => {
    try {
      const user = await account(req, res);
      if (!user) return;
      const body = {};
      for (const k of ['enabled', 'threshold', 'amount', 'provider']) {
        if (req.body && Object.prototype.hasOwnProperty.call(req.body, k)) body[k] = req.body[k];
      }
      if (Object.keys(body).length === 0) {
        return res.status(400).json({ error: 'Nada que cambiar: envía enabled, threshold, amount o provider.' });
      }
      const before = await readAutoRechargeConfig(req.prisma, user.id, opts());
      const { changes } = await saveAutoRechargeConfig(req.prisma, user.id, body, opts());
      logAudit(req.prisma, {
        userId: user.id,
        actorType: 'system',
        actorEmail: ACTOR,
        action: 'erp.auto_recharge.update',
        resourceType: 'user',
        resourceId: String(user.id),
        details: {
          changes,
          before: before && { enabled: before.enabled, threshold: before.threshold, amount: before.amount, provider: before.provider },
        },
        req,
      });
      const cfg = await readAutoRechargeConfig(req.prisma, user.id, opts());
      res.json(view(user.id, cfg));
    } catch (error) {
      if (error instanceof AutoRechargeConfigError) return res.status(error.status).json({ error: error.message });
      console.error('[ERP API] update auto-recharge:', error.message);
      res.status(500).json({ error: 'No se pudo guardar la auto-recarga' });
    }
  });

  // POST /clients/:id/azul-card-link  Body: { slot?: 'primary' | 'backup', amount?: number }
  // An AZUL purchase that saves the card (the minimum, or `amount` credits); the URL is for the client.
  router.post('/clients/:id/azul-card-link', async (req, res) => {
    try {
      const user = await account(req, res);
      if (!user) return;
      const slot = req.body?.slot === undefined ? 'primary' : req.body.slot;
      if (slot !== 'primary' && slot !== 'backup') {
        return res.status(400).json({ error: "slot debe ser 'primary' o 'backup'." });
      }
      // Back to the client's own payment page when it has one (no login needed),
      // else to the panel, on the domain of the partner the client deals with.
      const { partnerBrandFor } = require('../controllers/paymentPortalController');
      const { baseUrl } = await partnerBrandFor(req.prisma, user);
      const back = user.paymentToken ? `${baseUrl}/pay/${user.paymentToken}` : `${baseUrl}/dashboard`;
      const result = await createAzulCardPurchase(req.prisma, user.id, {
        successUrl: user.paymentToken ? `${back}?pago=ok` : `${back}?checkout=success`,
        cancelUrl: user.paymentToken ? `${back}?pago=cancelado` : `${back}?checkout=cancelled`,
        slot,
        amount: req.body?.amount,
        ...(azul ? { azul } : {}),
      });
      logAudit(req.prisma, {
        userId: user.id,
        actorType: 'system',
        actorEmail: ACTOR,
        action: 'erp.azul_card_link',
        resourceType: 'credit_purchase',
        resourceId: String(result.purchaseId),
        details: { amount: result.amount, credits: result.breakdown?.subtotal, slot },
        req,
      });
      res.status(201).json({
        clientId: user.id,
        checkoutUrl: result.checkoutUrl,
        purchaseId: result.purchaseId,
        amount: result.amount,
        breakdown: result.breakdown,
        slot,
        expiresInHours: 24,
      });
    } catch (error) {
      if (error instanceof CheckoutError) return res.status(error.status).json({ error: error.message });
      console.error('[ERP API] azul card link:', error.message);
      res.status(500).json({ error: 'No se pudo crear el enlace de AZUL' });
    }
  });

  return router;
}

module.exports = { crearRouterErp, MIN_SECRET_LENGTH };
