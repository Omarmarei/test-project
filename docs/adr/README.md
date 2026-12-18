# Architecture decision records

One file per decision, numbered in order. Format: Status, Date, Context, Decision, Consequences. A superseded ADR stays in place with its status changed and a link to the one that replaces it.

| ADR | Decision | Status |
|---|---|---|
| [001](ADR-001-packaged-apps.md) | Packaged apps on both platforms | Accepted |
| [002](ADR-002-preact-signals-focus-engine.md) | Preact + signals + custom index-based focus engine | Accepted |
| [003](ADR-003-chrome53-iife-syntax-gate.md) | Chromium 53 IIFE build + acorn ES2016 syntax gate; Chromium 68 and ES2019 since 2026-11-28 | Accepted (amended by 014 and by phase 2's step 61) |
| [004](ADR-004-native-players-first.md) | Native players first (AVPlay / webOS `<video>`) | Accepted |
| [005](ADR-005-servers-never-touch-provider-urls.md) | Servers never touch provider URLs or streams | Accepted (amended by 016) |
| [006](ADR-006-e2e-pairing-backup-crypto.md) | End-to-end pairing and backup crypto | Accepted (amended by 013) |
| [007](ADR-007-stalker-dropped.md) | Stalker/MAG portals dropped | Accepted |
| [008](ADR-008-player-platform-api-direction.md) | `platform-api` depends on `player`, not the reverse | Accepted |
| [009](ADR-009-m3u-content-keys.md) | M3U ContentKeys hash tvg-id plus name; key functions are frozen | Accepted |
| [010](ADR-010-catchup-time-zones.md) | Catch-up time zones (Intl, then the panel clock, then UTC) and M3U catch-up mode inference | Accepted |
| [011](ADR-011-i18n-runtime-and-digits.md) | i18n: CLDR plurals in core, an ICU message subset, our own formats instead of `Intl`, Western digits in Arabic by default (reversible), provider text isolated | Accepted |
| [012](ADR-012-lg-minimum-webos5.md) | LG minimum webOS 5 (2020); the webOS year from `sdkVersion` or the engine; `requiredACG` in every webOS manifest, checked by the build; the harness keeps Chromium 53 | Accepted (amended by 015) |
| [013](ADR-013-logins-on-the-tv-unsealed.md) | Logins on the TV are not encrypted at rest; what goes to our servers is (Omar, 2026-11-19) | Accepted |
| [014](ADR-014-settings-loaded-on-first-open.md) | Settings load on first open: the app build split as AMD, with an ES5 loader of our own at the top of main.js (Omar, 2026-11-21) | Accepted |
| [015](ADR-015-samsung-minimum-tizen55.md) | Samsung minimum Tizen 5.5 (2020), `required_version` checked by the build; no supported TV is in the `low` tier, no memory signal, and an unknown year and engine give `full` (Omar, 2026-11-28) | Accepted |
| [016](ADR-016-licence-trial-token-household.md) | The licence: a trial per TV from the server's first sight, policy in the signed config (first matching rule; none means the lock is off), state in a token signed online, a household of 5 TVs behind a Lablo code, and Samsung Checkout's host as the server's one outbound call (phase 2, 2026-11-30) | Accepted (amends 005; amended by 019) |
| [017](ADR-017-realtime-relay.md) | The real-time relay: a Cloudflare Worker with a Durable Object per room over WebSocket; rooms opened by the relay with a 12 h life and a 10 min idle end; two seats held by their first key; binary frames forwarded unread, the relay's own notices in text; close codes for refusals; per-address (IPv6 by its /64) and per-socket limits; a heartbeat the runtime answers; imports only protocol and crypto (phase 2, steps 77a and 77e) | Accepted |
| [018](ADR-018-sync-across-tvs.md) | Sync across TVs: seven profile sections sealed under keys from the household key, in opaque slots; only a seated TV pulls and pushes; a revision check per slot on the server; household ids for sources, lists and guides; a base and its changes on each TV, merged by household time with tombstones (no profile version); sources' logins only from a TV with "Include logins and links" on (phase 2, step 80a) | Accepted |
| [019](ADR-019-buyer-email.md) | A buyer's optional email: one table apart from the licence's, mails about a purchase only (the code and "Lost your code?"; the pass reminders went on 2026-12-11), the code sealed until its mail goes, a stop link that deletes the address from every purchase, and no account (decision 16, step 87) | Accepted (amends 016) |
| [020](ADR-020-android-shell.md) | The Android shell: a transparent WebView over a SurfaceView (Media3), our pages from `https://appassets.androidplatform.net` (a secure context, 1920 px wide), provider traffic through a native route `/net/?u=` with the real status in `X-Lablo-Status` (a 304 as 200 plus the header), one `LabloShell` bridge, keys by `key`, and a DNS guard that keeps an emulator off lablo.net (PLAN-3 step 100c) | Accepted |
