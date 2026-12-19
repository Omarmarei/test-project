// RELAY step 78a1: main's host of remote.js (Settings › "Phone remote" and the live list's yellow key).
import { signal } from '@preact/signals';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { Navigator } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { afterEach, describe, expect, it } from 'vitest';
import type { RelaySession } from '../data/engine';
import { EN } from '../i18n/en';
import { EN_LICENCE } from '../i18n/en-licence';
import { EN_REMOTE } from '../i18n/en-remote';
import type { ENGLISH } from '../i18n/english';
import { appI18n } from '../i18n/index';
import { LOADED } from '../i18n/loaded';
import { REMOTE_SCREEN } from '../remote/companion';
import { HelperMark } from '../remote/HelperMark';
import type { RemoteFile, RemoteFileOptions } from '../remote/remote';
import type { CatalogItem, SearchHit } from '@lablo/core';
import type { ItemRef, LoadedProfile, SearchRequest } from '@lablo/data';
import type { LocatedChannel } from '@lablo/data/client';
import type { FoundChannel } from '../live/live-state';
import { TV_VIEWS } from '../tv-views';
import type { RemoteKeySources } from './remote-file';
import { REMOTE_LOADING, createRemoteFileHost, remoteKeys, remoteLineup, remoteSearch } from './remote-file';

/** A relay session whose room never comes: the screen stays on "opening". */
const quiet = (): RelaySession =>
  ({
    open: () => new Promise(() => undefined),
    on: () => () => undefined,
    close: () => undefined,
  }) as unknown as RelaySession;

function setup(load?: (options: RemoteFileOptions) => Promise<RemoteFile>) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const keys = { gated: () => false, alert: () => null, typing: () => false, keyboard: () => ({ isOpen: false, dismiss: () => undefined }), activity: () => undefined, lifecycle: () => () => undefined };
  const search = { find: () => new Promise<never>(() => undefined), items: () => Promise.resolve([]), locked: () => false, open: () => undefined };
  const never = (): Promise<never> => new Promise<never>(() => undefined);
  const lineup = { engine: { profile: never, categories: never, sourceStatus: never, items: never, itemsByKey: never }, locked: () => false, locate: never, open: () => undefined };
  // (Step 78f1: the edits' engine and the live screen's reads go to remote.js as main gave them.)
  const edits = { engine: { profile: never, categories: never, itemsByKey: never, editProfile: never }, changed: () => undefined };
  // (Step 79a2: the alert host, the parental PIN and the TV's platform go to remote.js as main gave them.)
  const alerts = { show: () => ({ answer: never(), close: () => undefined }) };
  const pin = { has: () => Promise.resolve(false), ask: () => undefined };
  // (Step 79b3a: main's word that a phone was kept goes to remote.js too.)
  const trusted = () => undefined;
  // (Step 79d2: Settings' language and player options go to remote.js too, for a helper's settings.)
  const settings = () => null;
  // (Step 96i3: main's word that a phone was taken, for the `remote-used` mark and the tip.)
  const connected = () => undefined;
  // (Step 96x: the player and the TV's volume for a phone's sound buttons.)
  const sound = { player: () => null, volume: undefined };
  // The TV's remote.js (tv-views.tsx, step 102b) unless a test gives its own.
  const base = { nav, session: quiet, relay: 'http://relay.test', api: 'http://api.test', lang: () => 'en', keys, sound, search, lineup, edits, alerts, pin, tv: 'tizen' as const, trusted, connected, settings, load: TV_VIEWS.files.remote };
  return { nav, base, host: createRemoteFileHost(load === undefined ? base : { ...base, load }) };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('remoteKeys (step 78b1)', () => {
  function sources() {
    const gate = signal<unknown>(null);
    const shown = signal<unknown>(null);
    const alertNav = { handle: () => 'screen' } as unknown as Navigator;
    const keyboard = { isOpen: false, dismissed: 0, dismiss: () => undefined as void };
    keyboard.dismiss = () => {
      keyboard.dismissed += 1;
    };
    let focused: EventTarget | null = null;
    let activity = 0;
    const heard: Array<(event: LifecycleEvent) => void> = [];
    const given: RemoteKeySources = {
      gate,
      alerts: { shown, binding: { nav: alertNav } } as unknown as RemoteKeySources['alerts'],
      keyboard: () => keyboard,
      focused: () => focused,
      activity: () => {
        activity += 1;
      },
      lifecycle: (listener) => {
        heard.push(listener);
        return () => undefined;
      },
    };
    return { keys: remoteKeys(given), gate, shown, alertNav, keyboard, focus: (to: EventTarget | null) => (focused = to), activity: () => activity, heard };
  }

  it('is gated while the gate shows a view', () => {
    const t = sources();
    expect(t.keys.gated()).toBe(false);
    t.gate.value = { kind: 'update' };
    expect(t.keys.gated()).toBe(true);
  });

  it("gives the alert host's navigator while an alert shows, else none", () => {
    const t = sources();
    expect(t.keys.alert()).toBeNull();
    t.shown.value = { id: 'a' };
    expect(t.keys.alert()).toBe(t.alertNav);
  });

  it("types while the TV's keyboard is open or a text field has the focus", () => {
    const t = sources();
    expect(t.keys.typing()).toBe(false);
    t.keyboard.isOpen = true;
    expect(t.keys.typing()).toBe(true);
    t.keyboard.isOpen = false;
    t.focus({ tagName: 'input' } as unknown as EventTarget);
    expect(t.keys.typing()).toBe(true);
    t.focus({ tagName: 'BUTTON' } as unknown as EventTarget);
    expect(t.keys.typing()).toBe(false);
  });

  it("gives the TV's keyboard for a phone's text to close (step 78c)", () => {
    const t = sources();
    t.keys.keyboard().dismiss();
    expect(t.keys.keyboard()).toBe(t.keyboard);
    expect(t.keyboard.dismissed).toBe(1);
  });

  it("passes the remote's activity and the lifecycle on", () => {
    const t = sources();
    t.keys.activity();
    expect(t.activity()).toBe(1);
    const listener = (): void => undefined;
    t.keys.lifecycle(listener);
    expect(t.heard).toEqual([listener]);
  });
});

