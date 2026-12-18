import type { VNode } from 'preact';
import type { LoadedProfile } from '@lablo/data';
import { stripIsolates } from '@lablo/core';
import type { Catalog } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import type { SchedulerTimers } from '../data/refresh-scheduler';
import type { Languages, MessageKey } from '../i18n';
import { appI18n, createLanguages } from '../i18n';
import { AR } from '../i18n/ar';
import { ENGLISH } from '../i18n/english';
import type { BackupStart, BackupStartEnd } from './backup-start';
import { WELCOME_MS, WELCOME_SCREEN, createBackupStart } from './backup-start';
import { BackupStartView, startLocale } from './BackupStartApp';

// "Welcome back" (RELAY step 32c2): the start on a profile that has just come back from a backup.

function profileWith(sources: { id: string; type: string }[], language: string | null = 'ar'): LoadedProfile {
  return { doc: { v: 8, onboarding: { language, disclaimerAt: 1, consent: true }, sources } as never, newer: false, migratedFrom: null };
}
const RESTORED = profileWith([
  { id: 's1', type: 'xtream' },
  { id: 's2', type: 'm3u-file' },
]);

function manualTimers() {
  let now = 0;
  let seq = 0;
  const queue: { id: number; at: number; run: () => void }[] = [];
  const timers: SchedulerTimers = {
    set: (run, ms) => {
      seq += 1;
      queue.push({ id: seq, at: now + ms, run });
      return seq;
    },
    clear: (handle) => {
      const i = queue.findIndex((t) => t.id === handle);
      if (i !== -1) queue.splice(i, 1);
    },
  };
  return {
    timers,
    due: () => queue.map((t) => t.at - now).sort((a, b) => a - b),
    advance(ms: number): void {
      const end = now + ms;
      for (;;) {
        queue.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = queue[0];
        if (next === undefined || next.at > end) break;
        queue.shift();
        now = next.at;
        next.run();
      }
      now = end;
    },
  };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function setup(restored: LoadedProfile = RESTORED, catalogs?: Languages) {
  const clock = manualTimers();
  const start = createBackupStart({ restored, timers: clock.timers, catalogs });
  let end: BackupStartEnd | null = null;
  void start.done.then((value) => {
    end = value;
  });
  return { clock, start, end: () => end };
}

describe('createBackupStart', () => {
  it('shows "Welcome back" at once, in the restored language, for 5 s', async () => {
    expect(WELCOME_MS).toBe(5_000);
    const s = setup();
    expect(s.start.screen.value).toBe(WELCOME_SCREEN);
    expect(s.start.nav.top.id).toBe(WELCOME_SCREEN);
    expect(s.start.language.value).toBe('ar');
    expect(s.start.sources.value).toBe(2);
    expect(s.start.files.value).toBe(1);
    expect(s.clock.due()).toEqual([WELCOME_MS]);
    s.clock.advance(WELCOME_MS - 1);
    await flush();
    expect(s.end()).toBeNull();
    s.clock.advance(1);
    await flush();
    expect(s.end()).toEqual({ profile: RESTORED, restored: true, toSources: false, toGuides: false });
  });

  it('goes on at once on OK or Back, and only once', async () => {
    for (const intent of ['OK', 'BACK'] as const) {
      const s = setup(profileWith([{ id: 's1', type: 'm3u' }], null));
      expect(s.start.language.value).toBeNull();
      expect(s.start.files.value).toBe(0);
      s.start.nav.handle(intent);
      await flush();
      expect(s.end()?.restored).toBe(true);
      expect(s.clock.due()).toEqual([]);
      s.start.nav.handle('OK');
      s.clock.advance(WELCOME_MS);
      await flush();
    }
  });

  it('ends at once for a profile with no source, with no screen: onboarding', async () => {
    const answered = profileWith([], 'en');
    const s = setup(answered);
    expect(s.start.screen.value).toBeNull();
    expect(s.clock.due()).toEqual([]);
    await flush();
    expect(s.end()).toEqual({ profile: answered, restored: false, toSources: false, toGuides: false });
  });

  it('once disposed, settles nothing more', async () => {
    const s = setup();
    s.start.dispose();
    expect(s.clock.due()).toEqual([]);
    s.start.nav.handle('OK');
    await flush();
    expect(s.end()).toBeNull();
    s.start.dispose();
  });
});

type Props = Record<string, unknown> & { children?: unknown };

function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  const v = node as VNode;
  out.push(v);
  walk((v.props as Props).children, out);
  return out;
}
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => (v.props as Props)['data-testid'] === id || (v.props as Props).testId === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf(((node as VNode).props as Props).children);
};
const ITEM = { state: 'focused' as const, onHover: () => undefined, onPress: () => undefined };
const FOCUS = { zone: 'actions', index: 0 };

