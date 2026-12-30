const { extractDeclineReason } = require('../utils/autoRecharge');
const { getEffectiveBilling, isSelfServiceMode, paymentOptionsFor, chargeProviderFor } = require('../utils/billingMode');
const { savedCardId, cardColumn } = require('../utils/savedCard');
const azulPagos = require('../services/azulPagos');
const { getStripeConfigForUser } = require('../utils/stripeConfig');
const { settleCreditPurchase } = require('../utils/creditSettlement');
const { logAudit } = require('../utils/auditLog');
const {
  createCreditCheckout, createCardSetupCheckout, createAzulCardPurchase, resolveReceiptEmail, CheckoutError,
  creditsLabel, manualTopUpBlocker, confirmAzulOrder, CREDITS_MIN_AMOUNT, CREDITS_MAX_AMOUNT,
} = require('../services/creditCheckout');
const { readAutoRechargeConfig, saveAutoRechargeConfig, AutoRechargeConfigError } = require('../services/autoRechargeConfig');
const { decrypt } = require('../utils/encryption');
const { returnBase } = require('../utils/returnBase');
const { cardsOnFile } = require('../services/cardOnFile');
const { decryptPHI } = require('../utils/phiEncryption');
const { resolveCharge } = require('../utils/taxes');

const MANUAL_BILLING_MSG = 'Tu proveedor gestiona el saldo de tu cuenta. Contáctalo para recargar créditos.';

// Amounts are named to the cent in the messages below: a client comparing a
// message against a card statement needs the exact figure, not a rounded one.
const money = (n) => `$${(Math.round((n || 0) * 100) / 100).toFixed(2)}`;

/**
 * The five client-facing fields of a charge, and nothing else. Never spread
 * `charge` into a response: `charge.profile` is the issuer's whole
 * BillingProfile row - bank account, SWIFT, routing number and the live invoice
 * numbering sequence.
 *
 * Takes the resolved charge or null, and falls back to an untaxed breakdown of
 * `subtotal`. Resolving a charge only to REPORT it must never turn a card
 * charge that already went through into a 500: the money is gone and the
 * credits are in, so the worst acceptable outcome is reporting the pre-tax
 * figure the response always used to carry.
 */
function breakdownOf(charge, subtotal) {
  if (!charge) return { subtotal, taxRate: 0, taxLabel: 'ITBIS', taxAmount: 0, total: subtotal };
  return {
    subtotal: charge.subtotal,
    taxRate: charge.taxRate,
    taxLabel: charge.taxLabel,
    taxAmount: charge.taxAmount,
    total: charge.total,
  };
}

/** "$127.00 ($100.00 de saldo + $27.00 de ITBIS)" - both figures, once there is a tax. */
function describeCharge(b) {
  return `${money(b.total)} (${money(b.subtotal)} de saldo + ${money(b.taxAmount)} de ${b.taxLabel})`;
}

// Shared clientId + apiKey auth for the external credit endpoints. Returns the
// user row (selected fields) or sends the error response and returns null.
async function authClientApiKey(req, res, select) {
  const clientId = req.query.clientId ?? req.body?.clientId;
  const apiKey = req.query.apiKey ?? req.body?.apiKey;
  if (!clientId || !apiKey) {
    res.status(401).json({ success: false, error: 'clientId and apiKey are required' });
    return null;
  }
  const user = await req.prisma.user.findUnique({
    where: { id: parseInt(clientId) },
    select: { id: true, triggerApiKey: true, ...(select || {}) },
  });
  if (!user) { res.status(404).json({ success: false, error: `Client not found (id ${clientId})` }); return null; }
  if (!user.triggerApiKey) {
    res.status(401).json({ success: false, error: 'No API key configured for this account. Generate one in Account Settings.' });
    return null;
  }
  let storedKey = null;
  try { storedKey = decrypt(user.triggerApiKey); } catch { /* invalid */ }
  if (apiKey !== storedKey) { res.status(401).json({ success: false, error: 'Invalid API key' }); return null; }
  return user;
}

/**
 * External balance lookup for an account, authenticated by its own trigger API key
 * (same credential as /api/call/trigger). Lets an outside system read a client's
 * credit balance without a dashboard login.
 * GET /api/credits/balance?clientId=..&apiKey=..   (also accepts them in the body)
 */
const getBalanceExternal = async (req, res) => {
  try {
    const user = await authClientApiKey(req, res, {
      email: true, name: true, vapiCredits: true, autoRechargeEnabled: true, autoRechargeThreshold: true,
    });
    if (!user) return;

    const credits = Math.round((user.vapiCredits || 0) * 100) / 100;
    res.json({
      success: true,
      clientId: user.id,
      email: user.email,
      name: user.name,
      credits,
      balance: credits,
      currency: 'USD',
      autoRechargeEnabled: !!user.autoRechargeEnabled,
      autoRechargeThreshold: user.autoRechargeThreshold ?? null,
    });
  } catch (error) {
    console.error('Error getting external balance:', error.message);
    res.status(500).json({ success: false, error: 'Failed to get balance' });
  }
};

/**
 * Per-agent consumption for an account (voice agents + chatbots), authenticated by
 * the account's trigger API key. Optional date range via ?since & ?until (ISO).
 * GET /api/credits/usage-by-agent?clientId=..&apiKey=..&since=..&until=..
 */
const getUsageByAgentExternal = async (req, res) => {
  try {
    const user = await authClientApiKey(req, res);
    if (!user) return;

    // Optional date window.
    const parseDate = (v) => { if (!v) return null; const d = new Date(v); return isNaN(d.getTime()) ? null : d; };
    const since = parseDate(req.query.since);
    const until = parseDate(req.query.until);
    const createdAt = (since || until) ? { ...(since ? { gte: since } : {}), ...(until ? { lte: until } : {}) } : undefined;

    // Voice: sum call cost + minutes per agent.
    const callGroups = await req.prisma.callLog.groupBy({
      by: ['agentId'],
      where: { userId: user.id, ...(createdAt ? { createdAt } : {}) },
      _sum: { costCharged: true, durationSeconds: true },
      _count: { _all: true },
    });
    const agentIds = callGroups.map(g => g.agentId).filter(Boolean);
    const agents = agentIds.length
      ? await req.prisma.agent.findMany({ where: { id: { in: agentIds } }, select: { id: true, name: true, agentType: true } })
      : [];
    const agentById = Object.fromEntries(agents.map(a => [a.id, a]));

    const voiceAgents = callGroups.map(g => ({
      agentId: g.agentId,
      name: g.agentId ? (agentById[g.agentId]?.name || '(agente eliminado)') : '(sin agente)',
      agentType: g.agentId ? (agentById[g.agentId]?.agentType || null) : null,
      calls: g._count._all,
      minutes: Math.round(((g._sum.durationSeconds || 0) / 60) * 100) / 100,
      cost: Math.round((g._sum.costCharged || 0) * 100) / 100,
    })).sort((a, b) => b.cost - a.cost);

    // Chatbots: sum message cost per chatbot (name is stored on the message).
    const msgGroups = await req.prisma.chatbotMessage.groupBy({
      by: ['chatbotId', 'chatbotName'],
      where: { userId: user.id, ...(createdAt ? { createdAt } : {}) },
      _sum: { costCharged: true },
      _count: { _all: true },
    });
    const chatbots = msgGroups.map(g => ({
      chatbotId: g.chatbotId,
      name: g.chatbotName || g.chatbotId,
      messages: g._count._all,
      cost: Math.round((g._sum.costCharged || 0) * 100) / 100,
    })).sort((a, b) => b.cost - a.cost);

    const totalCost = Math.round(
      ([...voiceAgents, ...chatbots].reduce((s, x) => s + (x.cost || 0), 0)) * 100
    ) / 100;

    res.json({
      success: true,
      clientId: user.id,
      period: { since: since ? since.toISOString() : null, until: until ? until.toISOString() : null },
      voiceAgents,
      chatbots,
      totalCost,
      currency: 'USD',
    });
  } catch (error) {
    console.error('Error getting usage by agent:', error.message);
    res.status(500).json({ success: false, error: 'Failed to get usage by agent' });
  }
};

