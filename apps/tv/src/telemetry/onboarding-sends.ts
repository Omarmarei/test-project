import type { Telemetry } from './telemetry-state';

/**
 * Telemetry's sends in onboarding (RELAY step 63b): from the moment this TV is known to have said
 * yes to the reports (a TV that did, and whose sources are all gone), so one that leaves onboarding
 * again still sends what its start recorded (the hidden app's send). A TV that never said so sends
 * nothing.
 *
 * The gate's `disable-app` stops them meanwhile, as on the live screen: a "yes" under it starts
 * nothing, and the gate's lift starts them. The live screen's own start and gate take over after
 * onboarding.
 */
export interface OnboardingSends {
  /** This TV said yes to the reports. */
  agreed(): void;
  /** The gate stops the app. */
  stop(): void;
  /** The gate lifts. */
  resume(): void;
}

export function onboardingSends(telemetry: Pick<Telemetry, 'start' | 'stop'>, gateStopped: () => boolean): OnboardingSends {
  let yes = false;
  return {
    agreed() {
      yes = true;
      if (!gateStopped()) telemetry.start();
    },
    stop() {
      telemetry.stop();
    },
    resume() {
      if (yes) telemetry.start();
    },
  };
}
