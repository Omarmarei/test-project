import type { ReadonlySignal } from '@preact/signals';
import type { LicenceLockReason } from '@lablo/data/client';
import type { Platform, RootBackPolicy } from '@lablo/platform-api';
import type { EditorBinding, TextEditorOptions } from '@lablo/ui';
import { bindEditor, createTextEditor } from '@lablo/ui';
import { EN_LICENCE } from '../../i18n/en-licence';
import { addEnglish } from '../../i18n/loaded';
import { LICENCE_LOCK_SCREEN } from '../licence-lock';
import { LICENCE_ADD_TV_SCREEN } from './add-tv';
import { LICENCE_BUY_SCREEN } from './buy';
import type { LicencePage, LicencePageOptions } from './licence-page';
import { LICENCE_CODE_SCREEN } from './household';
import { LICENCE_SCREEN, createLicenceCheck, createLicencePage } from './licence-page';
import { LicenceScreens } from './LicenceScreens';
import type { LockCard } from './lock-card';
import { LICENCE_EXIT_SCREEN, createLockCard } from './lock-card';
import { LICENCE_LINK_SCREEN } from './link';
import { LICENCE_JOIN_SCREEN, LICENCE_REMOVE_SCREEN, LICENCE_TVS_SCREEN } from './seats';
import { LICENCE_VOUCHER_SCREEN } from './voucher';

/**
 * licence.js (RELAY step 72b; PLAN-2 §6.1: "The lock, purchase and Licence screens are in a lazy
 * licence.js"): the lazy file's entry. The build names the file after this module, and `APP_LAZY`
 * (tools/build/src/lazy-files.ts) keeps everything under apps/tv/src/licence/screens/ in it. Main
 * asks for it through apps/tv/src/lazy/licence-file.ts, never statically; main's own licence code
 * (the schedule, the chip and the lock's trigger, apps/tv/src/licence/) stays in main.js.
 *
 * What it gives, as settings.js gives `LoadedSettings`: the Licence page and the lock card (step
 * 72c) made on main's licence schedule, sharing one "Check now", and their view with the screens
 * the live screen paints it for (main can't import the view: it is licence.js's). Step 74a3 adds
 * the Buy screen and "I have a voucher", on the platform's store.
 *
 * It carries its own English words (apps/tv/src/i18n/en-licence.ts, step 74a1) and adds them to the
 * app's English when it opens, as ar.js adds Arabic: main.js holds none of them.
 */
export interface LicenceFile {
  readonly page: LicencePage;
  readonly lock: LockCard;
  /** Paints the page or the card while one of `screens` is on top. */
  readonly Screen: typeof LicenceScreens;
  readonly screens: readonly string[];
  /** The typed Lablo code's field (step 73b1): the app's text editor. */
  readonly editor: EditorBinding;
}

export interface LicenceFileOptions extends LicencePageOptions {
  /** Why the TV is locked (main's `LicenceSchedule.locked`). */
  readonly licence: LicencePageOptions['licence'] & { readonly locked: ReadonlySignal<LicenceLockReason | null> };
  /** Opens Settings over the card. */
  readonly settings: () => void;
  /** The platform's root Back. */
  readonly rootBack: RootBackPolicy;
  /** Leaves the app. */
  readonly leave: () => void;
  /**
   * The platform's keys and keyboard, for the typed Lablo code's field (step 73b1); its hidden and
   * shown, for the link screen's poll (step 73b2a); its store, for the Buy screen (step 74a3).
   */
  readonly platform: TextEditorOptions['platform'] & Partial<Pick<Platform, 'onLifecycle' | 'store'>>;
}

export function openLicence(options: LicenceFileOptions): LicenceFile {
  // licence.js's English words (step 74a1), in before any of its screens paints: main's host shows
  // its loading screen until this answers.
  addEnglish(EN_LICENCE);
  const check = createLicenceCheck(options.licence);
  const platform = options.platform;
  const textEditor = createTextEditor({ platform, nav: options.nav });
  const lifecycle = platform.onLifecycle === undefined ? undefined : (listener: Parameters<Platform['onLifecycle']>[0]) => platform.onLifecycle!(listener);
  const page = createLicencePage({ nav: options.nav, licence: options.licence, check, household: options.household, editor: textEditor, lifecycle, store: platform.store });
  const { link, buy } = page;
  const lock = createLockCard({
    nav: options.nav,
    locked: options.licence.locked,
    check,
    // Buy: the Buy screen (step 74a3); "I already have a licence": the link screen (step 73b2a).
    page: () => page.open(),
    ...(buy === null ? {} : { buy: () => buy.open() }),
    ...(link === null ? {} : { have: () => link.open() }),
    settings: options.settings,
    rootBack: options.rootBack,
    leave: options.leave,
  });
  return {
    page,
    lock,
    Screen: LicenceScreens,
    screens: [LICENCE_SCREEN, LICENCE_CODE_SCREEN, LICENCE_LINK_SCREEN, LICENCE_JOIN_SCREEN, LICENCE_TVS_SCREEN, LICENCE_REMOVE_SCREEN, LICENCE_ADD_TV_SCREEN, LICENCE_BUY_SCREEN, LICENCE_VOUCHER_SCREEN, LICENCE_LOCK_SCREEN, LICENCE_EXIT_SCREEN],
    editor: bindEditor(textEditor),
  };
}
