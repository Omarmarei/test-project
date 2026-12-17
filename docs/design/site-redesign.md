# The website's look: "Afterglow" (RELAY step 89, decision 19)

Omar picked this look on 2026-12-10 from three shown on a private design board. This file is the spec the legs build from. It decides how the site looks. The tests and rules in "What must not break" decide how it behaves.

- **Scope:** every page of `apps/web`, in three PRs (RELAY step 89): the home page; buy, lost code, the mail links' pages, terms and privacy; the phone pages.
- **The pictures:** `artifacts/site-redesign/` in the relay worktree (gitignored). They are the design board's Option A artboards as source files: `Main.dc.html` (home, desktop), `A-Phone.dc.html`, `A-Phone-AR.dc.html`, `A-Remote.dc.html`, `Tv.dc.html`. Read their inline styles for exact sizes. They don't open as plain pages (they need the board's runtime).
- **Not the TV app:** `apps/tv` and `packages/ui` don't change. `apps/web` may not import `@lablo/ui`, so its tokens and fonts are its own files.

## The idea
A dark room where the TV is the light. The page is near-black; a soft teal and violet glow sits behind the TV picture in the hero, like the light a TV throws on a wall. Panels are dark cards with a hairline border; a few are frosted glass where something sits behind them. Buttons are pills. The accent is the app's teal, so the site and the app read as one product.

## Tokens (`apps/web/src/ui/tokens.css`, on `:root`)

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#07090D` | page ground, `theme-color` |
| `--color-panel` | `#0C1118` | cards, panels |
| `--color-panel-glass` | `rgba(13, 18, 25, 0.72)` with `backdrop-filter: blur(16px)` | the value strip, the remote's pad |
| `--color-line` | `rgba(255, 255, 255, 0.10)` | hairline borders |
| `--color-line-strong` | `rgba(255, 255, 255, 0.18)` | input and quiet-button borders |
| `--color-text` | `#EEF2F7` | text |
| `--color-text-soft` | `#C9D3DF` | chips, large quotes |
| `--color-muted` | `#A6B3C3` | secondary text (about 9:1 on the ground) |
| `--color-accent` | `#3FD0C2` | main buttons, links, marks (about 10:1 on the ground) |
| `--color-on-accent` | `#04110F` | text on the accent |
| `--color-accent-soft` | `rgba(63, 208, 194, 0.14)` | a selected tile's fill |
| `--color-glow-teal`, `--color-glow-violet` | `rgba(63, 208, 194, 0.5)`, `rgba(124, 108, 255, 0.45)` | the hero's glow only, never under text |
| `--color-warn`, `--color-danger`, `--color-success` | `#F2B84B`, `#FF6B63`, `#5CC98D` | as today |
| the remote's colour keys | `#D23F3F`, `#2F9E57`, `#D8B02C`, `#3470D4` | as today |

- **Dark only**, as today: `color-scheme: dark` on `<html>`.
- **Type:** headings Space Grotesk 700; text DM Sans 400, 500, 700; Arabic Readex Pro 400, 500, 700; codes keep today's monospace stack. One stack serves both scripts (`'DM Sans', 'Readex Pro', sans-serif`): Arabic letters fall through to Readex Pro.
  - Sizes: display `clamp(2.125rem, 6.2vw, 4.75rem)` at line-height 1.02; h2 `clamp(1.875rem, 4vw, 2.75rem)`; h3 1.3125rem to 1.5rem; text 1.0625rem at 1.6; small 0.9375rem.
  - Letter-spacing: -0.035em on the display size, -0.025em on h2. **None in Arabic**, and Arabic text runs at line-height 1.7.
  - Files: woff2 inside `apps/web`, through `next/font/local`, Latin and Arabic subsets, `display: swap`, their OFL texts beside them. All three families are under the SIL Open Font Licence.
- **Space:** 4, 8, 24, 32, 48, 64, 96 px; 120 px between sections on a desktop, 64 px on a phone. Containers: 1200 px; 880 px for reading blocks; the legal pages keep 44rem.
- **Shape:** radius 16 px (small), 20 px (the strip), 24 px (cards), 28 px (large panels), 999 px (buttons, chips, inputs). Hairline borders, no drop shadows on cards.
- **Buttons:** main: accent fill, 56 px tall, weight 700. Quiet: `--color-line-strong` border on a 6% white fill. Every tap target is at least 48 px on a phone (the e2e check).
- **Motion:** one entrance per view at most (opacity and a 12 px rise, 400 ms, ease-out), by CSS scroll timelines where the browser has them and only under `prefers-reduced-motion: no-preference`; hover and press 150-200 ms on named properties. No loops, no parallax, never `transition: all`.
- **The glow:** two static radial gradients behind the hero's TV, blurred 48 px. It never moves and never sits behind text.
- **Glass:** blur only where something is behind the panel (the value strip, the remote's pad). `@supports not (backdrop-filter: blur(1px))` gets the solid panel colour.

## Shared pieces (`apps/web/src/ui/`)
- **`SiteHeader`:** the mark and "Lablo" (a link home, not an `<h1>`), then the language links, then on the home page the section links and the "Get Lablo" button.
- **The language links:** the other three languages as links, each in its own name with its `lang`, `dir` and `hreflang`, as today, drawn as small pills. They wrap on a narrow phone. The board's phone artboards draw a one-button menu instead: don't build that, the links need no script and keep the tests.
- **`SiteFooter`:** "Lablo", the listing's "Important" sentence, Terms of use, Privacy policy, "Contact: info@lablo.net", the draft mark while `LEGAL_DRAFT` is true.
- **The mark:** provisional (a rounded TV outline with a teal dot). No Lablo logo exists yet and the trademark check is open: keep the mark in one component and one SVG so it swaps in one place.
- Cards, notes (`home__note`, `home__note home__note--warn` keep those exact class strings), inputs, the code box and the tabs take the tokens above.

## The home page, top to bottom

| Section | What it shows | Where the words come from |
|---|---|---|
| Header | mark, section links, language links, "Get Lablo" | new labels |
| Hero | a chip, the `<h1>`, one paragraph, the store buttons, the app on a TV with the glow | chip and paragraph: `home.meta.*`'s words; `<h1>`: the listing's tagline |
| Facts strip | no ads, no sign-up, 4 languages, up to 5 TVs | the listing's "Private and safe" and paid paragraphs |
| What Lablo is | the heading and the sentence, large | the terms' first section, as today (`home-what`) |
| What it does | 2 large tiles (the guide, set up with your phone) and 6 small ones | the listing's paragraphs and bullets, sentence for sentence |
| How it works | the 3 steps | `home.step1..3`, as today |
| Licence | "Six weeks to try it all.", the two licences, 5 TVs, the refund, a link to `/buy` | the listing's paid paragraph; numbers from `LICENCE_TERMS`, the refund from `REFUND_RULES` (by country) |
| Your privacy | the sentence and the link | the policy's first paragraph, as today |
| Questions | 6 questions, each a `<details>` | answers made of listing and terms sentences |
| Email updates | the form | `sub.*`, as today |
| Footer | see above | |

- **Two states.** A store with a page (`LABLO_STORE_TIZEN`, `LABLO_STORE_WEBOS`) gets its button in the hero. With no store page, the tiles say "Coming soon" and the main button leads to the email updates.
- **The licence section shows only when `LABLO_WEB_PRICES` is set**, as `/buy` does. No price on the home page: `/buy` shows the visitor's.
- **The app on a TV** is a real capture of the app (step 89c), never a drawing, in the page's language. The demo catalog's channels are called "Your news channel" and the like: no invented brand, no real name.
- **Never "free"**, no provider, broadcaster, team or league name, and "Lablo provides no channels" stays in the first screen.
- The page stays readable with no script: the sign-up form is its only script.

## The other pages
- **Buy, lost code, mail links:** the header and footer, one reading column, the two licences as cards (Home marked with the accent border; lifetime's until decision 20), the code in a large monospace box, notes in the note style. All of `/buy`'s 15 views and its TV variant.
- **Terms and privacy:** a reading page: 44rem column, the header and footer, hairlines between sections, long addresses still break at 320 px.
- **Phone pages (`/p`, `/r`, `/h`):** as `A-Remote.dc.html`: a status chip, pill tabs sharing the row in thirds, pill keys, a round glass pad with the OK key in the accent, the colour keys as today. The pad stays left to right in Arabic. The one-line encryption note has no left border (today's has).

## How the two skills share the work
- **`ui-ux-pro-max` proposes.** Its generator matched Lablo to "Video Streaming/OTT": Dark Mode (OLED) as the base, a hero-centred page with a feature showcase, Glassmorphism and Aurora UI as the second layer, a bento grid for features. Use it for narrow questions while building: `python "C:/Users/Omarm/.claude/skills/ui-ux-pro-max/scripts/search.py" "<2-5 words>" --domain ux` (or `--stack nextjs`), and its quick reference, sections 1-3, as the last pass.
- **`web-design-guidelines` checks.** Run it over the changed files before every commit of UI; no open finding goes to Omar.
- **Where they disagree, the check wins:**
  - Aurora's "subtle 8-12 s animations" against "no decorative loop": the glow is static.
  - Glass on every card against "blur shows what is behind": two places only, with a solid fallback.
  - The generator's "play red" accent against the app's teal: teal. Red stays for danger.
  - Google Fonts' `@import` against the CSP: files in the repo.
- **Accepted deviation from the check:** sentence case, not Title Case (four languages, and the TV's own words).

## What must not break
- **Addresses:** every page path and query name. TVs in use and mails already sent carry them.
- **Test ids:** every `data-testid`. The specs find everything by them.
- **Class strings read whole:** `home__note`, `home__note home__note--warn` (subscribe, remind and lost pages), `legal__meta` (two of them), `phone__result`, `phone__muted`, `phone__tabs`, and `/p`'s root as the server sends it (`<div class="phone" lang="ar" dir="rtl" data-testid="phone" data-view="starting">`).
- **Classes the tap checks pick by:** `apps/web/e2e/support.ts:205`, `buy.spec.ts:46`, `link-pages.ts:14`. A renamed class makes the check measure nothing and still pass: change the selector in the same commit.
- **Counts and order:** the home page's `<section>` list (`subscribe-pages.test.ts:177`, changed on purpose in 89d); `home-how`'s three `<li>`; the legal pages' one `<h2>` and exact paragraph count a section; one `<h1>` a page (`/p` and `/r` read `page.locator('h1')`).
- **The fit check:** at 412 and 320 px no text spills or is cut, no sideways scroll, taps at least 48 px. Fonts load before it measures, so a wider font can fail it.
- **`/r`'s layout checks** in `e2e/remote-page-api.spec.ts`: the three tabs share the row equally on one line; a row's name, number and arrow keep 6 px apart and mirror in Arabic; the Edit button is a 48 px square; the pad doesn't move when the typing box appears.
- **Nothing from another host:** the CSP (`next.config.ts`' `policy`, pinned in `phone-catalog.test.ts` and `remote-origin.test.ts`) and the `requests` fixture. No analytics, no cookie, no new `localStorage` key: the privacy text names what the site keeps.
- **Words:** `lablo/no-hard-coded-text` sends every word, `alt` and `aria-label` through `t()`; four languages with the same keys; `test/rights-names.test.ts` scans file names too.
- **A merge deploys production** (decision 18), so step 89 merges only on Omar's word.

## The baseline (measured on https://lablo.net, 2026-12-10)
- Home page: 15.9 KB of HTML, 1.8 KB of CSS in two files, 8 script files, no picture, no font.
- `/p`'s script: 579 KB, 173 KB gzipped (architecture.md).
- The new home page may weigh more (fonts, one picture). Aim: the hero picture under 300 KB, each font file under 60 KB, no new script.

## Open for Omar
- The mark is provisional until he gives a logo.
- He approves the hero's pictures at the first PR's preview.
- The French and Spanish words stay drafts for the native reviewers; the lawyer sees the new sentences with the rest of the text.
