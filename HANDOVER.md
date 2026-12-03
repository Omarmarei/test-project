# Lablo IPTV: relay leg 269 opening prompt (written by leg 268, 2026-12-03)

You are leg 269 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his decisions (**13**); phases 11–19 hold steps 60–86 (plus 78w, 78x and 78y).

## Status
- **Legs 1–267** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1–76a3, 77 (the relay, all of it), and 78a–78i of the phone companion:
  - 78a: the TV's "Phone remote" (PRs #290–#292); 78b1–78b2: the pad, the heartbeat (PRs #293, #294); 78c: the phone's keyboard (PR #295); 78d: search (PR #296);
  - 78e1–78e2: the lineup (PRs #297, #298); 78f1–78f2b: the edits (PRs #299–#301); 78g: decided "not built"; 78h1–78h2: the page's finish and a held key (PR #302);
  - **78i: no plaintext through the relay, proved by tests** (PR #303, merged as `1033212`, leg 267).

  Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 1 MB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 268 (this one): 78j skipped; 78w1 researched, answered by Omar and ticked** (`3d2a448`, row 268). **Docs only:** no code, PR, CI, deploy or migration.
  - **78j** (`[needs TV]`) is left unticked under option C (it waits for the TVs).
  - **The research:** `docs/research/05-web-payments.md`. Five topic agents, then an Egypt agent. 70 of 73 key quotes were found on the live pages by curl, then 6 of 6 for Egypt; 112 links checked. What it found:
    - Paddle, FastSpring, Lemon Squeezy and Polar ban IPTV by name.
    - Stripe names no IPTV line but takes no Egyptian company.
    - Competing players' pages use PayPal (five of them) and Paymentwall (Smart IPTV).
    - Without a merchant of record, the seller registers for VAT from the first consumer sale in Saudi Arabia, Oman, Bahrain and (for a foreign company) the UAE.
  - **Omar's follow-ups in the tab:**
    - the company will be **Egyptian** (doc §10: Stripe, Checkout.com and Tap are out);
    - his note that 2Checkout's 2Monetize would likely refuse an IPTV player (doc §10.1). I agreed: a merchant of record is the legal seller and refuses what its peers ban.
  - **Omar's pick: "1", Paymentwall for the website too** (RELAY 78w1). It is the same Paymentwall account as the LG's TV screens, and the Egyptian company files the Gulf VAT itself.
    - **Four questions for Paymentwall** are in RELAY 78w1: does it sign an Egyptian company (its terms still say "located in EU are eligible"); its fees (unpublished); whether its web widget asks the buyer's email itself when we send none (decision 7); one account for both the LG app and the website.
    - **PayPal Egypt is the fallback** if Paymentwall refuses the Egyptian company. In that case the LG purchase needs a rethink too.
- **Next: 78w2**, the server's paid-code sale through Paymentwall (RELAY 78w2's new notes).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (13), especially **7** (Lablo holds no email) and **10** (selling on our own website);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **78w's block:**
     - "Already built" and "Store rules";
     - **78w1**: the research, the Egypt follow-ups, **Omar's pick and the four open questions**;
     - **78w2** with its Paymentwall notes, and 78w3–78w5 for what 78w2 must serve;
   - **71c2** (Paymentwall's pingback route as built: source range, v3 signature, `OK`, types 0 and 2, `uid` = a household) and **75a** (the LG's Paymentwall choice: the Smart TV SDK, no email);
   - the last progress rows (267, 268).
2. **For 78w2:**
   - `docs/research/05-web-payments.md`: §4.2 "Paymentwall's web checkout", §6 (tax), §7 (the email), §8 "For 78w2", §10.1;
   - `docs/research/04-store-server-apis.md` Part 2 (Paymentwall's wire formats: the widget call, the pingback, signatures);
   - ADR-016 §F (vouchers: `lifetime`, `pass`, `lock`, kept as a hash) and §A–§E (the licence);
   - the web app's licence routes and 71c2's pingback code (grep `paymentwall` under `apps/web/src`);
   - `docs/store/payments-questions.md` (the LG ticket).
3. **Memory:** iptv-web-backend-gotchas, iptv-data-layer-test-gotchas, iptv-crypto-gotchas, iptv-zod-protocol-gotchas, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, use-write-tool-for-doc-batches, iptv-research-doc-method (leg 239: no vendor call signed with test keys), decision-questions-plain.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -7` shows this handover's commit, then `3d2a448` (Omar's pick, 78w1 ticked), `ed93780` (§10.1), `164c045` (§10, Egypt), `db92f8a` (the research doc), `ac19b2a` (leg 267's handover), `c61cfed`;
   - `origin/main` is still `1033212`, and `origin/relay/iptv-20261101-214120` is this handover's commit;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`. **78j** stays skipped and unticked.
3. **78w2, the paid-code sale through Paymentwall.**
   - **Refine it first** in RELAY ("Refined in leg 269"):
     - **the order's `uid`:** an order id with no buyer field, told apart from a household id in 71c2's pingback (one route, two kinds of `uid`, or a second route);
     - **the server-signed widget URL:** the Digital Goods widget call from leg 220's notes (`key`, `uid`, `widget`, `amount`, `currencyCode`, `ag_external_id` = `LABLO_PASS_1Y` or `LABLO_LIFETIME`, `ag_name`, `ag_type=fixed`, `sign_version=3`, `sign`, `success_url`). Send no `email` (decision 7) until Paymentwall answers, and record its answer in 78w1;
     - **a code per paid order:** a pass or lifetime code kept as its hash, like ADR-016 §F's vouchers. It is shown once after payment; 78w3 builds that page;
     - **a refund or chargeback** (pingback type 2) closes the order's code and any licence it unlocked;
     - **the server-side switch** (the website sale on or off);
     - **a new table:** a local dev migration is test-only; production waits for step 34, with Omar's word.
   - **Then:** build, unit and e2e:web tests, mutation, and CI and merge (step 5). The PR also carries leg 268's five docs commits.
   - **Never call Paymentwall's API with keys**, its published test keys included (the classifier refuses it; leg 239).
4. **If a part of 78w2 waits on Paymentwall's answers:** build the rest and write down what waits. 78x1, 78x2 and 78y1–78y3 don't depend on Paymentwall. 78y3 must merge before step 34's relay deploy.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - **Before pushing:**
     - `pnpm -s lint`;
     - **`pnpm -s typecheck` after the last e2e edit**;
     - **the full unit suite** (`pnpm exec vitest run --maxWorkers=3`);
     - scan the added lines for secrets: keys, tokens, emails, and addresses other than TEST-NET, 127.0.0.1 and 2001:db8::;
     - `vitest run test/rights-names.test.ts` after `git add`.
   - Make the repo public, wait ~30 s (`timeout 35 tail -f /dev/null`), push, then `gh pr create --body-file`.
   - Wait ~25 s and **confirm 10 checks** (`gh pr checks N`; `engines` and `media` may read `skipping`, which counts).
   - Poll in bounded foreground loops of under 10 minutes. A run takes about 18–28 minutes:

     ```
     for i in $(seq 1 9); do
       s=$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[] | .bucket] | join(" ")')
       case "$s" in *pending*) timeout 60 tail -f /dev/null;; *) break;; esac
     done; echo "$s"
     ```
   - **No check suite after 2–3 minutes:** read githubstatus, close and reopen the PR once, then poll again in bounded loops. A bare foreground `sleep` is refused by the harness.
   - **Green:** `gh pr merge N --merge`, then make the repo private at once.
   - **Red:** read the job log (`gh run view <run> --log-failed | grep -E "✘|Error:"`).
     - A known flake: `gh run rerun <run> --failed` while still public.
     - A real failure: fix it and push.
   - After the merge: wait ~20 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's (HANDOVER.md), `3d2a448`, `ed93780`, `164c045`, `db92f8a` (leg 268's docs), `ac19b2a` (leg 267's handover), `c61cfed` (tick 78i, row 267), `1033212` (PR #303's merge = origin/main).
  - The branch is 6 commits ahead of `origin/main`, all docs. No PR is open; 78w2's PR takes them.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched. Its `.wrangler/` is untracked and not ours to touch. A leg's shell resets to it after a `cd` outside the worktree, so use absolute worktree paths.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261202120000_remote_codes` (no migration since leg 266). No Cloudflare account exists; the relay runs only under `wrangler dev`.
- **The relay run:** session 268 of cap 400.
- **Gitignored but present:**
  - `node_modules` (wrangler 4.163.0, workerd 1.20261116.1, Playwright 1.64.1), `apps/web/.env`, `apps/web/src/generated/prisma`, and `.cache/*` (the Chromium 68 snapshot is in `.cache/engines`);
  - `apps/web/.next`, built clean in leg 267: run `pnpm build:web` again before any e2e:web;
  - `dist/` from leg 265's `build:tv`;
  - `artifacts/`:
    - the mutation scripts `mutate78i.py` (with `mutate78i-out/`), `mutate78h.py`, `mutate78f2b.py`, `mutate78f2a.py`, `mutate78f1.py`, `mutate78e2.py`, `mutate78e1.py` and `mutate78d.py`;
    - `babel-polys69d.ts`;
    - `relay-e2e-wrangler.log`, `relay-e2e-state/` and screenshots.
- **Scratch (the job dir, may be gone):** `C:/Users/Omarm/.claude/jobs/3322a1c7/tmp/r78w1/`, which holds:
  - `check_quotes.py`;
  - `quotes1-5.tsv`;
  - the agents' drafts (`mor.md`, `global.md`, `gulf.md`, `competitors.md`, `tax.md`, `egypt.md`);
  - the patch scripts `relay268*.py` and `handover268.py`.
- **Nothing running.** No `wrangler dev`, `next start`, Vite or engine server; Docker's `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - **78w1's research** (doc 05): 70 of 73 decision-driving quotes found on the live pages by curl (the other three on pages curl can't read), 6 of 6 for Egypt (§10), 112 links checked. In §10.1, 2Checkout's "Live streaming / broadcasting" ban is confirmed; the note's other claims are marked UNCONFIRMED.
  - **78i:** CI 10/10 (PR #303, after one known flake's rerun); mutation unit 9/9 and e2e 3/3 with passing controls, every kill read for its failing check; local: the new spec 2/2 (en QR, ar typed code), lint, typecheck, the unit suite (484 files, 13,848 passed), the rights-names test.
  - **The relay never sees a session in the clear, under `wrangler dev`:** no secret in any frame either way, in the relay's local logs and spans, in wrangler's log file, in the web app's rows and requests, or in the phone page's requests.
  - 78h: CI 10/10 (PR #302); mutation unit 31/31, page 26/26 with passing controls; local: the unit suite (484 files, 13,844 passed, the one failure fixed and rerun), typecheck, lint, the remote project (29/29), the tv project's whole phone-remote spec (15/15), `/p`'s phone project (30/30), the tv project's `pairing-api` (6/6).
  - **The focus, the saved line and the label's `lang` with the real TV app** (tv project, en and ar).
  - **The hold:** a 1.2 s DOWN gives 3 to (1 + (hold − 400) / 150) keys and none after; OK and a short CH + give one; each stop (link, page hidden, leave, cancel) ends it with the pointer still down; Enter after a hold is one key.
  - 78g's numbers (read from the code: `CHUNK_SIZE` 500, `CHUNK_CACHE` 8, `MAX_CHANNEL_EDITS` 2000).
  - 78f2b–73b2a: CI each (PRs #301–#267) and mutation.
- **Not verified:**
  - **Paymentwall for the website** (Omar's ticket):
    - whether it signs an Egyptian company;
    - its fees;
    - whether its widget works without `email`;
    - whether one account may serve the LG and the website.
  - **Tax** (counsel):
    - whether its terms (tax left to the merchant) mean the LG's in-app sales already create Gulf VAT duties;
    - Egyptian VAT on licences sold to consumers abroad;
    - Bahrain's 10% (read from secondary pages).
  - **The relay's logs on Cloudflare itself** (step 34): production keeps none (`observability.enabled: false`), and 78i's check reads only local workerd's record. Step 34 should confirm Workers Logs and traces are off in the dashboard after the first deploy.
  - **78h on a real phone:** the hold's feel (400/150 ms), a long press on Android and iOS (menu, text selection, a pointercancel the browser may send), TalkBack and VoiceOver reading "Saved on your TV." and the TV's label in its language, the 48 px targets under a thumb;
  - the lists' and edit controls on a real phone: the picker's read on a slow network, Arabic names typed on a phone's own keyboard, scrolling a long group while the view is read again;
  - **a phone's changes on the real TVs' rails** (option C);
  - **the TV's PIN ask before "Undo my changes" on a locked channel, in a running app** (unit-tested only);
  - **78e, 78d, 78f and 78h on the real TVs** (option C);
  - main's `locked` glue for the phone's search and lineup: no e2e locks the licence with a phone in;
  - the phone's typing on a real phone: its own keyboard and IME, a password manager filling the password box;
  - **the heartbeat over Cloudflare itself** (step 34); the latency of a key on a TV and over a real network;
  - the relay over `wss://`; **anything on Cloudflare itself** (no account until step 34);
  - the session's speed on a 2020 Samsung (up to six X25519 per handshake, in tweetnacl's JavaScript);
  - **the Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Open questions: does Samsung accept a server-made CheckValue (ticket Q7); `getSystemConfig`'s country format; page numbers as numbers; the real `payDetail` shape; whether `buyItem` needs `sso.partner`;
  - a Samsung purchase against the real server; Paymentwall's real SDK anywhere (75b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js and remote.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists, on the real TVs:** licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch; the lock card, the webOS Back from it, "Watch" from My teams under the lock; the native read of the Arabic strings; the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group; the licence worker and the companion worker on a real TV;
  - **earlier legs' lists, off the TVs:** prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database.
- **Migrations and deploys:** none in production. Definition of Done items 3–4 are N/A until step 34: `20261202120000_remote_codes` joins the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons (still true)
**This leg (268: 78w1's research; memory iptv-research-doc-method has leg 268 lines):**
- **Pin the fact that gates a vendor's eligibility before ranking.** The first ranking assumed a US, UK or UAE company. "Egyptian" ruled out Stripe, Checkout.com and Tap, and needed a sixth agent.
- **A vendor's silence on IPTV is not acceptance.** A merchant of record is the legal seller and refuses IPTV players (four ban them by name; 2Checkout bans live streaming). Rank by what competitors actually use (PayPal, Paymentwall).
- **One agent hunts the ban keyword across every provider's policy pages**, beside the per-provider agents. It caught FastSpring's "IPTV" line (on `fastspring.com/terms-use/`) that the per-provider agent missed.
- **Pages curl can't read from this PC:** canada.ca (refused), support.stripe.com (rendered by script), 2checkout.com and verifone.cloud (bot wall or a redirect to the docs home), nbr.gov.bh, paymob.com, paypal.com/eg. Use search excerpts and mark them UNCONFIRMED.
- **Two agents' downloads were refused by the auto-mode classifier.** Don't retry; mark the point UNCONFIRMED.

**Leg 267 (78i; memory iptv-relay-workerd-gotchas and mutation-script-windows have leg 267 lines), still true:**
- **Playwright's `page.on('websocket')` reports a dedicated worker's sockets** (the TV's companion worker) with `framesent`/`framereceived`: no wrapper is needed to see the TV's frames.
- **wrangler 4.163's log file (`WRANGLER_LOG_PATH`) has no request lines.** Its **local observability** has them: `POST <relay>/cdn-cgi/local/explorer/api/local/observability/query` with `{sql}` over `logs` (each request's URL line, `hibernatableWebSocket` and `alarm` events, the worker's console) and `spans`. It is on by default (not only for agents), persists in `--persist-to` across runs (scope by `ts_ms`/`start_ms`), and **writes a socket's request line only when that socket ends**.
- **A mutation group that mixes build and no-build commands:** a no-build mutant runs against `.next` built from the previous mutant. Rebuild clean first, and read each kill's failing check (78i's `t/also-plain` first died on the phone's leftover mutant).
- **A whole phone session takes about 1.2 s** in e2e: one 30 s room holds pairing, keys, typing, a search, the lineup and edits.
- **`e2e:web` specs now share `e2e/web-rows.ts`** (`withClient`, `everyRow`). The front block for a new `-api` spec is 10.243 (10.244 is 78i's), and IPv6 `2001:db8:78a9::/48` is 78i's.

**Leg 266 (78g, 78h), still true (memory iptv-ui-test-gotchas, mutation-script-windows and iptv-text-fit-check have leg 266 lines):**
- **Run the full unit suite before each commit that changes a shared state's shape.** `RemoteState.tvLang` broke `remote-code-entry.test.ts`, which builds a state by hand with `toStrictEqual`. Only the touched files had run, so 78h1's commit carried a red test until the pre-push suite. Write such expectations as `{ ...state, lang: 'ar' }`.
- **A screen-reader-only region with `overflow: hidden` and `nowrap` reads as `cut` in text-fit.** Use `.phone__sr` (`clip-path: inset(50%)` on a 1 px absolute box).
- **Tap targets are measured:** `smallTaps` in `fits()` (remote spec) and in `shot()` (`apps/web/e2e/support.ts`, `/p`). A short Arabic word on a button needs `min-width: 3rem`. New buttons on `/r` or `/p` fail e2e if under 47.5 px either way, unless hidden.
- **Holding a key in Playwright (Pixel 7):**
  - `page.mouse.move/down/up` gives pointer events;
  - `locator.dispatchEvent('pointercancel')` reaches `onPointerCancel`;
  - a keyboard's Enter click has `detail` 0;
  - hide the page with `Object.defineProperty(document, 'visibilityState', …)` plus a `visibilitychange` event, then `delete` it;
  - time the hold in the page to bound the count.
- **A focus effect must wait while its target is disabled** (the view's re-read), and act only when the focus is lost (`document.activeElement` is body or null).
- **`remote.key` returns a promise now**: the pad's repeat waits on it. Any new pad behaviour goes through `createKeyRepeat` (`down`, `stop`, `click(key, pointer)`).
- **Mutation:** give each page mutant its own e2e target (`build:web` plus one test is about 35 s, so 10 a call). Two lines guarding one state hide each other's mutants: test the order of events only one covers, and name the other equivalent. Read each CSS kill's output for the target's name.

**Leg 265 (78f2b), still true:**
- **A CSS modifier class goes after its base rule.** `.phone__button--danger` above `.phone__button` (same weight) lost, so Delete showed in the accent colour. Every test passed; only the screenshot showed it. **Look at every new screenshot before the PR**, and pin a colour that matters with `toHaveCSS`.
- **A favourites list's `total` is its key count, but its rows skip keys no source has**, so a re-read of a list asks one page more than the rows shown. A list's own rows carry no `fav` mark (`favs: null`).
- **The TV's held scope:** `play` and "Show more" use the held rows; only views' scopes (a source's groups, a group's channels, a list's channels) are held now. Any new read outside the view (like the picker's) must not replace it.
- **The page's actions take the shelf's rows:** `actionsOf(view, rows, index, total)` and `actEdit(view, rows, index, act)`. A test helper `at(row, index)` builds a rows array with the row at an index.
- **The remote spec's fake TV keeps favourites as data does** (`FakeList`, `applyFavourite`: data's refusals, a no-op is `refused`); `listRows` gives a list's rows from its keys. `actsFit` checks the pair of buttons in a form or the question.
- **Proving a TV fix end to end:** put the old line back in a script that restores it in `finally`, run the tv test by `file:line` (`-g "..."` through `cmd /c` finds no tests), and read the failure.
- **Mutation:** `line_of` by a title substring matched both the en and the ar test: pick words only one title has. A pattern that occurs twice needs a line of context; write those in a Write-tool script, since a heredoc turns `\\n` into a real newline.
- **A foreground `sleep N` is refused by the harness:** wait with `timeout 35 tail -f /dev/null`, or run a bounded until-loop in the background and wait for its notice.

**Leg 264 (78f2a), still true:**
- **Never list a mutant that makes an unbounded loop** (`r/edit-shift` resent an edit forever and got the run reaped). Run mutation groups in the foreground: unit groups in one call, page groups 8 a call (about 40 s a mutant). Before rerunning by name, `python -I -X utf8 artifacts/mutate<step>.py patterns`: a count of 0 means that mutant is still in the source.
- **The pad's Back from Settings lands the TV's focus on `live/header/5`**, not `live/rail/0`.
- **The re-read's design:** the controller hands the state its plan inside `edited`; `paging.opened` stops a re-read when a view opened since; an `edited` with nothing `saving` still marks the new view's shelves.
- **Rows are keyed by index**, so a moved row's `RowEdit` mounts fresh where it lands; the focus effect treats a first mount after a move as settled.
- **In the tv spec, `e2e/live-rows.ts`'s `rows` clashes with a local `rows`:** import it as `liveRows`. The rail's chips: `[data-testid^=chip-] .z-chip__label` through `stripIsolates`.
- **The remote spec's edit flows:** `Tv.editing` answers each edit; `null` leaves one unanswered (answer later with `tv.service.answer({ k: 'ack', re: tv.edits.at(-1)!.n, why })`).

**Leg 263 (78f1), still true:**
- **Data's channel `reset` drops every change, the lock too.** Any undo on a locked channel must ask the PIN (the TV's menu does) or refuse (the phone's `reset` answers `locked`).
- **`itemsByKey` serves hidden channels and leaves out locked ones while the session is locked.**
- **A group's order is every stored source's groups** (railEntries with `hidden: []`), once each by `groupId`. A phone's `move` refills only its source's slots.
- **A test of a chain of several async edits outruns a 20-microtask `flush`:** flush with a macrotask (`setTimeout(r, 0)`).
- **Waiting in Git Bash:** `timeout 35 tail -f /dev/null` or `python -c "import time; time.sleep(30)"`; `read -t 1 < /dev/zero` returns at once.
- **Write patch scripts with the Write tool into the job's tmp folder**; a Python `'''…'''` block inside a heredoc broke bash.
- **CI's `changes` job can sit queued about 8 minutes** before the other nine checks appear.

**Leg 262 (78e2), still true:**
- **`Player.show(index)` does nothing while the player is open.** Anything that plays a channel over the player goes through `watchFound` / main's `playPicked`.
- **CI's Linux font is wider than Windows' Segoe.** Reproduce with `.phone { font-family: Verdana, Tahoma, sans-serif }` for one local run (rebuild, restore, rebuild). Rows of labels: `grid-template-columns: repeat(N, minmax(max-content, 1fr))`. In e2e, check the wide path with `page.addStyleTag` letter-spacing.
- **`pnpm typecheck` begins with the root `tsc`, which checks the e2e specs:** run it after the last e2e edit.
- **An LTR number in an RTL row:** the gap goes on the sibling, the digits need `text-align: right` under `[dir='rtl']`.
- **A fixture row that carries every mark hides each mark's mutant:** assert each mark alone.
- **The remote spec's flows fit a 30 s room each**; a held read: `tv.lining = null`, poll `tv.lineups.at(-1)`, then answer by hand.
- **The tv spec's lineup data:** `LINEUP_GROUPS` in rail order ("18+ Test (lock check)" left out while locked); "Test News"'s numbers 1, 2, 10, 11.
- **A grep over `apps/`** hits huge wrangler map files: use `git grep -- apps e2e`.

**Leg 261 (78e1), still true:**
- **Reading every channel a screen lists:** `chunk()` drops hidden channels, so the lineup reads `items(refs)` over every slot; the TV's number is `item.chno ?? place+1`.
- **A lazy file may import only main's modules, or its own.**
- **A `play` routed through two routers answers after a later request's:** companion tests that pin answer order sort by `re`.
- **The GitHub outage recipe:** one close and reopen, then bounded polls.

**Legs 260–252, still true:**
- **A JSX mutant like `{false ? (<A/>) : (...)}` can die on `next build`'s type check**, not on behaviour: read a fast kill's output.
- **A fake with one state hides the wiring:** give fakes a mutable state and test each case.
- **`display: block` on a row of buttons still shows them side by side:** check widths, not only the same y.
- **The page's last mutant leaves `.next` built from it:** `pnpm build:web` again after a page group.
- **A phone's Arabic query in e2e:** `fill` one prefix at a time.
- **Rebuild `.next` after every page or CSS change before e2e:web.**
- **The phone page's CSS:** `.phone__button` sets `width: 100%`; placeholders are cut at 320 px and text-fit doesn't measure them; add a layout check at 412 and 320 px for any new row.
- **Typing in the page's e2e:** `pressSequentially` types at the start of a set value (press `End` first).
- **`keyboard=own` in tv-project e2e:** onboard without it, then `page.goto('/?<query>&keyboard=own')`.
- **Mutation:** a mutant adding a second key to an object literal is a no-op; a survivor nothing can observe is dead code; a mutant that stops clearing a re-arming timer multiplies the fake timers (run it alone).
- **A new text frame from a client breaks every fake socket whose `send` wraps its argument in `new Uint8Array(...)`.** Grep `send(data` first.
- **e2e:web's relay rooms last 30 s; the phone page allows 16 pending requests** (edits count among them).
- **`verify:engines` after a change to relay-check or the companion worker:** `pnpm build:tv` first.
- **Pick one e2e test by `file:line`** (the mutation scripts find it by title with `line_of`). Read the control's verdict before trusting any kill.
- **vitest's CLI filters are substrings of a file's path** (`test` matches every file).
- **A phone's key goes straight to a navigator, never as a synthetic `KeyboardEvent`.**
- **The TV app's package is `@lablo/app-tv`.** No outer `timeout` around a mutation script.
- **`grep -P` fails in this Git Bash.**
- **A Node-side POST to the web server keys its rate limit on `x-forwarded-for`**, the relay's opens on `cf-connecting-ip`.
- **The TV's relay calls in e2e:** `page.route(REMOTE_RELAY_ORIGIN + '/v1/rooms')`; `route.continue` with `cf-connecting-ip`; `route.fulfill` 429/503 needs `Access-Control-Allow-Origin: *`.
- **`ENGLISH` has three parts.** New remote words on the TV go in `en-remote.ts` and `ar.ts`; the phone page's in `apps/web/src/phone/catalog.ts`.
- **Local `wrangler dev` passes `cf-connecting-ip` through:** TEST-NET and 2001:db8:: values only.
- **e2e:web starts four servers** (3101, Vite 5393, 3102, `wrangler dev` 8790): stop `pnpm relay:dev` first.

**Legs 251 and earlier, still true:**
- Phone browsers keep the relay's close codes. Chromium's Local Network Access: a socket to 127.0.0.1 from a non-loopback page fails with 1006.
- A room id in tests is a real 16-byte base64url (`'R'.repeat(21) + 'A'`); T is 43 characters.
- An unresolved-promise mutant costs 30 s per test: use race helpers.
- **Tests and lists:** `test/rights-names.test.ts` scans tracked files only (run it after `git add`); a new schema module stays out of protocol's index; `e2e:web` specs are listed in both Playwright configs and in `changes.mjs`.
- **Patch scripts:** Write turns backslash-u escapes into raw characters.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js; probe new TV files with `artifacts/babel-polys69d.ts`.
- **Background work gets reaped while the session is idle:** CI pollers, e2e and mutation runs belong in bounded foreground calls; the unit suite: `pnpm exec vitest run --maxWorkers=3`.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create (then ~30 s); private right after the merge (then ~20 s before the next git call). A branch push alone triggers no CI.
- **10 checks**; a run takes ~17–28 min.
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`; the `tv-data-engine-extras` setBusy race; text-fit's resumed-player Back, its live-preview step, and text-fit at XX:59; an artifact upload's ECONNRESET; the media job's font and ffmpeg installs.

**The shell on this PC:**
- Heavy work one at a time; `--workers=1` for the remote and tv projects; a Bash call is capped at 10 minutes. Check free memory before a heavy run (PowerShell `Get-CimInstance Win32_OperatingSystem`; 4.9 GB physical free at the end of leg 265).
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (and `WRANGLER_SEND_METRICS=false` for wrangler runs).
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`), no `rev`, no `grep -P`. No prettier in the repo (eslint only).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` (or `-F <file>`) with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:**
  - no secrets, TV binaries, certificates, addresses or personal data (test addresses: TEST-NET and 2001:db8:: only);
  - env names only, and made-up test secrets;
  - no team, league or broadcaster names (the rights-names test);
  - vendors' SDKs and their test keys never go in the repo;
  - **Samsung's DPI security key never goes in the TV app or the repo**.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each of these needs Omar's one-word OK: a deploy, a production migration, a store submission, a bucket setting, **a Cloudflare account action or `wrangler deploy`**, a production data write. A local dev migration or `wrangler dev` is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).
- **Peer sessions** may relay Omar's decisions (memory relay-peer-session-decisions): verify their claims in the code, make them RELAY steps, and reply to the `from=` address only when asked or on a conflict.

## Open decisions and gates
- **Leg 268's record** (RELAY 78w1; doc 05 §8, §10, §10.1):
  - **Omar's pick:** Paymentwall for the website, through the same account as the LG, with the Egyptian company filing the Gulf VAT;
  - **the fallback:** PayPal Egypt;
  - **ruled out for an Egyptian company:** Stripe (Managed Payments too), Checkout.com and Tap; Paddle, FastSpring, Lemon Squeezy and Polar ban IPTV; 2Monetize is a likely refusal (a free side application at most).
- **Leg 267's calls** (RELAY 78i's "Refined in leg 267"): 78i is a proof, with no product change; the relay's "logs" are its local workerd record and wrangler's log file (Cloudflare's own logs wait for step 34, where observability stays off); the e2e covers the QR in English and the typed code in Arabic.
- **Leg 266's calls** (RELAY 78g and 78h's "Refined in leg 266"; ADR-017; reversible until 78 ships):
  - **78g not built:** no channel order inside a group (favourites lists meet the need); if Omar wants it, a bounded ordered prefix per group;
  - **the page keeps the phone's language**, not the TV's; the TV's marks only the TV's own words (the box's label);
  - **a typed-code phone isn't handed T after "Allow"** (decision 12: the typed code always asks);
  - a hold repeats the arrows and CH −/+ only, at 400 ms then every 150 ms, each after the last one's answer; a tap is one key;
  - "Saved on your TV." is read once per edit (cleared by the next one sent or a new view); a refused edit keeps its alert note;
  - every tap target 48 px on `/r` and `/p`.
- **Leg 265's calls** (RELAY 78f2b's "Refined in leg 265"; ADR-017's "A phone's edits"; reversible until 78 ships):
  - Delete asks first, as the TV does, with the focus on Cancel and Delete in the danger colour;
  - "New list" under home's lists while there are fewer than 20; the page makes the id as the TV does;
  - "Add to a list" is a group's channel's first action; its picker reads the lists each time it opens; its "New list" makes the list with the channel in it;
  - **a refused add can't say which** (already in that list, or the list full), since the phone doesn't see a list's keys;
  - a list's channel moves to the neighbour row's place in the keys; "Move down" only while the next row is on show;
  - **the TV reads the lists and the sources whole and never holds them** (the Cancel focus went to the action used in 78h).
- **Leg 264's calls:** 78f2 split by what is edited; a 48 px pencil at each editable row's end, the actions under the row, forms in their place; empty is `null` only for an edited channel; the value on show sends nothing; Arabic digits count; one edit at a time; the view read again in place; a move keeps its actions on the moved row; the note under the actions.
- **Leg 263's calls:** 78f split into the TV's side and the page; no protocol change; **lock stays off the phone**; a phone's `reset` of a locked channel is `locked`; **the TV's "Undo my changes" on a locked channel asks the PIN**; a group's `move` refills its source's slots; a move to its own place is `refused`; the licence's lock lets edits through; edits run one after another; a saved edit drops the lineup's held rows.
- **Leg 262's calls:** a third tab "Channels"; home lists the favourites lists, then the sources; marks as words; "Show more" per scope; "Try again"; the tab keeps its view; one queue for the search's and the lineup's pages; a phone's pick closes an open player first.
- **Legs 261–254's calls** (ADR-017) and earlier legs' calls stand: the lineup's views and pages of 100; the phone's search pages of 50; the TV's focused field and passwords never sent; the heartbeat's 30 s and 10 s; T2 and "Allow"; the `RemoteCode` table, a code's 10 minutes, its limits, **78y3's cap of 50 live rooms per address** (Omar said "generous, more than 20"; he can name another number); the yellow key; a taken phone stays for the app's life.
- **Omar's decisions 10–13** are steps 78w, 78x, 78y1–78y3 and step 34's cost guard.
- **Gates waiting on Omar, later:** Paymentwall's answers to 78w1's four questions; 78x1's question about TVs whose platform gives no ID; step 34 (accounts and keys, every deploy and production migration).
- **The store tickets** (`docs/store/payments-questions.md`) are unanswered: Samsung's has 7 questions (Q7: may our server make the CheckValue?); both have Q3 ("a licence bought elsewhere"), which gates 78w4's QR.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done. Steps left open for their remaining sub-steps: 69 (69g), 75 (75b), 76 (76b), 78 (78g–78j, 78w, 78x, 78y).
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **78w1, the website's payment company (reading, about 10 min):**
   - `docs/research/05-web-payments.md` §2 (the answer in short), §10 (an Egyptian company) and §10.1 (why 2Monetize is a long shot);
   - RELAY 78w1's last block: your pick and **the four questions for Paymentwall**. Add them to the LG ticket in `docs/store/payments-questions.md`, or send them to Paymentwall's sales team:
     - Do you sign an Egyptian company?
     - What are your fees?
     - Does the widget ask the buyer's email itself when we send none?
     - May one account serve both the LG app and the website?
2. **The two store tickets were due 3 Dec** (paste from `docs/store/payments-questions.md`). Samsung's ends with Q7; both Q3s decide whether the website QR (78w4) may show on that store. Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?". **The Samsung Partner application was due 1 Dec.**
3. **78i, no plaintext through the relay (desktop, about 1 min):** `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/relay-no-plaintext.spec.ts --headed --workers=1` (stop `pnpm relay:dev` first). It prints `[78i en] the session took … ms`. To see what the relay itself recorded, while e2e:web's relay runs (or under `pnpm relay:dev`): `curl -X POST http://127.0.0.1:8790/cdn-cgi/local/explorer/api/local/observability/query -H 'Content-Type: application/json' -d '{"sql":"SELECT level, message FROM logs ORDER BY ts_ms DESC LIMIT 20"}'`. Read ADR-017's "What the relay never sees" › "Proven (step 78i)".
4. **78h, the phone page's finish and a held key (desktop):**
   1. Quickest: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=remote --headed --workers=1 -g "QR link: waiting"` (stop `pnpm relay:dev` first; about 30 s: the hold's checks at the end of the pad part). Or the screenshots `artifacts/screenshots/remote-*-<412|320>.png` (every button 48 px or more).
   2. By hand: runbook web.md, "Try the TV's side by hand", steps 15 (focus and the screen reader) and 16 (a held key), after steps 1–3. **On a real phone if you can:** hold DOWN (does 400 ms then 150 ms feel right?), a long press (no menu?), and TalkBack/VoiceOver after a Save.
   3. A native read of `remote.editSaved`: «تم الحفظ على تلفازك.».
   4. Is it right that the page keeps the phone's language (not the TV's), and that a typed-code phone is asked again after a reload?
5. **78f2b, the phone's favourites lists (desktop):**
   1. Quickest: `pnpm build:web`, then `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts -g "step 78f2b" --headed --workers=1` (stop `pnpm relay:dev` first; about 40 s for both languages). Or look at the screenshots: `artifacts/screenshots/phone-remote-<en|ar>-edit-(picked|lists|lists-tv).png` (the phone and the TV's rail) and `remote-edit-(list|list-name|list-delete|list-new|picker|picker-new|…)-<en|ar>-<412|320>.png`.
   2. By hand: runbook web.md, "Try the TV's side by hand", step 14, after steps 1–3.
   3. A native read of the Arabic in `apps/web/src/phone/catalog.ts`: `remote.addToList` … `remote.listRemove` (10 words).
   4. Is it right that "Add to a list" can't tell "already in that list" from "the list is full" (one line says both), and that Delete asks first?
6. **78f2a, the phone's edit controls for groups and channels:** `-g "step 78f2a"` in the tv project as above, or `phone-remote-<en|ar>-edit-(groups|channel|tv).png` and `remote-edit-*.png`; runbook web.md step 13; a native read of `remote.edit`, `remote.groupHide`…`remote.editLocked` (20 words). Is it right that a phone can't undo a channel the PIN guards, and that every edit control waits while one edit is saved and the view is read again?
7. **78f1, the phone's edits on the TV:** `pnpm exec vitest run apps/tv/src/remote/phone-edits.test.ts apps/tv/src/remote/companion.test.ts apps/tv/src/settings/channel-edit.test.ts` (about 20 s). **The TV's behaviour change, by keys** (`pnpm dev`, a parental PIN set and a channel locked): Settings › "Channels" → the locked channel → "Undo my changes" now asks the PIN first. Is it right that **a phone can never lock or unlock**, and that a phone's edits still go through while the licence's lock holds?
8. **78e2, the phone's Channels tab:** `-g "step 78e2"` in the tv project, or `phone-remote-<en|ar>-lineup*.png` and `remote-lineup-*.png`; runbook web.md step 12. Is it right that the phone lists hidden groups and channels (marked "Hidden"), and that a tap plays at once over whatever the TV shows?
9. **78e1, the lineup's TV side (no UI):** `pnpm exec vitest run apps/tv/src/remote/phone-lineup.test.ts apps/tv/src/remote/companion.test.ts apps/tv/src/lazy/remote-file.test.ts`. Read ADR-017's "A phone's lineup".
10. **78d, search on the phone:** `-g "step 78d"` in the tv project, or `phone-remote-<en|ar>-search*.png` and `remote-search-*.png`; runbook web.md step 11. Does 50 rows then "Show more" suit a phone?
11. **78c, the phone's keyboard:** `-g keyboard` in the tv project, or `phone-remote-<en|ar>-typed(-tv).png` and `remote-type-*.png`; runbook web.md step 10. Is it right that the phone never sees a stored password?
12. **78b2, the heartbeat and a key's latency:** `-g latency` in the tv project prints a `[latency]` line. Is pinging every 30 s (and dropping after 10 s without a pong) right for a phone on mobile data?
13. **78b1, the pad:** `-g by.its.QR --headed` in the tv project, or `phone-remote-<en|ar>-pad.png` and `remote-pad-*.png`; runbook web.md step 9. Is a pad without Home right?
14. **78a2b and 78a2a, the typed code:** `-g typed.code` in the tv and remote projects, or `phone-remote-<en|ar>-typed-*.png`, `-allow-*.png` and `remote-code-*.png`; runbook web.md steps 7 and 8. Is a new code every 9 minutes right? If 50 live rooms per address (78y3) isn't the number you want, say which.
15. **78a1, the TV's "Phone remote":** `pnpm exec playwright test -c playwright.web.config.ts --project=tv e2e/phone-remote-api.spec.ts --headed --workers=1` (about 4 min), or `artifacts/screenshots/phone-remote-*.png`; runbook web.md steps 1–6.
16. **77e, abuse and load:** runbook `docs/runbooks/relay.md`, "Abuse and load"; `pnpm load:relay` (about 30 s); `pnpm test:relay` (about 75 s).
17. **77d2, the remote page `/r`:** `pnpm exec playwright test -c playwright.web.config.ts --project=remote --headed --workers=1` after `pnpm build:web` (about 3 min). Is 12 h the right life for a phone's seat key?
18. **77d1–72c:** the commands in earlier handovers (`git show 9dd3dde:HANDOVER.md`, "Checks for Omar" 4–13).
19. **Earlier legs' lists:** 72b's keys; 72a–71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
20. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen, "Add a TV", a reinstall keeping the licence;
    - **the phone remote:** the yellow key on each remote; the QR scanned by a real phone across the room; the typed code and "Allow"; the pad's keys moving the TV; the phone's typing closing each TV's own keyboard; **a phone's search and Channels taps playing on each TV, over the open player too; a phone's edits (groups, channels, favourites lists) showing on each TV's rail and lists**; the companion worker; a key's latency on each TV;
    - Paymentwall's sandbox on the LG (75b) and Checkout's staging zone on the Samsung (76b);
    - a typed Lablo code's scrypt time on each TV; the relay handshake's time on each TV.
21. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets (due 3 Dec; Samsung's with Q7; both Q3s gate the website QR);
  - the publishing company (**Egyptian**, Omar 2026-12-03) and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - **Vercel: confirm the plan on Vercel's own pricing and terms pages first** (decision 13: Hobby is for personal, non-commercial use; likely Pro, about US$20 a month).
    - **the Vercel names:** `DATABASE_URL`; `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`; `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`; `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`; `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`; `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`; **`LABLO_RELAY_ORIGIN`** (the relay's https origin, a build value; the Vercel build fails without it).
    - **a Cloudflare account for the relay (step 77):**
      - **the Workers Paid plan** (US$5 a month), billing notifications, and **a spending limit of US$15 a month above the included usage** (decision 13);
      - "Pseudo IPv4" off on the relay's zone;
      - **step 78y3's cost guard (50 live rooms per address) merged before the first deploy** (decision 12);
      - a custom domain or route (`workers_dev: false`), and the rate-limit namespace ids (7701 and 7702 must be unique in the account);
      - then `wrangler deploy` from `apps/relay`, with his word;
      - **after that, the relay's production host goes into `tv-defines.config.ts`'s `PRODUCTION_RELAY_BASE` and Vercel's `LABLO_RELAY_ORIGIN`.** Until then `PRODUCTION_RELAY_BASE` is null and the store build's phone remote points at the dev relay.
    - **Paymentwall's setup** (the LG, and the website once Paymentwall answers 78w1's questions): the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3; the products `LABLO_PASS_1Y` and `LABLO_LIFETIME`, with prices per region; the custom pingback parameter `REVENUE_PAYMENT`; Evaluation Mode for the sandbox; the same public project key in `tv-defines.config.ts`'s `PAYMENTWALL_PROJECT_KEY`.
    - **the production config's `licence.tokenKeys` = `LABLO_LICENCE_KEY`'s public key.**
    - He puts the values in Vercel and in a file outside the repo himself (never `apps/web/.env`).
  - **When Samsung answers Q1 (Checkout for this seller):** `SAMSUNG_CHECKOUT` in `tv-defines.config.ts` turns on.
- **At the LG TV:** turn on Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy (the Buy screen says "a refund within 14 days"), the DMCA agent;
  - a household's data deletion (licence.md case 6);
  - **the consent screen's new line (decision 11): refusing the TV's ID means no free trial, in en and ar;**
  - **the website sale (decision 10): the web checkout's terms and the paid codes;**
  - **the Gulf VAT** (doc §6, §10):
    - with Paymentwall, which is not a merchant of record, the Egyptian company registers for VAT from the first consumer sale in Saudi Arabia (15%), Oman (5%), Bahrain (10%) and the UAE (5%);
    - Paymentwall's terms leave tax to the merchant, so the LG's in-app sales may create the same duties;
    - Egyptian VAT on licences sold to consumers abroad (the tax authority's "zero-rated exports" line covers business buyers);
  - the privacy text must name:
    - funnel telemetry (with the trial's start and the lock); the chosen city; the licence's per-TV id and its consent wording; on the LG, Paymentwall's own payment screens and script;
    - **the relay (Cloudflare):** it sees addresses for rate limits (IPv6 counted by its /64) and sealed frames only; the phone page keeps a random seat key per room in the browser's storage for 12 h;
    - **the typed code:** our server keeps the code's hash, a room id and a public key of the TV's (T2, made per room) for 10 minutes, and the TV registers a new one every 9 minutes while its QR shows;
    - 78y3's per-address object will be named by a keyed hash of the address;
    - **a phone's keys, typing, searches, lineup reads and edits go to the TV sealed, and only the TV reads them. The TV tells the phone** the focused field's label and text (never a stored password's), the names, kinds and groups of what its search finds, and its sources', lists', groups' and channels' names, numbers and marks; **a phone can change the TV's favourites lists (make, rename, order, delete, add and remove channels), hidden groups and their order, and its channels' names, numbers and hiding (78f; never a lock; all on the page since 78f2b).**
  - Also to cover: ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit (78y2 moves one row to another country).
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **One hundred and twenty-two CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidates 94–99** (legs 239–244): `git show 511accf:HANDOVER.md` (grep "Candidate").
  - **Candidates 100–104** (legs 245–250): `git show f045eb8:HANDOVER.md` (grep "Candidate").
  - **Candidates 105–107** (legs 251–253): `git show 9dd3dde:HANDOVER.md` (grep "Candidate").
  - **Candidate 108 (leg 254):** `git show 4c0f952:HANDOVER.md` (grep "Candidate 108").
  - **Candidates 109 and 110 (legs 255, 256):** `git show 66cc02d:HANDOVER.md` (grep "Candidate 109", "Candidate 110").
  - **Candidate 111 (leg 257):** `git show 9abd2f4:HANDOVER.md` (grep "Candidate 111").
  - **Candidate 112 (leg 258):** `git show 223c29d:HANDOVER.md` (grep "Candidate 112").
  - **Candidate 113 (leg 259):** `git show 8d7543c:HANDOVER.md` (grep "Candidate 113").
  - **Candidate 114 (leg 260):** `git show d446d56:HANDOVER.md` (grep "Candidate 114").
  - **Candidate 115 (leg 261):** `git show 14e1382:HANDOVER.md` (grep "Candidate 115").
  - **Candidate 116 (leg 262):** `git show 9ad53a3:HANDOVER.md` (grep "Candidate 116").
  - **Candidate 117 (leg 263):** `git show 2607420:HANDOVER.md` (grep "Candidate 117": phone edits only through `ProfileEdit`; a phone never locks or unlocks).
  - **Candidate 118 (leg 264):** `git show 161fa00:HANDOVER.md` (grep "Candidate 118": no loop-making mutants; mutation groups in the foreground; the `patterns` check after a reaped run).
  - **Candidate 119 (leg 265):** CLAUDE.md's UI lines: look at every new screenshot before the PR (Delete's wrong colour passed every test and showed only in a screenshot), and pin a colour that carries meaning (danger, focus) with a computed-style check; a CSS modifier class goes after its base rule.
  - **Candidate 121 (leg 267):** CLAUDE.md's mutation lines: a mutant's kill counts only after reading which check failed; in a group where some commands rebuild and some don't, rebuild clean before a no-build mutant (a leftover built mutant gave a false kill).
  - **Candidate 122 (leg 268):** CLAUDE.md's research lines:
    - in vendor research, pin the facts that gate eligibility (the seller's country) before ranking;
    - rank by evidence that a vendor accepts businesses like ours (what competitors actually use) above a policy's silence. 2Monetize was first ranked on "names no IPTV ban", and Omar's pushback was right.
  - **Candidate 120 (leg 266):** run the project's whole unit suite before each commit, not only the touched tests (a new state field broke a hand-built state test in another file, and the commit carried it red until the pre-push run).
