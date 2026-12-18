import { describe, expect, it } from 'vitest';
import { onboardingSends } from './onboarding-sends';

// RELAY step 63b: telemetry's sends in onboarding start only on a TV that said yes to the reports.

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
  it('starts the sends once this TV said yes, never before (a start does nothing once started)', () => {
    const s = setup();
    expect(s.calls).toEqual([]);
    s.sends.agreed();
    expect(s.calls).toEqual(['start']);
    s.sends.agreed();
    expect(s.calls).toEqual(['start', 'start']);
  });

  it("holds them while the gate stops the app: a yes under it starts nothing, the gate's lift does", () => {
    const s = setup(true);
    s.sends.agreed();
    expect(s.calls).toEqual([]);
    s.gate(false);
    s.sends.resume();
    expect(s.calls).toEqual(['start']);
  });

  it("stops them for the gate, and its lift starts them again only after a yes", () => {
    const s = setup();
    s.sends.stop();
    s.sends.resume();
    expect(s.calls).toEqual(['stop']);
    s.sends.agreed();
    s.sends.stop();
    s.sends.resume();
    expect(s.calls).toEqual(['stop', 'start', 'stop', 'start']);
  });
});
