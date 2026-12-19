/**
 * @lablo/platform-api: the Platform and Intent contracts every TV adapter implements.
 *
 * Interfaces only, plus the Intent vocabulary as a constant list. Adapters
 * (platform-tizen, platform-webos, platform-browser) implement `Platform`; apps/tv
 * picks one per build through the `__PLATFORM__` define. See docs/architecture.md §1.1
 * and §1.2. Player types are imported here with `import type` only (ADR-008).
 */
import type { DeviceTier } from '@lablo/core';
import type { PlayerEngine } from '@lablo/player';

export type { DeviceTier };

export type PlatformId = 'tizen' | 'webos' | 'android' | 'browser';

/** What the hello screen, telemetry and tier-dependent limits know about the device. */
export interface DeviceInfo {
  readonly platform: PlatformId;
  /** Model code as the TV reports it, e.g. `UE43NU7100` or `43UK6300PLB`. */
  readonly model: string;
  /** Model year (2018, 2020, …) derived from the OS version (webOS: or the engine), or `null` when unknown. */
  readonly modelYear: number | null;
  /** OS version: Tizen `4.0`, webOS `6.5.3` (or just the major, `6`, when only the engine names it), or `n/a` in a desktop browser. */
  readonly osVersion: string;
  /** Firmware build string, or the OS version when the TV exposes no separate firmware id. */
  readonly firmware: string;
  /** Chromium major version of the web engine, or `null` when unknown. */
  readonly chromiumVersion: number | null;
  readonly tier: DeviceTier;
  /** BCP 47 UI locale of the TV, e.g. `ar-SA` or `en-US`. */
  readonly locale: string;
  /** ISO 3166-1 alpha-2 country, or `null` until the adapter can read it. */
  readonly country: string | null;
  /**
   * The platform's own facts behind the fields above, as it gave them (webOS: where the version
   * came from and the keys of `PalmSystem.deviceInfo`). Spike S0 records them; nothing decides on them.
   */
  readonly details?: Readonly<Record<string, string>>;
}

/** Number keys 0–9, indexed by digit: `DIGIT_INTENTS[7] === 'DIGIT_7'`. */
export const DIGIT_INTENTS = [
  'DIGIT_0',
  'DIGIT_1',
  'DIGIT_2',
  'DIGIT_3',
  'DIGIT_4',
  'DIGIT_5',
  'DIGIT_6',
  'DIGIT_7',
  'DIGIT_8',
  'DIGIT_9',
] as const;

/**
 * Remote-control actions. Adapters turn platform key codes into these; screens and the
 * focus engine only ever see Intents. In RTL, the focus engine swaps LEFT and RIGHT once
 * for horizontal zones (not here).
 */
export const INTENTS = [
  'UP',
  'DOWN',
  'LEFT',
  'RIGHT',
  'OK',
  'BACK',
  'CH_UP',
  'CH_DOWN',
  ...DIGIT_INTENTS,
  'PLAY_PAUSE',
  'STOP',
  'FF',
  'RW',
  'INFO',
  'GUIDE',
  'RED',
  'GREEN',
  'YELLOW',
  'BLUE',
  'PREV_CH',
  /** The audio track key (Samsung MTS): the player's track menu on its audio list. */
  'AUDIO',
  /** The subtitle key (Samsung Caption): the player's track menu on its subtitles. */
  'SUBTITLES',
] as const;

export type Intent = (typeof INTENTS)[number];

/** The parts of a `KeyboardEvent` an adapter needs; a real `KeyboardEvent` satisfies it. */
export interface KeyLike {
  readonly keyCode: number;
  readonly key?: string;
  readonly ctrlKey?: boolean;
  readonly altKey?: boolean;
  readonly metaKey?: boolean;
}

export type LifecycleEvent = 'hidden' | 'visible' | 'relaunch';

/**
 * What a key does while a text field is being edited, that is while its `<input>` has DOM
 * focus and the TV's on-screen keyboard is up (RELAY step 13a, docs/architecture.md §1.2):
 * - `done`: Enter, or the on-screen keyboard's Done key: the edit ends and the focus moves on;
 * - `close`: Back, Escape or the keyboard's Cancel key: the edit ends and the focus stays (the
 *   typed text is kept: a stray Back must never throw away a long URL typed on a remote);
 * - `up` / `down`: the edit ends and the focus moves up or down.
 * Every other key (letters, Backspace, the caret keys) belongs to the field.
 */
