import type { LoadedProfile, TvAnswers } from '@lablo/data';
import type { TvAnswerRequest } from '@lablo/data/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TelemetrySwitchEngine } from './telemetry-switch';
import { createTelemetrySwitch } from './telemetry-switch';

// RELAY step 33b3: Settings' "Usage and crash reports" row, switched in place by OK.

interface Held<T> {
  resolve(value: T): void;
  reject(error: unknown): void;
}

function held<T>(into: Held<T>[]): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    into.push({ resolve, reject });
  });
}

/** This TV's answers as the worker keeps them. */
const kept = (on: boolean): TvAnswers => ({ v: 1, reports: { yes: on, at: 1, lang: 'en' } });

/** A stored profile, whose older switch says the opposite, beside this TV's answer about the reports. */
function stored(on: boolean): LoadedProfile {
  return { doc: { v: 1, sources: [], telemetry: !on }, newer: false, migratedFrom: null, tv: kept(on) } as unknown as LoadedProfile;
}

/** A data engine and main's telemetry whose answers are held until the test gives them, all calls in one log. */
class Fakes implements TelemetrySwitchEngine {
  readonly log: string[] = [];
  readonly profiles: Held<LoadedProfile | null>[] = [];
  readonly answers: Held<TvAnswers>[] = [];
  readonly sets: Held<void>[] = [];
  profile(): Promise<LoadedProfile | null> {
    this.log.push('profile');
    return held(this.profiles);
  }
  answerTv(request: TvAnswerRequest): Promise<TvAnswers> {
    this.log.push(`answer ${request.questions.join('+')} ${String(request.yes)} ${request.lang}`);
    return held(this.answers);
  }
  readonly setOn = (on: boolean): Promise<void> => {
    this.log.push(`setOn ${String(on)}`);
    return held(this.sets);
  };
  lastProfile(): Held<LoadedProfile | null> {
    return this.profiles[this.profiles.length - 1]!;
  }
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function setup() {
  const fakes = new Fakes();
  const row = createTelemetrySwitch({ engine: fakes, lang: () => 'ar', setOn: fakes.setOn });
  return { fakes, row };
}

/** A row read as `on`. */
async function readAs(on: boolean) {
  const t = setup();
  t.row.read();
  t.fakes.lastProfile().resolve(stored(on));
  await flush();
  t.fakes.log.length = 0;
  return t;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the usage reports’ switch (RELAY step 33b3)', () => {
  it('reads the stored switch at each opening: no value until it answers, on only after a yes at this TV', async () => {
    const t = setup();
    expect(t.row.value.value).toBeNull();
    t.row.read();
    expect(t.fakes.log).toEqual(['profile']);
    expect(t.row.pending.value).toBe(1);
    expect(t.row.value.value).toBeNull();
    t.fakes.lastProfile().resolve(stored(true));
    await flush();
    expect(t.row.value.value).toBe(true);
    expect(t.row.pending.value).toBe(0);
    t.row.read();
    t.fakes.lastProfile().resolve(stored(false));
    await flush();
    expect(t.row.value.value).toBe(false);
    // No profile yet reads as off, as main's start does.
    t.row.read();
    t.fakes.lastProfile().resolve({ ...stored(true), tv: undefined });
    await flush();
    expect(t.row.value.value).toBe(false);
    t.row.read();
    t.fakes.lastProfile().resolve(stored(true));
    await flush();
    t.row.read();
    t.fakes.lastProfile().resolve(null);
    await flush();
    expect(t.row.value.value).toBe(false);
    expect(t.row.busy.value).toBe(false);
    expect(t.row.failed.value).toBe(false);
  });

  it('logs a read that fails and shows no value; an older read’s answer is dropped', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await readAs(true);
    t.row.read();
    t.fakes.lastProfile().reject(new Error('gone'));
    await flush();
    expect(t.row.value.value).toBeNull();
    expect(t.row.pending.value).toBe(0);
    expect(warn).toHaveBeenCalledWith("The usage reports' switch could not be read", expect.any(Error));
    expect(t.row.failed.value).toBe(false);

    // Two reads: the first answers last, and is dropped either way.
    t.row.read();
    t.row.read();
    t.fakes.profiles[t.fakes.profiles.length - 1]!.resolve(stored(false));
    await flush();
    t.fakes.profiles[t.fakes.profiles.length - 2]!.resolve(stored(true));
    await flush();
    expect(t.row.value.value).toBe(false);
    t.row.read();
    t.row.read();
    t.fakes.profiles[t.fakes.profiles.length - 1]!.resolve(stored(true));
    await flush();
    t.fakes.profiles[t.fakes.profiles.length - 2]!.reject(new Error('late'));
    await flush();
    expect(t.row.value.value).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('switches on OK: the answer kept first, with the language it was given in, then main told what is stored; busy until main has cleared', async () => {
    const t = await readAs(true);
    t.row.press();
    expect(t.row.busy.value).toBe(true);
    expect(t.row.pending.value).toBe(1);
    expect(t.fakes.log).toEqual(['answer reports false ar']);
    // Still "On" until the worker says what it kept.
    expect(t.row.value.value).toBe(true);
    t.fakes.answers[0]!.resolve(kept(false));
    await flush();
    expect(t.fakes.log).toEqual(['answer reports false ar', 'setOn false']);
    expect(t.row.value.value).toBe(false);
    expect(t.row.failed.value).toBe(false);
    // Main's clearing send is still out: busy, counted.
    expect(t.row.busy.value).toBe(true);
    expect(t.row.pending.value).toBe(1);
    t.fakes.sets[0]!.resolve();
    await flush();
    expect(t.row.busy.value).toBe(false);
    expect(t.row.pending.value).toBe(0);

    // And on again.
    t.fakes.log.length = 0;
    t.row.press();
    t.fakes.answers[1]!.resolve(kept(true));
    await flush();
    t.fakes.sets[1]!.resolve();
    await flush();
    expect(t.fakes.log).toEqual(['answer reports true ar', 'setOn true']);
    expect(t.row.value.value).toBe(true);
    expect(t.row.busy.value).toBe(false);
  });

  it('does nothing on OK while a change runs, and a read meanwhile is left to the change', async () => {
    const t = await readAs(true);
    t.row.press();
    t.row.press();
    t.row.read();
    expect(t.fakes.log).toEqual(['answer reports false ar']);
    t.fakes.answers[0]!.resolve(kept(false));
    await flush();
    t.row.press();
    t.row.read();
    expect(t.fakes.log).toEqual(['answer reports false ar', 'setOn false']);
    t.fakes.sets[0]!.resolve();
    await flush();
    t.row.press();
    expect(t.fakes.log[t.fakes.log.length - 1]).toBe('answer reports true ar');
  });

  it('says a change didn’t take when what is stored isn’t what was asked, and follows the stored one', async () => {
    const t = await readAs(true);
    t.row.press();
    t.fakes.answers[0]!.resolve(kept(true));
    await flush();
    expect(t.fakes.log).toEqual(['answer reports false ar', 'setOn true']);
    expect(t.row.value.value).toBe(true);
    expect(t.row.failed.value).toBe(true);
    t.fakes.sets[0]!.resolve();
    await flush();
    expect(t.row.busy.value).toBe(false);
    expect(t.row.failed.value).toBe(true);
    // The next OK clears it, and so does an opening.
    t.row.press();
    expect(t.row.failed.value).toBe(false);
    t.fakes.answers[1]!.resolve(kept(true));
    await flush();
    t.fakes.sets[1]!.resolve();
    await flush();
    expect(t.row.failed.value).toBe(true);
    t.row.read();
    expect(t.row.failed.value).toBe(false);
  });

  it('says so when the answer can’t be kept, changes nothing and tells main nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await readAs(true);
    t.row.press();
    t.fakes.answers[0]!.reject(new Error('quota'));
    await flush();
    expect(t.fakes.log).toEqual(['answer reports false ar']);
    expect(t.row.value.value).toBe(true);
    expect(t.row.failed.value).toBe(true);
    expect(t.row.busy.value).toBe(false);
    expect(t.row.pending.value).toBe(0);
    expect(warn).toHaveBeenCalledWith("The usage reports' switch could not be changed", expect.any(Error));

    // An engine that throws at once is a failed change too.
    const engine: TelemetrySwitchEngine = {
      profile: () => Promise.resolve(stored(true)),
      answerTv: () => {
        throw new Error('closed');
      },
    };
    const setOn = vi.fn(() => Promise.resolve());
    const row = createTelemetrySwitch({ engine, lang: () => 'en', setOn });
    row.read();
    await flush();
    row.press();
    await flush();
    expect(row.failed.value).toBe(true);
    expect(row.busy.value).toBe(false);
    expect(row.pending.value).toBe(0);
    expect(setOn).not.toHaveBeenCalled();
  });

  it('reads again on OK while it has no value', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup();
    t.row.press();
    expect(t.fakes.log).toEqual(['profile']);
    expect(t.row.busy.value).toBe(false);
    t.fakes.lastProfile().reject(new Error('gone'));
    await flush();
    t.row.press();
    t.fakes.lastProfile().resolve(stored(false));
    await flush();
    expect(t.fakes.log).toEqual(['profile', 'profile']);
    expect(t.row.value.value).toBe(false);
    expect(t.row.failed.value).toBe(false);
  });