describe('remoteSearch (step 78d)', () => {
  function sources(profile: LoadedProfile | null) {
    const finds: SearchRequest[] = [];
    const reads: ItemRef[][] = [];
    const opened: Array<[CatalogItem, SearchHit]> = [];
    let locked = false;
    const result = { query: 'q', hits: [], total: 0 };
    const search = remoteSearch({
      engine: {
        profile: () => Promise.resolve(profile),
        find: (req) => {
          finds.push(req);
          return Promise.resolve(result);
        },
        items: (refs) => {
          reads.push(refs);
          return Promise.resolve([null]);
        },
      },
      locked: () => locked,
      open: (item, hit) => opened.push([item, hit]),
    });
    return { search, finds, reads, opened, result, lock: (on: boolean) => (locked = on) };
  }
  const profile = (ids: string[]): LoadedProfile => ({ doc: { sources: ids.map((id) => ({ id })) } }) as unknown as LoadedProfile;

  it("searches as the TV's search screen does: the profile's sources in its order, 200 hits at most, the kinds asked", async () => {
    const t = sources(profile(['b2', 'a1']));
    expect(await t.search.find('news', undefined)).toBe(t.result);
    await t.search.find('news', ['movie', 'series']);
    expect(t.finds).toEqual([
      { query: 'news', sources: ['b2', 'a1'], limit: 200 },
      { query: 'news', kinds: ['movie', 'series'], sources: ['b2', 'a1'], limit: 200 },
    ]);
    expect('kinds' in t.finds[0]!).toBe(false);
  });

  it('searches no source without a profile', async () => {
    const t = sources(null);
    await t.search.find('news', undefined);
    expect(t.finds[0]!.sources).toEqual([]);
  });

  it("reads the items, and passes the licence's lock and the opening on", async () => {
    const t = sources(null);
    const ref = { src: 's', kind: 'live', gen: 1, catIdx: 0, chunk: 0, slot: 0 } as const;
    expect(await t.search.items([ref])).toEqual([null]);
    expect(t.reads).toEqual([[ref]]);
    expect(t.search.locked()).toBe(false);
    t.lock(true);
    expect(t.search.locked()).toBe(true);
    const item = { key: 'x:s:live:1' } as CatalogItem;
    const hit = { src: 's' } as SearchHit;
    t.search.open(item, hit);
    expect(t.opened).toEqual([[item, hit]]);
  });
});

