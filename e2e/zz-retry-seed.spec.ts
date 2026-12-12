import { test } from '@playwright/test';

// SCRATCH (RELAY step 95b, never merged): fails its first try and passes its retry, so CI's job
// summary lists it under "passed only on the retry" and `gate` stays green.
test('seeded: fails its first try, passes its retry', () => {
  if (test.info().retry === 0) throw new Error('seeded first-try failure (step 95b)');
});
