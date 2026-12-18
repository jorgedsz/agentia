// An account's auto-recharge settings, read and changed in one place for every
// surface that shows them: the credits panel (the account itself) and the ERP
// API (server to server). Both must validate the same way, so neither one can
// switch on a recharge the other would refuse.
//
// Auto-recharge charges ONE processor's saved cards (primary, then backup). The
// account picks which one (`autoRechargeProvider`) among the processors it may pay
// with (paymentOptionsFor) that hold a saved card; null keeps the account's main
// processor (cardProviderFor), which is how every account behaved before the choice.

const { getEffectiveBilling, paymentOptionsFor, chargeProviderFor } = require('../utils/billingMode');
const { savedCardId } = require('../utils/savedCard');
const { AUTO_RECHARGE_MAX_FAILS } = require('../utils/autoRecharge');
const { CREDITS_MIN_AMOUNT, CREDITS_MAX_AMOUNT } = require('./creditCheckout');
const azulPagos = require('./azulPagos');

const PROVIDERS = ['stripe', 'azul'];

/** A 400-style refusal whose message is safe to show as is. */
class AutoRechargeConfigError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/**
 * The settings and the saved cards of every processor the account may use.
 * `cards[provider]` = { hasCard, hasBackupCard, card, backupCard }, where card is
 * cardOnFile's { brand, last4, expMonth, expYear } or null. Never a card token.
 */
async function readAutoRechargeConfig(prisma, userId, { azul = azulPagos.cliente(), cardsOnFile } = {}) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return null;
  const billing = await getEffectiveBilling(prisma, userId).catch(() => ({ mode: 'platform' }));
  const allowedProviders = paymentOptionsFor(billing, azul);
  const chargeProvider = chargeProviderFor(user, billing, azul);
  const lookup = cardsOnFile || require('./cardOnFile').cardsOnFile;

  const cards = {};
  for (const provider of allowedProviders) {
    const { card, backupCard } = await lookup(prisma, user, { mode: billing.mode, provider });
    cards[provider] = {
      hasCard: !!savedCardId(user, provider),
      hasBackupCard: !!savedCardId(user, provider, 'backup'),
      card: card || null,
      backupCard: backupCard || null,
    };
  }

  const failCount = user.autoRechargeFailCount || 0;
  return {
    user,
    billing,
    enabled: !!user.autoRechargeEnabled,
    threshold: user.autoRechargeThreshold ?? null,
    amount: user.autoRechargeAmount ?? null,
    // What the account chose (null = its main processor) and what will really be charged.
    provider: user.autoRechargeProvider || null,
    chargeProvider,
    allowedProviders,
    cards,
    balance: Math.round((user.vapiCredits || 0) * 100) / 100,
    lastError: user.autoRechargeLastError || null,
    lastErrorAt: user.autoRechargeLastErrorAt || null,
    failCount,
    maxFails: AUTO_RECHARGE_MAX_FAILS,
    disabledByFailures: failCount >= AUTO_RECHARGE_MAX_FAILS && !user.autoRechargeEnabled,
    cycleBillingEnabled: !!user.cycleBillingEnabled,
    min: CREDITS_MIN_AMOUNT,
    max: CREDITS_MAX_AMOUNT,
  };
}

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isBlank = (v) => v === undefined || v === null || v === '';

/**
 * Change the settings. `body` may carry any of { enabled, threshold, amount,
 * provider }; a field left out keeps its value. Rules:
 * - provider: 'stripe' | 'azul' | null. Only a processor the account may pay
 *   with AND that holds a saved card. null goes back to the main processor.
 * - enabled: true needs a saved card on the processor that will be charged, a
 *   threshold of 0 or more, and an amount within [min, max]. Switching it on
 *   clears the consecutive-failure count, as it always did.
 * - threshold / amount sent while disabling are stored only when given.
 * Throws AutoRechargeConfigError on anything invalid; nothing is written then.
 * Returns { changes } with the columns written.
 */
async function saveAutoRechargeConfig(prisma, userId, body, { azul = azulPagos.cliente() } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AutoRechargeConfigError('Cuerpo no válido.');
  }
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AutoRechargeConfigError('Cuenta no encontrada.', 404);
  const billing = await getEffectiveBilling(prisma, userId).catch(() => ({ mode: 'platform' }));
  const allowed = paymentOptionsFor(billing, azul);

  const data = {};

  if (has(body, 'provider')) {
    const p = body.provider;
    if (isBlank(p)) {
      data.autoRechargeProvider = null;
    } else if (typeof p !== 'string' || !PROVIDERS.includes(p) || !allowed.includes(p)) {
      throw new AutoRechargeConfigError('Ese proveedor de pago no está disponible para esta cuenta.');
    } else if (!savedCardId(user, p)) {
      throw new AutoRechargeConfigError(p === 'azul'
        ? 'No hay una tarjeta AZUL guardada. Agrégala con una compra con AZUL antes de elegirla.'
        : 'No hay una tarjeta de Stripe guardada. Agrégala antes de elegirla.');
    } else {
      data.autoRechargeProvider = p;
    }
  }

  if (has(body, 'enabled') && typeof body.enabled !== 'boolean') {
    throw new AutoRechargeConfigError('enabled debe ser true o false.');
  }
  const enabling = body.enabled === true;
  const enabled = has(body, 'enabled') ? body.enabled : !!user.autoRechargeEnabled;

  const parseThreshold = (v) => {
    const t = typeof v === 'number' ? v : parseFloat(v);
    if (!Number.isFinite(t) || t < 0) throw new AutoRechargeConfigError('El umbral debe ser 0 o mayor.');
    return t;
  };
  const parseAmount = (v) => {
    const a = Math.round((typeof v === 'number' ? v : parseFloat(v)) * 100) / 100;
    if (!Number.isFinite(a) || a < CREDITS_MIN_AMOUNT || a > CREDITS_MAX_AMOUNT) {
      throw new AutoRechargeConfigError(`El monto de recarga debe estar entre $${CREDITS_MIN_AMOUNT} y $${CREDITS_MAX_AMOUNT}.`);
    }
    return a;
  };

  if (enabled) {
    // The processor that would be charged once this is saved.
    const next = { ...user, ...data };
    const provider = chargeProviderFor(next, billing, azul);
    if (!provider || !savedCardId(next, provider)) {
      throw new AutoRechargeConfigError('Agrega una tarjeta antes de activar la auto-recarga.');
    }
    data.autoRechargeThreshold = parseThreshold(isBlank(body.threshold) ? user.autoRechargeThreshold : body.threshold);
    data.autoRechargeAmount = parseAmount(isBlank(body.amount) ? user.autoRechargeAmount : body.amount);
    data.autoRechargeEnabled = true;
    if (enabling) data.autoRechargeFailCount = 0; // re-enabling clears prior failures
  } else {
    data.autoRechargeEnabled = false;
    if (!isBlank(body.threshold)) data.autoRechargeThreshold = parseThreshold(body.threshold);
    if (!isBlank(body.amount)) data.autoRechargeAmount = parseAmount(body.amount);
  }

  await prisma.user.update({ where: { id: userId }, data });
  return { changes: data };
}

module.exports = {
  PROVIDERS,
  AutoRechargeConfigError,
  readAutoRechargeConfig,
  saveAutoRechargeConfig,
};
