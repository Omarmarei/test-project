# Lablo IPTV: relay leg 667 opening prompt (leg 666, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #75 (98f2) is merged and live; 98f2, 98f and 98 are ticked**, the audit file says merged. No PR is open. The repo is private.
- **Committed on the branch, not pushed, not in a PR:** 99b (`264c058f`, done), 99a's policy and its spec (`f8a13223`), and the plan and handover docs. The tree is clean. No migration.
- Green on these commits: lint, typecheck, the unit suite (23,711), `build:tv`, `e2e/content-policy.spec.ts` (7). `tv-bundle` (14) was green under the policy before `blob:` left `media-src`; run it again.

## Next, in order
1. **Finish 99a** (`RELAY.md`, grep `99a`: "Left, in order"). Its one PR ships 99a and 99b together.
   - **The old engine:** `watchErrors` in `tools/engines/src/scenario.ts:416-445` gives console errors only when there were no exceptions, and ignores app logs. A refusal ("Refused to … Content Security Policy") must fail a walk. The header of `e2e/content-policy.spec.ts` already says the walks do: make it true. Look first at what Chromium 68 sends for one (`Console.messageAdded` with source `security`, or `Log.entryAdded`), and for one inside a Blob worker. Add one seed in `tools/engines/src/variants.ts:167-185` style: the page's policy made too tight for the app. Then `pnpm build:tv` and `pnpm verify:engines --self-test` in full (start Docker Desktop).
   - On 68, probe AVPlay's bare `<object type="application/avplayer">` under `object-src 'self'` and `'none'`, as the spec does on today's Chromium.
   - Mutants (the list is in the plan), docs (`docs/runbooks/tv-build.md` step 7, architecture.md, 75b in `RELAY.md`), the named e2e, the PR with `--min-checks 20`.
2. **Then nothing is left that needs neither Omar nor a TV.** The plan's next items are TV checks (41, 42, 66g, 67e, 69g, 79f, 80i, 81h, 96g5, and the new 99c), "only when Omar says a TV is on". End that leg as needs-you with: the report (`Lablo-docs/security/report-2026-12.md`, Vercel's firewall steps first), its two questions, and whether the TV checks may start. **99c comes first among them, before any store package:** a wrong policy is a black screen. The LG answered on the network on 2026-12-16 at 08:40Z; no check was run on it.

**RELAY.md, this file, commits, PR titles, test names and docs say nothing about what the audit found:** say what the code now does.

## For Omar
- **The security audit is finished and everything it fixed is live on lablo.net** (the TV's part goes with the next TV package). Its report: `Lablo-docs/security/report-2026-12.md`, one page. It starts with Vercel's firewall steps (about 3 minutes), then Cloudflare's.
- **Two questions in it** (also `omar-checklist.md` §2, first entry); nothing waits on them:
  1. Cloudflare Workers Paid, US$5 a month: (a) before the beta, with Neon (recommended), (b) at the first sale.
  2. Should the TV ask "Did your own TV show this code?" when a backup code is typed: (a) no, keep the warning (recommended), (b) yes.
- **Before the beta:** remind him of Neon Launch (he said yes).
- **`omar-checklist.md` §2, still waiting:** one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item).
- **If Samsung refunds a sale by mistake:** make one code on `/batches` and send it to the buyer.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy, the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía", 98e1's words on the phone page (`mine.*`, `form.mine`, `sub.sent`), and 98f2's (`restore.own`, `backup.codeBody`, `remote.typeOn`, `remote.typePassword`).
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes waiting for the PR
- Both TV builds now refuse whatever the policy doesn't name. Proved in desktop Chromium only; Chromium 68 and the real TVs are still to do.
- An LG build with a Paymentwall key gets a wider policy by itself, never tried against their real script.
- On an Arabic TV the four code fields open on Latin letters.
