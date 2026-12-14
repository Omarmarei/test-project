import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Vercel builds only `main` (Omar, 2026-12-13, leg 548): every push to a relay branch used to build
 * a preview of both projects, and those builds spent the Hobby plan's 100 deployments a day that a
 * merge's production deploy needs ("Deployment rate limited — retry in 24 hours" on PR #33's merge).
 *
 * Vercel's rule (docs/project-configuration/git-configuration): keys are minimatch patterns, "if a
 * branch matches multiple rules and at least one rule is `true`, a deployment will occur", and an
 * unmatched branch deploys. `**` matches across `/` (relay branches are `relay/<run>`), so only
 * `main` deploys.
 */

const MAIN_ONLY = { '**': false, main: true };

describe('Vercel deploys only main (both projects)', () => {
  for (const app of ['apps/web', 'apps/admin']) {
    it(app, () => {
      const config = JSON.parse(readFileSync(new URL(`../${app}/vercel.json`, import.meta.url), 'utf8')) as { git?: { deploymentEnabled?: unknown } };
      expect(config.git?.deploymentEnabled).toStrictEqual(MAIN_ONLY);
    });
  }
});
