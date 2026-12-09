/**
 * correo-servicio (Adminnebo/correo-servicio, https://correo.neboaiconsulting.com):
 * Nebo's own mail service. Each of its clients connects one mailbox once
 * (Gmail or Outlook) and then sends through it with a key - this platform is
 * the client "nebo", whose mailbox is admin@neboaiconsulting.com.
 *
 * When CORREO_URL and CORREO_CLAVE are set, invoice emails leave through it
 * (services/invoiceEmail.js) instead of a Google account connected inside this
 * platform: nothing to connect here, no Google app of our own, and the mailbox
 * is changed in correo-servicio, not in this code.
 *
 *   GET  /v1/conexion  -> { conectado, proveedor, email, desde }
 *   POST /v1/enviar    { para, cc, asunto, html, nombreRemitente, adjuntos:[{nombre, base64, tipo}] }
 *                      -> { ok, id, de, proveedor } | { error, status, message }
 */

const TIMEOUT_MS = 60_000;
const CONNECTION_TTL_MS = 60_000;

const baseUrl = () => String(process.env.CORREO_URL || '').trim().replace(/\/+$/, '');
const apiKey = () => String(process.env.CORREO_CLAVE || '').trim();

/** True when invoice emails go through correo-servicio. */
function configured() {
  return !!(baseUrl() && apiKey());
}

let cached = null; // { at, value }

/**
 * The mailbox connected for this platform: { connected, email, provider },
 * or null when the service could not be asked. Cached a minute so the panel's
 * settings screen does not hit it on every open.
 */
async function connection({ fetchImpl = fetch, fresh = false } = {}) {
  if (!configured()) return null;
  if (!fresh && cached && Date.now() - cached.at < CONNECTION_TTL_MS) return cached.value;
  try {
    const r = await fetchImpl(`${baseUrl()}/v1/conexion`, {
      headers: { 'x-api-key': apiKey() },
      signal: AbortSignal.timeout(10_000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
    const value = { connected: !!j.conectado, email: j.conectado ? (j.email || null) : null, provider: j.proveedor || null };
    cached = { at: Date.now(), value };
    return value;
  } catch (error) {
    console.warn('[CorreoServicio] Could not read the connection:', error.message);
    return null;
  }
}

/**
 * Sends one email. Never throws: { sent: true, senderEmail, id } or
 * { sent: false, code: 'no-sender' | 'failed', reason }.
 */
async function send({ to, cc = [], subject, html, senderName = '', attachments = [] }, { fetchImpl = fetch } = {}) {
  if (!configured()) return { sent: false, code: 'failed', reason: 'correo-servicio is not configured' };
  try {
    const r = await fetchImpl(`${baseUrl()}/v1/enviar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey() },
      body: JSON.stringify({
        para: to,
        ...(cc.length ? { cc: cc.join(', ') } : {}),
        asunto: subject,
        html,
        ...(senderName ? { nombreRemitente: String(senderName).replace(/["\r\n]/g, '').slice(0, 100) } : {}),
        adjuntos: attachments.map((a) => ({
          nombre: a.filename,
          tipo: a.contentType,
          base64: Buffer.from(a.content).toString('base64'),
        })),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) {
      // 409 = no mailbox connected (or access lost): the same "no sender" the
      // panel explains, not a generic failure.
      cached = null;
      return { sent: false, code: r.status === 409 ? 'no-sender' : 'failed', reason: j.message || `correo-servicio answered HTTP ${r.status}` };
    }
    return { sent: true, senderEmail: j.de || null, id: j.id || null };
  } catch (error) {
    return { sent: false, code: 'failed', reason: `correo-servicio: ${error.message}` };
  }
}

function _resetCache() { cached = null; }

module.exports = { configured, connection, send, _resetCache };
