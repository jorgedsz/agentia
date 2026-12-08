// Checking email addresses typed into the panel.
//
// A deliberately plain check: one @, something on both sides, a dot in the
// domain, no spaces or separators. Enough to refuse a typo before it reaches a
// mail header, without pretending to validate deliverability.

const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

const isEmail = (s) => EMAIL_RE.test(String(s || '').trim());

/** "a@x.com, b@y.com" (or ; or new lines) into a clean list. Invalid entries are dropped. */
function parseEmailList(raw) {
  return String(raw || '')
    .split(/[,;\n]/)
    .map((a) => a.trim())
    .filter(isEmail);
}

module.exports = { isEmail, parseEmailList };
