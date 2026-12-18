/**
 * The one entry the admin panel (`apps/admin`, RELAY step 94) has into the backend: the package's
 * `./admin` export, the only apps/web path the `app-admin` boundary element may import
 * (eslint.config.js, proven by test/lint-boundaries.test.ts). It stays outside `src/`, so no
 * public route imports it. 94a1 opens it with the CLI's database work; each later part adds what
 * it ports.
 */
export * from './licence-admin';
// The find and support desk (step 94b1): the main database as `lablo_admin`, the search and the pages' reads.
export type { MainDb } from './main-db';
export { createMainDb, mainDb } from './main-db';
export * from './desk';
// The desk's reissue and code mail (step 94b3): the site's own functions and mail setup.
export * from './code-mail';
// Erase a household, forget an email, and what is held about one (step 94b4).
export * from './compliance';
// Block a TV and freeze a household (step 94c3b).
export * from './blocking';
// Licences moved to another household: a lost TV, or a code others know.
export * from './moving';
// The abuse watch's flags (step 94c5).
export * from './watch';
// Voucher batches: made, listed, counted and closed (step 94d2).
export * from './batches';
// The price book's list and writes, and the floors (step 94e2).
export * from './prices';
// The home's facts: the daily job's last run, the countdown, today and yesterday, the red list (step 94f3).
export * from './home';
// Sales and trials, and the licences with every TV's state by the licence check's rules (step 94f4).
export * from './sales';
export * from './licences';
// The app health page, the retention proof and the VAT export (RELAY step 94f5).
export * from './app-health';
export * from './retention';
export * from './vat';
// The control room (step 94g): the live config as the panel reads it, and the upload's check (94g1).
export * from './control';
// The release tracker's adoption and crash rate per version (step 94h2).
export * from './releases';
// The settings page's facts: the site's env names the daily job noted, and the price book's charge (step 94h5a).
export * from './settings';
// The admin seal's public keys (step 94d1): the panel checks its `ADMIN_SEAL_KEYS` against them.
export type { AdminSealConfig, AdminSealKey } from '../src/server/admin-seal';
export { adminSealConfig, adminSealConfigFrom, adminSealKeyFor, sealsAsProduction } from '../src/server/admin-seal';
// The panel's alerts (step 94a3): the site's ntfy push, so the panel makes no request of its own.
export type { AlertPush } from '../src/server/ntfy-alert';
export { alertFrom } from '../src/server/ntfy-alert';
// The sale and refund pushes' words, and the desk's refund push (step 94f6a).
export type { PaymentEvent } from '../src/server/payment-alerts';
export { eventText } from '../src/server/payment-alerts';
export * from './refund-events';
