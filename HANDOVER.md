# Lablo IPTV: relay leg 498 opening prompt (written 2026-12-12 by leg 497)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`.
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (section 2's first item is the admin desk's, added by leg 497).

## Git state to expect
- **PR #22 is open and armed** (step 94b, the whole find and support desk): head `99172044`, `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`. The repo is public until the watcher merges it or it fails. `python "C:/Users/Omarm/.claude/skills/relay/relay.py" pr --run iptv-20261101-214120` shows its state.
- Locally the branch has one more commit, this handover's (`docs/…handover`), not pushed. Push nothing else until #22 is merged.
- `git -C "<wt>" status` is clean apart from gitignored paths. `apps/admin/.next` holds a clean build of `99172044` (from `verify:admin`).
- **Production:** migration `20261212120000_lablo_admin_desk` is applied (2026-12-12 17:44 UTC) and checked by query: `lablo_admin` has DELETE on 8 tables, the 6 column grants, SELECT on all 17 tables. Don't run it again.

## When the PR notice arrives
- **Merged:**
  1. `git -C "<wt>" fetch` and merge `origin/main` into the branch (merge commit), then push the branch only after checking that no PR is open.
  2. The live check: `curl -s -o /dev/null -w '%{http_code}' https://joudy.lablo.net/` with no Access token must answer 403; `https://lablo.net/v1/health` must answer 200 with the database up.
  3. Log it in RELAY.md under 94b4's "Then:" line (`RELAY.md` around line 3962) and in the progress log, commit.
- **Failed:** read the failed job's log (memory `iptv-ci-media-ffmpeg-apt.md` lists the known flakes). A real failure gets a fix in the PR: scan (`node .github/scripts/secrets-scan.mjs origin/main..HEAD`), flip public, push, arm again with the same `relay.py pr` flags. Don't change the migration file: it is in production.
  - A failure in the `admin` job on the desk test's household page (`chrome-error://`, leg 495's local hang) is a flake item (CLAUDE.md, decision 3). A failed desk test also fails the later walk tests (the recovery codes are chained): one bug, not three.

## Next step after the merge: 94c
- `RELAY.md`: grep `94c. \*\*TVs, countries, blocking and abuse` (about line 3970) and read that block. It is 5-6 legs and has no part split yet: split it into legs first (as 94b was split in leg 490: parts with done-when lines), and run the `plan-reviewer` agent on the split (it touches production data and permissions), folding its findings in as **Review** lines.
- Spec: `docs/design/admin-panel.md`, its TV, country and blocking sections.

## Open items for Omar (carry forward)
- All listed in his checklist, section 2's first item: the panel's optional mail and R2 values in Vercel's `lablo-admin`, a spare passkey, what to press after the merge, and three choices Claude made (the panel's mails skip the day meter; Claude's ar/fr/es reply templates need a native review; an erase also deletes the buyer emails of its orders).
- Not checked: a legal retention rule against erasing a household's licences (for the lawyer brief).
- Other open items: `LABLO_WEB_PRICES`, the lawyer brief, the Arabic `$US 24.99` display, the Samsung follow-up ticket, step 42's 8 h LG soak, native reviews of fr/es, Paymentwall's reply. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation is pending. Legs are capped at 700; leg 498 is next.

## Gotchas from leg 497
In memory `iptv-admin-panel-build-gotchas.md`, "Leg 497": the panel's own `not-found.tsx` (Next's default 404 breaks the CSP), refusal audit rows with a null target, recovery code [3] for the 94b4 walk test, `E2E_MAIL_SECRET`, how the walk spots `router.refresh()`, and the production grants script `artifacts/497-tools/prod-94b.cjs`.
