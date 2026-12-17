import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { LoadedProfile } from '@lablo/data';
import type { FocusBinding, Language, Navigator, ZoneSpec } from '@lablo/ui';
import { bindFocus, createNavigator } from '@lablo/ui';
import { needsLogin, storedSources, userGuides } from '../onboarding/engine-loader';
import { startPoint } from '../onboarding/start';
import type { SchedulerTimers } from '../data/refresh-scheduler';
import type { Languages } from '../i18n';

/**
 * "Welcome back": a start on a profile that has just come back from a backup (Settings' "Restore
 * it", step 32d2b; a typed backup code, step 32d3c; or the look-up of setup's "I used Lablo on this
 * TV before"). Each restore starts the app again with `?restored=1`, and this screen is that start's
 * first.
 *
 * It shows in the restored profile's language (`null`: the TV's), for `WELCOME_MS` or until OK, so
 * the restore needs no key. A backup made without logins and links (step 32d4b) brought sources
 * back without them: one line says how many, and the end opens Settings › Sources (`toSources`),
 * however it comes. The user's guides without their link (step 32d4c) get a line of their own; with
 * no source to give its login, the end opens Settings › Guide sources (`toGuides`).
 *
 * Until the restored language's file is in (step 84a2) there is no screen (`screen` is `null`): the
 * start's spinner stays up, so nothing paints in another language. A profile with no source ends at
 * once: onboarding.
 */

/** "Welcome back" shows this long before the live screen. */
export const WELCOME_MS = 5_000;

/** The navigator's screen, and its one zone of one button. */
export const WELCOME_SCREEN = 'welcome';
export const BACKUP_START_ZONE = 'actions';

export interface BackupStartOptions {
  /** The profile that came back. */
  readonly restored: LoadedProfile;
  readonly welcomeMs?: number;
  readonly timers?: SchedulerTimers;
  /** The catalogs (RELAY step 84a2): the screen waits for the restored language's file when it isn't in. Without them it shows at once. */
  readonly catalogs?: Languages;
}

/**
 * How it ended: the profile, whether it has a source (else onboarding), and whether the sources
 * screen opens next (a restored source needs its login, step 32d4b), else the guides screen (a
 * restored guide of the user's needs its link, step 32d4c).
 */
export interface BackupStartEnd {
  readonly profile: LoadedProfile;
  readonly restored: boolean;
  readonly toSources: boolean;
  readonly toGuides: boolean;
}

export interface BackupStart {
  readonly nav: Navigator;
  readonly binding: FocusBinding;
  /** The screen on show; `null` while the restored language's file loads. */
  readonly screen: ReadonlySignal<typeof WELCOME_SCREEN | null>;
  /** The restored profile's language (`null`: the TV's). */
  readonly language: ReadonlySignal<Language | null>;
  /** How many sources came back, and how many of them are files sent from a phone. */
  readonly sources: ReadonlySignal<number>;
  readonly files: ReadonlySignal<number>;
  /** How many of them came back without their login or link (step 32d4b). */
  readonly logins: ReadonlySignal<number>;
  /** How many of the user's guides came back without their link (step 32d4c). */
  readonly guides: ReadonlySignal<number>;
  /** Settles once, after the screen. */
  readonly done: Promise<BackupStartEnd>;
  /** Ends the screen's focus; `done` settles no more after it. */
  dispose(): void;
}

const ONE: readonly ZoneSpec[] = [{ kind: 'list', id: BACKUP_START_ZONE, axis: 'horizontal', count: 1 }];

const defaultTimers: SchedulerTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createBackupStart(options: BackupStartOptions): BackupStart {
  const profile = options.restored;
  const timers = options.timers ?? defaultTimers;
  const records = storedSources(profile);
  const screen = signal<typeof WELCOME_SCREEN | null>(null);
  let fromPhone = 0;
  let withoutLogin = 0;
  for (let i = 0; i < records.length; i++) {
    if (records[i]!.type === 'm3u-file') fromPhone += 1;
    if (needsLogin(records[i]!)) withoutLogin += 1;
  }
  let withoutLink = 0;
  const kept = userGuides(profile);
  for (let i = 0; i < kept.length; i++) if (kept[i]!.url === null) withoutLink += 1;
  const shown = startPoint(profile).language;
  // The sources first: a guide can wait, a source without its login has no channels.
  const end: BackupStartEnd = { profile, restored: records.length > 0, toSources: withoutLogin > 0, toGuides: records.length > 0 && withoutLogin === 0 && withoutLink > 0 };
  let welcome: unknown = null;
  let disposed = false;
  let settle: (value: BackupStartEnd) => void = () => undefined;
  const done = new Promise<BackupStartEnd>((resolve) => {
    settle = resolve;
  });

  /** `done` settles, once (a promise does). */
  const finish = (): void => {
    if (welcome !== null) timers.clear(welcome);
    welcome = null;
    if (!disposed) settle(end);
  };

  const nav: Navigator = createNavigator({
    root: {
      id: WELCOME_SCREEN,
      zones: ONE,
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        if (screen.peek() !== null) finish();
        return true;
      },
      onSelect: () => {
        if (screen.peek() !== null) finish();
      },
    },
    rootBack: 'platform-back',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const binding = bindFocus(nav);

  const welcomed = (): void => {
    if (disposed) return;
    screen.value = WELCOME_SCREEN;
    welcome = timers.set(() => {
      welcome = null;
      finish();
    }, options.welcomeMs ?? WELCOME_MS);
  };
  const catalogs = options.catalogs;
  if (records.length === 0) finish();
  else if (shown === null || catalogs === undefined || catalogs.has(shown)) welcomed();
  // (A file that fails shows English.)
  else void catalogs.load(shown).then(welcomed);

  return {
    nav,
    binding,
    screen,
    language: signal(shown),
    sources: signal(records.length),
    files: signal(fromPhone),
    logins: signal(withoutLogin),
    guides: signal(withoutLink),
    done,
    dispose() {
      disposed = true;
      if (welcome !== null) timers.clear(welcome);
      welcome = null;
      binding.dispose();
    },
  };
}
