import { describe, expect, it, vi } from 'vitest';
import type { AndroidDocument, AndroidEnv, ShellBridge } from './index';
import { BACK_KEY, PLAIN_SCREEN, SHELL_EVENT_HANDLER, androidDeviceInfo, androidTouch, parseScreenMetrics, androidKeyToIntent, androidTextKey, createAndroidPlatform, parseAndroidFacts, parsePickedFile, readShell } from './index';

/** A key as WebView 66 gives it on the API 28 TV emulator (spike S10): keyCode 0 for most media keys. */
const key = (k: string, keyCode = 0): { key: string; keyCode: number } => ({ key: k, keyCode });

describe('Android key map (by key, never keyCode)', () => {
  it.each([
    ['ArrowUp', 'UP'],
    ['ArrowDown', 'DOWN'],
    ['ArrowLeft', 'LEFT'],
    ['ArrowRight', 'RIGHT'],
    ['Enter', 'OK'],
    [BACK_KEY, 'BACK'],
    ['BrowserBack', 'BACK'],
    ['Escape', 'BACK'],
    ['ChannelUp', 'CH_UP'],
    ['ChannelDown', 'CH_DOWN'],
    ['PageUp', 'CH_UP'],
    ['PageDown', 'CH_DOWN'],
    ['MediaPlayPause', 'PLAY_PAUSE'],
    ['MediaPlay', 'PLAY_PAUSE'],
    ['MediaPause', 'PLAY_PAUSE'],
    ['MediaStop', 'STOP'],
    ['MediaFastForward', 'FF'],
    ['MediaRewind', 'RW'],
    ['Info', 'INFO'],
    ['Guide', 'GUIDE'],
    ['ColorF0Red', 'RED'],
    ['ColorF1Green', 'GREEN'],
    ['ColorF2Yellow', 'YELLOW'],
    ['ColorF3Blue', 'BLUE'],
    ['MediaLast', 'PREV_CH'],
    ['MediaAudioTrack', 'AUDIO'],
    ['ClosedCaptionToggle', 'SUBTITLES'],
    ['0', 'DIGIT_0'],
    ['5', 'DIGIT_5'],
    ['9', 'DIGIT_9'],
  ])('%s -> %s', (name, intent) => {
    expect(androidKeyToIntent(key(name))).toBe(intent);
  });

  it('ignores keyCode: the colour keys come as 0 and CH± with the codes of PageUp/PageDown', () => {
    expect(androidKeyToIntent({ key: 'ColorF0Red', keyCode: 0 })).toBe('RED');
    expect(androidKeyToIntent({ key: 'ChannelUp', keyCode: 33 })).toBe('CH_UP');
    // webOS's Back code, or a key with no name: nothing, whatever the code.
    expect(androidKeyToIntent({ keyCode: 461 })).toBeNull();
    expect(androidKeyToIntent({ key: 'Unidentified', keyCode: 13 })).toBeNull();
    // Backspace deletes in a field; it is not Back on Android.
    expect(androidKeyToIntent(key('Backspace', 8))).toBeNull();
  });

  it('leaves presses with Ctrl, Alt or Meta to the system', () => {
    expect(androidKeyToIntent({ key: 'ArrowUp', keyCode: 38, ctrlKey: true })).toBeNull();
    expect(androidKeyToIntent({ key: '5', keyCode: 53, altKey: true })).toBeNull();
    expect(androidKeyToIntent({ key: BACK_KEY, keyCode: 0, metaKey: true })).toBeNull();
  });

  it('ends a text edit on Enter, Back and up/down; every other key types', () => {
    expect(androidTextKey(key('Enter', 13))).toBe('done');
    expect(androidTextKey(key(BACK_KEY))).toBe('close');
    expect(androidTextKey(key('BrowserBack'))).toBe('close');
    expect(androidTextKey(key('Escape', 27))).toBe('close');
    expect(androidTextKey(key('ArrowUp', 38))).toBe('up');
    expect(androidTextKey(key('ArrowDown', 40))).toBe('down');
    expect(androidTextKey(key('ArrowLeft', 37))).toBeNull();
    expect(androidTextKey(key('Backspace', 8))).toBeNull();
    expect(androidTextKey(key('a', 65))).toBeNull();
    expect(androidTextKey({ key: 'Enter', keyCode: 13, ctrlKey: true })).toBeNull();
  });
});