  it('drops an opening’s read still out when OK changes the switch', async () => {
    const t = await readAs(true);
    t.row.read();
    const opening = t.fakes.lastProfile();
    t.row.press();
    t.fakes.answers[0]!.resolve(kept(false));
    await flush();
    opening.resolve(stored(true));
    await flush();
    expect(t.row.value.value).toBe(false);
  });

  it('once disposed: starts nothing, shows nothing new, and still tells main what was stored', async () => {
    const t = await readAs(true);
    t.row.press();
    t.row.dispose();
    t.fakes.answers[0]!.resolve(kept(false));
    await flush();
    expect(t.fakes.log).toEqual(['answer reports false ar', 'setOn false']);
    expect(t.row.value.value).toBe(true);
    expect(t.row.failed.value).toBe(false);
    t.fakes.sets[0]!.resolve();
    await flush();
    t.row.read();
    t.row.press();
    expect(t.fakes.log).toHaveLength(2);

    // A read out when disposed, and a failed change, change nothing.
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const u = await readAs(true);
    u.row.read();
    u.row.dispose();
    u.fakes.lastProfile().resolve(stored(false));
    await flush();
    expect(u.row.value.value).toBe(true);
    const v = await readAs(true);
    v.row.read();
    v.row.dispose();
    v.fakes.lastProfile().reject(new Error('gone'));
    await flush();
    expect(v.row.value.value).toBe(true);
    const w = await readAs(true);
    w.row.press();
    w.row.dispose();
    w.fakes.answers[0]!.reject(new Error('gone'));
    await flush();
    expect(w.row.failed.value).toBe(false);
    expect(w.row.busy.value).toBe(false);
  });
});
