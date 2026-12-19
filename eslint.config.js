// @ts-check
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import boundaries from 'eslint-plugin-boundaries';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const ROOT = import.meta.dirname;

/**
 * Architectural elements. One element per workspace package or app.
 * The import rules below implement the "Package boundaries" table in CLAUDE.md.
 * Deliberate change from docs/architecture.md section 1.1: `player` may NOT import
 * `platform-api` (it would create a cycle); `platform-api` imports `player` types
 * instead. See docs/adr/ADR-008-player-platform-api-direction.md.
 */
const PACKAGES = [
  'core',
  'protocol',
  'crypto',
  'data',
  'player',
  'ui',
  'platform-api',
  'platform-tizen',
  'platform-webos',
  'platform-android',
  'platform-browser',
];
const PLATFORM_ADAPTERS = ['platform-tizen', 'platform-webos', 'platform-android', 'platform-browser'];

const ELEMENTS = [
  ...PACKAGES.map((name) => ({ type: name, pattern: `packages/${name}`, mode: /** @type {const} */ ('folder') })),
  { type: 'app-tv', pattern: 'apps/tv', mode: /** @type {const} */ ('folder') },
  { type: 'app-web', pattern: 'apps/web', mode: /** @type {const} */ ('folder') },
  { type: 'app-admin', pattern: 'apps/admin', mode: /** @type {const} */ ('folder') },
  { type: 'app-relay', pattern: 'apps/relay', mode: /** @type {const} */ ('folder') },
  { type: 'app-mock-provider', pattern: 'apps/mock-provider', mode: /** @type {const} */ ('folder') },
  { type: 'tools', pattern: 'tools/*', mode: /** @type {const} */ ('folder') },
];

const ELEMENT_RULES = [
  // core, protocol, crypto: nothing internal (no rule = default disallow).
  { from: ['data'], allow: ['core', 'protocol', 'crypto'] },
  { from: ['player'], allow: ['core'] },
  { from: ['platform-api'], allow: ['core'] },
  { from: ['platform-api'], allow: ['player'], importKind: 'type' },
  { from: ['ui'], allow: ['core', 'player', 'data', 'platform-api'] },
  { from: PLATFORM_ADAPTERS, allow: ['platform-api', 'player', 'core'] },
  { from: ['app-tv'], allow: PACKAGES },
  { from: ['app-web'], allow: ['protocol', 'crypto'] },
  // The admin panel (RELAY step 94a1): the backend's licence logic through its one entry,
  // `@lablo/web/admin` (the entry-point rule below), and nothing else internal.
  { from: ['app-admin'], allow: ['protocol', 'crypto', 'app-web'] },
  // The relay (ADR-017, RELAY step 77a), like the backend.
  { from: ['app-relay'], allow: ['protocol', 'crypto'] },
  { from: ['tools'], allow: ['core', 'protocol', 'crypto'] },
];

/**
 * Globals that a file may not touch, directly or as a property of `window`, `self` or `globalThis`.
 * Each group brings its own message. One call holds every group a file needs: a later config
 * block's `no-restricted-globals` replaces an earlier one's list.
 * @param {{ names: string[], message: string }[]} groups
 * @returns {import('eslint').Linter.RulesRecord}
 */
const restrictGlobalGroups = (groups) => ({
  'no-restricted-globals': [
    /** @type {const} */ ('error'),
    ...groups.flatMap(({ names, message }) => names.map((name) => ({ name, message }))),
  ],
  'no-restricted-properties': [
    /** @type {const} */ ('error'),
    ...groups.flatMap(({ names, message }) =>
      ['window', 'self', 'globalThis'].flatMap((object) => names.map((property) => ({ object, property, message }))),
    ),
  ],
});
const PLATFORM_MESSAGE = 'Platform globals are only allowed in their platform adapter package (platform-tizen / platform-webos / platform-android).';
/**
 * Platform globals may only be touched inside their own adapter package.
 * @param {string[]} names
 */
