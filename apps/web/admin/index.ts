/**
 * The one entry the admin panel (`apps/admin`, RELAY step 94) has into the backend: the package's
 * `./admin` export, the only apps/web path the `app-admin` boundary element may import
 * (eslint.config.js, proven by test/lint-boundaries.test.ts). It stays outside `src/`, so no
 * public route imports it. 94a1 opens it with the CLI's database work; each later part adds what
 * it ports.
 */
export * from './licence-admin';