// Shared date-window + pagination parsing for the external list endpoints.
function parseListParams(req) {
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 25, 1), 100);
  const parseDate = (v) => { if (!v) return null; const d = new Date(v); return isNaN(d.getTime()) ? null : d; };
  const since = parseDate(req.query.since);   // inclusive lower bound
  const until = parseDate(req.query.until);   // inclusive upper bound
  const cursor = parseDate(req.query.cursor); // paginate: fetch strictly older than this
  return { limit, since, until, cursor };
}

/**
 * External list of voice calls for an account, authenticated by its trigger API
 * key — same data shown on the Call Logs page. Cursor-paginated (newest first).
 * GET /api/credits/calls?clientId=..&apiKey=..&limit=..&since=..&until=..&cursor=..
 *     &agentId=..&assistantId=..&outcome=..&endReason=..&phone=..&includeTranscript=1
 */
const getCallsExternal = async (req, res) => {
  try {
    const user = await authClientApiKey(req, res);
    if (!user) return;

    const { limit, since, until, cursor } = parseListParams(req);
    const { outcome, endReason, phone } = req.query;
    const includeTranscript = ['1', 'true', 'yes'].includes(String(req.query.includeTranscript).toLowerCase());

    const where = { userId: user.id };

    // Filter by local agentId directly, or by VAPI assistantId (mapped to local).
    if (req.query.agentId) {
      where.agentId = req.query.agentId;
    } else if (req.query.assistantId) {
      const agent = await req.prisma.agent.findFirst({
        where: { userId: user.id, vapiId: req.query.assistantId },
        select: { id: true },
      });
      where.agentId = agent ? agent.id : '__no_match__';
    }

    if (since || until || cursor) {
      where.createdAt = {};
      if (since) where.createdAt.gte = since;
      // cursor (older-than) takes precedence over the until upper bound
      if (cursor) where.createdAt.lt = cursor;
      else if (until) where.createdAt.lte = until;
    }
    if (outcome) where.outcome = outcome;
    if (endReason) where.endedReason = endReason;

    const rowsRaw = await req.prisma.callLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
    });

    // Resolve agent names
    const agentIds = [...new Set(rowsRaw.map(r => r.agentId).filter(Boolean))];
    const agents = agentIds.length
      ? await req.prisma.agent.findMany({ where: { id: { in: agentIds } }, select: { id: true, name: true, agentType: true } })
      : [];
    const agentById = Object.fromEntries(agents.map(a => [a.id, a]));

    const phoneSearch = (phone || '').toLowerCase();
    const fmtDuration = (s) => {
      if (!s) return '0:00';
      const m = Math.floor(s / 60), sec = Math.floor(s % 60);
      return `${m}:${sec.toString().padStart(2, '0')}`;
    };

    const decoded = [];
    for (const row of rowsRaw) {
      const d = decryptPHI(row);
      const cust = d.customerNumber || '';
      if (phoneSearch && !cust.toLowerCase().includes(phoneSearch)) continue;
      const call = {
        id: row.vapiCallId,
        date: row.createdAt.toISOString(),
        type: row.type || null,
        agentId: row.agentId || null,
        agentName: row.agentId ? (agentById[row.agentId]?.name || null) : null,
        agentType: row.agentId ? (agentById[row.agentId]?.agentType || null) : null,
        customer: cust || null,
        durationSeconds: Math.round((d.durationSeconds || 0) * 100) / 100,
        duration: fmtDuration(d.durationSeconds || 0),
        outcome: d.outcome || 'unknown',
        endedReason: row.endedReason || null,
        cost: Math.round((d.costCharged || 0) * 10000) / 10000,
        summary: d.summary || null,
        recordingUrl: d.recordingUrl || null,
      };
      if (includeTranscript) call.transcript = d.transcript || null;
      decoded.push(call);
    }

    // Pagination note: phone is filtered post-decrypt, so a page may return
    // fewer than `limit` even when more matches exist; hasMore is based on the
    // raw fetch so consumers keep paging with the cursor until it's false.
    const hasMore = rowsRaw.length > limit;
    const pageRows = hasMore ? decoded.slice(0, limit) : decoded;
    const lastRaw = hasMore ? rowsRaw[limit - 1] : rowsRaw[rowsRaw.length - 1];
    const nextCursor = hasMore && lastRaw ? lastRaw.createdAt.toISOString() : null;

    res.json({
      success: true,
      clientId: user.id,
      calls: pageRows,
      pagination: { limit, hasMore, nextCursor },
    });
  } catch (error) {
    console.error('Error listing calls (external):', error.message);
    res.status(500).json({ success: false, error: 'Failed to list calls' });
  }
};

/**
 * External list of chatbot messages for an account, authenticated by its trigger
 * API key — same data shown on the Message Logs page. Cursor-paginated (newest first).
 * GET /api/credits/messages?clientId=..&apiKey=..&limit=..&since=..&until=..&cursor=..
 *     &chatbotId=..&search=..
 */
const getMessagesExternal = async (req, res) => {
  try {
    const user = await authClientApiKey(req, res);
    if (!user) return;

    const { limit, since, until, cursor } = parseListParams(req);
    const { chatbotId, search } = req.query;

    const where = { userId: user.id };
    if (chatbotId) where.chatbotId = chatbotId;
    if (since || until || cursor) {
      where.createdAt = {};
      if (since) where.createdAt.gte = since;
      if (cursor) where.createdAt.lt = cursor;
      else if (until) where.createdAt.lte = until;
    }
    if (search) {
      where.OR = [
        { sessionId: { contains: search, mode: 'insensitive' } },
        { inputMessage: { contains: search, mode: 'insensitive' } },
        { contactName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const rows = await req.prisma.chatbotMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
    });

    const hasMore = rows.length > limit;
    if (hasMore) rows.pop();
    const nextCursor = hasMore && rows.length > 0 ? rows[rows.length - 1].createdAt.toISOString() : null;

    const messages = rows.map(m => ({
      id: m.id,
      date: m.createdAt.toISOString(),
      chatbotId: m.chatbotId,
      chatbotName: m.chatbotName || null,
      sessionId: m.sessionId,
      contactId: m.contactId || null,
      contactName: m.contactName || null,
      input: m.inputMessage,
      output: m.outputMessage || null,
      cost: Math.round((m.costCharged || 0) * 10000) / 10000,
      status: m.status,
      errorMessage: m.errorMessage || null,
      isTest: !!m.isTest,
    }));

    res.json({
      success: true,
      clientId: user.id,
      messages,
      pagination: { limit, hasMore, nextCursor },
    });
  } catch (error) {
    console.error('Error listing messages (external):', error.message);
    res.status(500).json({ success: false, error: 'Failed to list messages' });
  }
};

/**
 * What an amount will really cost, before anyone commits to paying it: the
 * balance asked for, the governing partner's tax on top of it, and the total
 * the card will be charged. A client asking for $100 under a partner that
 * collects 27% pays $127 and is credited $100 — the panel has to be able to
 * say so up front instead of surprising them on the statement.
 * GET /api/credits/quote?amount=100[&forUserId=42]
 *
 * `forUserId` quotes ANOTHER account instead of the caller, which is what the
 * billing-periods screen needs: its "Cobrar" button only renders for a manager
 * looking at someone else's account, so the one place a human presses a button
 * that charges a taxed card is the one place the caller's own tax is the wrong
 * one to price with - for LM's own account that tax is zero, and the screen
 * would show $100 next to a button that charges $127. Allowed only for the
 * OWNER or a partner above that account; nobody else, and never a sibling.
 */
const getQuote = async (req, res) => {
  try {
    // Rounded to the cent first, exactly like every charge path, so the quote
    // is computed on the same number that would reach the card.
    const amount = Math.round(parseFloat(req.query.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Indica un monto válido mayor que cero.' });
    }

    // Absent, this quotes the caller and behaves exactly as it always did.
    let subjectId = req.user.id;
    if (req.query.forUserId !== undefined) {
      subjectId = parseInt(req.query.forUserId);
      if (!Number.isFinite(subjectId)) return res.status(400).json({ error: 'Cuenta no válida.' });

      // The SAME check the invoice endpoints use - imported, not reimplemented,
      // so "the account itself, the OWNER, or a partner above it" cannot drift
      // into two different answers in two files.
      const { canReadAccount } = require('./invoiceController');
      if (!(await canReadAccount(req.prisma, req.user, subjectId))) {
        return res.status(403).json({ error: 'No puedes consultar los montos de esta cuenta.' });
      }
    }

    const charge = await resolveCharge(req.prisma, subjectId, amount);
    // Hand-built field by field, never `...charge`: charge.profile is the
    // issuer's whole BillingProfile row — bank account, SWIFT, routing number
    // and the live invoice numbering sequence — and none of that belongs in a
    // response a client reads. Nothing a UI needs is in there.
    res.json({
      subtotal: charge.subtotal,
      taxRate: charge.taxRate,
      taxLabel: charge.taxLabel,
      taxAmount: charge.taxAmount,
      total: charge.total,
    });
  } catch (error) {
    console.error('Error quoting a credit charge:', error.message);
    res.status(500).json({ error: 'No se pudo calcular el monto a cobrar' });
  }
};

/**
 * Get credits for a user
 * GET /api/credits/:userId?
 */
const getCredits = async (req, res) => {
  try {
    const requesterId = req.user.id;
    const requesterRole = req.user.role;
    const targetUserId = req.params.userId ? parseInt(req.params.userId) : requesterId;

    // Get requester info
    const requester = await req.prisma.user.findUnique({
      where: { id: requesterId }
    });

    // Get target user
    const targetUser = await req.prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        vapiCredits: true,
        agencyId: true
      }
    });

    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check permissions
    const canAccess =
      targetUserId === requesterId || // Own credits
      requesterRole === 'OWNER' || // Owner can see all
      (requesterRole === 'AGENCY' && targetUser.agencyId === requesterId); // Agency can see their clients

    if (!canAccess) {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json({
      userId: targetUser.id,
      email: targetUser.email,
      name: targetUser.name,
      role: targetUser.role,
      credits: targetUser.vapiCredits
    });
  } catch (error) {
    console.error('Error getting credits:', error);
    res.status(500).json({ error: 'Failed to get credits' });
  }
};