/**
 * `?keyboard=native` on the page's address keeps the TV's own keyboard where the app would draw
 * its own (`Platform.ownKeyboard`, step 40e): the engine walks type through DOM focus, and the lab's
 * keyboard spike (S10) asks the TV's keyboard itself. Plain `indexOf`, for the old engines.
 */
export function nativeKeyboardAsked(search: string): boolean {
  return search.indexOf('keyboard=native') !== -1;
}

export type TextKey = 'done' | 'close' | 'up' | 'down';

/**
 * What Back does on the root screen: Tizen apps show an exit dialog; webOS apps hand Back
 * to the system (`platformBack`), which webOS 23+ requires.
 */
export type RootBackPolicy = 'exit-dialog' | 'platform-back';

/**
 * A platform call this TV may not offer: `done` when the TV took it, `unsupported` when the TV,
 * its firmware or the desktop browser has no such API. A TV that has the API and refuses the
 * call rejects with its reason.
 */
export type PlatformCall = 'done' | 'unsupported';

/** A remote key as the TV names it: Tizen `tvinputdevice.getSupportedKeys()`. */
export interface RemoteKey {
  readonly name: string;
  readonly code: number;
}

/**
 * What `registerKeys()` did (RELAY step 15b3: spike S10 records it). Tizen delivers only the
 * arrows, Enter and Back unless the app registers each other key; webOS and the desktop deliver
 * every key.
 */
export interface KeyRegistration {
  /** Why nothing was registered (`webOS delivers every key`, `no tizen.tvinputdevice`), or null. */
  readonly skipped: string | null;
  /** The keys the TV says it has, or null where it doesn't say. */
  readonly supported: readonly RemoteKey[] | null;
  /** The keys registered. */
  readonly registered: readonly string[];
  /** The app's keys the TV doesn't list (never asked for). */
  readonly unsupported: readonly string[];
  /** The keys the TV refused, with its reason. */
  readonly refused: ReadonlyArray<{ readonly name: string; readonly error: string }>;
}

/** The TV's screen reader (Samsung Voice Guide, LG Audio Guidance), as far as the TV says. */
export interface ScreenReaderState {
  /** On or off; `null` when the TV doesn't say (no API, a refusal, an answer we can't read). */
  readonly on: boolean | null;
  /** What the TV answered, or why there is no answer: for the lab's records (spike S11). */
  readonly detail: string;
}

/**
 * Builds the platform's playback engines, best first (ADR-008: the adapters construct them, and
 * apps/tv hands them to the `PlayerController`). `stage` is the app's player layer: each engine
 * puts its picture there (the one app-wide `<video>`, or AVPlay's `<object>`). Called once.
 */
export type EngineFactory = (stage: HTMLElement) => PlayerEngine[];

/**
 * The URL to give the engine for a stream URL of source `src` (`PlayerController`'s
 * `resolveUrl`); `fresh` asks for a new answer instead of the source's remembered one.
 */
export type UrlResolver = (url: string, src: string, fresh: boolean) => Promise<string>;

/** What a redirect probe learned about a source's stream URLs (`unknown`: nothing yet). */
export type RedirectMode = 'unknown' | 'none' | 'redirects';

/**
 * Where a platform's redirect probe (`resolveUrl`) keeps what it learned per source. The app
 * hands the platform one that the profile keeps (RELAY step 20c1); the probe's default keeps it
 * for the app's run.
 */
export interface RedirectMemory {
  mode(src: string): RedirectMode;
  remember(src: string, mode: 'none' | 'redirects'): void;
}

/** What the app hands a platform adapter when it makes it. */
export interface PlatformOptions {
  /** Where the redirect probe keeps its answers (Tizen; the others have no probe). */
  readonly redirects?: RedirectMemory;
}

/**
 * The products the TV's stores offer (decision 20): a One and a Home, each paid once, and a One's
 * upgrade to Home (RELAY step 90c2), which the Buy screen offers only on a code holding a One and
 * no Home. Protocol's `LICENCE_PRODUCTS`, in its order (platform-api imports no protocol;
 * test/store-products.test.ts pins them).
 */
