import type { VNode } from 'preact';
import { stripIsolates } from '@lablo/core';
import { describe, expect, it } from 'vitest';
import type { LANGUAGE_NAMES} from '../i18n';
import { appI18n } from '../i18n';
import { AR } from '../i18n/ar';
import { COUNSEL_PENDING } from '../i18n/counsel';
import { ENGLISH } from '../i18n/english';
import { ES } from '../i18n/es';
import { FR } from '../i18n/fr';
import type { LookNotice } from './look-back';
import { ChoicesView, ClosedView, TrialView, UsedView } from './OnboardingApp';

// Setup's questions as drawn: each asks about one thing, says what is made of the TV's ID, and what a "no" costs.

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const ITEM = { state: 'idle' as const, onHover: () => undefined, onPress: () => undefined };

type Props = Record<string, unknown> & { children?: unknown };
/** Every element under `node`, each hook-free component drawn too. */
function walk(node: unknown, out: Props[] = []): Props[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  const { type, props } = node as VNode;
  out.push(props as Props);
  if (typeof type === 'function' && /Row$/.test(type.name)) walk((type as (p: unknown) => unknown)(props), out);
  walk((props as Props).children, out);
  return out;
}
const byId = (props: Props[], id: string): Props | undefined => props.find((p) => p['data-testid'] === id || p.testId === id);
const says = (props: Props[]): string => JSON.stringify(props.map((p) => [p.children, p.label, p.title, p.hint]));

describe('"Is Lablo new on this TV?" as drawn', () => {
  const draw = (notice: LookNotice | null, i18n = en): Props[] => walk(UsedView({ i18n, notice, item: () => ITEM }));

  it('says what the look-up makes of the ID, and that it is for that look-up', () => {
    const drawn = draw(null);
    expect([byId(drawn, 'used-new')!.label, byId(drawn, 'used-before')!.label]).toEqual(['New here', 'I used Lablo on this TV before']);
    expect(byId(drawn, 'used-before')!.hint).toBe("Looks for this TV's backup. For this search only, Lablo makes a number from the TV's ID and sends that number, not the ID.");
    expect(byId(drawn, 'used-notice')).toBeUndefined();
  });

  it('says why nothing came back, one line for each reason', () => {
    const all: LookNotice[] = ['none', 'no-id', 'newer', 'unreadable', 'network', 'rate', 'status', 'other'];
    const lines = all.map((notice) => String(byId(draw(notice), 'used-notice')!.children));
    expect(new Set(lines).size).toBe(7);
    expect(lines[3]).toBe(lines[7]);
    expect(lines[0]).toBe('No backup was found for this TV. Choose "New here" to set it up.');
    expect(byId(draw('none', ar), 'used-notice')!.children).toBe(`لم يُعثر على نسخة احتياطية لهذا التلفاز. اختر «${ar.t('used.new')}» لإعداده.`);
  });
});

describe('why setup stops where Lablo isn’t offered, as drawn', () => {
  it('names the country as the reason, with the language’s button and "Exit", in each language', () => {
    const drawn = walk(ClosedView({ i18n: en, item: () => ITEM }));
    expect(drawn[0]!.title).toBe("Lablo isn't offered in this TV's country yet");
    expect(byId(drawn, 'closed-body')!.children).toBe("The country comes from this TV's store. For now, Lablo can't be set up on this TV.");
    expect([byId(drawn, 'action-0')!.label, byId(drawn, 'action-1')!.label]).toEqual(['Language', 'Exit']);
    const arabic = walk(ClosedView({ i18n: ar, item: () => ITEM }));
    expect([arabic[0]!.title, byId(arabic, 'action-0')!.label]).toEqual([AR['onboarding.closedTitle'], AR['onboarding.closedLanguage']]);
  });
});