/**
 * Update credits for a user (add or subtract)
 * POST /api/credits/:userId
 * Body: { amount: number, operation: 'add' | 'subtract' | 'set' }
 */
const updateCredits = async (req, res) => {
  try {
    const requesterId = req.user.id;
    const requesterRole = req.user.role;
    const targetUserId = parseInt(req.params.userId);
    const { amount, operation = 'add' } = req.body;

    if (typeof amount !== 'number' || amount < 0) {
      return res.status(400).json({ error: 'Amount must be a positive number' });
    }

    if (!['add', 'subtract', 'set'].includes(operation)) {
      return res.status(400).json({ error: 'Operation must be add, subtract, or set' });
    }

    // Get target user
    const targetUser = await req.prisma.user.findUnique({
      where: { id: targetUserId }
    });

    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check permissions - only OWNER and AGENCY can modify credits
    let canModify = false;

    if (requesterRole === 'OWNER') {
      // Owner can modify anyone's credits
      canModify = true;
    } else if (requesterRole === 'AGENCY') {
      // Agency can only modify their clients' credits
      canModify = targetUser.agencyId === requesterId;
    }

    if (!canModify) {
      return res.status(403).json({ error: 'Access denied. Only OWNER and AGENCY can modify credits.' });
    }

    // Calculate new balance
    let newBalance;
    if (operation === 'add') {
      newBalance = targetUser.vapiCredits + amount;
    } else if (operation === 'subtract') {
      newBalance = targetUser.vapiCredits - amount;
      if (newBalance < 0) {
        return res.status(400).json({ error: 'Insufficient credits. Cannot go below 0.' });
      }
    } else {
      newBalance = amount;
    }

    // Update credits
    const updatedUser = await req.prisma.user.update({
      where: { id: targetUserId },
      data: { vapiCredits: newBalance },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        vapiCredits: true
      }
    });

    res.json({
      message: `Credits ${operation === 'set' ? 'set to' : operation === 'add' ? 'added' : 'subtracted'} successfully`,
      previousBalance: targetUser.vapiCredits,
      newBalance: updatedUser.vapiCredits,
      user: updatedUser
    });
  } catch (error) {
    console.error('Error updating credits:', error);
    res.status(500).json({ error: 'Failed to update credits' });
  }
};

// Stripe refuses anything under $0.50, and a charge below that costs more in
// fees than it collects. Used for settling a balance, which is often small.
const CHARGE_MIN_AMOUNT = 0.5;

/**
 * May this requester collect from that account? The OWNER may collect from
 * anyone; a partner only from the accounts inside its own subtree.
 */
async function canCollectFrom(prisma, requester, target) {
  if (!requester || !target || requester.id === target.id) return false;
  if (requester.role === 'OWNER') return true;
  if (requester.role !== 'AGENCY' && requester.role !== 'WHITELABEL') return false;
  const { getAncestorPartners } = require('../utils/billingMode');
  const ancestors = await getAncestorPartners(prisma, target);
  return ancestors.some((a) => a.id === requester.id);
}

/**
 * What could be collected from this account, and whether there is a card to
 * collect it with.
 * GET /api/credits/:userId/card
 */
const getCardStatus = async (req, res) => {
  try {
    const target = await req.prisma.user.findUnique({ where: { id: parseInt(req.params.userId) } });
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (!(await canCollectFrom(req.prisma, req.user, target))) {
      return res.status(403).json({ error: 'You cannot collect from this account.' });
    }

    const billing = await getEffectiveBilling(req.prisma, target.id).catch(() => ({ mode: 'platform' }));
    const { mode } = billing;
    // The card that would be charged: the account's chosen processor, else its main one.
    const provider = chargeProviderFor(target, billing);

    res.json({
      balance: target.vapiCredits,
      // What the account owes: the balance below zero, nothing when in credit.
      outstanding: target.vapiCredits < 0 ? Math.round(-target.vapiCredits * 100) / 100 : 0,
      // Stripe and AZUL accounts can have a card; manual ones are topped up by hand.
      hasCard: !!savedCardId(target, provider),
      hasBackupCard: !!savedCardId(target, provider, 'backup'),
      ...(await cardsOnFile(req.prisma, target, { mode, provider })),
      provider: provider || mode,
      min: CHARGE_MIN_AMOUNT,
      max: CREDITS_MAX_AMOUNT,
    });
  } catch (error) {
    console.error('Error reading card status:', error.message);
    res.status(500).json({ error: 'Failed to read card status' });
  }
};

/**
 * Charge an account's saved card for an amount the requester chooses — normally
 * the balance it has run up. The charge adds the same amount in credits, so
 * collecting a $50 debt returns the account to zero.
 * POST /api/credits/:userId/charge-card  Body: { amount }
 */