const welcomed = (sources: { id: string; type: string }[]): BackupStart => setup(profileWith(sources)).start;

describe('startLocale', () => {
  it("is the TV's locale until \"Welcome back\" picks the restored language, in the TV's region", () => {
    const us = { tag: 'en-US', country: 'US' };
    expect(startLocale(us, null)).toMatchObject({ language: 'en', dir: 'ltr', tag: 'en-US' });
    expect(startLocale(us, 'en')).toMatchObject({ language: 'en', dir: 'ltr', tag: 'en-US' });
    const ar = startLocale(us, 'ar');
    expect(ar).toMatchObject({ language: 'ar', dir: 'rtl' });
    expect(ar.tag.startsWith('ar')).toBe(true);
    expect(startLocale({ tag: 'ar-SA', country: 'SA' }, 'en')).toMatchObject({ language: 'en', dir: 'ltr' });
    expect(startLocale({ tag: 'ar-SA', country: 'SA' }, null)).toMatchObject({ language: 'ar', dir: 'rtl', tag: 'ar-SA' });
  });
});

describe('BackupStartView', () => {
  it('draws "Welcome back", with the line about files only when one came back', async () => {
    const both = welcomed([
      { id: 's1', type: 'xtream' },
      { id: 's2', type: 'm3u-file' },
    ]);
    const en = BackupStartView({ start: both, i18n: appI18n('en-US'), item: ITEM, focus: FOCUS });
    expect((en.props as Props)['data-screen']).toBe('welcome');
    expect((en.props as Props)['data-zone']).toBe('actions');
    const moved = BackupStartView({ start: both, i18n: appI18n('en-US'), item: ITEM, focus: { zone: 'other', index: 2 } });
    expect((moved.props as Props)['data-zone']).toBe('other');
    expect((moved.props as Props)['data-index']).toBe(2);
    expect((en.props as Props)['data-sources']).toBe(2);
    expect((en.props as Props)['data-files']).toBe(1);
    expect(textOf(byTestId(en, 'backup-title')[0])).toBe('Welcome back');
    expect(stripIsolates(textOf(byTestId(en, 'backup-files')[0]))).toBe('Files sent from your phone need to be sent again: in Settings, open Sources, then Add from your phone.');
    expect((byTestId(en, 'backup-continue')[0]!.props as Props).label).toBe('Continue');
    const ar = BackupStartView({ start: both, i18n: appI18n('ar-SA'), item: ITEM, focus: FOCUS });
    expect(textOf(byTestId(ar, 'backup-title')[0])).toBe('مرحبًا بعودتك');
    expect(stripIsolates(textOf(byTestId(ar, 'backup-files')[0]))).toBe('يجب إرسال الملفات المرسلة من هاتفك مرة أخرى: في الإعدادات، افتح المصادر، ثم أضف من هاتفك.');
    const links = welcomed([{ id: 's1', type: 'm3u' }]);
    expect(byTestId(BackupStartView({ start: links, i18n: appI18n('en-US'), item: ITEM, focus: FOCUS }), 'backup-files')).toEqual([]);
  });
});

/** Sources as a backup made without logins brings them back (step 32d4a). */
const WITHOUT_LOGINS = [
  { id: 's1', type: 'xtream', name: 'Panel', account: null, base: 'http://panel.example:8080', added: 1 },
  { id: 's2', type: 'm3u', name: 'List', url: null, origin: 'http://list.example', added: 2 },
  { id: 's3', type: 'm3u-file', name: 'Phone', added: 3 },
  { id: 's4', type: 'm3u', name: 'Kept', url: 'http://kept.example/a.m3u', added: 4 },
  { id: 's5', type: 'xtream', name: 'Given', account: { base: 'http://given.example', username: 'u', password: 'p' }, added: 5 },
];

