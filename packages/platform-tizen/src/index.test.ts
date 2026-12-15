import { afterEach, describe, expect, it, vi } from 'vitest';
import { nativeKeyboardAsked } from '@lablo/platform-api';
import type { TizenKey } from './index';
import { FakeAvplay, FakeClock, settle } from './fake-avplay';
import { TIZEN_IME_CANCEL, TIZEN_IME_DONE, buildTizenKeyMap, createTizenEngines, createTizenPlatform, registerTizenKeys, tizenChromiumVersion, tizenKeysToRegister, tizenModelYear, tizenServiceCountry, tizenTextKey } from './index';

describe('Tizen key registration', () => {
  it('registers every non-mandatory key when the supported-key list is unavailable', () => {
    const names = tizenKeysToRegister(null);
    expect(names).toEqual(expect.arrayContaining(['ChannelUp', 'ChannelDown', 'ColorF0Red', '0', '9', 'PreviousChannel', 'MTS', 'Caption']));
    // Arrows, Enter and Back always reach the app and cannot be registered.
    expect(names).not.toContain('ArrowUp');
    expect(names).not.toContain('Enter');
    expect(names).not.toContain('Back');
  });

  it('registers only keys the TV supports', () => {
    const supported = [
      { name: 'ChannelUp', code: 427 },
      { name: 'ColorF0Red', code: 403 },
      { name: 'Exit', code: 10182 },
    ];
    expect(tizenKeysToRegister(supported)).toEqual(['ChannelUp', 'ColorF0Red']);
  });
});

describe('registerTizenKeys (what spike S10 records)', () => {
  /** A fake `tizen.tvinputdevice`: the keys it lists, the ones it refuses, the calls it got. */
  function device(supported: TizenKey[] | Error, refuse: Record<string, unknown> = {}) {
    const calls: string[] = [];
    return {
      calls,
      input: {
        getSupportedKeys: (): TizenKey[] => {
          if (supported instanceof Error) throw supported;
          return supported;
        },
        registerKey: (name: string): void => {
          calls.push(name);
          if (name in refuse) throw refuse[name];
        },
      },
    };
  }

  it('registers each supported key, one call each, and names ours the TV lacks', () => {
    // A TV's key objects may keep their fields on a prototype (host objects): the report copies them out.
    const hostKey = (name: string, code: number): TizenKey => Object.create({ name, code }) as TizenKey;
    const { input, calls } = device([hostKey('ChannelUp', 427), hostKey('ColorF0Red', 403), hostKey('Exit', 10182)]);
    const report = registerTizenKeys(input);
    expect(calls).toEqual(['ChannelUp', 'ColorF0Red']);
    expect(report).toMatchObject({ skipped: null, registered: ['ChannelUp', 'ColorF0Red'], refused: [] });
    expect(report.supported).toEqual([
      { name: 'ChannelUp', code: 427 },
      { name: 'ColorF0Red', code: 403 },
      { name: 'Exit', code: 10182 },
    ]);
    expect(report.unsupported).toEqual(tizenKeysToRegister(null).filter((n) => n !== 'ChannelUp' && n !== 'ColorF0Red'));
    expect(report.unsupported).toContain('PreviousChannel');
  });

  it('keeps going past a refused key, with the reason of a WebAPIException or an Error', () => {
    const { input, calls } = device([], {});
    // No supported list: every key is tried, and none is called unsupported.
    const unknown = device(new Error('SecurityError'), { Guide: { name: 'NotSupportedError', message: 'no Guide' }, Info: new Error('busy'), '0': 'plain' });
    const report = registerTizenKeys(unknown.input);
    expect(unknown.calls).toEqual(tizenKeysToRegister(null));
    expect(report.supported).toBeNull();
    expect(report.unsupported).toEqual([]);
    expect(report.refused).toEqual([
      { name: '0', error: 'plain' },
      { name: 'Info', error: 'Error: busy' },
      { name: 'Guide', error: 'NotSupportedError: no Guide' },
    ]);
    expect(report.registered).toHaveLength(tizenKeysToRegister(null).length - 3);
    expect(report.registered).not.toContain('Guide');
    // An empty list means the TV has none of them.
    expect(registerTizenKeys(input)).toMatchObject({ supported: [], registered: [], unsupported: tizenKeysToRegister(null) });
    expect(calls).toEqual([]);
  });

  it('says so when the key API is missing', () => {
    expect(registerTizenKeys(undefined)).toEqual({ skipped: 'no tizen.tvinputdevice', supported: null, registered: [], unsupported: [], refused: [] });
  });

  it('keeps a message that has no name', () => {
    const { input } = device(new Error('x'), { Guide: { message: 'just a message' } });
    expect(registerTizenKeys(input).refused).toEqual([{ name: 'Guide', error: 'just a message' }]);
  });
});