const chargeCardForUser = async (req, res) => {
  try {
    const target = await req.prisma.user.findUnique({ where: { id: parseInt(req.params.userId) } });
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (!(await canCollectFrom(req.prisma, req.user, target))) {
      return res.status(403).json({ error: 'You cannot collect from this account.' });
    }

    // Collecting by hand on top of an automatic top-up would charge the same
    // card twice for the same shortfall.
    const blocked = await manualTopUpBlocker(req.prisma, target.id);
    if (blocked) return res.status(409).json({ error: blocked });

    const amount = Math.round(parseFloat(req.body?.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount < CHARGE_MIN_AMOUNT || amount > CREDITS_MAX_AMOUNT) {
      return res.status(400).json({ error: `El monto debe estar entre $${CHARGE_MIN_AMOUNT} y $${CREDITS_MAX_AMOUNT}.` });
    }

    const billing = await getEffectiveBilling(req.prisma, target.id).catch(() => ({ mode: 'platform' }));
    // Stripe and AZUL accounts can be charged; manual ones are topped up by hand.
    // The card charged is the processor the account chose for automatic charges.
    const provider = chargeProviderFor(target, billing);
    if (!provider) {
      return res.status(400).json({ error: 'Esta cuenta está en carga manual de saldo: no tiene tarjeta que cobrar.' });
    }
    if (!savedCardId(target, provider)) {
      return res.status(400).json({ error: 'La cuenta no tiene una tarjeta guardada. El cliente debe agregarla desde su panel.' });
    }

    let result;
    try {
      result = await performOffSessionCharge(req.prisma, target, amount, 'manual_card', null, { provider });
    } catch (err) {
      const reason = extractDeclineReason(err);
      console.error(`[Credits] Collection of $${amount} from user ${target.id} failed:`, reason);
      return res.status(400).json({ error: reason });
    }

    // Stripe settles synchronously, so the balance is normally already updated;
    // a charge still processing reports back by webhook.
    const settled = result?.status === 'succeeded';
    const fresh = await req.prisma.user.findUnique({
      where: { id: target.id },
      select: { vapiCredits: true },
    });

    // What the card really paid: `amount` plus the governing partner's tax.
    // performOffSessionCharge resolved the same split to make the charge;
    // resolved again here only to report it, so the panel shows the figure that
    // will appear on the statement instead of the pre-tax subtotal.
    const charge = await resolveCharge(req.prisma, target.id, amount).catch(() => null);
    const breakdown = breakdownOf(charge, amount);
    const taxed = breakdown.taxAmount > 0;

    logAudit(req.prisma, {
      userId: target.id,
      actorId: req.user.id,
      actorType: 'user',
      action: 'credits.charge_card',
      resourceType: 'user',
      resourceId: String(target.id),
      // `amount` stays the subtotal that was asked for - the credits the
      // account received - so anything already reading this trail keeps its
      // meaning; `charged` is what the card actually paid.
      details: {
        amount,
        charged: breakdown.total,
        taxAmount: breakdown.taxAmount,
        provider,
        settled,
      },
      req,
    });

    res.json({
      success: true,
      // What was CHARGED, which is what this field always meant: with no tax it
      // is the amount asked for, exactly as before.
      amount: breakdown.total,
      breakdown,
      settled,
      balance: fresh?.vapiCredits ?? target.vapiCredits,
      // The taxed wording is Spanish like the rest of this handler's; the
      // untaxed wording is left untouched, word for word.
      message: taxed
        ? (settled
          ? `Cobro aprobado por ${describeCharge(breakdown)}. El saldo de la cuenta ya quedó actualizado.`
          : `Cobro enviado por ${describeCharge(breakdown)}. El saldo se actualizará al confirmarse el pago.`)
        : (settled
          ? 'Cobro aprobado. El saldo de la cuenta ya quedó actualizado.'
          : 'Cobro enviado. El saldo se actualizará al confirmarse el pago.'),
    });
  } catch (error) {
    console.error('Error charging saved card:', error.message);
    res.status(500).json({ error: 'Failed to charge the saved card' });
  }
};

/**
 * Get credits for all users (for OWNER) or clients (for AGENCY)
 * GET /api/credits
 */
const listCredits = async (req, res) => {
  try {
    const requesterId = req.user.id;
    const requesterRole = req.user.role;

    let users;

    if (requesterRole === 'OWNER') {
      // Owner sees all users
      users = await req.prisma.user.findMany({
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          vapiCredits: true,
          agencyId: true,
          agency: {
            select: {
              id: true,
              name: true,
              email: true
            }
          }
        },
        orderBy: { createdAt: 'desc' }
      });
    } else if (requesterRole === 'AGENCY') {
      // Agency sees themselves and their clients
      users = await req.prisma.user.findMany({
        where: {
          OR: [
            { id: requesterId },
            { agencyId: requesterId }
          ]
        },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          vapiCredits: true,
          agencyId: true
        },
        orderBy: { createdAt: 'desc' }
      });
    } else {
      // Client only sees themselves
      users = await req.prisma.user.findMany({
        where: { id: requesterId },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          vapiCredits: true
        }
      });
    }

    res.json({ users });
  } catch (error) {
    console.error('Error listing credits:', error);
    res.status(500).json({ error: 'Failed to list credits' });
  }
};

/**
 * Purchase credits via the account's Stripe checkout (variable amount).
 * POST /api/credits/purchase
 * Body: { amount: number } — any value within [MIN, MAX]; $1 = 1 credit.
 *
 * Only accounts under a partner billing through Stripe can buy; the rest are
 * refused with the manual-billing message (see services/creditCheckout.js).
 */
// CREDITS_MIN_AMOUNT / CREDITS_MAX_AMOUNT live in services/creditCheckout.js.

const purchaseCredits = async (req, res) => {
  try {
    const raw = req.body?.amount ?? req.body?.tier; // accept legacy `tier` key
    const amount = Math.round(parseFloat(raw) * 100) / 100;
    if (!Number.isFinite(amount) || amount < CREDITS_MIN_AMOUNT || amount > CREDITS_MAX_AMOUNT) {
      return res.status(400).json({ error: `Amount must be between $${CREDITS_MIN_AMOUNT} and $${CREDITS_MAX_AMOUNT}.` });
    }

    // Where the money goes — the partner's Stripe, or nowhere for accounts
    // without one — is decided inside createCreditCheckout, which the public
    // payment page uses as well so both routes bill identically.
    // Back to the domain the user paid from (a partner's panel keeps its
    // session and brand), straight onto the dashboard.
    const base = await returnBase(req);
    const result = await createCreditCheckout(req.prisma, req.user.id, amount, {
      successUrl: `${base}/dashboard?checkout=success`,
      cancelUrl: `${base}/dashboard?checkout=cancelled`,
      provider: req.body?.provider,
    });
    res.json(result);
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Error purchasing credits:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to create checkout session' });
  }
};

// ──────────────────────────────────────────────────────────────────────────
// Auto-recharge (Stripe off-session charges)
// ──────────────────────────────────────────────────────────────────────────

const AUTO_RECHARGE_COOLDOWN_MS = 5 * 60 * 1000; // min gap between auto charges
const AUTO_RECHARGE_DAILY_CAP = 5;               // max auto charges per 24h (safety)

/**
 * Charge a user's saved Stripe card off-session and record the CreditPurchase,
 * settling it right away when Stripe reports success.
 * Returns the Stripe PaymentIntent. Throws if the user has no saved card or is
 * not on Stripe billing (platform and manual accounts have no card payment).
 *
 * `amount` is the PRE-TAX subtotal — the credits asked for, a cut's top-up, a
 * month's outstanding — and is what reaches the balance. A partner that
 * collects a tax charges it on top, so the card may pay more than `amount`.
 */