const restrictGlobals = (names) => restrictGlobalGroups([{ names, message: PLATFORM_MESSAGE }]);
const TIZEN_GLOBALS = ['tizen', 'webapis'];
const WEBOS_GLOBALS = ['webOS', 'PalmSystem', 'PalmServiceBridge'];
/** The Android shell's bridge (ADR-020, decision 4; RELAY step 101c). */
const ANDROID_GLOBALS = ['LabloShell'];
const PLATFORM_GLOBALS = [...TIZEN_GLOBALS, ...WEBOS_GLOBALS, ...ANDROID_GLOBALS];

/**
 * No outbound network from the backend (RELAY step 29a; PLAN.md "Backend", ADR-005): our servers
 * never fetch a user-supplied URL and never relay, proxy or transcode streams. `apps/web` talks
 * only to its own database (through Prisma), the R2 and Upstash adapters to their own origins
 * (FETCH_ALLOWED_RULES, step 65a), the purchase to Samsung Checkout's DPI hosts (step 71c1), and
 * the mail to Resend (step 88a).
 * Proven by test/lint-web-outbound.test.ts.
 */
const OUTBOUND_MESSAGE =
  'apps/web makes no outbound requests (ADR-005: our servers never fetch a user-supplied URL or relay a stream). See the "no outbound network" block in eslint.config.js.';
const OUTBOUND_GLOBALS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'];
// `module` too: its createRequire would load any of the others past the import rules.
const OUTBOUND_BUILTINS = ['http', 'https', 'http2', 'net', 'tls', 'dgram', 'dns', 'child_process', 'module'];
const OUTBOUND_LIBRARIES = [
  'undici',
  'node-fetch',
  'cross-fetch',
  'isomorphic-fetch',
  'axios',
  'got',
  'ky',
  'superagent',
  'request',
  'needle',
  'phin',
  'ws',
  // Mail providers' clients (step 88a): resend-sender.ts calls Resend with fetch, in the lint's sight.
  'resend',
];
/** A module name or any path inside it (`axios/lib/adapters/http`), builtins with or without `node:`. */
const OUTBOUND_MODULE = `^((node:)?(${OUTBOUND_BUILTINS.join('|')})|${OUTBOUND_LIBRARIES.join('|')})(/.*)?$`;
/**
 * @param {string} app the app's folder, for the require() message
 * @param {string} message why the app makes no outbound requests
 * @returns {import('eslint').Linter.RulesRecord}
 */
const noOutboundRules = (app, message) => ({
  ...restrictGlobalGroups([
    { names: PLATFORM_GLOBALS, message: PLATFORM_MESSAGE },
    { names: OUTBOUND_GLOBALS, message },
    // ESM only: CommonJS's `require` (or `module.require`) could load any module past the import rules.
    { names: ['require', 'module'], message: `No require() in ${app}: use import. ${message}` },
  ]),
  // Static imports and `export … from`.
  'no-restricted-imports': ['error', { patterns: [{ regex: OUTBOUND_MODULE, message }] }],
  'no-restricted-syntax': [
    'error',
    // `import('node:https')`; esquery takes the slash inside the pattern escaped.
    { selector: `ImportExpression[source.value=/${OUTBOUND_MODULE.replace('/', '\\u002F')}/]`, message },
  ],
});
const NO_OUTBOUND_RULES = noOutboundRules('apps/web', OUTBOUND_MESSAGE);

/**
 * The relay (ADR-017, RELAY step 77a) makes no request at all: it forwards sealed frames between
 * its own rooms' sockets (a `WebSocketPair`, never a `WebSocket` it opens). And it logs nothing,
 * so no room id, seat key, address or frame can reach a log: `no-console`. Proven by
 * test/lint-relay.test.ts.
 */
const RELAY_OUTBOUND_MESSAGE =
  'apps/relay makes no outbound requests (ADR-017): it only forwards sealed frames between the sockets of its rooms. See the relay block in eslint.config.js.';
/** @type {import('eslint').Linter.RulesRecord} */
const RELAY_RULES = {
  ...noOutboundRules('apps/relay', RELAY_OUTBOUND_MESSAGE),
  'no-console': 'error',
};