describe('"Welcome back" with sources missing their login (RELAY step 32d4b)', () => {
  it('counts them, and its end opens the sources screen, however it comes', async () => {
    for (const how of ['time', 'OK', 'BACK'] as const) {
      const profile = profileWith(WITHOUT_LOGINS);
      const s = setup(profile);
      expect(s.start.sources.value).toBe(5);
      expect(s.start.files.value).toBe(1);
      expect(s.start.logins.value).toBe(2);
      // Its 5 s still run: the restore needs no key.
      expect(s.clock.due()).toEqual([WELCOME_MS]);
      if (how === 'time') s.clock.advance(WELCOME_MS);
      else s.start.nav.handle(how);
      await flush();
      expect(s.end()).toEqual({ profile, restored: true, toSources: true, toGuides: false });
    }
  });

  it('counts one, and none when every source has its login', async () => {
    const one = welcomed([WITHOUT_LOGINS[0]!, WITHOUT_LOGINS[4]!]);
    expect(one.logins.value).toBe(1);
    // One is enough for the sources screen.
    one.nav.handle('OK');
    await expect(one.done).resolves.toMatchObject({ restored: true, toSources: true, toGuides: false });
    const none = welcomed([WITHOUT_LOGINS[2]!, WITHOUT_LOGINS[3]!, WITHOUT_LOGINS[4]!]);
    expect(none.logins.value).toBe(0);
    const profile = profileWith([WITHOUT_LOGINS[3]!]);
    const s = setup(profile);
    s.start.nav.handle('OK');
    await flush();
    expect(s.end()).toEqual({ profile, restored: true, toSources: false, toGuides: false });
  });

  it('says so in one line, in English and Arabic, with the files’ line when a file came back too', async () => {
    const start = welcomed(WITHOUT_LOGINS);
    const en = BackupStartView({ start, i18n: appI18n('en-US'), item: ITEM, focus: FOCUS });
    expect((en.props as Props)['data-logins']).toBe(2);
    expect(stripIsolates(textOf(byTestId(en, 'backup-logins')[0]))).toBe('2 sources need their logins or links again: Sources in Settings opens next.');
    expect((byTestId(en, 'backup-logins')[0]!.props as Props).class).toBe('onboarding__note');
    expect(byTestId(en, 'backup-files')).toHaveLength(1);
    const ar = BackupStartView({ start, i18n: appI18n('ar-SA'), item: ITEM, focus: FOCUS });
    expect(stripIsolates(textOf(byTestId(ar, 'backup-logins')[0]))).toBe('يحتاج مصدران إلى بيانات الدخول أو الرابط مرة أخرى: تُفتح المصادر في الإعدادات بعد ذلك.');
    const one = welcomed([WITHOUT_LOGINS[1]!]);
    expect(stripIsolates(textOf(byTestId(BackupStartView({ start: one, i18n: appI18n('en-US'), item: ITEM, focus: FOCUS }), 'backup-logins')[0]))).toBe(
      'One source needs its login or link again: Sources in Settings opens next.',
    );
    const none = welcomed([WITHOUT_LOGINS[4]!]);
    const drawn = BackupStartView({ start: none, i18n: appI18n('en-US'), item: ITEM, focus: FOCUS });
    expect((drawn.props as Props)['data-logins']).toBe(0);
    expect(byTestId(drawn, 'backup-logins')).toEqual([]);
  });

  it('says the channels are loading only when a source loads by itself (not a file, not one without its login)', async () => {
    const body = (start: BackupStart, tag = 'en-US'): string => textOf(byTestId(BackupStartView({ start, i18n: appI18n(tag), item: ITEM, focus: FOCUS }), 'backup-body')[0]);
    const loading = 'Your sources, favourites and settings are back. Your channels are loading now.';
    const back = 'Your sources, favourites and settings are back.';
    expect(body(welcomed(WITHOUT_LOGINS))).toBe(loading);
    expect(body(welcomed([WITHOUT_LOGINS[2]!, WITHOUT_LOGINS[3]!]))).toBe(loading);
    expect(body(welcomed([WITHOUT_LOGINS[0]!, WITHOUT_LOGINS[4]!]))).toBe(loading);
    const none = welcomed([WITHOUT_LOGINS[0]!, WITHOUT_LOGINS[1]!, WITHOUT_LOGINS[2]!]);
    expect(body(none)).toBe(back);
    expect(body(none, 'ar-SA')).toBe('عادت مصادرك ومفضلتك وإعداداتك.');
    expect(body(welcomed([WITHOUT_LOGINS[0]!]))).toBe(back);
    expect(body(welcomed([WITHOUT_LOGINS[2]!]))).toBe(back);
  });
});