describe('remoteLineup (step 78e1)', () => {
  it("gives the engine on, the licence's lock, and a channel located by its key played from its group", async () => {
    const asked: unknown[] = [];
    const played: FoundChannel[] = [];
    const item = { key: 'x:s:live:9' } as CatalogItem;
    const channel: LocatedChannel = { src: 's', kind: 'live', gen: 3, catIdx: 2, chunk: 1, slot: 4, item };
    let locked = false;
    const engine = {
      profile: () => Promise.resolve(null),
      categories: () => Promise.resolve([]),
      sourceStatus: () => Promise.resolve([]),
      items: () => Promise.resolve([]),
      itemsByKey: () => Promise.resolve([]),
      located: (req: { key: string }) => {
        asked.push(req);
        return Promise.resolve(req.key === item.key ? channel : null);
      },
    };
    const lineup = remoteLineup({ engine, locked: () => locked, playFound: (found) => played.push(found) });
    expect(lineup.engine).toBe(engine);
    expect(await lineup.locate('x:s:live:9')).toBe(channel);
    expect(await lineup.locate('x:s:live:8')).toBeNull();
    expect(asked).toEqual([{ key: 'x:s:live:9' }, { key: 'x:s:live:8' }]);
    expect(lineup.locked()).toBe(false);
    locked = true;
    expect(lineup.locked()).toBe(true);
    lineup.open(channel);
    // The reminder's Watch's place: the channel's key, where it is stored, and its item.
    expect(played).toEqual([{ key: 'x:s:live:9', src: 's', catIdx: 2, chunk: 1, slot: 4, item }]);
  });
});

describe('createRemoteFileHost', () => {
  const english = LOADED.en;
  afterEach(() => {
    LOADED.en = english;
  });

  it('keeps its loading screen’s id', () => {
    expect(REMOTE_LOADING).toBe('remote-loading');
  });

  it('loads remote.js the first time behind its own loading screen, then opens the screen; later at once, on the same companion', async () => {
    const asked: RemoteFileOptions[] = [];
    let give: (file: RemoteFile) => void = () => undefined;
    const opened: number[] = [];
    const { nav, base, host } = setup(
      (options) =>
        new Promise<RemoteFile>((resolve) => {
          asked.push(options);
          give = resolve;
        }),
    );
    expect(host.file.id).toBe(REMOTE_LOADING);
    host.open();
    expect(nav.top.id).toBe(REMOTE_LOADING);
    // The file gets the host's options but its loader.
    const { load: _tv, ...given } = base;
    expect(asked).toEqual([given]);
    const file = { companion: { open: () => opened.push(1) }, Screen: () => null, screens: [REMOTE_SCREEN] } as unknown as RemoteFile;
    give(file);
    await settle();
    expect(nav.top.id).toBe('live');
    expect(opened).toEqual([1]);
    expect(host.file.loaded.value).toBe(file);
    host.open();
    expect(opened).toEqual([1, 1]);
    expect(asked).toHaveLength(1);
  });

  it("loads the app's remote.js by default: the screen on the navigator, its English words in first", async () => {
    // Main's English and licence.js's, as on a TV that hasn't opened remote.js yet.
    LOADED.en = { ...EN, ...EN_LICENCE } as Partial<typeof ENGLISH> as typeof ENGLISH;
    const runtime = appI18n('en-US', { isolate: false });
    const { nav, host } = setup();
    host.open();
    expect(nav.top.id).toBe(REMOTE_LOADING);
    await expect.poll(() => nav.top.id).toBe(REMOTE_SCREEN);
    expect(host.file.loaded.value?.screens).toEqual([REMOTE_SCREEN]);
    // The helper's mark (step 79b3b) is remote.js's too.
    expect(host.file.loaded.value?.Mark).toBe(HelperMark);
    // So are a helper's requests (step 79d1): a key is refused there.
    const answers: unknown[] = [];
    host.file.loaded.value?.helpers.request(1, { k: 'key', n: 3, key: 'OK' }, (answer) => answers.push(answer));
    expect(answers).toEqual([{ k: 'ack', re: 3, why: 'refused' }]);
    expect(host.file.loaded.value?.companion.view.value).toEqual({ kind: 'opening' });
    expect(runtime.t('remote.disconnect')).toBe('Disconnect the phone');
    // (startup.js's part, step 81c2, isn't remote.js's to add.)
    expect(LOADED.en).toEqual({ ...EN, ...EN_LICENCE, ...EN_REMOTE });
  });
});