export const STORE_PRODUCTS = ['one', 'home', 'upgrade'] as const;
export type StoreProduct = (typeof STORE_PRODUCTS)[number];

/**
 * A store the TV buys in and posts the receipt from, as the server names it (protocol's
 * `PURCHASE_STORES`): Samsung Checkout (step 76a), or the desktop's fake (step 74a2). LG's
 * Paymentwall (step 75a) pays by its own form, and its licence comes to the server by pingback
 * (`PAYMENTWALL_STORE`).
 */
export const STORE_IDS = ['samsung', 'fake'] as const;
export type StoreId = (typeof STORE_IDS)[number];

/** The store that tells the server itself (a `PingbackStore`): LG's Paymentwall (step 75a2). */
export const PAYMENTWALL_STORE = 'paymentwall';

/** A product as the store sells it here. */
export interface StoreOffer {
  readonly product: StoreProduct;
  /** The store's own price text (its currency, digits and format), shown as it is. */
  readonly price: string;
}

/** What the store sells here, and where. */
export interface StoreShelf {
  /**
   * The country the store sells in: ISO 3166-1 alpha-2, upper case. A receipt's purchase names it
   * (Samsung: "The country code must be retrieved from the TV"), so a `ReceiptStore`'s shelf without
   * one counts as none. `null`: Paymentwall's (step 75a2), which finds it by the viewer's address.
   */
  readonly country: string | null;
  readonly offers: readonly StoreOffer[];
}

/** No purchase: the viewer `cancelled`, or the store `failed`. */
export interface StoreNoSale {
  readonly ok: false;
  readonly failure: 'cancelled' | 'failed';
}

/** A purchase's end at a `ReceiptStore`: the store's receipt, or why there is none. */
export type StoreBuy = { readonly ok: true; readonly receipt: string } | StoreNoSale;

/** A purchase's end at a `PingbackStore`: paid (the store tells the server itself), or why not. */
export type StorePaid = { readonly ok: true } | StoreNoSale;

/** A purchase the store holds that the server may not have yet. */
export interface StoreReceipt {
  readonly product: StoreProduct;
  /** The store's own reference (protocol's `storeRef`: 1–128 of `A-Z a-z 0-9 _ -`). */
  readonly receipt: string;
}

/** What a store's `restore` finds for a household (RELAY steps 76a2 and 90b3b). */
export interface StoreRestored {
  /** The purchases the server may not have: each is posted. */
  readonly receipts: readonly StoreReceipt[];
  /**
   * Our products this store account holds for the household already, the server's (applied) and
   * not cancelled: Samsung sells a Non-consumable once per account (decision 20, Q5), so the Buy
   * screen leaves a One held off its shelf. Empty for a store that can't tell.
   */
  readonly owned: readonly StoreProduct[];
}

/**
 * What every TV store does (RELAY step 74a2): the products at its own prices, and the purchases it
 * holds. The app never decides a licence from the store's answer alone: the server's answer does.
 */
interface StoreShop {
  /** What it sells here, `null` when it can't sell here (no country, no products, the store unreachable). */
  products(): Promise<StoreShelf | null>;
  /**
   * The purchases it holds for the household `customId` names (its id, as `buy`'s) that the server
   * may not have (Samsung's unapplied invoices, step 76a2), which the Buy screen posts at its
   * opening, and the products the account holds there already (step 90b3b).
   */
  restore(customId: string): Promise<StoreRestored>;
}

/**
 * A store whose purchase gives the TV a receipt (step 74a2): the licence worker posts it to the
 * server (`/v1/licence/purchase`), which checks it with the store. Samsung Checkout, the fake.
 */
export interface ReceiptStore extends StoreShop {
  readonly id: StoreId;
  /**
   * Buys `product` for the household `customId` names (its id: Samsung's `OrderCustomID`, at most
   * 100 characters), so the household is made before a purchase.
   */
  buy(product: StoreProduct, customId: string): Promise<StoreBuy>;
}

