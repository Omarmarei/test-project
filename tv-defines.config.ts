/**
 * The TV app's build-time constants (RELAY step 30b2): the one place both the Vite dev loop
 * (apps/tv/vite.config.ts) and the TV build (tools/build/src/bundle.ts) take them from, declared
 * for the app in apps/tv/src/env.d.ts.
 *
 * - `__API_BASE__`: the backend's origin the config client asks (`GET <base>/v1/config`).
 *   A TV build asks `PRODUCTION_API_BASE`, `https://lablo.net` since step 34; the desktop dev app
 *   `http://127.0.0.1:3100` (the local `pnpm web:dev` / `next start`). Before step 34 a TV build
 *   asked 127.0.0.1, the TV itself, so the fetch failed and the defaults stayed in force.
 * - `__APP_VERSION__`: `apps/tv/package.json`'s version (the policy's `minVersion`).
 * - `__APP_ID__` (step 32b, `appIdFor`): the app's id on its platform, from its manifest; part of
 *   the backup's scrypt salt (architecture.md §3.3 B), so it can't change once a TV has a backup.
 * - `__CONFIG_KEYS__`: the Ed25519 public keys whose signatures the build trusts, from
 *   `config/keys.json`. A TV build (`package`) takes the production keys, or the dev key while
 *   there are none, never both: a build with production keys never trusts the dev key, whose seed
 *   is public. The desktop dev app (`dev`) trusts the production keys and the dev key, so it can
 *   run a config signed by either.
 * - `__PAYMENTWALL_KEY__` (step 75a2): Paymentwall's public project key, LG's store. A TV build takes
 *   `PAYMENTWALL_PROJECT_KEY` (none until step 34: no store on the LG, the Buy screen says so and
 *   takes vouchers); the desktop dev app a made-up key for `?store=paymentwall`, whose e2e serve a
 *   fake SDK. A public key: Paymentwall's secret key stays on the server.
 * - `__SAMSUNG_CHECKOUT__` (step 76a2): a Tizen build that sells through Samsung Checkout, the Partner
 *   build. `SAMSUNG_CHECKOUT` stays `false` until Samsung's Q1 answer (Lablo-docs/store/payments-questions.md):
 *   on, licence.js makes the Samsung store and the build's config.xml declares the `billing` and
 *   `sso.partner` privileges (tools/build's `fillCheckout`); off, neither. The desktop's is `false`:
 *   it takes Samsung's store with `?store=samsung` (step 76a3's fake `webapis`).
 * - `__RELAY_BASE__` (step 77c2a): the relay's origin (apps/relay, ADR-017) the phone remote opens its
 *   rooms on (`POST <base>/v1/rooms`, then a WebSocket). A TV build takes `PRODUCTION_RELAY_BASE`,
 *   `https://relay.lablo.net` since step 34 (Omar's Cloudflare account); the desktop dev app
 *   `http://127.0.0.1:8790` (`pnpm relay:dev`).
 * - `__NEVER_ONLINE_LOCK__` (step 78x2, decision 11): a TV that has never had a verified config
 *   counts 42 days from its first start, then locks (`unchecked`). On only in a TV build with a
 *   production API (`PRODUCTION_API_BASE`), so in every TV build since step 34: a test TV that
 *   never reaches lablo.net counts too. Before step 34 a TV build asked 127.0.0.1, which never
 *   answers on a TV, so every test TV would have counted and locked. Off in the desktop dev app
 *   and the e2e tests (no config server unless a test starts one), which take `?never-online=1`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The backend in development (apps/web on port 3100). */
export const DEV_API_BASE = 'http://127.0.0.1:3100';
/**
 * The production API's origin (step 34, decision 17: lablo.net on Vercel). At most 51 characters:
 * the buy QR's link is the base + 162 of its 213 bytes (leg 415).
 */