describe('Tizen key map', () => {
  it.each([
    [38, 'UP'],
    [13, 'OK'],
    [10009, 'BACK'],
    [427, 'CH_UP'],
    [428, 'CH_DOWN'],
    [48, 'DIGIT_0'],
    [57, 'DIGIT_9'],
    [10252, 'PLAY_PAUSE'],
    [415, 'PLAY_PAUSE'],
    [19, 'PLAY_PAUSE'],
    [413, 'STOP'],
    [417, 'FF'],
    [412, 'RW'],
    [457, 'INFO'],
    [458, 'GUIDE'],
    [403, 'RED'],
    [406, 'BLUE'],
    [10190, 'PREV_CH'],
    [10195, 'AUDIO'],
    [10221, 'SUBTITLES'],
  ])('default code %i -> %s', (code, intent) => {
    expect(buildTizenKeyMap(null).get(code)).toBe(intent);
  });

  it('prefers the codes the TV reports', () => {
    const map = buildTizenKeyMap([{ name: 'ColorF0Red', code: 9403 }]);
    expect(map.get(9403)).toBe('RED');
    expect(map.get(403)).toBeUndefined();
    expect(map.get(404)).toBe('GREEN');
  });
});

describe('Tizen version tables', () => {
  it.each([
    ['4.0', 2018, 56],
    ['4.0.0.3', 2018, 56],
    ['5.5', 2020, 69],
    ['7.0', 2023, 94],
    ['9.0', 2025, 120],
  ])('%s -> %i, Chromium %i', (version, year, chromium) => {
    expect(tizenModelYear(version)).toBe(year);
    expect(tizenChromiumVersion(version)).toBe(chromium);
  });

  it.each(['unknown', '', '42.0'])('unknown version %j -> null', (version) => {
    expect(tizenModelYear(version)).toBeNull();
    expect(tizenChromiumVersion(version)).toBeNull();
  });
});

describe('createTizenPlatform().info(): the year, the engine and the tier (ADR-015)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // Tizen's own user agents carry the engine as `69.0.3497.106/5.5`, with no `Chrome/` token.
  const tv = (platformVersion: string, userAgent: string): void => {
    vi.stubGlobal('window', {
      tizen: { systeminfo: { getCapability: () => platformVersion } },
      webapis: { productinfo: { getRealModel: () => 'UA32T5300AUXEG', getFirmware: () => 'T-KTS2UABC-2743.0' } },
    });
    vi.stubGlobal('navigator', { userAgent, language: 'en-GB' });
  };

  it('reads 2020, Chromium 69 and the full tier on the 2020 Samsung, whose user agent names no Chrome', async () => {
    tv('5.5', 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 5.5) AppleWebKit/537.36 (KHTML, like Gecko) 69.0.3497.106/5.5 TV Safari/537.36');
    expect(await createTizenPlatform().info()).toMatchObject({ platform: 'tizen', model: 'UA32T5300AUXEG', modelYear: 2020, osVersion: '5.5', chromiumVersion: 69, tier: 'full' });
  });

  it('gives the full tier to a Tizen newer than the table: no year, no engine (a 2026 set)', async () => {
    tv('10.0', 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 10.0) AppleWebKit/537.36 (KHTML, like Gecko) 130.0.6723.58/10.0 TV Safari/537.36');
    expect(await createTizenPlatform().info()).toMatchObject({ modelYear: null, osVersion: '10.0', chromiumVersion: null, tier: 'full' });
  });

  it('keeps the low tier for a set below the minimum (a developer install on a 2019 set)', async () => {
    tv('5.0', 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Version/5.0 TV Safari/537.36');
    expect(await createTizenPlatform().info()).toMatchObject({ modelYear: 2019, chromiumVersion: 63, tier: 'low' });
  });
});