/**
 * The admin panel (RELAY step 94a1, decision 21) makes one outbound request of its own: the
 * Cloudflare Access team's public keys (`apps/admin/src/server/access-keys.ts`, its origin pinned
 * to `https://<team>.cloudflareaccess.com`). Its mail and alerts go through apps/web's own
 * allowed files, reached by the `@lablo/web/admin` entry. Proven by test/lint-admin-outbound.test.ts.
 */
const ADMIN_OUTBOUND_MESSAGE =
  "apps/admin makes no outbound requests except Cloudflare Access's keys (decision 21; ADR-005). See the admin block in eslint.config.js.";
const ADMIN_NO_OUTBOUND_RULES = noOutboundRules('apps/admin', ADMIN_OUTBOUND_MESSAGE);
const ADMIN_FETCH_ALLOWED_RULES = {
  ...restrictGlobalGroups([
    { names: PLATFORM_GLOBALS, message: PLATFORM_MESSAGE },
    { names: OUTBOUND_GLOBALS.filter((name) => name !== 'fetch'), message: ADMIN_OUTBOUND_MESSAGE },
    { names: ['require', 'module'], message: `No require() in apps/admin: use import. ${ADMIN_OUTBOUND_MESSAGE}` },
  ]),
};

/**
 * What `createApp` (apps/tv/src/create-app.tsx, RELAY steps 102a and 102b) takes from its options
 * and so never imports: the TV's views (live, alerts, gate, setup's pairing page), the build's
 * platform and the TV layout's preview box. The touch app (step 103) gives its own. Proven by
 * test/lint-create-app.test.ts.
 */
const CREATE_APP_MESSAGE = "createApp draws with what its entry gives (views, platform, shape; RELAY step 102a): take it from createApp's options, as main.tsx gives the TV's.";
const CREATE_APP_GIVEN = [
  { name: './live/LiveApp', allowTypeImports: true, message: CREATE_APP_MESSAGE },
  { name: './platform', allowTypeImports: true, message: CREATE_APP_MESSAGE },
  { name: './live/live-state', importNames: ['previewBox'], message: CREATE_APP_MESSAGE },
  { name: './alerts/AlertApp', allowTypeImports: true, message: CREATE_APP_MESSAGE },
  { name: './gate/GateApp', allowTypeImports: true, message: CREATE_APP_MESSAGE },
  { name: './pairing/PairPage', allowTypeImports: true, message: CREATE_APP_MESSAGE },
];

/**
 * No `import()` in createApp or the lazy files' hosts (RELAY step 102b): the lazy files with the
 * TV's screens are loaded by the entry's `views.files` (main.tsx), so a touch app's bundle carries
 * none of them. prayer-file.ts keeps its own: prayer.js holds the prayer clock and countdowns, which
 * both apps use. Proven by test/lint-create-app.test.ts.
 */
const CREATE_APP_FILES_MESSAGE =
  "A lazy file with screens is loaded by the entry (createApp's views.files, RELAY step 102b): add its loader to AppFiles and give the TV's import() in main.tsx.";