async function performOffSessionCharge(prisma, user, amount, kind, card, options = {}, deps = {}) {
  // A charge started from the billing-periods screen settles one month, so the
  // purchase carries that month and its window: the settlement marks the period
  // paid, and the emailed report covers exactly those days.
  const periodData = {
    ...(options.billingPeriodId ? { billingPeriodId: options.billingPeriodId } : {}),
    ...(options.periodStart ? { periodStart: options.periodStart } : {}),
    ...(options.periodEnd ? { periodEnd: options.periodEnd } : {}),
  };

  // What the card really pays, once the governing partner's tax is added on
  // top of the subtotal the caller worked out. Resolved once, up front, so the
  // charge and the row recording it cannot disagree.
  const charge = await resolveCharge(prisma, user.id, amount);

  // Which processor's card: the one passed in (a backup from the same list),
  // else the one the caller asked for, else the account's chosen processor
  // (chargeProviderFor: its choice, or its main processor when it made none).
  // AZUL cards are charged through pagos-azul, Stripe cards in the partner's Stripe.
  const azul = deps.azul || azulPagos.cliente();
  const billing = await getEffectiveBilling(prisma, user.id).catch(() => ({ mode: 'platform' }));
  const provider = card?.provider || options.provider || chargeProviderFor(user, billing, azul);
  if (provider === 'azul') {
    if (!paymentOptionsFor(billing, azul).includes('azul')) {
      const err = new Error('This account cannot pay with AZUL');
      err.code = 'NO_CARD';
      throw err;
    }
    return performAzulCharge(prisma, user, charge, kind, card, periodData, { azul, settle: deps.settle || settleCreditPurchase });
  }

  // Stripe accounts charge their saved PaymentMethod directly. Stripe settles
  // synchronously, so a success here is final and the credits are added right
  // away; the webhook that follows is a no-op thanks to the pending claim.
  // Nobody else has a card to charge.
  const stripe = await getStripeConfigForUser(prisma, user.id);
  if (stripe.mode !== 'own_stripe') {
    const err = new Error('This account has no card payment: its balance is topped up by hand');
    err.code = 'NO_CARD';
    throw err;
  }
  if (!stripe.isConfigured) throw new Error('Stripe is not configured for this account');

  const paymentMethodId = card?.paymentMethodId || user.stripePaymentMethodId;
  if (!paymentMethodId) {
    const err = new Error('No saved payment method');
    err.code = 'NO_CARD';
    throw err;
  }

  const stripeService = require('../services/stripeService');
  const customerId = await stripeService.ensureCustomer(prisma, user, stripe.secretKey);
  // `credits` is the pre-tax subtotal and is what the balance gets; `amount`
  // is what the card is charged. They differ by exactly `taxAmount`.
  const purchase = await prisma.creditPurchase.create({
    data: {
      userId: user.id,
      amount: charge.total,
      credits: charge.subtotal,
      taxRate: charge.taxRate,
      taxAmount: charge.taxAmount,
      status: 'pending',
      kind,
      paymentMethodId,
      ...periodData,
    },
  });

  let intent;
  try {
    intent = await stripeService.chargeOffSession({
      customerId,
      paymentMethodId,
      amount: charge.total,
      // An off-session PaymentIntent has no line items, so unlike the hosted
      // checkout there is nowhere for the split to show except here and in
      // the metadata below. Spell it out when there is a tax, so the Stripe
      // dashboard does not read "($100)" against a $127 charge; with no tax
      // the wording stays exactly what it always was.
      description: charge.taxAmount > 0
        ? `${creditsLabel(kind)} ($${charge.subtotal} + $${charge.taxAmount} ${charge.taxLabel})`
        : `${creditsLabel(kind)} ($${charge.subtotal})`,
      // Second line of defence against a double charge: two automatic attempts
      // for the same card in the same window reach Stripe with the same key,
      // and Stripe hands back the first payment instead of making another.
      // Deliberately NOT keyed on the amount - keying on user, card and time
      // window is what makes adding a tax on top unable to open a second
      // charge window for the same shortfall.
      idempotencyKey: ['auto_recharge', 'cycle_topup'].includes(kind)
        ? `${kind}:${user.id}:${paymentMethodId}:${Math.floor(Date.now() / AUTO_RECHARGE_COOLDOWN_MS)}`
        : undefined,
      receiptEmail: await resolveReceiptEmail(prisma, user),
      metadata: {
        userId: String(user.id), type: 'credits', kind,
        purchaseId: String(purchase.id), credits: String(charge.subtotal),
        subtotal: String(charge.subtotal),
        taxRate: String(charge.taxRate),
        taxAmount: String(charge.taxAmount),
      },
    }, stripe.secretKey);
  } catch (err) {
    // A declined off-session charge is rejected synchronously and no webhook
    // follows, so the pending row must be closed here - otherwise it holds the
    // auto-recharge lock forever.
    await prisma.creditPurchase.updateMany({
      where: { id: purchase.id, status: 'pending' },
      data: { status: 'failed', errorMessage: extractDeclineReason(err) },
    }).catch(() => {});
    throw err;
  }

  await prisma.creditPurchase.update({
    where: { id: purchase.id },
    data: { stripePaymentIntentId: intent.id },
  }).catch(() => {});

  if (intent.status === 'succeeded') {
    const fresh = await prisma.creditPurchase.findUnique({ where: { id: purchase.id } });
    if (fresh) await settleCreditPurchase(prisma, fresh, { paymentIntentId: intent.id, payload: intent });
  }
  return intent;
}

/**
 * The AZUL branch of performOffSessionCharge. pagos-azul charges the saved card
 * with AZUL's DataVault token and answers synchronously, so an approval settles
 * right away and a decline fails the purchase and throws (the caller then tries
 * the next card). The idempotency key is the purchase itself: a retried request
 * can never charge twice. When AZUL could not confirm, the purchase stays pending
 * and processAutoRecharges reconciles it from the pagos-azul order.
 * Returns { id, status: 'succeeded' | 'processing' }, like a PaymentIntent.
 */
async function performAzulCharge(prisma, user, charge, kind, card, periodData, { azul, settle }) {
  const tarjetaId = card?.paymentMethodId || user.azulTarjetaId;
  if (!tarjetaId) {
    const err = new Error('No saved payment method');
    err.code = 'NO_CARD';
    throw err;
  }
  const purchase = await prisma.creditPurchase.create({
    data: {
      userId: user.id,
      amount: charge.total,
      credits: charge.subtotal,
      taxRate: charge.taxRate,
      taxAmount: charge.taxAmount,
      status: 'pending',
      kind,
      paymentMethodId: tarjetaId,
      processor: 'azul',
      ...periodData,
    },
  });

  let orden;
  try {
    orden = await azul.cobrarTarjeta({
      tarjetaId,
      monto: charge.total,
      referencia: `NEBO-${purchase.id}`,
      descripcion: `${creditsLabel(kind)} ($${charge.subtotal})`,
      idempotencia: `nebo-cp-${purchase.id}`,
    });
  } catch (err) {
    // pagos-azul refused it outright (4xx; 501/503 = AZUL not set up there): nothing
    // was charged, so it is a plain failure and the next card may be tried.
    const s = err.status;
    if (s && ((s >= 400 && s < 500) || s === 501 || s === 503)) {
      await prisma.creditPurchase.updateMany({
        where: { id: purchase.id, status: 'pending' },
        data: { status: 'failed', errorMessage: String(err.message).slice(0, 500) },
      }).catch(() => {});
      throw err;
    }
    // Anything else (timeout, reset, 5xx) may have charged the card: the purchase
    // stays pending, no other card is tried, and the scheduler repeats the same
    // idempotency key until pagos-azul gives a definitive answer.
    console.error(`[AZUL] charge for purchase ${purchase.id} has no answer yet (${err.message}); reconciling later`);
    return { id: null, status: 'processing' };
  }

  await prisma.creditPurchase.update({ where: { id: purchase.id }, data: { azulOrdenId: orden.id } }).catch(() => {});

  if (orden.estado === 'aprobada') {
    const fresh = await prisma.creditPurchase.findUnique({ where: { id: purchase.id } });
    if (fresh) await settle(prisma, fresh, { payload: orden });
    return { id: orden.id, status: 'succeeded' };
  }
  // Only a decline or an error is final; any other state is still unknown.
  if (orden.estado !== 'declinada' && orden.estado !== 'error') return { id: orden.id, status: 'processing' };

  const reason = orden.error || 'La tarjeta fue declinada.';
  await prisma.creditPurchase.updateMany({
    where: { id: purchase.id, status: 'pending' },
    data: { status: 'failed', errorMessage: String(reason).slice(0, 500), rawPayload: JSON.stringify(orden).slice(0, 10000) },
  }).catch(() => {});
  throw Object.assign(new Error(reason), { declineReason: reason });
}

/**
 * After a card declines, charge the NEXT saved card (backup fallback). Called from
 * the payment.failed webhook. `failedPaymentMethodId` is the card that just failed;
 * we charge the next one in priority order. Returns true if a next card was
 * charged, false if there's no further card to try. Throws only if the charge
 * itself is rejected synchronously.
 *
 * `amount` is the PRE-TAX subtotal, like performOffSessionCharge's: pass the
 * declined purchase's `credits`, never its `amount`, or the retry would collect
 * the tax a second time on top of a total that already included it.
 */
async function chargeNextCard(prisma, userId, amount, kind, failedPaymentMethodId, deps = {}) {
  const { getSavedCards } = require('../utils/autoRecharge');
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return false;
  const billing = await getEffectiveBilling(prisma, userId).catch(() => ({ mode: 'platform' }));
  // The backup of the card that failed, on the same processor: an account may
  // hold Stripe and AZUL cards at once, and the fallback stays where the charge was.
  let next = null;
  for (const provider of paymentOptionsFor(billing, deps.azul || azulPagos.cliente())) {
    const cards = getSavedCards(user, provider);
    const idx = cards.findIndex((c) => c.paymentMethodId === failedPaymentMethodId);
    if (idx >= 0) { next = cards[idx + 1] || null; break; }
  }
  if (!next) return false; // no backup card left to try (or manual: no card at all)
  await performOffSessionCharge(prisma, user, amount, kind, next, {}, deps);
  console.log(`[Auto-Recharge] Retried $${amount} for user ${userId} on backup card after ${failedPaymentMethodId} declined`);
  return true;
}

