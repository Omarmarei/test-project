import { describe, expect, it } from 'vitest';
import { onboardingSends } from './onboarding-sends';

// RELAY step 63b: telemetry's sends in onboarding start once the consent screen's note has shown.

function setup(stopped = false) {
  const calls: string[] = [];
  let gate = stopped;
  const sends = onboardingSends(
    {
      start: () => calls.push('start'),
      stop: () => calls.push('stop'),
    },
    () => gate,
  );
  return { sends, calls, gate: (on: boolean) => (gate = on) };
}

describe('onboardingSends', () => {
  it('starts the sends once the note has shown, each time it shows (a start does nothing once started)', () => {
    const s = setup();
    expect(s.calls).toEqual([]);
    s.sends.shown();
    expect(s.calls).toEqual(['start']);
    s.sends.shown();
    expect(s.calls).toEqual(['start', 'start']);
  });

  it("holds them while the gate stops the app: the note shown under it starts nothing, the gate's lift does", () => {
    const s = setup(true);
    s.sends.shown();
    expect(s.calls).toEqual([]);
    s.gate(false);
    s.sends.resume();
    expect(s.calls).toEqual(['start']);
  });

  it("stops them for the gate, and its lift starts them again only once the note has shown", () => {
    const s = setup();
    s.sends.stop();
    s.sends.resume();
    expect(s.calls).toEqual(['stop']);
    s.sends.shown();
    s.sends.stop();
    s.sends.resume();
    expect(s.calls).toEqual(['stop', 'start', 'stop', 'start']);
  });
});
