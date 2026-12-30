// In-memory prisma for the auto-recharge tests: accounts, credit purchases and
// the audit log, with just enough of `where` to answer what the code asks.
//
// Accounts: 14 = a WHITELABEL billing through its own Stripe that accepts AZUL
// (like LM Consulting), 19 = its client with a Stripe card, 6 = a platform
// client, 1 = the OWNER. 15/21 = a Stripe partner that does NOT accept AZUL and
// its client.

function cuentas(extra = {}) {
  const base = {
    1: { id: 1, role: 'OWNER', email: 'owner@nebo.do', name: 'Owner', agencyId: null, whitelabelId: null, billingMode: 'platform' },
    14: { id: 14, role: 'WHITELABEL', email: 'lm@lm.do', name: 'LM', companyName: 'LM Consulting', agencyId: null, whitelabelId: null, billingMode: 'own_stripe', acceptsAzul: true, stripeSecretKey: null },
    15: { id: 15, role: 'WHITELABEL', email: 'x@x.do', name: 'X', agencyId: null, whitelabelId: null, billingMode: 'own_stripe', acceptsAzul: false, stripeSecretKey: null },
    19: {
      id: 19, role: 'CLIENT', email: 'c19@jh.do', name: 'Cliente 19', companyName: 'JH', agencyId: 14, whitelabelId: null,
      billingMode: 'platform', vapiCredits: 2, stripePaymentMethodId: 'pm_19', stripePaymentMethodIdBackup: null,
      azulTarjetaId: null, azulTarjetaIdBackup: null, autoRechargeProvider: null, autoRechargeEnabled: false,
      autoRechargeThreshold: null, autoRechargeAmount: null, autoRechargeFailCount: 0, paymentToken: null,
    },
    21: {
      id: 21, role: 'CLIENT', email: 'c21@x.do', name: 'Cliente 21', agencyId: 15, whitelabelId: null, billingMode: 'platform',
      vapiCredits: 2, stripePaymentMethodId: 'pm_21', azulTarjetaId: 'tj_21', autoRechargeProvider: null, autoRechargeFailCount: 0,
    },
    6: {
      id: 6, role: 'CLIENT', email: 'd@rpm.do', name: 'RPM', agencyId: null, whitelabelId: null, billingMode: 'platform',
      vapiCredits: 2, azulTarjetaId: 'tj_6', azulTarjetaIdBackup: null, autoRechargeProvider: null, autoRechargeFailCount: 0,
      paymentToken: 'tok6',
    },
  };
  for (const [id, row] of Object.entries(extra)) base[id] = { ...(base[id] || {}), ...row };
  return base;
}

function coincide(row, where = {}) {
  for (const [k, v] of Object.entries(where)) {
    if (k === 'OR') { if (!v.some((w) => coincide(row, w))) return false; continue; }
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('lt' in v && !(row[k] != null && row[k] < v.lt)) return false;
      if ('gte' in v && !(row[k] != null && row[k] >= v.gte)) return false;
      if ('in' in v && !v.in.includes(row[k])) return false;
      if ('gt' in v && !(row[k] > v.gt)) return false;
      if ('not' in v && row[k] === v.not) return false;
      continue;
    }
    if ((row[k] ?? null) !== v) return false;
  }
  return true;
}

function prismaFake(users = cuentas()) {
  const compras = [];
  const auditorias = [];
  const prisma = {
    users,
    compras,
    auditorias,
    user: {
      findUnique: async ({ where }) => (users[where.id] ? { ...users[where.id] } : null),
      findFirst: async ({ where }) => Object.values(users).find((u) => coincide(u, where)) || null,
      findMany: async ({ where, take = 1000, skip = 0 }) => Object.values(users).filter((u) => coincide(u, where)).slice(skip, skip + take),
      count: async ({ where }) => Object.values(users).filter((u) => coincide(u, where)).length,
      update: async ({ where, data }) => Object.assign(users[where.id], data),
      updateMany: async ({ where, data }) => {
        const rows = Object.values(users).filter((u) => coincide(u, where));
        rows.forEach((u) => Object.assign(u, data));
        return { count: rows.length };
      },
    },
    creditPurchase: {
      create: async ({ data }) => { const r = { id: compras.length + 1, createdAt: new Date(), ...data }; compras.push(r); return r; },
      update: async ({ where, data }) => Object.assign(compras.find((c) => c.id === where.id), data),
      updateMany: async ({ where, data }) => {
        const rows = compras.filter((c) => coincide(c, where));
        rows.forEach((c) => Object.assign(c, data));
        return { count: rows.length };
      },
      findUnique: async ({ where }) => compras.find((c) => c.id === where.id) || null,
      findFirst: async ({ where }) => compras.find((c) => coincide(c, where)) || null,
      findMany: async () => [],
      count: async () => 0,
    },
    billingProfile: { findFirst: async () => null },
    auditLog: { create: async ({ data }) => { auditorias.push(data); return data; } },
  };
  return prisma;
}

/** A pagos-azul client double. `cobrar(args)` answers each card charge. */
function azulFake({ cobrar = () => ({ id: 'o1', estado: 'aprobada' }), urlPago = 'https://pagos.azul/ir/o1' } = {}) {
  const azul = {
    habilitado: true,
    cobros: [],
    ordenes: [],
    retiradas: [],
    cobrarTarjeta: async (a) => { azul.cobros.push(a); return cobrar(a); },
    crearOrden: async (a) => { azul.ordenes.push(a); return { id: `ord${azul.ordenes.length}`, urlPago }; },
    obtenerTarjeta: async () => ({ marca: 'VISA', mascara: '****0026', vence: '202812', activa: true }),
    retirarTarjeta: async (id) => { azul.retiradas.push(id); return {}; },
  };
  return azul;
}

module.exports = { cuentas, prismaFake, azulFake, coincide };
