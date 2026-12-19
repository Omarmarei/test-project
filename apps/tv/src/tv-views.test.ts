// RELAY step 102b: the TV's views and lazy files, as main.tsx gives them to createApp. The hosts'
// tests (src/lazy/*.test.ts) load search, licence, remote, startup, onboarding and cities through
// these; settings and "Your data" have no host of their own, so they are checked here.
import { afterEach, describe, expect, it } from 'vitest';
import { EN } from './i18n/en';
import { EN_FORMS } from './i18n/en-forms';
import { EN_SETTINGS, englishHelp } from './i18n/en-settings';
import type { ENGLISH } from './i18n/english';
import { HELP, LOADED } from './i18n/loaded';
import { loadSettings, openPinCheck } from './settings/settings';
import { TV_VIEWS } from './tv-views';
import { YourDataPageScreen } from './your-data/YourDataPage';

describe("the TV's lazy files (tv-views.tsx)", () => {
  const kept = LOADED.en;
  const keptHelp = HELP.en;
  afterEach(() => {
    LOADED.en = kept;
    HELP.en = keptHelp;
  });

  it('gives settings.js with its English words and the English "Help" added first (en-settings.js)', async () => {
    // As on a TV that hasn't opened Settings yet (this test's imports set "Help" already).
    LOADED.en = EN as Partial<typeof ENGLISH> as typeof ENGLISH;
    delete HELP.en;
    const file = await TV_VIEWS.files.settings();
    expect(file.loadSettings).toBe(loadSettings);
    expect(file.openPinCheck).toBe(openPinCheck);
    // And the source form's (en-forms.js, step 102d3), which setup reads too.
    expect(LOADED.en).toEqual({ ...EN, ...EN_SETTINGS, ...EN_FORMS });
    expect(HELP.en).toBe(englishHelp);
  });

  it('gives "Your data" (yourdata.js)', async () => {
    const file = await TV_VIEWS.files.yourData();
    expect(file.YourDataPageScreen).toBe(YourDataPageScreen);
  });
});