/**
 * Evaluate and fire auto-recharge for a user. Safe to call fire-and-forget after
 * billing a call. Applies all guardrails (enabled, threshold, cooldown, daily
 * cap, pending lock) and silently no-ops when any fails. Never throws.
 */
async function triggerAutoRecharge(prisma, userId, deps = {}) {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return;
    if (!user.autoRechargeEnabled) return;
    // Cut billing tops the same account up on its own schedule; running both
    // would charge the card twice for the same shortfall.
    if (user.cycleBillingEnabled) return;
    // Only Stripe accounts self-charge. Platform and manual accounts have no
    // card payment — whoever manages them loads credit by hand.
    const billing = await getEffectiveBilling(prisma, userId).catch(() => ({ mode: 'platform' }));
    // The processor the account chose for auto-recharge, else its main one.
    const provider = chargeProviderFor(user, billing, deps.azul || azulPagos.cliente());
    if (!provider) return;
    if (!savedCardId(user, provider)) return; // no saved card
    const threshold = user.autoRechargeThreshold;
    const amount = user.autoRechargeAmount;
    if (!(threshold > 0) || !(amount > 0)) return;
    if (user.vapiCredits >= threshold) return;

    // Cooldown — avoid rapid repeat charges while a charge settles.
    if (user.autoRechargeLastAt && (Date.now() - new Date(user.autoRechargeLastAt).getTime()) < AUTO_RECHARGE_COOLDOWN_MS) {
      return;
    }

    // Lock — don't fire while a recent auto charge is still settling. Off-session
    // charges settle in seconds, so anything still "pending" after 30 minutes
    // is a lost webhook, not an in-flight charge; it must not block forever (that
    // silently freezes auto-recharge). Mark stale pendings failed so they release
    // the lock, and surface why.
    const PENDING_STALE_MS = 30 * 60 * 1000;
    const pending = await prisma.creditPurchase.findFirst({
      where: { userId, kind: 'auto_recharge', status: 'pending' },
      orderBy: { createdAt: 'desc' },
    });
    if (pending) {
      const ageMs = Date.now() - new Date(pending.createdAt).getTime();
      // An AZUL charge may have gone through: it blocks until the scheduler
      // reconciles it (or, after a day, flags it for a person).
      if (pending.processor === 'azul') return;
      if (ageMs < PENDING_STALE_MS) return; // genuinely in flight — wait for its webhook
      await prisma.creditPurchase.update({
        where: { id: pending.id },
        data: { status: 'failed', errorMessage: 'El proveedor de pago nunca confirmó este cobro (webhook no recibido). Revisa la configuración del webhook.' },
      }).catch(() => {});
      console.warn(`[Auto-Recharge] Released stale pending charge #${pending.id} for user ${userId} (age ${Math.round(ageMs / 60000)}m)`);
    }

    // Daily cap — bound the number of auto charges in any 24h window.
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentCount = await prisma.creditPurchase.count({
      where: { userId, kind: 'auto_recharge', createdAt: { gte: since } },
    });
    if (recentCount >= AUTO_RECHARGE_DAILY_CAP) {
      console.warn(`[Auto-Recharge] Daily cap reached for user ${userId}, skipping`);
      return;
    }

    // Claim the charge atomically. Auto-recharge fires from two places — the
    // two-minute sweep and the webhook at the end of every call — and the
    // cooldown check above reads a copy of the row taken several queries ago.
    // Two runs landing together both passed it and both charged the card (two
    // identical top-ups at once). Now only the run whose conditional update
    // lands may charge; the other finds the slot taken and stops.
    const claimed = await prisma.user.updateMany({
      where: {
        id: userId,
        OR: [
          { autoRechargeLastAt: null },
          { autoRechargeLastAt: { lt: new Date(Date.now() - AUTO_RECHARGE_COOLDOWN_MS) } },
        ],
      },
      data: { autoRechargeLastAt: new Date() },
    });
    if (claimed.count !== 1) return; // another run already owns this charge

    // Try each saved card in priority order. A charge that is accepted but still
    // processing settles async — its real success/failure arrives via webhook,
    // and the payment-failed handler falls back to the next card there. Here we
    // only walk to the next card when the charge is rejected synchronously.
    const { getSavedCards, recordAutoRechargeFailure } = require('../utils/autoRecharge');
    const cards = getSavedCards(user, provider);
    let lastErr = null;
    for (const card of cards) {
      try {
        await performOffSessionCharge(prisma, user, amount, 'auto_recharge', card, {}, deps);
        console.log(`[Auto-Recharge] Charged user ${userId} $${amount} on ${card.slot} card (balance was $${user.vapiCredits.toFixed(2)} < $${threshold})`);
        return; // accepted for processing — stop; webhook decides the rest
      } catch (err) {
        lastErr = err;
        console.error(`[Auto-Recharge] ${card.slot} card rejected for user ${userId}:`, err.response?.data || err.message);
      }
    }
    // Every card was rejected synchronously — record the failure.
    await recordAutoRechargeFailure(prisma, userId, lastErr);
  } catch (err) {
    console.error(`[Auto-Recharge] Failed for user ${userId}:`, err.response?.data || err.message);
    const { recordAutoRechargeFailure } = require('../utils/autoRecharge');
    await recordAutoRechargeFailure(prisma, userId, err);
  }
}

// ── Auto-recharge background scheduler ──
// triggerAutoRecharge runs right after a voice call is billed. That alone misses
// balances that drop via chatbot messages, the monthly infrastructure cost or
// manual adjustments, so this timer also sweeps every account that has
// auto-recharge on, whichever processor (Stripe or AZUL) holds its card. The
// earlier sweep only matched cards of the provider removed in 2026-11 and went
// away with it.
const AUTO_RECHARGE_SCAN_INTERVAL_MS = 2 * 60 * 1000; // every 2 minutes
// After a declined charge the sweep waits this long before trying again. A call
// still retries after the normal cooldown; without this gap the timer alone would
// burn the 3 strikes that switch auto-recharge off in about 15 minutes.
const AUTO_RECHARGE_SWEEP_RETRY_MS = 60 * 60 * 1000;
let autoRechargeScannerInterval = null;

/**
 * Start an auto-recharge for every account that is below its threshold. It only
 * picks candidates: triggerAutoRecharge re-reads the account and applies every
 * guard (card, cooldown, pending charge, daily cap, atomic claim), so a call
 * ending at the same moment cannot charge twice.
 */
async function sweepLowBalances(prisma, deps = {}) {
  const accounts = await prisma.user.findMany({
    where: {
      autoRechargeEnabled: true,
      cycleBillingEnabled: false,
      autoRechargeThreshold: { gt: 0 },
      autoRechargeAmount: { gt: 0 },
    },
    select: { id: true, vapiCredits: true, autoRechargeThreshold: true, autoRechargeLastErrorAt: true },
  });
  const retryBefore = Date.now() - AUTO_RECHARGE_SWEEP_RETRY_MS;
  for (const a of accounts) {
    if (a.vapiCredits >= a.autoRechargeThreshold) continue;
    if (a.autoRechargeLastErrorAt && new Date(a.autoRechargeLastErrorAt).getTime() > retryBefore) continue;
    await triggerAutoRecharge(prisma, a.id, deps);
  }
}