/**
 * The files that may call `fetch`, and nothing else the block refuses. This replaces only the
 * block's two globals rules (a later config block replaces the rules it names, and keeps the
 * others): the import and `import()` rules still apply there, and so do the other globals (no
 * XMLHttpRequest, WebSocket, EventSource or require).
 *
 * - **The phone page's requests** (RELAY step 31b): `apps/web/src/phone/api.ts` runs in the
 *   phone's browser and calls its own origin's `/v1/pair/` routes, and PUTs the encrypted M3U file
 *   to the presigned URL they give (step 31d1: a `/dev/blob/` path on the same origin in
 *   development, R2's in production; `presignedUrlSchema` checked first). The page's content
 *   security policy (`connect-src`) keeps the browser on those origins.
 * - **The production services' adapters** (step 65a): `apps/web/src/server/r2-blob-store.ts` and
 *   `upstash-rate-limiter.ts`, each at the one origin its env names. A lint can't read a host
 *   built from env, so the hosts are pinned where they are built: services.ts takes only R2's
 *   `<account>.r2.cloudflarestorage.com` and an https origin on upstash.io, and service-request.ts
 *   checks each request's origin before `fetch`.
 * - **Samsung Checkout's DPI client** (step 71c1, ADR-016 §G): `apps/web/src/server/stores/samsung-dpi.ts`,
 *   at Samsung's two hosts only (`checkoutapi` and `sbox-checkoutapi.samsungcheckout.com`), held as
 *   constants in that file and chosen by `SAMSUNG_DPI_ZONE`; service-request.ts checks the origin.
 * - **The mail provider** (step 88a, decision 17): `apps/web/src/server/resend-sender.ts`, at
 *   Resend's `api.resend.com` only, a constant in that file; service-request.ts checks the origin.
 * - **The mail warning's push** (step 88b): `apps/web/src/server/ntfy-alert.ts`, at `ntfy.sh` only,
 *   a constant in that file (the topic URL from env must be on it); service-request.ts checks the origin.
 * - **The helper page's requests to the relay** (step 79c1, ADR-017 "The family helper"):
 *   `apps/web/src/remote/relay-http.ts` runs in the phone's browser and opens a room and knocks on
 *   a TV's door at the build's relay origin only (checked before `fetch`, with only a door's and a
 *   room's 16 bytes in a path); `/h`'s `connect-src` keeps the browser on it.
 * @type {import('eslint').Linter.RulesRecord}
 */
const FETCH_ALLOWED_RULES = {
  ...restrictGlobalGroups([
    { names: PLATFORM_GLOBALS, message: PLATFORM_MESSAGE },
    { names: OUTBOUND_GLOBALS.filter((name) => name !== 'fetch'), message: OUTBOUND_MESSAGE },
    { names: ['require', 'module'], message: `No require() in apps/web: use import. ${OUTBOUND_MESSAGE}` },
  ]),
};

/**
 * The one file that may open a `WebSocket` (RELAY step 77d2, ADR-017): `apps/web/src/remote/socket.ts`,
 * the remote page's socket in the phone's browser, to the relay's origin the build names (the
 * page's `connect-src` holds the browser to it: `relayCsp` in next.config.ts). Like
 * FETCH_ALLOWED_RULES, it replaces only the block's two globals rules: fetch, XMLHttpRequest,
 * EventSource, require and the imports stay refused there.
 * @type {import('eslint').Linter.RulesRecord}
 */
const WEBSOCKET_ALLOWED_RULES = {
  ...restrictGlobalGroups([
    { names: PLATFORM_GLOBALS, message: PLATFORM_MESSAGE },
    { names: OUTBOUND_GLOBALS.filter((name) => name !== 'WebSocket'), message: OUTBOUND_MESSAGE },
    { names: ['require', 'module'], message: `No require() in apps/web: use import. ${OUTBOUND_MESSAGE}` },
  ]),
};

/**
 * Props whose strings people read: the components' text props (packages/ui/src/components)
 * and the HTML attributes a screen reader or a tooltip shows.
 */
const TEXT_PROPS = new Set([
  'label',
  'title',
  'subtitle',
  'message',
  'placeholder',
  'nextLabel',
  'alt',
  'aria-label',
  'aria-description',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
]);
const LETTER = /\p{L}/u;

/**
 * `lablo/no-hard-coded-text` (RELAY step 12b, ADR-011): every string of ours comes from the
 * catalogs in apps/tv/src/i18n through `t()`. It reports JSX text with letters, and string or
 * template literals with letters in a text prop or a child expression, including both sides of
 * `?:`, `&&`/`||` and `+`. A call's arguments are never text (`t('action.play')` is a key).
 * Exempt: an element with `translate="no"`/`translate={false}` and everything inside it (the
 * provider's names and our technical marks), and an element with a bare `data` prop (`<Badge
 * label="HD" data />`) and its children.
 * @type {import('eslint').Rule.RuleModule}
 */
