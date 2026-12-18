import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ShellBridge, ShellEventName } from './index';
import { BACK_KEY, SHELL_EVENT_HANDLER } from './index';

/**
 * The wire between this adapter and the shell (step 101c): the adapter's side and the Kotlin's are
 * each tested alone, so this reads the Kotlin and fails when a name one side uses is missing on the
 * other (a renamed bridge method would leave the feature silently "unsupported" on the device).
 */
const kotlin = (file: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../platforms/android/app/src/main/kotlin/net/lablo/player/${file}`, import.meta.url)), 'utf8');
const activity = kotlin('MainActivity.kt');
const rules = kotlin('ShellRules.kt');

/** Every method of `ShellBridge`: the type fails to compile when the interface gains one not listed. */
const METHODS: Record<keyof Required<ShellBridge>, true> = {
  deviceInfo: true,
  television: true,
  deviceId: true,
  keepScreenOn: true,
  screenReader: true,
  speak: true,
  volume: true,
  muted: true,
  exit: true,
};

/** Every event the adapter handles. */
const EVENTS: Record<ShellEventName, true> = { keydown: true, keyup: true, relaunch: true, keyboard: true };

const constant = (name: string): string | undefined => new RegExp(`const val ${name} = "([^"]*)"`).exec(rules)?.[1];

describe("the shell's bridge, as the Kotlin has it", () => {
  it('is added as LabloShell', () => {
    expect(activity).toContain('addJavascriptInterface(Bridge(), "LabloShell")');
  });

  it("has a @JavascriptInterface method for each one the adapter calls", () => {
    const exposed = new Set([...activity.matchAll(/@JavascriptInterface\s+fun\s+(\w+)\(/g)].map((match) => match[1]));
    for (const method of Object.keys(METHODS)) expect(exposed.has(method), method).toBe(true);
  });

  it("sends its events to the adapter's handler, with the adapter's name for Back", () => {
    expect(constant('HANDLER')).toBe(SHELL_EVENT_HANDLER);
    expect(constant('BACK_KEY')).toBe(BACK_KEY);
  });

  it('sends only events the adapter handles, and each of them', () => {
    const sent = new Set([...activity.matchAll(/sendEvent\("(\w+)"/g)].map((match) => match[1]));
    expect([...sent].sort()).toEqual(Object.keys(EVENTS).sort());
    // The system keyboard's two values, as the adapter reads them.
    expect(activity).toContain('if (now) "shown" else "hidden"');
  });
});