/**
 * A store that tells the server itself (step 75a2): LG's Paymentwall, whose pingback brings the
 * purchase to the server; the TV waits for the licence its checks bring.
 */
export interface PingbackStore extends StoreShop {
  readonly id: typeof PAYMENTWALL_STORE;
  /** Buys `product` for the household `customId` names (its id, as a receipt store's). */
  buy(product: StoreProduct, customId: string): Promise<StorePaid>;
}

/** A TV store: one with receipts, or one that tells the server itself (told apart by `id`). */
export type Store = ReceiptStore | PingbackStore;

/**
 * The TV's own volume, where an app may turn it (step 96x: the phone's sound buttons). Samsung:
 * `tizen.tvaudiocontrol`. Each call says whether the TV took it.
 */
export interface TvVolume {
  /** One step louder; the TV brings the sound back if it was muted. */
  up(): boolean;
  /** One step quieter; the same. */
  down(): boolean;
  /** Whether the TV's sound is off now, whoever turned it off. */
  muted(): boolean;
  /** Brings the sound back, whoever turned it off. */
  unmute(): boolean;
}

/** What a touch screen's system says about it (step 103a1): CSS px, physical sides (never mirrored). */
export interface ScreenMetrics {
  /** The system's font size, 1 at its default (Android's `Configuration.fontScale`). */
  readonly fontScale: number;
  /** The system bars and a display cut-out over the page, in CSS px. */
  readonly insets: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
}

/** Android's line between a phone and a tablet (`sw600dp`), in CSS px on the screen's short side. */
export const TABLET_MIN_WIDTH = 600;

/** Whether a touch screen `width` by `height` CSS px is a phone's (step 103a2a): its short side under `TABLET_MIN_WIDTH`. */
export function phoneScreen(width: number, height: number): boolean {
  return Math.min(width, height) < TABLET_MIN_WIDTH;
}

/** A touch screen's facts as they are now, and their changes (a rotation, a new font size). */
export interface TouchScreen {
  /**
   * A phone (true) or a tablet (step 103a2a), by `phoneScreen` on the whole screen, so a rotation or
   * the keyboard never changes it. A phone has no "Add it from your phone": it is the phone.
   */
  readonly phone: boolean;
  metrics(): ScreenMetrics;
  /** Calls `listener` with each change; returns an unsubscribe function. */
  onMetrics(listener: (metrics: ScreenMetrics) => void): () => void;
  /**
   * Opens the system's file picker (step 103a2b: Android's `ACTION_OPEN_DOCUMENT`): the file the
   * person picked, or null when they backed out or no picker opened. Absent where there is none.
   */
  readonly pickFile?: () => Promise<PickedFile | null>;
}

/** A file picked on the device (step 103a2b), read by fetching `url` on the page's own origin. */
export interface PickedFile {
  /** Its name as the system shows it, e.g. `My list.m3u`. */
  readonly name: string;
  /** Its length in bytes, 0 when the system doesn't say. */
  readonly size: number;
  /** Where the page reads it: the shell serves it there (a `blob:` address in the desktop loop). */
  readonly url: string;
}

/**
 * The only seam between the app and a TV platform. Later steps add the optional extras listed
 * in docs/architecture.md §1.1.
 */
