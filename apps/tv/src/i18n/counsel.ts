/**
 * The words that wait for Omar's lawyer (RELAY step 96y: UX S5, S6 and T5; Lablo-docs/omar-checklist.md
 * §3), in all four languages. `pnpm release:check` and `pnpm build:tv --release` refuse while one is
 * listed (tools/build/src/catalog-gate.ts reads this file as text), so a draft can't ship. Counsel's
 * approved text goes into the catalogs, and its key leaves this list.
 *
 * Read by the release check and the tests only: no file of the TV build imports it.
 */
export const COUNSEL_PENDING: readonly string[] = [
  'onboarding.consentTitle',
  'onboarding.consentTrial',
  'onboarding.consentBackup',
  'onboarding.consentId',
  'onboarding.notNowNoTrial',
  'onboarding.telemetryNote',
  'licence.noTrial',
  'licence.allow',
  'licence.allowTitle',
  'licence.allowBody',
  'licence.allowId',
  'lock.noTrial',
  'lock.noTrialChange',
];
