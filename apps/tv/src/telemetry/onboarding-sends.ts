import type { Telemetry } from './telemetry-state';

/**
 * Telemetry's sends in onboarding (RELAY step 63b). The consent screen's note says what telemetry
 * sends; from there the sends start, so a TV that leaves onboarding after it still sends what its
 * start recorded (the hidden app's send). Before step 63b they waited for the live screen.
 *
 * The gate's `disable-app` stops them meanwhile, as on the live screen: the note shown under it
 * starts nothing, and the gate's lift starts them once the note has shown. The live screen's own
 * start and gate take over after onboarding.
 */
export interface OnboardingSends {
  /** The note has shown (the consent screen, or an earlier start's: the profile holds its answer). */
  shown(): void;
  /** The gate stops the app. */
  stop(): void;
  /** The gate lifts. */
  resume(): void;
}

export function onboardingSends(telemetry: Pick<Telemetry, 'start' | 'stop'>, gateStopped: () => boolean): OnboardingSends {
  let noted = false;
  return {
    shown() {
      noted = true;
      if (!gateStopped()) telemetry.start();
    },
    stop() {
      telemetry.stop();
    },
    resume() {
      if (noted) telemetry.start();
    },
  };
}