export interface Platform {
  readonly id: PlatformId;
  /**
   * The playback engines (see `EngineFactory`): webOS and the desktop `Html5Engine`; Tizen one
   * `FallbackEngine` (AVPlay, then `Html5Engine` for HLS AVPlay refuses), or `Html5Engine` where
   * there is no AVPlay.
   */
  readonly createEngines: EngineFactory;
  /**
   * Tizen: the redirect probe (architecture.md §2 "Redirect handling"), for the controller's
   * `resolveUrl`. Absent where the engine follows redirects itself (webOS, the desktop).
   */
  readonly resolveUrl?: UrlResolver;
  /** Device facts. Async because some TV APIs answer through callbacks. */
  info(): Promise<DeviceInfo>;
  /**
   * Asks the TV to deliver the remote keys the app handles (Tizen needs this; the others have
   * nothing to do), and says what it did.
   */
  registerKeys(): KeyRegistration;
  /** The Intent for a key event, or `null` for keys the app does not handle. */
  keyToIntent(event: KeyLike): Intent | null;
  /**
   * The app draws its own on-screen keyboard for text fields instead of opening the TV's (Tizen: its
   * IME offers no Arabic, step 40e). Absent or false: the TV's keyboard, through DOM focus.
   */
  readonly ownKeyboard?: boolean;
  /** What a key does in a text field being edited, or `null` when the field takes it (see `TextKey`). */
  textKey(event: KeyLike): TextKey | null;
  /**
   * The system's on-screen keyboard shown or hidden: webOS sends `keyboardStateChange`. A text
   * edit ends when the keyboard hides, or the arrows would move the caret of a field nobody
   * sees. Platforms without such events never call the listener. Returns an unsubscribe function.
   */
  onSoftKeyboard(listener: (visible: boolean) => void): () => void;
  /** Subscribes to app visibility changes and relaunches; returns an unsubscribe function. */
  onLifecycle(listener: (event: LifecycleEvent) => void): () => void;
  /**
   * The system's own pointer shown/hidden events: the webOS Magic Remote pointer hides
   * after a few idle seconds and on a key press, and says so. Platforms without such
   * events never call the listener (the app then learns of a shown pointer from its moves,
   * `@lablo/ui` `watchPointerMoves`). Returns an unsubscribe function.
   */
  onPointer(listener: (visible: boolean) => void): () => void;
  rootBackPolicy(): RootBackPolicy;
  /**
   * The TV's own stable device ID: the DUID on Tizen, the LGUDID on webOS; `null` in a desktop
   * browser, or when the TV has none or refuses it. It will key the encrypted backup
   * (docs/architecture.md §3.3), so it is never sent or logged as it is: the lab's spike S3
   * reports only a hash of it.
   */
  deviceSecret(): Promise<string | null>;
  /**
   * The country the TV's own store says it is in (RELAY step 94c4), sent with the licence check:
   * Tizen's service country (`productinfo`, read once) or webOS's LG Services country (step 99c:
   * `smartServiceCountryCode2`, asked each time), two letters, upper case; `null` when the TV gives
   * none. Never `DeviceInfo.country`. Absent in a desktop browser.
   */
  storeCountry?(): Promise<string | null>;
  /**
   * Lets the TV's screensaver come (`true`) or keeps it away (`false`) while the app is in the
   * foreground (RELAY step 15b2, spike S11). Tizen: `webapis.appcommon.setScreenSaver`, which
   * Samsung's certification wants back on whenever playback pauses or stops. webOS has no API
   * for it (`unsupported`): full-screen video keeps the screensaver away there (LG's guide).
   */
  setScreenSaver(allowed: boolean): Promise<PlatformCall>;
  /** Whether the TV's screen reader is on (Samsung Voice Guide, LG Audio Guidance). */
  screenReader(): Promise<ScreenReaderState>;
  /**
   * Says `text` with the TV's own speech, for a screen reader that doesn't read our focus
   * (docs/architecture.md §5, S11's fallback). webOS: the `com.webos.service.tts` luna service
   * (used by LG's Enact, not in the TV docs); Tizen has no speech API for web apps
   * (`unsupported`: Voice Guide reads `aria-live` regions instead).
   */
  speak(text: string): Promise<PlatformCall>;
  /**
   * The TV's store (RELAY step 74a2): the desktop's fake; Paymentwall on webOS with a project key
   * (step 75a2). Absent where the app buys nothing here, and on Tizen: licence.js makes Samsung
   * Checkout's store itself (step 76a2, `@lablo/platform-tizen/checkout`), so main.js never holds it.
   */
  readonly store?: Store;
  /**
   * The TV's own volume (step 96x). Absent where an app can't turn it: webOS has no public call
   * for it (a phone's Mute there is the player's own), and a desktop browser.
   */
  readonly volume?: TvVolume;
  /**
   * A phone's or tablet's screen (RELAY step 103a1): the system's font size and the system bars'
   * and cut-out's insets, which the touch app's text and edges follow. Absent on a TV (an Android
   * TV included), where nothing scales.
   */
  readonly touch?: TouchScreen;
  /** Leaves the app the platform's way (on webOS this is Back to the launcher). */
  exitApp(): void;
}