describe('the device facts', () => {
  const TV = JSON.stringify({ model: 'Android TV', manufacturer: 'Google', release: '9', sdk: 28, build: 'PSR1.180720.075', tv: true, webView: 'com.google.android.webview 66.0.3359.158' });
  const UA = 'Mozilla/5.0 (Linux; Android 9; Android TV Build/PSR1.180720.075; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/66.0.3359.158 Mobile Safari/537.36';

  it('reads the shell JSON, keeping only well-typed fields', () => {
    expect(parseAndroidFacts(TV)).toEqual({ model: 'Android TV', manufacturer: 'Google', release: '9', sdk: 28, build: 'PSR1.180720.075', tv: true, webView: 'com.google.android.webview 66.0.3359.158' });
    expect(parseAndroidFacts(JSON.stringify({ model: '', release: 9, sdk: 28.5, tv: 'yes', build: null }))).toEqual({});
    expect(parseAndroidFacts(JSON.stringify({ sdk: 0 }))).toEqual({});
  });

  it.each([null, undefined, '', 'not json', '[1,2]', 'null', '"text"', '42'])('reads %j as no facts', (text) => {
    expect(parseAndroidFacts(text)).toEqual({});
  });

  it('gives the app a full-tier Android device with no model year and no country', () => {
    expect(androidDeviceInfo(parseAndroidFacts(TV), UA, 'ar-SA')).toEqual({
      platform: 'android',
      model: 'Android TV',
      modelYear: null,
      osVersion: '9',
      firmware: 'PSR1.180720.075',
      chromiumVersion: 66,
      tier: 'full',
      locale: 'ar-SA',
      country: null,
      details: { device: 'tv', manufacturer: 'Google', sdk: '28', webView: 'com.google.android.webview 66.0.3359.158' },
    });
  });

  it('stays full tier and fills the gaps without a shell (an old engine too)', () => {
    const info = androidDeviceInfo({}, 'Mozilla/5.0 Chrome/53.0.2785.34 Safari/537.36', '');
    expect(info).toMatchObject({ model: 'unknown', osVersion: 'unknown', firmware: 'unknown', chromiumVersion: 53, tier: 'full', locale: 'en-US', details: { device: 'tv' } });
    expect(androidDeviceInfo({ tv: false, release: '16' }, UA, 'fr-FR')).toMatchObject({ osVersion: '16', firmware: '16', details: { device: 'phone' } });
  });
});

/** A fake page: the focused element records what is dispatched on it. */
function fakePage(): { doc: AndroidDocument & { hidden: boolean; fire(): void }; focused: Event[]; body: Event[] } {
  const focused: Event[] = [];
  const body: Event[] = [];
  const listeners = new Set<() => void>();
  const element = (into: Event[]): EventTarget => ({
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: (event: Event) => {
      into.push(event);
      return true;
    },
  });
  const doc = {
    hidden: false,
    activeElement: element(focused) as EventTarget | null,
    body: element(body),
    addEventListener: (_type: 'visibilitychange', listener: () => void) => void listeners.add(listener),
    removeEventListener: (_type: 'visibilitychange', listener: () => void) => void listeners.delete(listener),
    dispatchEvent: () => true,
    fire: () => {
      for (const listener of [...listeners]) listener();
    },
  };
  return { doc, focused, body };
}

/** An event the fake makes: its type and key. */
type FakeKey = Event & { readonly key: string };

function envWith(shell: ShellBridge | null, extra: Partial<AndroidEnv> = {}): { env: AndroidEnv; host: Record<string, unknown>; page: ReturnType<typeof fakePage> } {
  const host: Record<string, unknown> = {};
  const page = fakePage();
  const env: AndroidEnv = {
    shell,
    host,
    document: page.doc,
    userAgent: 'Chrome/66.0.3359.158',
    language: 'en-US',
    search: '',
    keyEvent: (type, k) => ({ type, key: k }) as unknown as Event,
    screen: { width: 412, height: 915 },
    ...extra,
  };
  return { env, host, page };
}

