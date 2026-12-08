// Sending mail through a connected Google account.
//
// The platform has no mail server of its own. Accounts already connect Google
// for Calendar, Sheets and Docs (CalendarIntegration, provider "google"), and
// that connection now also asks for gmail.send — permission to send as that
// account, and nothing else: it cannot read the mailbox.
//
// Mail for a client goes out from the partner that bills them when that partner
// has connected Google, so the client sees their provider as the sender rather
// than the platform.

const { getAccessToken } = require('./googleWorkspaceService');
const { getAncestorPartners } = require('../utils/billingMode');

const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const GMAIL_UPLOAD_URL = 'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media';

/** A connected Google account for this user, or null. */
async function connectionFor(prisma, userId) {
  return prisma.calendarIntegration.findFirst({
    where: { userId, provider: 'google', isConnected: true, accessToken: { not: null } },
    orderBy: { updatedAt: 'desc' },
  });
}

/**
 * Who sends mail on behalf of this account: the nearest partner above it with
 * Google connected, else the platform OWNER, else nobody.
 * Returns { integration, senderEmail } or null.
 */
async function resolveSender(prisma, user) {
  const candidates = [];
  const ancestors = await getAncestorPartners(prisma, user).catch(() => []);
  candidates.push(...ancestors.map((a) => a.id));

  const owner = await prisma.user.findFirst({ where: { role: 'OWNER' }, select: { id: true } });
  if (owner) candidates.push(owner.id);

  for (const id of candidates) {
    const integration = await connectionFor(prisma, id);
    if (integration) {
      return { integration, senderEmail: integration.externalAccountId || integration.accountLabel || null };
    }
  }
  return null;
}

const addressOf = (integration) => integration.externalAccountId || integration.accountLabel || null;

/**
 * One account's own Google connection as a sender, or null.
 *
 * With `wanted`, only the connection for THAT address (an account may have
 * several Google accounts connected): null when it is not among them, rather
 * than quietly sending from a different mailbox than the one asked for.
 */
async function senderOf(prisma, userId, wanted = null) {
  if (wanted) {
    const target = String(wanted).trim().toLowerCase();
    const all = await prisma.calendarIntegration.findMany({
      where: { userId, provider: 'google', isConnected: true, accessToken: { not: null } },
      orderBy: { updatedAt: 'desc' },
    });
    const integration = all.find((i) => String(addressOf(i) || '').toLowerCase() === target);
    return integration ? { integration, senderEmail: addressOf(integration) } : null;
  }
  const integration = await connectionFor(prisma, userId);
  if (!integration) return null;
  return { integration, senderEmail: addressOf(integration) };
}

/** Every Google address connected on one account, newest first. */
async function connectedAddresses(prisma, userId) {
  const all = await prisma.calendarIntegration.findMany({
    where: { userId, provider: 'google', isConnected: true, accessToken: { not: null } },
    orderBy: { updatedAt: 'desc' },
    select: { externalAccountId: true, accountLabel: true },
  });
  return [...new Set(all.map(addressOf).filter(Boolean))];
}

// Anything beyond ASCII in a header (an accent in a company name) has to be
// encoded or Gmail mangles it.
const encodeHeader = (text) => `=?UTF-8?B?${Buffer.from(String(text), 'utf8').toString('base64')}?=`;

// Base64 bodies are wrapped at 76 characters, as MIME requires; a PDF on one
// unbroken line is a message some mail servers refuse.
const wrap76 = (b64) => b64.replace(/.{1,76}/g, (line) => `${line}\r\n`).trimEnd();

/**
 * The whole RFC 2822 message, as a string. Plain HTML when there is nothing to
 * attach - exactly the message this always sent - and multipart/mixed when
 * there is: the HTML first, then each attachment.
 *
 * `cc` is a list of addresses (or one string); empty means no Cc header at all.
 * Each attachment is { filename, contentType, content: Buffer }.
 */