/** A profile with the user's guides too (step 32d4c): some without their link. */
function withGuides(sources: { id: string; type: string }[], guides: { id: string; url: string | null; origin?: string }[]): LoadedProfile {
  const profile = profileWith(sources);
  return { ...profile, doc: { ...(profile.doc as object), guides } as never };
}

const BARE_GUIDES = [
  { id: 's4', url: null, origin: 'http://guides.example' },
  { id: 'g2', url: 'http://guides.example/b.xml' },
  { id: 'g3', url: null, origin: '' },
];

describe('"Welcome back" with guides missing their link (RELAY step 32d4c)', () => {
  it('counts them, and with every source given its login, its end opens the guides screen, however it comes', async () => {
    for (const how of ['time', 'OK', 'BACK'] as const) {
      const profile = withGuides([WITHOUT_LOGINS[3]!, WITHOUT_LOGINS[4]!], BARE_GUIDES);
      const s = setup(profile);
      expect(s.start.guides.value).toBe(2);
      expect(s.start.logins.value).toBe(0);
      expect(s.clock.due()).toEqual([WELCOME_MS]);
      if (how === 'time') s.clock.advance(WELCOME_MS);
      else s.start.nav.handle(how);
      await flush();
      expect(s.end()).toEqual({ profile, restored: true, toSources: false, toGuides: true });
    }
  });

  it('opens the sources screen first when a source needs its login too, and neither when nothing needs anything', async () => {
    const both = withGuides([WITHOUT_LOGINS[0]!], [BARE_GUIDES[0]!]);
    const start = createBackupStart({ restored: both, timers: manualTimers().timers });
    expect([start.logins.value, start.guides.value]).toEqual([1, 1]);
    start.nav.handle('OK');
    await expect(start.done).resolves.toEqual({ profile: both, restored: true, toSources: true, toGuides: false });
    const none = withGuides([WITHOUT_LOGINS[3]!], [BARE_GUIDES[1]!]);
    const plain = createBackupStart({ restored: none, timers: manualTimers().timers });
    expect(plain.guides.value).toBe(0);
    plain.nav.handle('OK');
    await expect(plain.done).resolves.toEqual({ profile: none, restored: true, toSources: false, toGuides: false });
    // A profile with guides and no source: no restore, nothing to open.
    const empty = withGuides([], BARE_GUIDES);
    const nothing = createBackupStart({ restored: empty, timers: manualTimers().timers });
    await expect(nothing.done).resolves.toEqual({ profile: empty, restored: false, toSources: false, toGuides: false });
  });

  it('says so in a line of its own: where the guides are when Sources opens next, else that Guide sources opens next', async () => {
    const draw = (start: BackupStart, tag = 'en-US') => BackupStartView({ start, i18n: appI18n(tag), item: ITEM, focus: FOCUS });
    const alone = welcomed([WITHOUT_LOGINS[3]!]);
    expect(byTestId(draw(alone), 'backup-guides')).toEqual([]);
    expect((draw(alone).props as Props)['data-guides']).toBe(0);
    const s = setup(withGuides([WITHOUT_LOGINS[3]!], BARE_GUIDES));
    const next = draw(s.start);
    expect((next.props as Props)['data-guides']).toBe(2);
    const line = byTestId(next, 'backup-guides')[0]!;
    expect((line.props as Props).class).toBe('onboarding__note');
    expect(stripIsolates(textOf(line))).toBe('2 TV guides need their links again: Guide sources in Settings opens next.');
    expect(stripIsolates(textOf(byTestId(draw(s.start, 'ar-SA'), 'backup-guides')[0]))).toBe('يحتاج دليلان إلى الرابط مرة أخرى: تُفتح مصادر الدليل في الإعدادات بعد ذلك.');
    const t = setup(withGuides([WITHOUT_LOGINS[0]!], [BARE_GUIDES[0]!]));
    const after = draw(t.start);
    expect(byTestId(after, 'backup-logins')).toHaveLength(1);
    expect(stripIsolates(textOf(byTestId(after, 'backup-guides')[0]))).toBe('One TV guide needs its link again: in Settings, open Guide sources.');
    expect(stripIsolates(textOf(byTestId(draw(t.start, 'ar-SA'), 'backup-guides')[0]))).toBe('يحتاج دليل واحد إلى الرابط مرة أخرى: في الإعدادات، افتح مصادر الدليل.');
    const two = setup(withGuides([WITHOUT_LOGINS[0]!], BARE_GUIDES));
    expect(stripIsolates(textOf(byTestId(draw(two.start), 'backup-guides')[0]))).toBe('2 TV guides need their links again: in Settings, open Guide sources.');
  });
});

