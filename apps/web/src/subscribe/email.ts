/**
 * What an email address is, in the browser and on the server alike (RELAY step 83c1; moved here
 * from `server/subscribe.ts` in step 87b2, so the buy page checks an address before ordering
 * exactly as the order's route will). No server import: the pages' bundles take it.
 */

/** The longest address (RFC 5321's path limit, less the angle brackets). */
export const EMAIL_MAX = 254;

/** A local part of 1-64 characters with no space, quote, bracket, `@`, `\`, `,`, `;` or `:`, then a domain of letter-digit labels with at least one dot. */
const EMAIL = /^[^\s@<>()[\]\\",;:]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/**
 * An address as the table keeps it: trimmed and lower-cased, one `@`, a dot in the domain, no
 * space, control character, quote, bracket or other character a mail header could trip on. Null
 * when it isn't one.
 */
export function normalEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (email.length > EMAIL_MAX) return null;
  // A control character (`\s` holds only the spacing ones): by code, as lint refuses them in a pattern.
  for (let i = 0; i < email.length; i++) {
    const code = email.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return EMAIL.test(email) ? email : null;
}
