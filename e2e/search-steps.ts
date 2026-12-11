import { expect } from '@playwright/test';
import type { RemoteDriver } from './remote-driver';

/**
 * Shared steps on the search screen (step 92e). Search from Live opens on "Live" (Omar, Q3,
 * 2026-12-11: Search opens set to the screen's kind and the category on show), so a spec that
 * wants every kind's rows chooses "All" first.
 */

/** From the field: forward to "All" (the filters' first place), OK, then Back to the field. */
export async function chooseAll(remote: RemoteDriver, rtl: boolean): Promise<void> {
  await remote.expectFocus('search/field/0');
  await remote.go(rtl ? 'LEFT' : 'RIGHT', 'search/filters/0');
  await remote.go('OK', 'search/filters/0');
  await expect(remote.page.getByTestId('search-screen')).toHaveAttribute('data-filter', 'all');
  await remote.go('BACK', 'search/field/0');
}