export const PRODUCTION_API_BASE: string | null = 'https://lablo.net';
/** Paymentwall's public project key for the LG's store (step 75a2): none until step 34. */
export const PAYMENTWALL_PROJECT_KEY: string | null = null;
/** A made-up project key for the desktop's `?store=paymentwall` (e2e serve a fake SDK that takes any key). */
export const DEV_PAYMENTWALL_KEY = 'lablo_dev_paymentwall_key';
/** The Tizen Partner build, selling through Samsung Checkout (step 76a2): off until Samsung's Q1 answer. */
export const SAMSUNG_CHECKOUT = false;
/** The relay in development (`pnpm relay:dev`, apps/relay on port 8790; step 77c2a). */
export const DEV_RELAY_BASE = 'http://127.0.0.1:8790';
/** The relay's production origin (step 34: Omar's Cloudflare account, `relay.lablo.net`, and `wrangler deploy`). */
export const PRODUCTION_RELAY_BASE: string | null = 'https://relay.lablo.net';

/** Production's domain: `PRODUCTION_API_BASE`, `PRODUCTION_RELAY_BASE` and the admin desk are on it. */
export const PRODUCTION_DOMAIN = 'lablo.net';

/**
 * Keeps a test browser off production (RELAY step 95h). A TV build asks `PRODUCTION_API_BASE` when
 * a test gives it no `?api=`, and since step 94c each licence check there writes a production
 * `Trial` and `TvCountry` row: one CI run made 36 (leg 512). So every Playwright project
 * (playwright*.config.ts, and each spec that sets launch options of its own) and the old-engine
 * harness start Chromium with this switch: `lablo.net` and every name under it resolve to nothing,
 * and each request there fails with `net::ERR_NAME_NOT_RESOLVED` before it leaves the machine.
 * It is Chromium's own resolver, so pages, workers and WebSockets alike, on Chromium 68 too.
 * Checked by test/no-production.test.ts and e2e/no-production.spec.ts.
 */
export const NO_PRODUCTION_FLAGS: readonly string[] = [`--host-resolver-rules=MAP ${PRODUCTION_DOMAIN} ~NOTFOUND, MAP *.${PRODUCTION_DOMAIN} ~NOTFOUND`];

/** `package`: a TV build (tools/build); `dev`: the desktop dev app (`pnpm dev`, the e2e tests). */
export type TvBuildKind = 'package' | 'dev';

export interface TvDefines {
  readonly apiBase: string;
  readonly version: string;
  readonly configKeys: readonly string[];
  /** `null`: the LG has no store. */
  readonly paymentwallKey: string | null;
  /** A Tizen build sells through Samsung Checkout (the Partner build). */
  readonly samsungCheckout: boolean;
  /** The relay's origin (step 77c2a), without a trailing slash. */
  readonly relayBase: string;
  /** A TV that never had a verified config counts its own trial, then locks (step 78x2). */
  readonly neverOnlineLock: boolean;
}

/** The never-online count is on in a TV build that has a production API to reach (step 78x2). */
export function neverOnlineLockFor(kind: TvBuildKind, productionApiBase: string | null): boolean {
  return kind === 'package' && productionApiBase !== null;
}

/** A 32-byte Ed25519 public key in unpadded base64url (its last character holds 2 unused bits). */
const PUBLIC_KEY = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

/** `config/keys.json`'s keys, checked (tools/sign-config checks the file in full). */
export function readConfigKeys(text: string): { production: string[]; dev: string } {
  const raw = JSON.parse(text) as { production?: unknown; dev?: unknown };
  const { production, dev } = raw;
  if (!Array.isArray(production) || !production.every((key) => typeof key === 'string' && PUBLIC_KEY.test(key))) {
    throw new Error('config/keys.json: production must be a list of 32-byte base64url keys');
  }
  if (typeof dev !== 'string' || !PUBLIC_KEY.test(dev)) throw new Error('config/keys.json: dev must be a 32-byte base64url key');
  if (production.includes(dev)) throw new Error('config/keys.json: the dev key is listed as a production key');
  return { production: production as string[], dev };
}

/** The keys a build of `kind` trusts. */
export function trustedConfigKeys(kind: TvBuildKind, keys: { production: readonly string[]; dev: string }): string[] {
  if (kind === 'dev') return [...keys.production, keys.dev];
  return keys.production.length > 0 ? [...keys.production] : [keys.dev];
}

