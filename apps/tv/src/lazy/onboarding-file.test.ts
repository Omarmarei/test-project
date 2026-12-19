import { afterEach, describe, expect, it } from 'vitest';
import { EN } from '../i18n/en';
import { EN_FORMS } from '../i18n/en-forms';
import { EN_ONBOARDING } from '../i18n/en-onboarding';
import type { ENGLISH } from '../i18n/english';
import { LOADED } from '../i18n/loaded';
import type { OnboardingFile } from '../onboarding/onboarding';
import { OnboardingApp } from '../onboarding/OnboardingApp';
import { createOnboarding } from '../onboarding/onboarding-state';
import { TV_VIEWS } from '../tv-views';
import { ONBOARDING_RETRY_MS, ONBOARDING_TRIES, loadOnboarding } from './onboarding-file';

const FILE: OnboardingFile = { createOnboarding, OnboardingApp };

/** A load that fails `failures` times, then gives the file; and the waits asked between tries. */
function flaky(failures: number) {
  let calls = 0;
  const waits: number[] = [];
  return {
    load: (): Promise<OnboardingFile> => {
      calls += 1;
      return calls <= failures ? Promise.reject(new Error(`load ${calls} failed`)) : Promise.resolve(FILE);
    },
    wait: (run: () => void, ms: number): void => {
      waits.push(ms);
      run();
    },
    calls: () => calls,
    waits,
  };
}

describe("main's loader of onboarding.js (RELAY step 96a)", () => {
  const kept = LOADED.en;
  afterEach(() => {
    LOADED.en = kept;
  });

  it("gives onboarding's screens from the file, and adds their English words as it opens", async () => {
    LOADED.en = EN as Partial<typeof ENGLISH> as typeof ENGLISH;
    expect(LOADED.en['agree.yes']).toBeUndefined();
    // The TV's onboarding.js (tv-views.tsx, step 102b).
    const file = await loadOnboarding({ load: TV_VIEWS.files.onboarding });
    expect(file.createOnboarding).toBe(createOnboarding);
    expect(file.OnboardingApp).toBe(OnboardingApp);
    // And the source form's (en-forms.js, step 102d3), which Settings reads too.
    expect(LOADED.en).toEqual({ ...EN, ...EN_ONBOARDING, ...EN_FORMS });
  });

  it('asks once when the file loads', async () => {
    const load = flaky(0);
    await expect(loadOnboarding(load)).resolves.toBe(FILE);
    expect(load.calls()).toBe(1);
    expect(load.waits).toEqual([]);
  });

  it(`asks again after a failed load, ${ONBOARDING_RETRY_MS} ms later, up to ${ONBOARDING_TRIES} tries in all`, async () => {
    expect(ONBOARDING_TRIES).toBe(3);
    expect(ONBOARDING_RETRY_MS).toBe(500);
    const load = flaky(ONBOARDING_TRIES - 1);
    await expect(loadOnboarding(load)).resolves.toBe(FILE);
    expect(load.calls()).toBe(ONBOARDING_TRIES);
    expect(load.waits).toEqual([ONBOARDING_RETRY_MS, ONBOARDING_RETRY_MS]);
  });

  it('rejects with the last failure once every try has failed, and asks no more', async () => {
    const load = flaky(ONBOARDING_TRIES);
    await expect(loadOnboarding(load)).rejects.toThrow(`load ${ONBOARDING_TRIES} failed`);
    expect(load.calls()).toBe(ONBOARDING_TRIES);
    expect(load.waits).toHaveLength(ONBOARDING_TRIES - 1);
  });

  it('waits before asking again: nothing is asked until the wait runs', async () => {
    let calls = 0;
    const pending: Array<() => void> = [];
    const loaded = loadOnboarding({
      load: () => {
        calls += 1;
        return calls === 1 ? Promise.reject(new Error('busy')) : Promise.resolve(FILE);
      },
      wait: (run) => {
        pending.push(run);
      },
    });
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(calls).toBe(1);
    expect(pending).toHaveLength(1);
    pending[0]!();
    await expect(loaded).resolves.toBe(FILE);
    expect(calls).toBe(2);
  });
});
