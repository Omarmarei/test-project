# ADR-020: The Android shell: a transparent WebView over a SurfaceView, our pages from the app's own https address, a native network route, and one bridge

- **Status:** Accepted (RELAY step 100c, legs 672 and 673)
- **Date:** 2026-12-18
- **Source:** [PLAN-3](../PLAN-3.md) §2 ("Approach") and step 100c; the proof's answers in [docs/spikes/results.md](../spikes/results.md), "Android: the shell's probe on the emulator".
- **Implemented in:** `platforms/android/` (the proof shell: `app/src/main/kotlin/net/lablo/player/MainActivity.kt`, the probe page `app/src/debug/assets/probe/`, a debug build's only since step 101a); `tools/engines/src/dns-guard.ts` and `tools/engines/android-dns.ts` (`pnpm android:dns`); the build, `pnpm build:android` (step 101a: `tools/build`, [android-build.md](../runbooks/android-build.md)). Steps 101a to 101f build the real shell on these decisions.

## Context
- On Samsung and LG our pages are packaged `file://` pages: no CORS, plain `http://` allowed, video drawn by the TV under the page (AVPlay; ADR-004).
- In Android's WebView none of that holds. An https page can't load `http://` providers, and CORS applies (the Lab's S7: no-CORS reads fail in the shell, while all six pass on the TVs). `file://` pages are the wrong base: newer Android turns file access off by default, and a `file://` origin is opaque.
- Android 9's WebView is **66**, the oldest engine we support there (PLAN-3 §2), so every answer had to hold on 66. The emulator's API 28 TV image has exactly that WebView.
- The plan asked two questions with a fallback: does a request from a **Blob worker** reach native code, and can a **304** pass? If either failed, the route would have been a loopback HTTP server in the app with a random token. Both passed (results.md), so there is no server socket.

## Decision
1. **One activity, two layers.** A `FrameLayout` with a `SurfaceView` at the bottom (Media3 renders into it, 101e) and the `WebView` above it with a transparent background. The page leaves its player screen clear where the picture shows. Proven with a real decoder on WebView 66, under the host GPU and under software GL (the CI emulator's). minSdk 28, targetSdk 36, package `net.lablo.player` (debug: `.dev`, so a test install never replaces a store install).
2. **Our pages come from the app's assets at `https://appassets.androidplatform.net/assets/`** (androidx.webkit's `WebViewAssetLoader`). The page is a secure context (`crypto.subtle`), and IndexedDB and Blob workers work, as on the TVs. With `<meta name="viewport" content="width=1920">`, `useWideViewPort` and `loadWithOverviewMode`, the page is 1920 × 1080 CSS px on a 960 × 540 dp TV (dpr 2), so the TV layout is unchanged. The webOS page has no such tag (the Lab ran 981 px wide), so 101a's Android page adds it.
3. **The network route.** A provider's lists, guides, pictures, probes and subtitles go to `GET https://appassets.androidplatform.net/net/?u=<address>`. `shouldInterceptRequest` answers it from native code (HttpURLConnection in the proof, OkHttp from 101d). It is same-origin with the page, so no CORS and no mixed content. It works from the page, from a Blob worker's `fetch` and from a worker's synchronous XHR.
   - **Status:** every answer carries `X-Lablo-Status` with the provider's real code. A 2xx, 4xx or 5xx is also the response's own status. A 3xx can't be (Android refuses a `WebResourceResponse` in 300–399), so **a 304 comes back as 200 with `X-Lablo-Status: 304` and an empty body**. The data engine reads the header (`ingest.ts`, `epg-ingest.ts`; 101d).
   - **Redirects** are followed natively. `X-Lablo-Final-Url` gives the last address (the TVs read it from `responseURL`).
   - **Request headers:** only a fixed list goes through (`If-None-Match`, `If-Modified-Since`, `Range`, `Accept`; 101d may add the user agent a provider expects).
   - **Errors:** a connection failure is 502 with `net-error: <exception>` in the body; the page treats it as the TVs treat a failed fetch.
   - **Plain http** is allowed for this native code (`usesCleartextTraffic`), because providers are often http. The page itself never loads http. `MIXED_CONTENT_ALWAYS_ALLOW` is set in a debug build only (the lab's reports to the mock provider, the test copy's local API); a store build keeps the default, never (step 101a).
   - **What stays as it is:** ADR-005 holds, because this is the device fetching, never our servers. Our own API and relay answer any origin, so the page calls them directly over https and wss, not through the route. `download-limits.ts` still applies, and 101d streams the body, so one slow reader never fills memory.
4. **The bridge** is one object, `LabloShell`, added with `addJavascriptInterface`. Commands go down as its methods (in the proof: `sinceCreate()`, `webViewPackage()`; from 101c: keys, lifecycle, device facts and ID, the player's commands). Events come up by `evaluateJavascript` into a handler the adapter registers. The global is read only in `packages/platform-android` (lint, like `tizen` and `webOS`). An interface object is visible to every frame the WebView loads, so the shell loads nothing but its own origin: no third-party frames, and every navigation elsewhere is refused (101c).
5. **Keys** are mapped by `KeyboardEvent.key`, never by `keyCode`: on WebView 66 the colour keys, Info, captions and audio track arrive with `keyCode` 0, and Channel Up/Down as 33/34 (PageUp/PageDown). Back goes to the page (101c), not to `onBackPressed`. Volume stays with the system.
6. **An emulator never reaches production.** Chromium's `--host-resolver-rules` (step 95h) can't reach native code, so the emulator starts with `-dns-server 127.0.0.1` behind `pnpm android:dns serve`. That answers NXDOMAIN for `lablo.net` and every name under it, passes other names to the machine's resolver, and drops a packet it can't read. Tests give the app `?api=` over `adb reverse`. `pnpm android:dns check <serial>` fails if a production name resolves on the device. It failed on an emulator booted without the guard and passed behind it. CI's emulator job (101b) starts the guard first.

## Consequences
- The shared TypeScript keeps one way of talking to providers on every platform. On Android, the adapter rewrites a provider address into the route and reads `X-Lablo-Status` and `X-Lablo-Final-Url` (101d).
- 101e plays into the SurfaceView. The page must keep its player screen transparent where the picture is, as it already does over AVPlay.
- `X-Lablo-*` headers are ours alone; a provider's own header of that name is overwritten.
- 105b's security pass covers the route (only `http` and `https` schemes, never our own host, GET only), the bridge's methods and the shell's navigation rule.
- On the API 28 emulator, a CPU-locked surface (`lockCanvas`) can crash the image's gralloc. Tests draw video with a decoder, never by painting.

## Options not taken
- **A loopback HTTP server in the app with a random token:** the plan's fallback, not needed (both questions passed). It would open a port that every app on the device can reach.
- **`file://` pages:** file access is off by default on new Android, the origin is opaque, and an https page from the asset loader gives the secure context the crypto needs.
- **A `TextureView` for video:** it works too, but costs more GPU and memory and can't take tunnelled or HDR playback. It stays a fallback for a device that fails to punch through.
- **The page's own `<video>`:** WebView 66 plays HLS but not raw MPEG-TS, HEVC 4K, multiple audio tracks or subtitles (the Lab's S5). Media3 plays them natively (101e, 101f).
- **androidx.webkit's origin-checked message channel for the bridge:** it isn't on every WebView we support. The origin rule in decision 4 keeps `addJavascriptInterface` safe.