const emit = (host: Record<string, unknown>, name: string, value: string): void => (host[SHELL_EVENT_HANDLER] as (n: string, v: string) => void)(name, value);

describe('createAndroidPlatform', () => {
  it('finds the bridge on the page only as an object', () => {
    const bridge = { deviceInfo: () => '{}' };
    expect(readShell({ LabloShell: bridge })).toBe(bridge);
    expect(readShell({})).toBeNull();
    expect(readShell({ LabloShell: 'x' })).toBeNull();
    expect(readShell(null)).toBeNull();
  });

  it("dispatches the shell's Back on the focused element, down then up, as the remote's Back", () => {
    const { env, host, page } = envWith({});
    const platform = createAndroidPlatform(env);
    emit(host, 'keydown', BACK_KEY);
    emit(host, 'keyup', BACK_KEY);
    expect(page.focused.map((event) => [event.type, (event as FakeKey).key])).toEqual([
      ['keydown', BACK_KEY],
      ['keyup', BACK_KEY],
    ]);
    expect(platform.keyToIntent({ key: (page.focused[0] as FakeKey).key, keyCode: 0 })).toBe('BACK');
    expect(platform.textKey({ key: BACK_KEY, keyCode: 0 })).toBe('close');
    expect(platform.rootBackPolicy()).toBe('platform-back');
  });

  it('dispatches it on the body when nothing has focus', () => {
    const { env, host, page } = envWith({});
    (page.doc as { activeElement: EventTarget | null }).activeElement = null;
    createAndroidPlatform(env);
    emit(host, 'keydown', BACK_KEY);
    expect(page.body.map((event) => event.type)).toEqual(['keydown']);
  });

  it('reports visibility and a relaunch to each listener until it unsubscribes', () => {
    const { env, host, page } = envWith({});
    const platform = createAndroidPlatform(env);
    const events: string[] = [];
    const stop = platform.onLifecycle((event) => events.push(event));
    page.doc.hidden = true;
    page.doc.fire();
    emit(host, 'relaunch', '');
    page.doc.hidden = false;
    page.doc.fire();
    stop();
    page.doc.fire();
    emit(host, 'relaunch', '');
    expect(events).toEqual(['hidden', 'relaunch', 'visible']);
  });

  it('reports the system keyboard shown and hidden', () => {
    const { env, host } = envWith({});
    const platform = createAndroidPlatform(env);
    const seen: boolean[] = [];
    const stop = platform.onSoftKeyboard((visible) => seen.push(visible));
    emit(host, 'keyboard', 'shown');
    emit(host, 'keyboard', 'hidden');
    stop();
    emit(host, 'keyboard', 'shown');
    expect(seen).toEqual([true, false]);
  });

  it('ignores events it does not know', () => {
    const { env, host, page } = envWith({});
    createAndroidPlatform(env);
    emit(host, 'something', 'x');
    expect(page.focused).toEqual([]);
  });

  it("types with the app's keyboard on a TV, unless asked for the native one, and the system's on a phone", () => {
    expect(createAndroidPlatform(envWith({ television: () => true }).env).ownKeyboard).toBe(true);
    expect(createAndroidPlatform(envWith({ television: () => true }, { search: '?keyboard=native' }).env).ownKeyboard).toBe(false);
    expect(createAndroidPlatform(envWith({ television: () => false }).env).ownKeyboard).toBe(false);
    // The TV build with no shell (a desktop browser): the TV's way.
    expect(createAndroidPlatform(envWith(null).env).ownKeyboard).toBe(true);
    // A shell whose call throws: the TV's way too.
    expect(createAndroidPlatform(envWith({ television: () => { throw new Error('gone'); } }).env).ownKeyboard).toBe(true);
  });

  it("gives a phone's font size and insets, and their changes, and a TV none (step 103a1)", () => {
    const sent = '{"fontScale":1.3,"insets":[24,0,48,0]}';
    const { env, host } = envWith({ television: () => false, metrics: () => sent });
    const touch = createAndroidPlatform(env).touch;
    expect(touch?.metrics()).toEqual({ fontScale: 1.3, insets: { top: 24, right: 0, bottom: 48, left: 0 } });
    const seen: unknown[] = [];
    const stop = touch!.onMetrics((metrics) => seen.push(metrics));
    emit(host, 'metrics', '{"fontScale":1.3,"insets":[0,32,21,40.5]}');
    stop();
    emit(host, 'metrics', sent);
    expect(seen).toEqual([{ fontScale: 1.3, insets: { top: 0, right: 32, bottom: 21, left: 40.5 } }]);
    // A TV, and the TV build with no shell, never scale.
    expect(createAndroidPlatform(envWith({ television: () => true, metrics: () => sent }).env).touch).toBeUndefined();
    expect(createAndroidPlatform(envWith(null).env).touch).toBeUndefined();
    // An older shell without the method: the plain screen.
    expect(createAndroidPlatform(envWith({ television: () => false }).env).touch?.metrics()).toEqual(PLAIN_SCREEN);
  });

  it("opens the shell's file picker and answers with its `file` event, one picker at a time (step 103a2b)", async () => {
    let opens = 0;
    let refuse = false;
    const { env, host } = envWith({ television: () => false, pickFile: () => (opens++, !refuse) });
    const touch = createAndroidPlatform(env).touch!;
    const first = touch.pickFile!();
    // A second tap while the picker is open: nothing, and no second picker.
    expect(await touch.pickFile!()).toBeNull();
    expect(opens).toBe(1);
    emit(host, 'file', '{"name":"My list.m3u","size":2048,"url":"https://appassets.androidplatform.net/file/?id=a1"}');
    expect(await first).toEqual({ name: 'My list.m3u', size: 2048, url: 'https://appassets.androidplatform.net/file/?id=a1' });
    // Backed out.
    const second = touch.pickFile!();
    emit(host, 'file', '{}');
    expect(await second).toBeNull();
    // A shell that couldn't open one: none at once, and the next tap opens again.
    refuse = true;
    expect(await touch.pickFile!()).toBeNull();
    refuse = false;
    const fourth = touch.pickFile!();
    expect(opens).toBe(4);
    emit(host, 'file', '{"name":"b.m3u","url":"blob:b"}');
    expect(await fourth).toEqual({ name: 'b.m3u', size: 0, url: 'blob:b' });
    // A `file` event nobody asked for changes nothing.
    emit(host, 'file', '{"name":"c.m3u","url":"blob:c"}');
    // An older shell without the method, a TV: no picker.
    expect(createAndroidPlatform(envWith({ television: () => false }).env).touch?.pickFile).toBeUndefined();
    expect(createAndroidPlatform(envWith({ television: () => true, pickFile: () => true }).env).touch).toBeUndefined();
  });

  it('reads a picked file only with a name and an address, its size 0 unless a whole positive number', () => {
    expect(parsePickedFile('{"name":"a.m3u","size":10,"url":"blob:a"}')).toEqual({ name: 'a.m3u', size: 10, url: 'blob:a' });
    expect(parsePickedFile('{"name":"a.m3u","size":1.5,"url":"blob:a"}')?.size).toBe(0);
    expect(parsePickedFile('{"name":"a.m3u","size":-4,"url":"blob:a"}')?.size).toBe(0);
    expect(parsePickedFile('{"name":"a.m3u","size":"10","url":"blob:a"}')?.size).toBe(0);
    for (const bad of ['{"name":"","url":"blob:a"}', '{"name":"a.m3u","url":""}', '{"url":"blob:a"}', '{"name":"a.m3u"}', '[]', 'null', 'not json', '', null, undefined]) {
      expect(parsePickedFile(bad), String(bad)).toBeNull();
    }
  });

  it('tells a phone from a tablet by the short side of the whole screen, either way up (step 103a2a)', () => {
    const phone = (width: number, height: number): boolean | undefined => createAndroidPlatform(envWith({ television: () => false }, { screen: { width, height } }).env).touch?.phone;
    expect(phone(412, 915)).toBe(true);
    expect(phone(915, 412)).toBe(true);
    expect(phone(599, 1000)).toBe(true);
    // Android's tablet line (sw600dp): 600 on the short side is a tablet.
    expect(phone(600, 960)).toBe(false);
    expect(phone(1280, 800)).toBe(false);
  });

  it('reads the screen facts, any field wrong taking its default', () => {
    expect(parseScreenMetrics('{"fontScale":0.85,"insets":[1,2,3,4]}')).toEqual({ fontScale: 0.85, insets: { top: 1, right: 2, bottom: 3, left: 4 } });
    expect(parseScreenMetrics('{"fontScale":-1,"insets":[-5,"8",null]}')).toEqual(PLAIN_SCREEN);
    expect(parseScreenMetrics('{"fontScale":2}')).toEqual({ fontScale: 2, insets: PLAIN_SCREEN.insets });
    for (const bad of [null, undefined, '', 'nonsense', '[]', '7', 'null']) expect(parseScreenMetrics(bad), String(bad)).toEqual(PLAIN_SCREEN);
  });

  it('says whether the page runs on a phone or tablet in the shell', () => {
    expect(androidTouch({ LabloShell: { television: () => false } })).toBe(true);
    expect(androidTouch({ LabloShell: { television: () => true } })).toBe(false);
    expect(androidTouch({ LabloShell: {} })).toBe(false);
    expect(androidTouch({})).toBe(false);
    expect(androidTouch({ LabloShell: { television: () => { throw new Error('gone'); } } })).toBe(false);
  });

  it("gives the shell's facts and device ID", async () => {
    const shell: ShellBridge = { deviceInfo: () => JSON.stringify({ model: 'SHIELD Android TV', release: '11', sdk: 30, tv: true }), deviceId: () => 'a1b2c3d4e5f60718' };
    const platform = createAndroidPlatform(envWith(shell).env);
    expect(platform.id).toBe('android');
    await expect(platform.info()).resolves.toMatchObject({ platform: 'android', model: 'SHIELD Android TV', osVersion: '11', tier: 'full', chromiumVersion: 66 });
    await expect(platform.deviceSecret()).resolves.toBe('a1b2c3d4e5f60718');
    expect(platform.registerKeys().skipped).not.toBeNull();
  });

  it.each([[null], [''], [undefined]])('has no device ID when the shell gives %j', async (id) => {
    const platform = createAndroidPlatform(envWith({ deviceId: () => id as string | null }).env);
    await expect(platform.deviceSecret()).resolves.toBeNull();
  });

  it('has no device ID and unknown facts without a shell', async () => {
    const platform = createAndroidPlatform(envWith(null).env);
    await expect(platform.deviceSecret()).resolves.toBeNull();
    await expect(platform.info()).resolves.toMatchObject({ model: 'unknown', tier: 'full' });
    await expect(platform.setScreenSaver(false)).resolves.toBe('unsupported');
    await expect(platform.screenReader()).resolves.toEqual({ on: null, detail: 'no Android shell' });
    await expect(platform.speak('hello')).resolves.toBe('unsupported');
    expect(platform.volume).toBeUndefined();
  });

  it('keeps the screen on while the screensaver is kept away, and lets it sleep again', async () => {
    const keepScreenOn = vi.fn();
    const platform = createAndroidPlatform(envWith({ keepScreenOn }).env);
    await expect(platform.setScreenSaver(false)).resolves.toBe('done');
    await expect(platform.setScreenSaver(true)).resolves.toBe('done');
    expect(keepScreenOn.mock.calls).toEqual([[true], [false]]);
  });

  it("says a refused shell call, and never throws into the app", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const boom = (): never => {
      throw new Error('native failure');
    };
    const platform = createAndroidPlatform(envWith({ keepScreenOn: boom, screenReader: boom, speak: boom, deviceId: boom, deviceInfo: boom }).env);
    await expect(platform.setScreenSaver(false)).resolves.toBe('unsupported');
    await expect(platform.screenReader()).resolves.toEqual({ on: null, detail: 'the shell refused' });
    await expect(platform.speak('hi')).resolves.toBe('unsupported');
    await expect(platform.deviceSecret()).resolves.toBeNull();
    await expect(platform.info()).resolves.toMatchObject({ model: 'unknown' });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('asks TalkBack and has it speak', async () => {
    const speak = vi.fn((text: string) => text !== '');
    const on = createAndroidPlatform(envWith({ screenReader: () => true, speak }).env);
    await expect(on.screenReader()).resolves.toEqual({ on: true, detail: 'a screen reader with spoken feedback (TalkBack)' });
    await expect(on.speak('Channel 5')).resolves.toBe('done');
    expect(speak).toHaveBeenCalledWith('Channel 5');
    const off = createAndroidPlatform(envWith({ screenReader: () => false, speak: () => false }).env);
    await expect(off.screenReader()).resolves.toEqual({ on: false, detail: 'a screen reader with spoken feedback (TalkBack)' });
    await expect(off.speak('Channel 5')).resolves.toBe('unsupported');
  });

  it('turns the media volume through the shell', () => {
    const calls: string[] = [];
    let muted = true;
    const platform = createAndroidPlatform(
      envWith({
        volume: (change) => {
          calls.push(change);
          if (change === 'unmute') muted = false;
          return change !== 'down';
        },
        muted: () => muted,
      }).env,
    );
    const volume = platform.volume;
    expect(volume).toBeDefined();
    expect(volume?.muted()).toBe(true);
    expect(volume?.up()).toBe(true);
    expect(volume?.down()).toBe(false);
    expect(volume?.unmute()).toBe(true);
    expect(volume?.muted()).toBe(false);
    expect(calls).toEqual(['up', 'down', 'unmute']);
  });

  it('has no volume when the shell lacks either half', () => {
    expect(createAndroidPlatform(envWith({ volume: () => true }).env).volume).toBeUndefined();
    expect(createAndroidPlatform(envWith({ muted: () => false }).env).volume).toBeUndefined();
  });

  it('leaves through the shell', () => {
    const exit = vi.fn();
    createAndroidPlatform(envWith({ exit }).env).exitApp();
    expect(exit).toHaveBeenCalledOnce();
  });
});

/** A stage that notes what an engine puts in it (`createStageVideo` makes a `<video>` there). */
function fakeStage(): { stage: HTMLElement; added: string[] } {
  const added: string[] = [];
  const video = { setAttribute: () => undefined, style: {}, addEventListener: () => undefined, removeEventListener: () => undefined };
  const stage = {
    ownerDocument: {
      createElement: (tag: string) => {
        added.push(tag);
        return video;
      },
    },
    appendChild: () => undefined,
  };
  return { stage: stage as unknown as HTMLElement, added };
}

describe("the Android player (step 101e)", () => {
  it("plays through the shell's Media3 player, with no <video> in the page", () => {
    const { stage, added } = fakeStage();
    const engines = createAndroidPlatform(envWith({ playerLoad: () => undefined }).env).createEngines(stage);
    expect(engines.map((engine) => engine.kind)).toEqual(['exo']);
    expect(added).toEqual([]);
  });

  it('uses the page’s own <video> outside the shell (a desktop browser)', () => {
    const { stage, added } = fakeStage();
    const engines = createAndroidPlatform(envWith(null).env).createEngines(stage);
    expect(engines.map((engine) => engine.kind)).toEqual(['html5']);
    expect(added).toEqual(['video']);
  });

  it("hands the shell's player events to the engine: a load resolves on its ready", async () => {
    const loads: number[] = [];
    const { env, host } = envWith({ playerLoad: (token) => void loads.push(token) });
    const [engine] = createAndroidPlatform(env).createEngines(fakeStage().stage);
    const load = engine!.load({ url: 'http://provider.example/live/u/p/1.ts', container: 'ts', live: true }, 7);
    expect(loads).toEqual([7]);
    emit(host, 'player', JSON.stringify({ t: 7, e: 'ready' }));
    await expect(load).resolves.toBeUndefined();
  });

  it('stops listening once the engine is destroyed', () => {
    const { env, host } = envWith({ playerLoad: () => undefined });
    const [engine] = createAndroidPlatform(env).createEngines(fakeStage().stage);
    const seen: string[] = [];
    engine!.on((event) => void seen.push(event.type));
    void engine!.load({ url: 'http://provider.example/live/u/p/1.ts', container: 'ts', live: true }, 1).catch(() => undefined);
    emit(host, 'player', JSON.stringify({ t: 1, e: 'firstFrame' }));
    engine!.destroy();
    emit(host, 'player', JSON.stringify({ t: 1, e: 'buffering' }));
    expect(seen).toEqual(['firstFrame']);
  });
});
