import type { ReadonlySignal } from '@preact/signals';
import type { LicenceLockReason } from '@lablo/data/client';
import type { Platform, RootBackPolicy } from '@lablo/platform-api';
import type { SamsungAsk } from '@lablo/platform-tizen/checkout';
import { samsungBilling } from '@lablo/platform-tizen/checkout';
import type { EditorBinding, TextEditorOptions } from '@lablo/ui';
import { bindEditor, createTextEditor } from '@lablo/ui';
import { EN_LICENCE } from '../../i18n/en-licence';
import { addEnglish } from '../../i18n/loaded';
import { LICENCE_LOCK_SCREEN } from '../licence-lock';
import { LICENCE_ADD_TV_SCREEN } from './add-tv';
import type { AllowScreen } from './allow';
import { LICENCE_ALLOW_SCREEN, createAllow } from './allow';
import { LICENCE_BUY_SCREEN } from './buy';
import type { LicencePage, LicencePageOptions } from './licence-page';
import { LICENCE_CODE_SCREEN } from './household';
import { LICENCE_COPY_SCREEN, LICENCE_SCREEN, createLicenceCheck, createLicencePage } from './licence-page';
import { LicenceScreens } from './LicenceScreens';
import type { LockCard } from './lock-card';
import { LICENCE_EXIT_SCREEN, createLockCard } from './lock-card';
import { LICENCE_LINK_SCREEN } from './link';
import { LICENCE_PHONE_SCREEN } from './phone';
import { SAMSUNG_QUERY, checkoutStore } from './samsung-store';
import { LICENCE_JOIN_SCREEN, LICENCE_REMOVE_SCREEN, LICENCE_TVS_SCREEN } from './seats';
import { LICENCE_SHARE_SCREEN } from './share';
import { LICENCE_SURE_SCREEN } from './sure';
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
 * the Buy screen and "I have a voucher", on the platform's store; step 76a2 Samsung Checkout's store,
 * made here on a Tizen build with `__SAMSUNG_CHECKOUT__` (or the desktop's `?store=samsung`).
 *
 * It carries its own English words (apps/tv/src/i18n/en-licence.ts, step 74a1) and adds them to the
 * app's English when it opens, as ar.js adds Arabic: main.js holds none of them.
 */
export interface LicenceFile {
  readonly page: LicencePage;
  readonly lock: LockCard;
  /** "Allow this TV's ID" (step 96y), over the page or the card. */
  readonly allow: AllowScreen;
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
  /** Opens Settings' "Check the connection" over the card (step 96k3: the offline card's second button). */
  readonly connection?: () => void;
  /** A kids viewer watches (step 81e2): the card's "Who's watching?", in place of Settings. */
  readonly who?: () => void;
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
  // Samsung Checkout (step 76a2): the Partner build on Tizen, or the desktop's `?store=samsung` (fake
  // `webapis`); the literal condition drops it from every other build. Otherwise the platform's store.
  const host = options.household;
  const samsungList = host === undefined || host.samsungList === undefined ? undefined : (ask: SamsungAsk) => host.samsungList!(ask);
  const samsung = (__PLATFORM__ === 'tizen' && __SAMSUNG_CHECKOUT__) || (__PLATFORM__ === 'browser' && SAMSUNG_QUERY.test(location.search)) ? checkoutStore(samsungBilling(window), samsungList) : undefined;
  const allow = createAllow({ nav: options.nav, licence: options.licence });
  const page = createLicencePage({ nav: options.nav, licence: options.licence, check, allow: () => allow.open(), household: host, editor: textEditor, lifecycle, store: samsung ?? platform.store });
  const { link, buy } = page;
  const lock = createLockCard({
    nav: options.nav,
    locked: options.licence.locked,
    view: options.licence.view,
    check,
    // Buy: the Buy screen (step 74a3); "I already have a licence": the link screen (step 73b2a).
    page: () => page.open(),
    ...(buy === null ? {} : { buy: () => buy.open() }),
    ...(link === null ? {} : { have: () => link.open() }),
    allow: () => allow.open(),
    settings: options.settings,
    ...(options.connection === undefined ? {} : { connection: options.connection }),
    ...(options.who === undefined ? {} : { who: options.who }),
    rootBack: options.rootBack,
    leave: options.leave,
  });
  return {
    page,
    lock,
    allow,
    Screen: LicenceScreens,
    screens: [LICENCE_SCREEN, LICENCE_CODE_SCREEN, LICENCE_COPY_SCREEN, LICENCE_LINK_SCREEN, LICENCE_JOIN_SCREEN, LICENCE_TVS_SCREEN, LICENCE_REMOVE_SCREEN, LICENCE_ADD_TV_SCREEN, LICENCE_BUY_SCREEN, LICENCE_VOUCHER_SCREEN, LICENCE_PHONE_SCREEN, LICENCE_ALLOW_SCREEN, LICENCE_SHARE_SCREEN, LICENCE_SURE_SCREEN, LICENCE_LOCK_SCREEN, LICENCE_EXIT_SCREEN],
    editor: bindEditor(textEditor),
  };
}
