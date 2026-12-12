# RELAY archive: phase-18-appearance-growth-and-languages

Finished steps of this section, moved here unchanged from RELAY.md. Each keeps its one-line entry there.

- [x] 84ci. **CI: the media job's ffmpeg without the slow apt download.** **Done in leg 396: PR #398, merge `b884c3e`**, CI run 47893748100 12/12 on attempt 2 (attempt 1's only failure was text-fit's XX:59 trap in e2e 3/3, both large-text runs ending at 19:00:00 UTC on `guide/grid/0`). Omar, 2026-12-07 (leg 395's tab), asked why legs 393-395 took 64-88 minutes; of the fixes offered he answered **1: add it next, before 85a**. Do this step first.
  - **Built in leg 396 (option (a), the `.deb` cache; Ubuntu's exact ffmpeg kept):**
    - **Measured first:** on PR #397's slow run `apt-get update` took 1 s; the 62.8 MB of packages took 17.6 min. So only the packages are cached.
    - **`.github/actions/ffmpeg-debs`** (composite):
      1. `apt-get update`;
      2. `--print-uris` plans the files apt would fetch (names, sizes, checksums, sorted), and their hash is the key `ffmpeg-debs-<16 hex>`;
      3. `actions/cache/restore` (restore-keys `ffmpeg-debs-`);
      4. the cached files go into `/var/cache/apt/archives`, and `--download-only` fetches what's missing;
      5. the folder `~/.cache/ffmpeg-debs` keeps exactly the planned files;
      6. `actions/cache/save` at once, on any miss.
    - **ci.yml's media job:** the action, then "Install ffmpeg" with no update.
    - **`.github/workflows/ffmpeg-debs.yml`** refills main's copy on each push to main, by hand, and on a PR that changes it. A PR's cache is scoped to `refs/pull/N/merge`; PRs read main's.
    - **Tests:** `test/ci-changes.test.ts`, 3 tests: the order; the same two packages in plan, fetch and install; the refresh on main and one folder.
    - **Docs:** the mock's runbook ("Validation").
  - **Checked:**
    - An ubuntu:24.04 container ran the action's own run blocks:
      - a miss cached 198 files, and the install needed 0 B;
      - a fresh container restored 198, fetched 0 B, same key.
    - Mutation (`artifacts/mutate84ci.py`, the list first): 9/9 killed, each by its own test, and the control survived.
    - Unit 535 files, typecheck, lint.
    - **CI attempt 1, both misses:**
      - media: action 14 s, install 15 s (a fast mirror that time);
      - the ffmpeg-debs job: 10 min 15 s at 102 kB/s (the slow mirror). Its save was refused as a duplicate of the same key: a notice, not a failure.
    - **Attempt 2, both hits:**
      - media: action 0.1 min, install 0.2 min, 87 files, "Need to get 0 B", the same ffmpeg 6.1.1-3ubuntu5, `verify:media` 9.1 min;
      - the ffmpeg-debs job: 0.8 min, of which `apt-get update` was 48 s.
  - **Main's copy is not filled yet:** a GitHub Actions incident ("Disruption with GitHub Actions", 2026-12-07 ~19:26 UTC). The merge's push started no run, and a manual `gh workflow run ffmpeg-debs.yml --ref main` (run 47900720955) stayed `queued` with no job. Both cancel calls were refused ("completed", then 409 "has not been queued yet"), so it was left: if it ever runs, it fills main's copy in about a minute of private minutes. The repo went private at ~19:45 UTC. So 85a1's PR may miss once on its first media run. Its merge's push run (or `gh workflow run ffmpeg-debs.yml -R Omarmarei/test-project --ref main` while public) fills it. Check with `gh api repos/Omarmarei/test-project/actions/caches --jq '.actions_caches[] | "\(.key) \(.ref)"'`: a key on `refs/heads/main`.
  - **Why:** `.github/workflows/ci.yml` line ~421, "Install ffmpeg" (`apt-get update` + `apt-get install ffmpeg fonts-dejavu-core`), crawls on azure.archive.ubuntu.com: 17.7 minutes on PR #397's first run, so the job's 30-minute cap cut `verify:media` (memory iptv-ci-media-ffmpeg-apt: the same since leg 62, many reruns).
  - **The change:** get the same tools without the apt mirror's download on most runs. Options, pick by measuring: (a) cache the downloaded `.deb` files (`actions/cache` on a folder of debs keyed by the runner image and the package list, installed with `dpkg -i` or apt from that folder, falling back to apt on a miss); (b) a pinned static ffmpeg build cached by `actions/cache`. Keep what the media tests need: libx264, libx265, drawtext with the DejaVu font, ffprobe. Mind the step after it: "Cache the generated media" keys assets by their ffmpeg arguments, so a different ffmpeg build must not silently reuse assets made by another (add the version to the key if the build changes).
  - **Done when:** the media job is green on two CI runs, its ffmpeg step under 2 minutes on a cache hit (read step times with `gh run view <run> --json jobs`), `verify:media` unchanged; test/ci-changes.test.ts and runbooks follow if they name the step; memory iptv-ci-media-ffmpeg-apt updated.