async function processAutoRecharges(prisma, deps = {}) {
  try {
    // AZUL purchases whose result never arrived (lost webhook, or AZUL could not
    // confirm a card charge): ask pagos-azul for the order before anything is
    // released as failed.
    // Least recently checked first, and each check touches the row, so abandoned
    // checkouts can never starve a paid one.
    const DAY_MS = 24 * 3600 * 1000;
    const azulPendientes = await prisma.creditPurchase.findMany({
      where: { status: 'pending', processor: 'azul', createdAt: { lt: new Date(Date.now() - 2 * 60 * 1000) } },
      orderBy: { updatedAt: 'asc' },
      take: 25,
    }).catch(() => []);
    for (const purchase of azulPendientes) {
      await confirmAzulOrder(prisma, purchase)
        .catch((err) => console.error(`[AZUL] reconcile purchase ${purchase.id}: ${err.message}`));
      await prisma.creditPurchase.updateMany({ where: { id: purchase.id, status: 'pending' }, data: { processor: 'azul' } }).catch(() => {});
    }
    // A hosted AZUL checkout link lasts 24 h: after that it was abandoned.
    await prisma.creditPurchase.updateMany({
      where: { status: 'pending', processor: 'azul', kind: 'manual', createdAt: { lt: new Date(Date.now() - DAY_MS - 3600 * 1000) } },
      data: { status: 'failed', errorMessage: 'El pago no se completó en la página de AZUL.' },
    }).catch(() => {});
    // A saved-card charge AZUL still has not answered after a day goes to a person.
    const sinRespuesta = await prisma.creditPurchase.findMany({
      where: { status: 'pending', processor: 'azul', kind: { not: 'manual' }, createdAt: { lt: new Date(Date.now() - DAY_MS) } },
      select: { id: true, userId: true, amount: true },
    }).catch(() => []);
    for (const p of sinRespuesta) {
      console.error(`[AZUL] purchase ${p.id} (user ${p.userId}, $${p.amount}) unresolved after 24 h: check it in AZUL's portal`);
      await prisma.creditPurchase.updateMany({
        where: { id: p.id, status: 'pending' },
        data: { status: 'failed', errorMessage: 'AZUL no confirmó este cobro en 24 h: revísalo en el portal de AZUL antes de volver a cobrar.' },
      }).catch(() => {});
    }

    // Release stale off-session pendings (any kind) — off-session charges settle
    // in seconds, so anything still "pending" after 30 min is a lost webhook.
    // Clears the "cobro en proceso sin confirmar" banner and unblocks future
    // auto charges.
    const staleBefore = new Date(Date.now() - 30 * 60 * 1000);
    await prisma.creditPurchase.updateMany({
      // AZUL purchases are left to the reconciliation above.
      where: { kind: { in: ['auto_recharge', 'manual_card'] }, status: 'pending', processor: null, createdAt: { lt: staleBefore } },
      data: { status: 'failed', errorMessage: 'El proveedor de pago nunca confirmó este cobro (webhook no recibido).' },
    }).catch(() => {});

    // Last, once lost charges are reconciled: a payment just confirmed above has
    // already raised the balance.
    await sweepLowBalances(prisma, deps);
  } catch (err) {
    console.error('[Auto-Recharge] Scanner error:', err.message);
  }
}

function startAutoRechargeScheduler(prisma) {
  if (autoRechargeScannerInterval) return;
  console.log('[Auto-Recharge] Scheduler started (every 2 min)');

  // Accounts on cut billing are funded in days of consumption instead of a
  // fixed threshold; the same timer drives both sweeps.
  const sweep = async () => {
    await processAutoRecharges(prisma);
    await require('../services/cycleBilling').processCycleBilling(prisma);
    // The monthly infrastructure cost rides the same timer: it only charges on
    // its day, and only once, so running the check often costs nothing.
    await require('../services/infraCost').processInfraCosts(prisma).catch((e) =>
      console.error(`[InfraCost] Sweep failed: ${e.message}`));
  };

  sweep();
  autoRechargeScannerInterval = setInterval(sweep, AUTO_RECHARGE_SCAN_INTERVAL_MS);
}

/**
 * Create a setup-mode Stripe checkout so the customer can vault a card without
 * being charged. Returns { provider: 'stripe', checkoutUrl }.
 * POST /api/credits/setup-card
 */
const setupCard = async (req, res) => {
  try {
    const base = await returnBase(req);
    const result = await createCardSetupCheckout(req.prisma, req.user.id, req.body?.slot, {
      successUrl: `${base}/dashboard?setup=success`,
      cancelUrl: `${base}/dashboard?setup=cancelled`,
    });
    res.json(result);
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Error creating setup checkout:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to start card setup' });
  }
};

/**
 * "Agregar tarjeta AZUL con una compra mínima": opens AZUL's payment page for the
 * smallest credit purchase; the amount goes to the balance and, once approved,
 * the card is kept for auto-recharge. Body: { slot?: 'primary' | 'backup' }.
 * POST /api/credits/azul-card
 */
const azulCardPurchase = async (req, res) => {
  try {
    const base = await returnBase(req);
    const result = await createAzulCardPurchase(req.prisma, req.user.id, {
      successUrl: `${base}/dashboard?checkout=success`,
      cancelUrl: `${base}/dashboard?checkout=cancelled`,
      slot: req.body?.slot,
      amount: req.body?.amount,
    });
    logAudit(req.prisma, {
      userId: req.user.id,
      actorId: req.user.id,
      actorType: 'user',
      action: 'credits.azul_card_purchase',
      resourceType: 'credit_purchase',
      resourceId: String(result.purchaseId),
      details: { amount: result.amount, slot: req.body?.slot === 'backup' ? 'backup' : 'primary' },
      req,
    });
    res.json(result);
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Error starting the AZUL card purchase:', error.response?.data || error.message);
    res.status(500).json({ error: 'No se pudo iniciar la compra con AZUL' });
  }
};

/**
 * Remove a saved card. Body/query: { slot: 'primary' | 'backup', provider?: 'stripe' | 'azul' }.
 * `provider` left out = the processor auto-recharge charges.
 * DELETE /api/credits/card
 */
const removeCard = async (req, res) => {
  try {
    const slot = (req.body?.slot || req.query?.slot) === 'backup' ? 'backup' : 'primary';
    const billing = await getEffectiveBilling(req.prisma, req.user.id).catch(() => ({ mode: 'platform' }));
    const current = await req.prisma.user.findUnique({ where: { id: req.user.id } });
    const asked = req.body?.provider || req.query?.provider;
    let provider;
    if (asked) {
      if (asked !== 'stripe' && asked !== 'azul') return res.status(400).json({ error: 'Proveedor no válido.' });
      provider = asked;
    } else {
      provider = chargeProviderFor(current, billing) || 'stripe';
    }
    const data = { [cardColumn(provider, slot)]: null };
    // Without its primary card, a processor can no longer be the chosen one:
    // auto-recharge goes back to the account's main processor.
    if (slot === 'primary' && current?.autoRechargeProvider === provider) data.autoRechargeProvider = null;

    // An AZUL card is retired in pagos-azul too, so it can never be charged again.
    if (provider === 'azul') {
      const tarjetaId = savedCardId(current, 'azul', slot);
      if (tarjetaId) {
        await azulPagos.cliente().retirarTarjeta(tarjetaId)
          .catch((err) => console.error('[Credits] Could not retire AZUL card:', err.message));
      }
    }

    // Detach the card in Stripe too, so removing it here also stops it from living
    // in the partner's Stripe account. Best-effort: if the detach fails we still
    // clear our side rather than leaving a card the customer thinks they removed.
    if (provider === 'stripe') {
      const stripe = await getStripeConfigForUser(req.prisma, req.user.id);
      if (stripe.mode === 'own_stripe' && stripe.isConfigured) {
        const paymentMethodId = slot === 'backup' ? current?.stripePaymentMethodIdBackup : current?.stripePaymentMethodId;
        if (paymentMethodId) {
          const stripeService = require('../services/stripeService');
          await stripeService.detachPaymentMethod(paymentMethodId, stripe.secretKey)
            .catch((err) => console.error('[Credits] Could not detach Stripe card:', err.message));
        }
      }
    }

    await req.prisma.user.update({ where: { id: req.user.id }, data });
    res.json({ success: true, slot, provider });
  } catch (error) {
    console.error('Error removing card:', error.message);
    res.status(500).json({ error: 'Failed to remove card' });
  }
};

/**
 * Get the requester's auto-recharge config and whether a card is on file.
 * GET /api/credits/auto-recharge
 *
 * The top-level card fields (hasCard, card, provider...) describe the processor
 * auto-recharge charges; `cards` holds every processor the account may use, so
 * the panel can offer "add card" for each and let the account choose.
 */
