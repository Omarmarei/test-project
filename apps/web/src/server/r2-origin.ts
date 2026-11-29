/**
 * R2's S3 origin from a Cloudflare account ID (RELAY steps 65a and 65b): services.ts builds the
 * blob store's endpoint from it, and next.config.ts puts it in the phone page's `connect-src` at
 * build time (the page PUTs the encrypted file straight to a presigned R2 URL). One check for both,
 * so the policy and the store can't disagree about the host. Import-free, for the config's sake.
 */

/** A Cloudflare account ID: 32 lower-case hex characters. */
export const R2_ACCOUNT_ID = /^[0-9a-f]{32}$/;

/** `https://<id>.r2.cloudflarestorage.com`; the error names the variable, never its value. */
export function r2Origin(accountId: string): string {
  if (!R2_ACCOUNT_ID.test(accountId)) throw new Error('R2_ACCOUNT_ID is not a Cloudflare account ID (32 hex characters)');
  return `https://${accountId}.r2.cloudflarestorage.com`;
}
