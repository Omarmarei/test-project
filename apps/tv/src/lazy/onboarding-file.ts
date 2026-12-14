import type { OnboardingFile } from '../onboarding/onboarding';

/**
 * Main's loader of onboarding.js (RELAY step 96a): the first start's screens, a lazy file the
 * build writes from apps/tv/src/onboarding/onboarding.ts. Its `import()` lives here, in main,
 * because a lazy file may depend only on main (tools/build/src/amd-loader.ts).
 *
 * No loading screen: the start's spinner stays up while it loads (a few tens of ms from the TV's
 * own storage). The file comes with the app, so a load that fails is a TV short of memory or a
 * broken install: it is asked for again (`ONBOARDING_TRIES` in all, `ONBOARDING_RETRY_MS` apart;
 * the loader forgets a failed file), and after the last failure the promise rejects, which the
 * crash reports count, with the spinner still up. There is no screen to fall back on: every other
 * start screen needs a source.
 */
export const ONBOARDING_TRIES = 3;
export const ONBOARDING_RETRY_MS = 500;

export interface OnboardingLoadOptions {
  /** Default: the app's onboarding.js. */
  readonly load?: () => Promise<OnboardingFile>;
  /** Default: `setTimeout`. */
  readonly wait?: (run: () => void, ms: number) => void;
}

const importOnboarding = (): Promise<OnboardingFile> => import('../onboarding/onboarding').then((file) => file.openOnboarding());

export function loadOnboarding(options: OnboardingLoadOptions = {}): Promise<OnboardingFile> {
  const load = options.load ?? importOnboarding;
  const wait = options.wait ?? ((run: () => void, ms: number): void => void setTimeout(run, ms));
  const attempt = (left: number): Promise<OnboardingFile> =>
    load().catch((error: unknown) => {
      if (left <= 1) throw error;
      return new Promise<OnboardingFile>((resolve) => wait(() => resolve(attempt(left - 1)), ONBOARDING_RETRY_MS));
    });
  return attempt(ONBOARDING_TRIES);
}