function buildMime({ to, cc, from, subject, html, replyTo, attachments = [] }) {
  const ccList = (Array.isArray(cc) ? cc : [cc]).map((a) => String(a || '').trim()).filter(Boolean);
  const headers = [
    `To: ${to}`,
    ccList.length ? `Cc: ${ccList.join(', ')}` : null,
    from ? `From: ${from}` : null,
    replyTo ? `Reply-To: ${replyTo}` : null,
    `Subject: ${encodeHeader(subject)}`,
    'MIME-Version: 1.0',
  ].filter(Boolean);

  const htmlBody = wrap76(Buffer.from(html, 'utf8').toString('base64'));

  if (!attachments.length) {
    headers.push('Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64');
    return `${headers.join('\r\n')}\r\n\r\n${htmlBody}`;
  }

  const boundary = `----=_nebo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
  headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
  const parts = [
    [
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      htmlBody,
    ].join('\r\n'),
    ...attachments.map((a) => {
      const name = String(a.filename || 'adjunto');
      return [
        `--${boundary}`,
        `Content-Type: ${a.contentType || 'application/octet-stream'}; name="${encodeHeader(name)}"`,
        `Content-Disposition: attachment; filename="${encodeHeader(name)}"`,
        'Content-Transfer-Encoding: base64',
        '',
        wrap76(Buffer.from(a.content).toString('base64')),
      ].join('\r\n');
    }),
  ];
  return `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}\r\n--${boundary}--\r\n`;
}

// Gmail takes the whole message base64url encoded in a JSON body - fine for a
// plain email. One with an attachment goes to the media-upload endpoint
// instead, as the raw message: that one takes up to 35 MB where the JSON body
// has a much lower ceiling, and a PDF with a logo is already ~1 MB.
function encodeMessage(fields) {
  return Buffer.from(buildMime(fields), 'utf8').toString('base64url');
}

/**
 * Send one email on behalf of `forUserId`'s provider. Returns
 * { sent, senderEmail } or { sent: false, reason } — never throws, since no
 * email must ever break a payment that already went through.
 */
async function sendEmail(prisma, forUser, { to, cc, subject, html, replyTo, attachments = [], senderUserId = null, senderEmail = null }) {
  try {
    if (!to) return { sent: false, reason: 'no recipient' };

    // `senderUserId` pins the sender to ONE account's Google connection, with
    // no walk up the chain and no fall back to the OWNER: an invoice must leave
    // from the mailbox of the company that issued it, and a fiscal document
    // quietly sent from somebody else's personal address is worse than one
    // that was not sent (the caller then says so).
    // `senderEmail` narrows it further to one of that account's connected
    // addresses - the one the issuer typed.
    const sender = senderUserId
      ? await senderOf(prisma, senderUserId, senderEmail)
      : await resolveSender(prisma, forUser);
    if (!sender) {
      return {
        sent: false,
        reason: senderUserId
          ? (senderEmail
            ? `${senderEmail} is not a Google account connected on the issuing account (no Google account connected to send from)`
            : 'the issuing account has no Google account connected to send from')
          : 'no Google account connected to send from',
      };
    }

    const token = await getAccessToken(prisma, sender.integration);
    const fields = {
      to,
      cc,
      from: sender.senderEmail || undefined,
      subject,
      html,
      replyTo: replyTo || sender.senderEmail || undefined,
      attachments,
    };

    const response = attachments.length
      ? await fetch(GMAIL_UPLOAD_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'message/rfc822' },
        body: buildMime(fields),
      })
      : await fetch(GMAIL_SEND_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw: encodeMessage(fields) }),
      });

    if (!response.ok) {
      const detail = await response.text();
      console.error('[Gmail] Send failed:', response.status, detail.slice(0, 400));
      // The most common cause by far: the account connected Google before
      // gmail.send was requested, so the token simply lacks the permission.
      const reason = response.status === 403
        ? 'the connected Google account has not granted permission to send mail — reconnect it'
        : `Gmail rejected the message (${response.status})`;
      return { sent: false, reason };
    }

    return { sent: true, senderEmail: sender.senderEmail };
  } catch (error) {
    console.error('[Gmail] Send error:', error.message);
    return { sent: false, reason: error.message };
  }
}

module.exports = { sendEmail, resolveSender, senderOf, connectedAddresses, buildMime };
