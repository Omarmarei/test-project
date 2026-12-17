/**
 * The versions of what a TV agrees to, and where one more question is asked. main.js carries this
 * file (is there anything to ask at this start?), so it holds no words and imports nothing: the
 * words are ./legal-en.ts's and ./legal-key-en.ts's, and the other languages'.
 *
 * How to change the terms or the privacy policy: docs/runbooks/licence.md, "When the terms change".
 */

/**
 * The last change of the terms that needs a new "I agree" (ISO date). `LEGAL_UPDATED`
 * (./legal-common.ts) is the day of any change, a corrected word included.
 */
export const TERMS_VERSION = '2026-12-16';

/** The last change of the privacy policy that a TV shows before it goes on (ISO date). It asks for no yes. */
export const POLICY_VERSION = '2026-12-16';

/** The question about data kept abroad (ISO date), where it is asked (`ABROAD_COUNTRIES`). */
export const ABROAD_VERSION = '2026-12-16';

/**
 * Every version that was published and that a TV says yes to, today's last: the server keeps a yes
 * to one of these and leaves out any other. A new version is added; an old one is never taken out.
 */
export const AGREEMENT_VERSIONS: Readonly<Record<'terms' | 'abroad', readonly string[]>> = {
  terms: ['2026-12-16'],
  abroad: ['2026-12-16'],
};

/** Where a TV asks, before it sends anything of its own, whether its data may be kept in another country: ISO 3166-1 alpha-2. */
export const ABROAD_COUNTRIES: readonly string[] = ['EG', 'OM'];

/** The days from a "no" to changed terms on a TV without a licence until it has to agree to go on. */
export const TERMS_NOTICE_DAYS = 30;
