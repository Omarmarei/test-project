import { describe, expect, it } from 'vitest';
import { TIP_ANSWERS, TIP_IDS } from '@lablo/protocol/telemetry-buckets';
import { appI18n } from '../i18n';
import { AR } from '../i18n/ar';
import { EN_TIPS } from '../i18n/en-tips';
import { ES } from '../i18n/es';
import { FR } from '../i18n/fr';
import { openTips, WELCOME_ACTIONS, WELCOME_LAST_ACTIONS, welcomeCards, welcomeSteps } from './tips';

// RELAY step 96j5a (docs/design/ux-pass.md U1): the welcome tour's three cards, pure (main's trigger is 96j5b).

describe('welcomeSteps', () => {
  it('shows prayer times second on an Arabic TV, or an English one in the Gulf; "My teams" on an English TV in the US', () => {
    expect(welcomeSteps('ar', 'US')).toEqual(['phone', 'prayer', 'viewers']);
    expect(welcomeSteps('ar', null)).toEqual(['phone', 'prayer', 'viewers']);
    expect(welcomeSteps('en', 'AE')).toEqual(['phone', 'prayer', 'viewers']);
    expect(welcomeSteps('en', 'US')).toEqual(['phone', 'follow', 'viewers']);
    expect(welcomeSteps('fr', 'CA')).toEqual(['phone', 'follow', 'viewers']);
    expect(welcomeSteps('es', null)).toEqual(['phone', 'follow', 'viewers']);
  });
});

describe('welcomeCards', () => {
  it('makes three cards in the steps\' order: "Show me", "Next" and "Skip" on the first two, "Show me" and "Done" on the last', () => {
    const cards = welcomeCards('en', 'US');
    expect(cards.map((card) => card.step)).toEqual(['phone', 'follow', 'viewers']);
    expect(cards.map((card) => card.actions)).toEqual([WELCOME_ACTIONS, WELCOME_ACTIONS, WELCOME_LAST_ACTIONS]);
    expect(WELCOME_ACTIONS).toEqual(['show', 'next', 'later']);
    expect(WELCOME_LAST_ACTIONS).toEqual(['show', 'ok']);
    // No card names a Settings row: main opens each feature (the phone remote, the offer, My teams, Profiles).
    for (const card of cards) expect(card.target).toBeUndefined();
    // A chain: each card's "Next" leads to the one after it (main's host follows it), none after the last.
    expect([cards[0]!.next, cards[1]!.next, cards[2]!.next]).toEqual([cards[1], cards[2], undefined]);
    expect(cards[0]!.next).toBe(cards[1]);
    expect(welcomeCards('ar', 'EG').map((card) => card.step)).toEqual(['phone', 'prayer', 'viewers']);
  });

  it('has each card\'s words in the language on screen: "n of 3" over its line, one label per button', () => {
    const en = appI18n('en-US', { isolate: false });
    expect(welcomeCards('en', 'US').map((card) => card.text(en))).toEqual([
      { title: 'Welcome to Lablo (1 of 3)', message: 'Use your phone as a remote and a keyboard.', labels: ['Show me', 'Next', 'Skip'] },
      { title: 'Welcome to Lablo (2 of 3)', message: 'Follow your teams and shows in My teams.', labels: ['Show me', 'Next', 'Skip'] },
      { title: 'Welcome to Lablo (3 of 3)', message: 'A profile for each person, children included.', labels: ['Show me', 'Done'] },
    ]);
    const prayer = welcomeCards('en', 'SA')[1]!;
    expect(prayer.text(en).message).toBe('Prayer times and a notice at each prayer, for your city.');
    const ar = appI18n('ar-SA', { isolate: false });
    const arabic = welcomeCards('ar', 'SA').map((card) => card.text(ar));
    expect(arabic.map((words) => words.title)).toEqual(['مرحبًا بك في لابلو (1 من 3)', 'مرحبًا بك في لابلو (2 من 3)', 'مرحبًا بك في لابلو (3 من 3)']);
    expect(arabic[1]).toEqual({ title: 'مرحبًا بك في لابلو (2 من 3)', message: 'مواقيت الصلاة وتنبيه عند كل صلاة، لمدينتك.', labels: ['أرني', 'التالي', 'تخطٍّ'] });
    expect(arabic[2]!.labels).toEqual(['أرني', 'تم']);
  });

  it('has its words in every language, each its own (not the English), the title with both numbers', () => {
    const keys = ['welcome.title', 'welcome.phone', 'welcome.prayer', 'welcome.follow', 'welcome.viewers', 'tips.next', 'tips.skip', 'tips.done'] as const;
    for (const key of keys) expect(EN_TIPS[key]).toBeTruthy();
    for (const [name, catalog] of [['ar', AR], ['fr', FR], ['es', ES]] as const) {
      for (const key of keys) expect(catalog[key], `${name} ${key}`).not.toBe(EN_TIPS[key]);
      expect(catalog['welcome.title'], name).toMatch(/\{n\}.*\{count\}/);
    }
  });

  it("is tips.js's `welcome`, and its one usage event's id and answers are the report's", () => {
    expect(openTips().welcome).toBe(welcomeCards);
    expect(TIP_IDS).toContain('welcome');
    const answers: readonly string[] = TIP_ANSWERS;
    for (const id of [...WELCOME_ACTIONS, ...WELCOME_LAST_ACTIONS]) if (id !== 'next') expect(answers).toContain(id);
    expect(answers).not.toContain('next');
  });
});