/** The constants of a build of `kind`, read from the repo at `root`. */
export function tvDefines(kind: TvBuildKind, root: string = import.meta.dirname): TvDefines {
  const keys = readConfigKeys(readFileSync(join(root, 'config/keys.json'), 'utf8'));
  const { version } = JSON.parse(readFileSync(join(root, 'apps/tv/package.json'), 'utf8')) as { version: string };
  return {
    apiBase: kind === 'package' && PRODUCTION_API_BASE !== null ? PRODUCTION_API_BASE : DEV_API_BASE,
    version,
    configKeys: trustedConfigKeys(kind, keys),
    paymentwallKey: kind === 'package' ? PAYMENTWALL_PROJECT_KEY : DEV_PAYMENTWALL_KEY,
    samsungCheckout: kind === 'package' && SAMSUNG_CHECKOUT,
    relayBase: kind === 'package' && PRODUCTION_RELAY_BASE !== null ? PRODUCTION_RELAY_BASE : DEV_RELAY_BASE,
    neverOnlineLock: neverOnlineLockFor(kind, PRODUCTION_API_BASE),
  };
}

/** A build's platform: `browser` is the desktop dev app. */
export type TvPlatformName = 'tizen' | 'webos' | 'android' | 'browser';

/**
 * The app's id as its platform knows it: Tizen `config.xml`'s `<tizen:application id>`
 * (`LabloIPTV1.Lablo`), webOS `appinfo.json`'s `id` (`com.lablo.iptv`), Android's `applicationId` in
 * the shell's `app/build.gradle.kts` (`net.lablo.player`, RELAY step 101a: the store id, never the
 * debug build's `.dev`); the desktop dev app takes webOS's. The backup's salt takes it with the
 * platform (step 32b).
 */
export function appIdFor(platform: TvPlatformName, root: string = import.meta.dirname): string {
  if (platform === 'tizen') {
    const id = /<tizen:application\s+id="([^"]+)"/.exec(readFileSync(join(root, 'platforms/tizen/config.xml'), 'utf8'))?.[1];
    if (id === undefined) throw new Error('platforms/tizen/config.xml: <tizen:application id="…"> is missing');
    return id;
  }
  if (platform === 'android') {
    const id = /^\s*applicationId\s*=\s*"([^"]+)"/m.exec(readFileSync(join(root, 'platforms/android/app/build.gradle.kts'), 'utf8'))?.[1];
    if (id === undefined) throw new Error('platforms/android/app/build.gradle.kts: applicationId = "…" is missing');
    return id;
  }
  const { id } = JSON.parse(readFileSync(join(root, 'platforms/webos/appinfo.json'), 'utf8')) as { id?: unknown };
  if (typeof id !== 'string' || id === '') throw new Error('platforms/webos/appinfo.json: "id" is missing');
  return id;
}

/** The Android shell's native network route (ADR-020 decision 3; `MainActivity.netRoute`), with its address parameter. */
export const ANDROID_NET_ROUTE = 'https://appassets.androidplatform.net/net/?u=';

/**
 * `__NET_ROUTE__` (RELAY step 101d, `@lablo/core`'s `providerUrl`): where a provider's addresses go
 * in this platform's build. Android's page can't load a provider itself (an https page, CORS), so
 * its build sends every provider address through the shell's route; the TVs' `file://` pages and
 * the desktop load them directly (`''`). A build define, not the adapter's, because the data
 * workers, which make most of these requests, can't reach the adapter.
 */
export function netRouteFor(platform: TvPlatformName): string {
  return platform === 'android' ? ANDROID_NET_ROUTE : '';
}

/** The constants as `define` / replace values (JSON literals). */
export function defineValues(defines: TvDefines): Record<string, string> {
  return {
    __API_BASE__: JSON.stringify(defines.apiBase),
    __APP_VERSION__: JSON.stringify(defines.version),
    __CONFIG_KEYS__: JSON.stringify(defines.configKeys),
    __PAYMENTWALL_KEY__: JSON.stringify(defines.paymentwallKey),
    __SAMSUNG_CHECKOUT__: JSON.stringify(defines.samsungCheckout),
    __RELAY_BASE__: JSON.stringify(defines.relayBase),
    __NEVER_ONLINE_LOCK__: JSON.stringify(defines.neverOnlineLock),
  };
}