describe('the Tizen store country (step 94c4)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const KEY = { CONFIG_KEY_SERVICE_COUNTRY: 'SERVICE_COUNTRY' };

  it('reads the service country with its key, upper case; null for anything but two letters, a missing API or a throw', () => {
    const asked: unknown[] = [];
    const api = (given: unknown) => ({
      productinfo: {
        ProductInfoConfigKey: KEY,
        getSystemConfig: (key: unknown) => {
          asked.push(key);
          return given;
        },
      },
    });
    expect(tizenServiceCountry(api('sa'))).toBe('SA');
    expect(tizenServiceCountry(api('US'))).toBe('US');
    expect(asked).toEqual(['SERVICE_COUNTRY', 'SERVICE_COUNTRY']);
    for (const bad of ['', 'SAU', 'S1', 7, null, undefined]) expect(tizenServiceCountry(api(bad)), String(bad)).toBeNull();
    expect(tizenServiceCountry(undefined)).toBeNull();
    expect(tizenServiceCountry({})).toBeNull();
    expect(tizenServiceCountry({ productinfo: {} })).toBeNull();
    const throwing = {
      productinfo: {
        ProductInfoConfigKey: KEY,
        getSystemConfig: () => {
          throw new Error('SecurityError');
        },
      },
    };
    expect(tizenServiceCountry(throwing)).toBeNull();
  });

  it('asks the TV once: a later ask answers what the first read, a failure included', async () => {
    let calls = 0;
    vi.stubGlobal('window', {
      webapis: {
        productinfo: {
          ProductInfoConfigKey: KEY,
          getSystemConfig: () => {
            calls += 1;
            return calls === 1 ? 'ae' : 'US';
          },
        },
      },
    });
    const platform = createTizenPlatform();
    expect(await platform.storeCountry!()).toBe('AE');
    expect(await platform.storeCountry!()).toBe('AE');
    expect(calls).toBe(1);
    vi.stubGlobal('window', { webapis: {} });
    const none = createTizenPlatform();
    expect(await none.storeCountry!()).toBeNull();
  });
});

describe("the Tizen platform's own keyboard (step 40e)", () => {
  it("asks for the app's keyboard: the IME has no Arabic (spike S10)", () => {
    expect(createTizenPlatform().ownKeyboard).toBe(true);
  });

  it("keeps the TV's keyboard where the address says ?keyboard=native (the engine walks, the lab)", () => {
    expect(nativeKeyboardAsked('?keyboard=native')).toBe(true);
    expect(nativeKeyboardAsked('?restored=1&keyboard=native&api=x')).toBe(true);
    expect(nativeKeyboardAsked('')).toBe(false);
    expect(nativeKeyboardAsked('?keyboard=own')).toBe(false);
  });
});

describe('tizenTextKey (a text field being edited, RELAY step 13a)', () => {
  const code = (keyCode: number) => ({ keyCode });

  it.each([
    [13, 'done'],
    [TIZEN_IME_DONE, 'done'],
    [TIZEN_IME_CANCEL, 'close'],
    [10009, 'close'],
    [38, 'up'],
    [40, 'down'],
  ] as const)('key %i ends the edit as %s', (keyCode, textKey) => {
    expect(tizenTextKey(code(keyCode))).toBe(textKey);
  });

  it("uses the IME codes from Samsung's guide", () => {
    expect([TIZEN_IME_DONE, TIZEN_IME_CANCEL]).toEqual([65376, 65385]);
  });

  it.each([37, 39, 8, 46, 48, 65, 427, 403])('leaves key %i to the field', (keyCode) => {
    expect(tizenTextKey(code(keyCode))).toBeNull();
  });

  it('no remote key is an Intent and a different text key by accident', () => {
    // Back is BACK as an Intent and close in a field; OK is OK and done.
    const intents = buildTizenKeyMap(null);
    expect(intents.get(10009)).toBe('BACK');
    expect(intents.get(13)).toBe('OK');
    expect(intents.has(TIZEN_IME_DONE)).toBe(false);
    expect(intents.has(TIZEN_IME_CANCEL)).toBe(false);
  });
});

/** A stage whose document makes elements with what `createStageVideo` and `Html5Engine` touch. */
function fakeStage(mediaId?: string): { stage: HTMLElement; made: Array<{ tag: string; style: Record<string, string> }> } {
  const made: Array<{ tag: string; style: Record<string, string> }> = [];
  const stage = {
    ownerDocument: {
      createElement: (tag: string) => {
        const el = { tag, mediaId, style: {} as Record<string, string>, setAttribute: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined };
        made.push(el);
        return el;
      },
    },
    appendChild: () => undefined,
  } as unknown as HTMLElement;
  return { stage, made };
}

