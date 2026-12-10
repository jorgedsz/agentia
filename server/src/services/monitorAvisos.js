// Priority notices to Nebo's monitor (Monitor EC2, monitor.neboaiconsulting.com).
//
// The monitor takes tickets on its webhook (POST /hooks/tickets, key in
// x-api-key). An urgent ticket becomes a critical alert there: a sticky
// notification on the desktop and a push to the phones. So this is for events
// someone has to act on, not logs.
// Configured with MONITOR_TICKETS_URL (the full webhook URL) and
// MONITOR_TICKETS_CLAVE; without them every call is a no-op. Never throws: a
// monitor that is down must not break the flow that detected the problem.

const TIMEOUT_MS = 8000;

function configured() {
  return Boolean(process.env.MONITOR_TICKETS_URL && process.env.MONITOR_TICKETS_CLAVE);
}

/**
 * Open a ticket in the monitor. `priority` is urgent | high | medium | low.
 * The webhook does not deduplicate: callers send each event once.
 * Returns { sent: true, id } or { sent: false, reason }.
 */
async function sendTicket({ title, description, priority = 'high', category = 'Sword', email }, { fetchImpl = fetch } = {}) {
  if (!configured()) return { sent: false, reason: 'not-configured' };
  try {
    const res = await fetchImpl(process.env.MONITOR_TICKETS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.MONITOR_TICKETS_CLAVE },
      body: JSON.stringify({ title, description, priority, category, app: 'Sword', reportedBy: 'Sword', email }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error(`[monitorAvisos] ticket "${title}" rejected: HTTP ${res.status}`);
      return { sent: false, reason: `HTTP ${res.status}` };
    }
    const data = await res.json().catch(() => ({}));
    return { sent: true, id: data.id ?? null };
  } catch (err) {
    console.error(`[monitorAvisos] ticket "${title}" not delivered: ${err.message}`);
    return { sent: false, reason: err.message };
  }
}

const panelUrl = () => (process.env.APP_URL || 'https://panel.neboaiconsulting.com').replace(/\/+$/, '');

/**
 * Automatic charges for a client were declined several times in a row: the
 * client will run out of credits and their agents stop. Urgent.
 * `switchedOff` says whether this failure also turned auto-recharge off.
 */
function autoRechargeFailing({ user, fails, reason, switchedOff = false }, opts) {
  const who = user.companyName || user.name || user.email || `cuenta ${user.id}`;
  const lines = [
    `Cliente: ${who}${user.email && user.email !== who ? ` (${user.email})` : ''}`,
    `Motivo del banco: ${reason || 'sin detalle'}`,
    `Intentos fallidos seguidos: ${fails}`,
  ];
  if (typeof user.vapiCredits === 'number') lines.push(`Saldo actual: ${user.vapiCredits.toFixed(2)}`);
  lines.push(`Panel: ${panelUrl()}`);
  lines.push(switchedOff
    ? 'La auto-recarga se apagó sola. El cliente debe cambiar la tarjeta y volver a activarla.'
    : 'El cliente debe cambiar la tarjeta; sin eso los cobros automáticos siguen fallando.');
  return sendTicket({
    title: switchedOff
      ? `Auto-recarga desactivada: ${who}, tarjeta rechazada`
      : `Cobro automático rechazado ${fails} veces: ${who}`,
    description: lines.join('\n'),
    priority: 'urgent',
    category: 'Sword · Pagos',
    email: user.email || undefined,
  }, opts);
}

module.exports = { configured, sendTicket, autoRechargeFailing };