const noHardCodedText = {
  meta: {
    type: 'problem',
    docs: { description: 'UI text comes from the i18n catalogs, never from string literals in JSX.' },
    messages: {
      text: 'Hard-coded UI text "{{text}}": add it to apps/tv/src/i18n (en.ts and ar.ts) and use t(). The provider\'s text and technical marks go under translate={false} or a `data` prop.',
    },
    schema: [],
  },
  create(context) {
    /** @param {any} attribute */
    const exempting = (attribute) => {
      if (attribute.type !== 'JSXAttribute' || attribute.name.type !== 'JSXIdentifier') return false;
      const value = attribute.value;
      const literal = value?.type === 'JSXExpressionContainer' ? value.expression : value;
      if (attribute.name.name === 'data') return value === null || (literal?.type === 'Literal' && literal.value === true);
      if (attribute.name.name === 'translate') return literal?.type === 'Literal' && (literal.value === 'no' || literal.value === false);
      return false;
    };
    /** @param {any} node */
    const exempt = (node) => {
      for (let n = node; n; n = n.parent) {
        if (n.type === 'JSXElement' && n.openingElement.attributes.some(exempting)) return true;
      }
      return false;
    };
    /** @param {any} node @param {string} text */
    const report = (node, text) => {
      if (LETTER.test(text) && !exempt(node)) {
        const short = text.trim().replace(/\s+/g, ' ');
        context.report({ node, messageId: 'text', data: { text: short.length > 40 ? `${short.slice(0, 40)}…` : short } });
      }
    };
    /** The strings an expression can show: literals, through `?:`, `&&`, `||`, `??` and `+`. @param {any} node */
    const check = (node) => {
      if (node === null || node === undefined) return;
      if (node.type === 'Literal' && typeof node.value === 'string') report(node, node.value);
      else if (node.type === 'TemplateLiteral') {
        report(node, node.quasis.map((/** @type {any} */ q) => q.value.cooked ?? q.value.raw).join(' '));
        node.expressions.forEach(check);
      } else if (node.type === 'ConditionalExpression') {
        check(node.consequent);
        check(node.alternate);
      } else if (node.type === 'LogicalExpression' || (node.type === 'BinaryExpression' && node.operator === '+')) {
        check(node.left);
        check(node.right);
      } else if (node.type === 'TSAsExpression' || node.type === 'TSNonNullExpression') check(node.expression);
    };
    return {
      /** @param {any} node */
      JSXText(node) {
        report(node, node.value);
      },
      /** @param {any} node */
      JSXAttribute(node) {
        if (node.name.type !== 'JSXIdentifier' || !TEXT_PROPS.has(node.name.name) || node.value === null) return;
        check(node.value.type === 'JSXExpressionContainer' ? node.value.expression : node.value);
      },
      /** A child `{'text'}` or `{ok ? 'Yes' : 'No'}`. @param {any} node */
      JSXExpressionContainer(node) {
        if (node.parent?.type === 'JSXElement' || node.parent?.type === 'JSXFragment') check(node.expression);
      },
    };
  },
};

