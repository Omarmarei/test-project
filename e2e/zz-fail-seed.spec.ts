import { test } from '@playwright/test';

// SCRATCH (RELAY step 95b, never merged): fails on every try, so its retry fails too and `gate`
// turns red.
test('seeded: fails on every try', () => {
  throw new Error(`seeded failure on try ${test.info().retry} (step 95b)`);
});