describe('createEngines (RELAY steps 18 and 19)', () => {
  it('gives AVPlay with the <video> engine as its HLS fallback, the <video> hidden while AVPlay plays', async () => {
    const { stage, made } = fakeStage();
    const avplay = new FakeAvplay(new FakeClock());
    const engines = createTizenEngines(stage, avplay);
    expect(engines.map((e) => e.kind)).toEqual(['avplay']);
    expect(made.map((el) => el.tag)).toEqual(['video', 'object']);
    const video = made[0]!;
    expect(video.style.display).toBe('none');
    // AVPlay refuses an HLS stream: the <video> engine takes it, and shows.
    const engine = engines[0]!;
    void engine.load({ url: 'http://panel.example/live/u/p/1.m3u8', container: 'hls', live: true }, 1).then(undefined, () => undefined);
    avplay.failPrepare({ name: 'PLAYER_ERROR_NOT_SUPPORTED_FORMAT' });
    await settle();
    expect(engine.kind).toBe('html5');
    expect(video.style.display).toBe('');
    expect(avplay.connections).toBe(0);
  });

  it('gives the <video> engine alone where there is no AVPlay (a desktop browser, the old-engine harness)', () => {
    const { stage, made } = fakeStage();
    const engines = createTizenPlatform().createEngines(stage);
    expect(engines.map((e) => e.kind)).toEqual(['html5']);
    expect(made.map((el) => el.tag)).toEqual(['video']);
    expect(made[0]!.style.display).toBeUndefined();
  });

  it('gives the controller the redirect probe', () => {
    expect(typeof createTizenPlatform().resolveUrl).toBe('function');
  });

  it("keeps the probe's answers where the app says (the profile, step 20c1)", async () => {
    const asked: string[] = [];
    const redirects = {
      mode: (src: string) => {
        asked.push(src);
        return src === 's1' ? ('none' as const) : ('unknown' as const);
      },
      remember: () => undefined,
    };
    // A source the app's memory says doesn't redirect plays without a probe (no XHR exists here).
    const resolve = createTizenPlatform({ redirects }).resolveUrl!;
    expect(await resolve('http://panel.example/live/u/p/1.ts', 's1', false)).toBe('http://panel.example/live/u/p/1.ts');
    expect(asked).toEqual(['s1']);
  });
});