const getAutoRecharge = async (req, res) => {
  try {
    const cfg = await readAutoRechargeConfig(req.prisma, req.user.id);
    if (!cfg) return res.status(404).json({ error: 'User not found' });
    const { billing, chargeProvider: provider } = cfg;
    const current = provider ? cfg.cards[provider] : null;

    // Diagnostics: a pending off-session charge that never settled (webhook lost)
    // would block every future auto-recharge via the pending lock. Surface it, plus
    // the last few attempts, so a stuck/declined state is visible instead of silent.
    const recent = await req.prisma.creditPurchase.findMany({
      where: { userId: req.user.id, kind: { in: ['auto_recharge', 'manual_card'] } },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { amount: true, status: true, kind: true, errorMessage: true, createdAt: true },
    });
    const pending = recent.find(p => p.status === 'pending') || null;
    const pendingAgeMin = pending ? Math.round((Date.now() - new Date(pending.createdAt).getTime()) / 60000) : null;

    res.json({
      enabled: cfg.enabled,
      threshold: cfg.threshold,
      amount: cfg.amount,
      // The card auto-recharge charges. Stripe and AZUL accounts can have one;
      // manual ones have none.
      hasCard: !!current?.hasCard,
      hasBackupCard: !!current?.hasBackupCard,
      card: current?.card || null,
      backupCard: current?.backupCard || null,
      provider,
      // The account's own choice (null = its main processor) and what it may choose from.
      autoRechargeProvider: cfg.provider,
      allowedProviders: cfg.allowedProviders,
      cards: cfg.cards,
      // How a purchase can be paid; more than one when the partner's Stripe and
      // AZUL are both accepted.
      paymentOptions: cfg.allowedProviders,
      // Stripe saves a card without a charge; AZUL only through a purchase,
      // which can be the minimum one (azulCardPurchase).
      cardSetupSupported: cfg.allowedProviders.includes('stripe'),
      azulCardPurchase: cfg.allowedProviders.includes('azul') ? { amount: CREDITS_MIN_AMOUNT } : null,
      // Surface the last decline so the customer knows why the card failed
      // instead of auto-recharge going quiet after 3 silent failures.
      lastError: cfg.lastError,
      lastErrorAt: cfg.lastErrorAt,
      failCount: cfg.failCount,
      maxFails: cfg.maxFails,
      disabledByFailures: cfg.disabledByFailures,
      pending: pending ? { amount: pending.amount, ageMinutes: pendingAgeMin } : null,
      recentAttempts: recent.map(p => ({ amount: p.amount, status: p.status, kind: p.kind, error: p.errorMessage || null, at: p.createdAt })),
      // Off Stripe (platform or manual), the account can't self-purchase —
      // whoever manages it loads credit by hand.
      billingMode: billing.mode,
      selfServiceDisabled: !isSelfServiceMode(billing.mode),
      // Why buying or recharging by hand is paused right now (auto-recharge due
      // or a top-up still settling), or null. The panel disables those buttons.
      manualTopUpBlocked: await manualTopUpBlocker(req.prisma, req.user.id).catch(() => null),
      min: CREDITS_MIN_AMOUNT,
      max: CREDITS_MAX_AMOUNT,
    });
  } catch (error) {
    console.error('Error getting auto-recharge config:', error.message);
    res.status(500).json({ error: 'Failed to load auto-recharge settings' });
  }
};

/**
 * Update the requester's own auto-recharge config (self-service).
 * PUT /api/credits/auto-recharge
 * Body: { enabled: boolean, threshold?: number, amount?: number, provider?: 'stripe' | 'azul' | null }
 * Validated by services/autoRechargeConfig.js, the same rules as the ERP API.
 */
const updateAutoRecharge = async (req, res) => {
  try {
    const body = {};
    for (const k of ['enabled', 'threshold', 'amount', 'provider']) {
      if (req.body && Object.prototype.hasOwnProperty.call(req.body, k)) body[k] = req.body[k];
    }
    if (body.enabled !== undefined) body.enabled = !!body.enabled;
    const { changes } = await saveAutoRechargeConfig(req.prisma, req.user.id, body);
    logAudit(req.prisma, {
      userId: req.user.id,
      actorId: req.user.id,
      actorType: 'user',
      action: 'credits.auto_recharge_update',
      resourceType: 'user',
      resourceId: String(req.user.id),
      details: changes,
      req,
    });
    res.json({ success: true });
  } catch (error) {
    if (error instanceof AutoRechargeConfigError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Error updating auto-recharge config:', error.message);
    res.status(500).json({ error: 'Failed to save auto-recharge settings' });
  }
};

/**
 * One-click manual recharge using the saved card (off-session).
 * POST /api/credits/recharge-now
 * Body: { amount: number, provider?: 'stripe' | 'azul' }
 * `provider` left out = the processor auto-recharge charges.
 */
const rechargeNow = async (req, res) => {
  try {
    // Not while the automation is about to charge (or is charging) this card.
    const blocked = await manualTopUpBlocker(req.prisma, req.user.id);
    if (blocked) return res.status(409).json({ error: blocked });

    // Stripe and AZUL accounts pay by card; manual ones are topped up by hand.
    const billing = await getEffectiveBilling(req.prisma, req.user.id).catch(() => ({ mode: 'platform' }));
    const user = await req.prisma.user.findUnique({ where: { id: req.user.id } });
    const allowed = paymentOptionsFor(billing);
    if (allowed.length === 0) {
      return res.status(403).json({ error: MANUAL_BILLING_MSG });
    }
    let provider = chargeProviderFor(user, billing);
    if (req.body?.provider !== undefined && req.body?.provider !== null && req.body?.provider !== '') {
      if (!allowed.includes(req.body.provider)) {
        return res.status(400).json({ error: 'Esa forma de pago no está disponible para esta cuenta.' });
      }
      provider = req.body.provider;
    }
    if (provider === 'stripe' && !(await getStripeConfigForUser(req.prisma, req.user.id)).isConfigured) {
      return res.status(400).json({ error: 'Payment processing is not configured' });
    }
    const amount = Math.round(parseFloat(req.body?.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount < CREDITS_MIN_AMOUNT || amount > CREDITS_MAX_AMOUNT) {
      return res.status(400).json({ error: `Amount must be between $${CREDITS_MIN_AMOUNT} and $${CREDITS_MAX_AMOUNT}.` });
    }

    if (!savedCardId(user, provider)) {
      return res.status(400).json({ error: 'No saved payment method. Add a card first.' });
    }

    const result = await performOffSessionCharge(req.prisma, user, amount, 'manual_card', null, { provider });
    // Stripe settles on the spot, so the credits are normally already in; a
    // charge still processing is settled by the webhook a moment later.
    const settled = result?.status === 'succeeded';

    // The card paid the taxed total while the balance got `amount`. Reported
    // after the charge and never allowed to fail it: the money has already
    // moved by this point.
    const charge = await resolveCharge(req.prisma, req.user.id, amount).catch(() => null);
    const breakdown = breakdownOf(charge, amount);

    res.json({
      success: true,
      // What was CHARGED. Identical to `amount` for an untaxed account, which
      // is every account that is not under a tax-collecting partner.
      amount: breakdown.total,
      breakdown,
      settled,
      // Spanish for the taxed case - the only partner that collects one bills
      // in Spanish, and the figures need naming. The untaxed wording is left
      // exactly as it was.
      message: breakdown.taxAmount > 0
        ? (settled
          ? `Pago aprobado por ${describeCharge(breakdown)}. Tus créditos ya están acreditados.`
          : `Pago en proceso por ${describeCharge(breakdown)}. Los créditos aparecerán en unos momentos.`)
        : (settled
          ? 'Payment approved. Your credits have been added.'
          : 'Payment processing. Credits will appear shortly.'),
    });
  } catch (error) {
    console.error('Error in manual recharge:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to charge saved card' });
  }
};

module.exports = {
  getQuote,
  getCredits,
  updateCredits,
  getCardStatus,
  chargeCardForUser,
  listCredits,
  purchaseCredits,
  setupCard,
  azulCardPurchase,
  getAutoRecharge,
  updateAutoRecharge,
  rechargeNow,
  removeCard,
  getBalanceExternal,
  getUsageByAgentExternal,
  getCallsExternal,
  getMessagesExternal,
  triggerAutoRecharge,
  performOffSessionCharge,
  chargeNextCard,
  startAutoRechargeScheduler,
  processAutoRecharges,
};