export default defineConfig(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'build/**',
      '**/out/**',
      '**/coverage/**',
      '**/artifacts/**',
      // Generated media and fixtures (MPEG-TS segments end in .ts too).
      '.cache/**',
      // The backend's generated files: Next's build output and types, the Prisma client.
      'apps/web/.next/**',
      'apps/web/next-env.d.ts',
      'apps/web/src/generated/**',
      // The admin panel's, likewise (step 94a).
      'apps/admin/.next/**',
      'apps/admin/next-env.d.ts',
      'apps/admin/src/generated/**',
      // wrangler dev's bundles and local state (apps/relay).
      '**/.wrangler/**',
      // Gradle's output and caches in the Android shell (step 100c): copies of the sources, never edited.
      'platforms/android/**/build/**',
      'platforms/android/.gradle/**',
      'platforms/android/.kotlin/**',
      // A built web bundle copied into the shell before a build (gitignored, like dist/).
      'platforms/android/app/src/main/assets/web/**',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
    },
  },
  {
    // Node-side files: root configs, tests, e2e, tools, mock provider, app build configs.
    files: ['*.{js,ts}', 'test/**/*.{js,ts}', 'e2e/**/*.{js,ts}', 'apps/*/vite.config.ts', 'tools/**/*.{js,ts}', 'apps/mock-provider/**/*.{js,ts}', 'apps/relay/test/**/*.{js,ts}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'boundaries/root-path': ROOT,
      'boundaries/elements': ELEMENTS,
      'boundaries/include': ['packages/**/*', 'apps/**/*', 'tools/**/*'],
      'import/resolver': {
        typescript: {
          // The root tsconfig maps @lablo/* to every package so that a forbidden import
          // still resolves (and is reported) even when it is not a declared dependency.
          project: `${ROOT}/tsconfig.json`,
          alwaysTryTypes: true,
        },
      },
    },
    rules: {
      'boundaries/element-types': ['error', { default: 'disallow', rules: ELEMENT_RULES }],
      // Other packages are consumed through their entry point (src/index.ts) only. data has
      // five more (package.json `exports`): its four workers, which the app starts with
      // `import QueryWorker from '@lablo/data/query.worker?worker'`, and `@lablo/data/client`,
      // which keeps the other data modules (and their polyfills) out of the main bundle. crypto
      // has two more: `@lablo/crypto/check-vectors`, the shared vectors' checks, which only the
      // vectors page and the harness import (RELAY step 29b1), and `@lablo/crypto/backup-code`,
      // the code's reading for the first-run screen without the rest of crypto (step 32d3c);
      // protocol likewise has `@lablo/protocol/check-samples`, the schemas' shared samples (step 29b2a),
      // `@lablo/protocol/legal` (step 40d) with its parts `legal-common`, `legal-en`, `legal-ar`, `legal-fr` and `legal-es` (steps 84e1, 84e3: the TV takes
      // each language's text with its language's file), `@lablo/protocol/backup-limits` (step 32c1), `@lablo/protocol/scrub`, the telemetry
      // scrubber the TV's workers use without zod (step 33a), and
      // `@lablo/protocol/telemetry-buckets`, telemetry's kinds and buckets for the TV's main bundle
      // and its telemetry worker (step 33b1), and `@lablo/protocol/rules`, the config's rule matching
      // that data's config-policy and the server share (step 70a), and core
      // `@lablo/core/check-qr`, the QR encoder's golden cases (step 31c1), and `@lablo/core/qr`, the
      // encoder alone, which licence.js imports for a copy of its own (step 78w4b2a, the build's
      // `LAZY_COPIES`: imported through the index, it would be one module shared with remote.js). data's fifth worker is
      // the pairing client's (step 31c1), its sixth the backup's (step 32b), with
      // `@lablo/data/check-backup`, that worker's checks for the vectors page (step 32b), its
      // seventh telemetry's (step 33b1), its eighth the extras worker (step 62b), its ninth the
      // licence's (step 72a), which reads the licence's schemas from `@lablo/protocol/licence`
      // rather than protocol's index (every other schema and its polyfills would come along), and
      // pairing's from `@lablo/protocol/pairing` for the link's sender (step 73b2b1). The relay
      // (step 77a) and later the TV's companion worker read `@lablo/protocol/relay`; the companion
      // worker and the phone page read the bodies inside the sealed frames from
      // `@lablo/protocol/relay-frames` (step 77b2), which the index leaves out. data's tenth worker is
      // that companion worker (step 77c2a). Sync across TVs (step 80b1) has `@lablo/protocol/sync`,
      // the pull's and push's schemas, which the index leaves out too, and `@lablo/protocol/sync-limits`,
      // its sections, caps and timings without zod, for the TV's sync worker, `@lablo/protocol/tv-id`,
      // the TV ID the licence worker names for the TV's own screens (step 94c4), `@lablo/protocol/tv-data`,
      // "Your data"'s shapes for the licence worker (legal run, Task 11), `@lablo/protocol/mark`,
      // the provisional mark's shapes that the website and the TV's first screen draw (step 96g4), and
      // `@lablo/protocol/address`, how the relay and the website group a caller's address for their
      // limits (step 98d1), and `@lablo/protocol/refunds`, the refund by country that the Buy screen,
      // the website and the terms read; core has
      // `@lablo/core/sync-merge`, the merge (step 80c), which only sync's data modules import
      // (through the index, its polyfills would reach main.js). data's `@lablo/data/viewers` is the
      // viewers' reader alone, which startup.js's picker imports for a copy of its own (step 81c2,
      // the build's `LAZY_COPIES`: through the index, viewers.ts's parental.ts would be one module
      // shared with settings.js). core's `@lablo/core/prayer-times` is the prayer maths alone, which
      // apps/tv's day-times.ts imports so that settings.js gets a copy of its own (step 96a, the
      // build's `LAZY_COPIES`: prayer.js holds the module).
      'boundaries/entry-point': [
        'error',
        {
          default: 'disallow',
          rules: [
            { target: ['*'], allow: 'src/index.ts' },
            { target: ['data'], allow: ['src/client.ts', 'src/query.worker.ts', 'src/ingest.worker.ts', 'src/epg.worker.ts', 'src/config.worker.ts', 'src/pair.worker.ts', 'src/backup.worker.ts', 'src/telemetry.worker.ts', 'src/extras.worker.ts', 'src/licence.worker.ts', 'src/relay.worker.ts', 'src/sync.worker.ts', 'src/check-backup.ts', 'src/viewers.ts'] },
            { target: ['core'], allow: ['src/check-qr.ts', 'src/qr.ts', 'src/prayer-times.ts', 'src/sync-merge.ts'] },
            { target: ['crypto'], allow: ['src/check-vectors.ts', 'src/backup-code.ts'] },
            // The touch kit (step 102e): its own entry, so the TVs' index never pulls in its CSS.
            { target: ['ui'], allow: ['src/touch.ts'] },
            // The backend's one entry for the admin panel (step 94a1): `@lablo/web/admin`, outside its src/.
            { target: ['app-web'], allow: ['admin/index.ts'] },
            // platform-tizen's Samsung Checkout (step 76a2), which only licence.js imports (main.js never holds it).
            { target: ['platform-tizen'], allow: ['src/samsung-checkout.ts'] },
            { target: ['protocol'], allow: ['src/address.ts', 'src/check-samples.ts', 'src/backup-limits.ts', 'src/scrub.ts', 'src/telemetry-buckets.ts', 'src/legal.ts', 'src/legal-common.ts', 'src/legal-en.ts', 'src/legal-ar.ts', 'src/legal-fr.ts', 'src/legal-es.ts', 'src/legal-key-en.ts', 'src/legal-key-ar.ts', 'src/legal-key-fr.ts', 'src/legal-key-es.ts', 'src/legal-version.ts', 'src/rules.ts', 'src/refunds.ts', 'src/licence.ts', 'src/pairing.ts', 'src/relay.ts', 'src/relay-frames.ts', 'src/sync.ts', 'src/sync-limits.ts', 'src/tv-id.ts', 'src/tv-data.ts', 'src/mark.ts'] },
          ],
        },
      ],
      ...restrictGlobals(PLATFORM_GLOBALS),
    },
  },
  {
    files: ['packages/platform-tizen/**'],
    rules: restrictGlobals([...WEBOS_GLOBALS, ...ANDROID_GLOBALS]),
  },
  {
    files: ['packages/platform-webos/**'],
    rules: restrictGlobals([...TIZEN_GLOBALS, ...ANDROID_GLOBALS]),
  },
  {
    // The adapter, and the shell's own debug probe page (step 100c), which the shell gives the bridge.
    files: ['packages/platform-android/**', 'platforms/android/**'],
    rules: restrictGlobals([...TIZEN_GLOBALS, ...WEBOS_GLOBALS]),
  },
  {
    // The backend runs on Node (Vercel).
    files: ['apps/web/**/*.{js,mjs,cjs,ts,tsx}'],
    languageOptions: { globals: globals.node },
  },
  {
    // ... and makes no outbound requests (NO_OUTBOUND_RULES). Its tests and e2e specs don't ship:
    // they start the Prisma CLI and may call the app over HTTP.
    files: ['apps/web/**/*.{js,mjs,cjs,ts,tsx}'],
    ignores: ['apps/web/test/**', 'apps/web/e2e/**'],
    rules: NO_OUTBOUND_RULES,
  },
  {
    // ... except the phone page's requests, the R2 and Upstash adapters, Samsung's DPI client, the Resend sender, the mail warning's push and the helper page's relay requests (FETCH_ALLOWED_RULES).
    files: [
      'apps/web/src/phone/api.ts',
      'apps/web/src/server/r2-blob-store.ts',
      'apps/web/src/server/upstash-rate-limiter.ts',
      'apps/web/src/server/stores/samsung-dpi.ts',
      'apps/web/src/server/resend-sender.ts',
      'apps/web/src/server/ntfy-alert.ts',
      'apps/web/src/remote/relay-http.ts',
    ],
    rules: FETCH_ALLOWED_RULES,
  },
  {
    // ... and the remote page's socket, the one WebSocket (WEBSOCKET_ALLOWED_RULES).
    files: ['apps/web/src/remote/socket.ts'],
    rules: WEBSOCKET_ALLOWED_RULES,
  },
  {
    // The admin panel runs on Node (Vercel) and makes no outbound requests (ADMIN_NO_OUTBOUND_RULES).
    // Its tests and e2e specs don't ship.
    files: ['apps/admin/**/*.{js,mjs,cjs,ts,tsx}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/admin/**/*.{js,mjs,cjs,ts,tsx}'],
    ignores: ['apps/admin/test/**', 'apps/admin/e2e/**'],
    rules: ADMIN_NO_OUTBOUND_RULES,
  },
  {
    // ... except the Access team's keys (ADMIN_FETCH_ALLOWED_RULES).
    files: ['apps/admin/src/server/access-keys.ts'],
    rules: ADMIN_FETCH_ALLOWED_RULES,
  },
  {
    // The relay: no outbound requests and no logs (RELAY_RULES). Its tests in src/ too: they use fakes.
    files: ['apps/relay/src/**/*.ts'],
    rules: RELAY_RULES,
  },
  {
    // UI text only from the catalogs (RELAY step 12b, ADR-011). Tests, e2e and test/ may hold any text.
    files: ['apps/**/*.tsx', 'packages/**/*.tsx'],
    ignores: ['**/*.test.tsx', '**/test/**'],
    plugins: { lablo: { rules: { 'no-hard-coded-text': noHardCodedText } } },
    rules: { 'lablo/no-hard-coded-text': 'error' },
  },
  {
    // The hello screen is a developer screen since step 13a: onboarding is the start screen, and
    // the hello screen opens only with ?screen=hello (readScreen), which no user can type on a TV.
    // Its text is English diagnostics (worker, IndexedDB, data-engine and focus status) that the
    // e2e tests and the old-engine harness read, in its Arabic-locale runs too, so it stays out of
    // the catalogs. Exactly these three files: user screens (onboarding, later the live screen)
    // never import them.
    files: ['apps/tv/src/App.tsx', 'apps/tv/src/DataPanel.tsx', 'apps/tv/src/FocusPanel.tsx'],
    rules: { 'lablo/no-hard-coded-text': 'off' },
  },
  {
    // The app's wiring (RELAY step 102a, PLAN-3 §102) is shared by the TV app and the touch app:
    // `createApp` draws with the views, the platform and the shape its entry gives, never the TV's
    // own. Their types are fine. Proven by test/lint-create-app.test.ts.
    files: ['apps/tv/src/create-app.tsx'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { paths: CREATE_APP_GIVEN }] },
  },
  {
    // ... and loads no lazy file itself, nor do the hosts it makes (CREATE_APP_FILES_MESSAGE).
    files: ['apps/tv/src/create-app.tsx', 'apps/tv/src/lazy/**/*.{ts,tsx}'],
    ignores: ['apps/tv/src/lazy/prayer-file.ts', '**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', { selector: 'ImportExpression', message: CREATE_APP_FILES_MESSAGE }] },
  },
  {
    // The Lablo Lab (RELAY step 15a) is its own TV build (dist/tv-lab, its own app id) for
    // answering the hardware spikes: an English developer tool that never ships to users, and
    // whose text the e2e tests and the collector's records repeat. The app's entry never imports it.
    files: ['apps/tv/src/lab/**/*.tsx'],
    rules: { 'lablo/no-hard-coded-text': 'off' },
  },
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
);