describe("the mute on a Samsung (RELAY step 69d: the TV's own, through tizen.tvaudiocontrol)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A fake `tizen.tvaudiocontrol`, with every call in `calls` (shared with `exit`). */
  function audio(calls: string[], on = false) {
    const api = {
      on,
      setMute(mute: boolean): void {
        calls.push(`setMute ${String(mute)}`);
        api.on = mute;
      },
      isMute: (): boolean => api.on,
    };
    return api;
  }

  /** A `localStorage` stand-in. */
  function storage(items: Record<string, string> = {}) {
    return {
      items,
      getItem: (key: string): string | null => items[key] ?? null,
      setItem: (key: string, value: string): void => void (items[key] = value),
      removeItem: (key: string): void => void delete items[key],
    };
  }

  /** A TV: AVPlay, tvaudiocontrol and the exit call, a document that shows, and the storage. */
  function tv(calls: string[], api: ReturnType<typeof audio> | undefined, store = storage()) {
    const avplay = new FakeAvplay(new FakeClock());
    const listeners: Record<string, () => void> = {};
    vi.stubGlobal('window', {
      tizen: {
        ...(api === undefined ? {} : { tvaudiocontrol: api }),
        application: { getCurrentApplication: () => ({ exit: () => void calls.push('exit') }) },
      },
      webapis: { avplay },
      addEventListener: (type: string, l: () => void) => void (listeners[`window ${type}`] = l),
    });
    vi.stubGlobal('document', { hidden: false, addEventListener: (type: string, l: () => void) => void (listeners[`document ${type}`] = l) });
    vi.stubGlobal('localStorage', store);
    return { avplay, listeners, store };
  }

  it("mutes the TV under AVPlay (device), and gives the sound back before the app exits", () => {
    const calls: string[] = [];
    const api = audio(calls);
    const { store } = tv(calls, api);
    const platform = createTizenPlatform();
    const { stage, made } = fakeStage();
    const engine = platform.createEngines(stage)[0]!;
    expect(engine.caps.mute).toBe('device');
    engine.setMuted(true);
    expect(calls).toEqual(['setMute true']);
    expect(store.items['lablo.tvMuted']).toBe('1');
    // The TV's own mute covers the <video> fallback, which keeps its sound for the viewer's keys (step 96x).
    expect((made[0] as unknown as { muted: boolean }).muted).toBe(false);
    platform.exitApp();
    expect(calls).toEqual(['setMute true', 'setMute false', 'exit']);
    expect(store.items['lablo.tvMuted']).toBeUndefined();
  });

  it("watches the page: hidden gives the sound back, shown mutes again", () => {
    const calls: string[] = [];
    const api = audio(calls);
    const { listeners } = tv(calls, api);
    const engine = createTizenPlatform().createEngines(fakeStage().stage)[0]!;
    engine.setMuted(true);
    (document as unknown as { hidden: boolean }).hidden = true;
    listeners['document visibilitychange']!();
    (document as unknown as { hidden: boolean }).hidden = false;
    listeners['document visibilitychange']!();
    listeners['window pagehide']!();
    expect(calls).toEqual(['setMute true', 'setMute false', 'setMute true', 'setMute false']);
  });

  it('unmutes at the start a TV still muted under the mark Lablo left, and only then', () => {
    const calls: string[] = [];
    const { store } = tv(calls, audio(calls, true), storage({ 'lablo.tvMuted': '1' }));
    createTizenPlatform();
    expect(calls).toEqual(['setMute false']);
    expect(store.items['lablo.tvMuted']).toBeUndefined();

    const mine: string[] = [];
    tv(mine, audio(mine, true));
    createTizenPlatform();
    expect(mine).toEqual([]);
  });

  it('keeps one TV mute for the run: a second set of engines shares it, and the exit gives its sound back', () => {
    const calls: string[] = [];
    tv(calls, audio(calls));
    const platform = createTizenPlatform();
    const first = platform.createEngines(fakeStage().stage)[0]!;
    platform.createEngines(fakeStage().stage);
    first.setMuted(true);
    platform.exitApp();
    expect(calls).toEqual(['setMute true', 'setMute false', 'exit']);
  });

  it('says none under AVPlay on a TV without tvaudiocontrol, and exits as before', () => {
    const calls: string[] = [];
    tv(calls, undefined);
    const platform = createTizenPlatform();
    const engine = platform.createEngines(fakeStage().stage)[0]!;
    expect(engine.caps.mute).toBe('none');
    engine.setMuted(true);
    platform.exitApp();
    expect(calls).toEqual(['exit']);
  });

  it("mutes the <video> alone where there is no AVPlay (a desktop browser): stream", () => {
    const { stage, made } = fakeStage();
    const engine = createTizenEngines(stage, null)[0]!;
    expect(engine.caps.mute).toBe('stream');
    engine.setMuted(true);
    expect((made[0] as unknown as { muted: boolean }).muted).toBe(true);
  });

  it("gives the app the TV's volume where tvaudiocontrol turns it (step 96x), and none where it doesn't", () => {
    const calls: string[] = [];
    const api = Object.assign(audio(calls), { setVolumeUp: () => void calls.push('up'), setVolumeDown: () => void calls.push('down') });
    tv(calls, api);
    const { volume } = createTizenPlatform();
    expect([volume!.up(), volume!.down(), volume!.muted()]).toEqual([true, true, false]);
    expect(calls).toEqual(['up', 'down']);
    tv(calls, audio(calls));
    expect('volume' in createTizenPlatform()).toBe(false);
    tv(calls, undefined);
    expect('volume' in createTizenPlatform()).toBe(false);
  });

  it('gives createTizenEngines the mute it is handed', () => {
    const set: boolean[] = [];
    const engine = createTizenEngines(fakeStage().stage, new FakeAvplay(new FakeClock()), { set: (muted) => void set.push(muted) })[0]!;
    expect(engine.caps.mute).toBe('device');
    engine.setMuted(true);
    expect(set).toEqual([true]);
    expect(createTizenEngines(fakeStage().stage, new FakeAvplay(new FakeClock()))[0]!.caps.mute).toBe('none');
  });
});