/** The catalogs with an Arabic file the test answers by hand (step 84a2): Arabic not in yet. */
function arabicFile() {
  const asked: Array<{ resolve(catalog: Catalog<MessageKey>): void; reject(error: Error): void }> = [];
  const file = (): Promise<Catalog<MessageKey>> =>
    new Promise<Catalog<MessageKey>>((resolve, reject) => {
      asked.push({ resolve, reject });
    });
  return { catalogs: createLanguages({ ar: file }, { en: ENGLISH }, { set: () => 0, clear: () => undefined }), asked };
}

describe('"Welcome back" in a language whose file isn’t in (RELAY step 84a2)', () => {
  it('shows nothing until the file is in, takes no key meanwhile, then shows for the whole 5 s', async () => {
    const arabic = arabicFile();
    const s = setup(RESTORED, arabic.catalogs);
    expect(arabic.asked).toHaveLength(1);
    expect(s.start.screen.value).toBeNull();
    expect(s.clock.due()).toEqual([]);
    for (const intent of ['OK', 'BACK'] as const) s.start.nav.handle(intent);
    await flush();
    expect(s.end()).toBeNull();
    arabic.asked[0]!.resolve(AR);
    await flush();
    expect(s.start.screen.value).toBe(WELCOME_SCREEN);
    expect(s.start.language.value).toBe('ar');
    expect(s.clock.due()).toEqual([WELCOME_MS]);
    expect(s.end()).toBeNull();
  });

  it('shows it all the same when the file fails (in English)', async () => {
    const arabic = arabicFile();
    const s = setup(RESTORED, arabic.catalogs);
    arabic.asked[0]!.reject(new Error('missing'));
    await flush();
    expect(s.start.screen.value).toBe(WELCOME_SCREEN);
    expect(s.start.language.value).toBe('ar');
    expect(arabic.catalogs.has('ar')).toBe(false);
  });

  it('shows it at once when the file is in, or the profile has no language (the TV’s shows)', async () => {
    const arabic = arabicFile();
    const ready = arabic.catalogs.load('ar');
    arabic.asked[0]!.resolve(AR);
    await ready;
    const s = setup(RESTORED, arabic.catalogs);
    expect(s.start.screen.value).toBe(WELCOME_SCREEN);
    expect(arabic.asked).toHaveLength(1);
    const none = arabicFile();
    const tv = setup(profileWith([{ id: 's1', type: 'xtream' }], null), none.catalogs);
    expect(tv.start.screen.value).toBe(WELCOME_SCREEN);
    expect(tv.start.language.value).toBeNull();
    expect(none.asked).toHaveLength(0);
  });

  it('once disposed while the file loads, shows nothing and times nothing', async () => {
    const arabic = arabicFile();
    const s = setup(RESTORED, arabic.catalogs);
    s.start.dispose();
    arabic.asked[0]!.resolve(AR);
    await flush();
    expect(s.start.screen.value).toBeNull();
    expect(s.clock.due()).toEqual([]);
    expect(s.end()).toBeNull();
  });
});