describe("the free trial's question as drawn", () => {
  const draw = (weeks: number, before = false, i18n = en): Props[] => walk(TrialView({ i18n, weeks, before, item: () => ITEM }));

  it('is about the trial alone: its weeks, why it needs the ID, what a no costs and where to change it', () => {
    const drawn = draw(6);
    expect(drawn[0]!.title).toBe('Start your 6-week free trial?');
    expect(byId(drawn, 'trial-why')!.children).toBe("It is once for each TV, so Lablo needs a number made from this TV's ID. Lablo sends that number, not the ID.");
    expect(byId(drawn, 'trial-without')!.children).toBe('Without it there is no free trial. You can say yes later, on the Licence page in Settings, or buy without a trial.');
    expect([byId(drawn, 'action-0')!.label, byId(drawn, 'action-1')!.label]).toEqual(['Start the trial', 'Not now (no free trial)']);
    expect(says(drawn)).not.toMatch(/backup|report/i);
    expect(draw(1)[0]!.title).toBe('Start your 1-week free trial?');
    // A trial under a week: no number.
    expect(draw(0)[0]!.title).toBe('Start your free trial?');
    expect(draw(6, false, ar)[0]!.title).toBe('هل تبدأ فترتك التجريبية المجانية لمدة 6 أسابيع؟');
  });

  it('promises no trial to a TV that had Lablo before: it may have had one, or hold a licence', () => {
    const drawn = draw(6, true);
    expect(drawn[0]!.title).toBe('Let Lablo recognise this TV?');
    expect(byId(drawn, 'action-0')!.label).toBe('Yes, use the number');
    expect(says(drawn)).not.toMatch(/start/i);
    expect(says(drawn)).not.toMatch(/backup|report/i);
  });
});

describe('"Your choices" as drawn', () => {
  const draw = (backup: boolean, reports: boolean, before = false): Props[] => walk(ChoicesView({ i18n: en, backup, reports, before, row: () => ITEM, action: ITEM }));

  it('draws each as a switch of its own, off or on, with what it sends', () => {
    const off = draw(false, false);
    for (const id of ['choice-backup', 'choice-reports']) {
      expect(off.find((p) => p['data-testid'] === id)).toMatchObject({ role: 'switch', 'aria-checked': false, 'data-on': 'false' });
      expect(byId(off, `${id}-value`)).toMatchObject({ children: 'Off', class: 'onboarding__choice' });
    }
    const one = draw(true, false);
    expect(byId(one, 'choice-backup-value')).toMatchObject({ children: 'On', class: 'onboarding__choice is-on' });
    expect(byId(one, 'choice-reports-value')!.children).toBe('Off');
    const other = draw(false, true);
    expect([byId(other, 'choice-backup-value')!.children, byId(other, 'choice-reports-value')!.children]).toEqual(['Off', 'On']);
    expect(byId(off, 'choice-reports')!.hint).toBe('How Lablo runs and which parts are used, under a random number that changes every 30 days. Never your links, logins or channel names.');
    expect(says(off)).not.toMatch(/anonymous/i);
  });

  it('says that "off" deletes the backup on a TV that had Lablo before, and only there', () => {
    expect(byId(draw(false, false, true), 'choice-backup')!.hint).toMatch(/^Left off, the backup Lablo has of this TV is deleted\./);
    expect(says(draw(false, false))).not.toMatch(/deleted/);
  });

  it('has one note, where the privacy policy is, after the button', () => {
    const notes = draw(false, false).filter((p) => String(p.class ?? '').indexOf('onboarding__note') === 0);
    expect(notes.map((p) => p['data-testid'])).toEqual(['choices-policy']);
  });
});

describe('the words that wait for counsel (step 96y)', () => {
  it('are keys of every catalog, each once', () => {
    expect(new Set(COUNSEL_PENDING).size).toBe(COUNSEL_PENDING.length);
    for (const [name, catalog] of Object.entries({ ENGLISH, AR, FR, ES })) for (const key of COUNSEL_PENDING) expect((catalog as Record<string, string>)[key], `${name} ${key}`).toBeTruthy();
  });

  it('name the app’s own screens as each language calls them', () => {
    const tags: Record<keyof typeof LANGUAGE_NAMES, string> = { en: 'en-US', ar: 'ar-SA', fr: 'fr-CA', es: 'es-MX' };
    for (const tag of Object.values(tags)) {
      const { t } = appI18n(tag);
      const line = stripIsolates(t('trial.without', { licence: t('settings.licence'), settings: t('settings.title') }));
      expect(line, tag).toContain(t('settings.licence'));
      expect(line, tag).toContain(t('settings.title'));
    }
  });
});
