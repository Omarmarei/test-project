import { describe, expect, it } from 'vitest';
import type { ControllerOptions } from './controller';
import { PlayerController } from './controller';
import type { EngineSource, PlaybackError } from './engine';
import type { FakeScript } from './fake-engine';
import { FakeClock, FakeEngine } from './fake-engine';
import type { PlayRequest } from './request';
import { MemorySourceMemory, streamCandidates } from './request';

/**
 * The status check (RELAY step 42b). On the 55" Samsung a channel the panel had lost (404) was
 * asked for 25 times a play: AVPlay asks about six times before it reports CONNECTION_FAILED (a
 * `network` error), the ladder made its four attempts, and only the re-probe rung saw a 404. A
 * resume and two previews made 75 requests in 74 s. The controller now asks a URL's status once
 * after such a failure, ends the play on a 404 or 410, and asks first on the next plays.
 */

const PANEL = 'http://panel.example:8080';
const CONNECTION_FAILED: PlaybackError = { kind: 'network', code: 'PLAYER_ERROR_CONNECTION_FAILED' };
const VIDEO_REFUSED: PlaybackError = { kind: 'network', code: 'MEDIA_ERR_SRC_NOT_SUPPORTED' };

function live(id: number): PlayRequest {
  return { key: `s1:live:${id}`, src: 's1', mode: 'live', candidates: streamCandidates(`${PANEL}/live/u/p/${id}.ts`, 'live') };
}

const ts = (id: number): string => `${PANEL}/live/u/p/${id}.ts`;
const m3u8 = (id: number): string => `${PANEL}/live/u/p/${id}.m3u8`;

/** The panel as the TV meets it: every request for a stream URL in order, and the URLs it lost. */
class FakePanel {
  /** `engine <url>` per request the engine makes, `check <url>` per status check, `probe <url>` per redirect probe. */
  readonly requests: string[] = [];
  readonly gone = new Set<string>();
  /** The status check's answer for a URL the panel has (`null`: no answer). */
  present: number | null = 200;
  /** The check's answer comes this long after the call (0: at once). */
  delayMs = 0;
  /** What the engine's log ended with when each check came. */
  readonly checkedAfter: (string | undefined)[] = [];
  /** AVPlay keeps asking for a lost `.m3u8` with no error (step 39s2). */
  silentPlaylist = false;
  /** The engine is refused every URL, whatever the check answers. */
  refuseAll = false;

  constructor(
    private readonly clock: FakeClock,
    private readonly engine: () => FakeEngine,
  ) {}

  readonly checkStatus = (url: string): Promise<number | null> => {
    this.requests.push(`check ${url}`);
    const log = this.engine().log;
    this.checkedAfter.push(log[log.length - 1]);
    const answer = this.gone.has(url) ? 404 : this.present;
    if (this.delayMs === 0) return Promise.resolve(answer);
    return new Promise((resolve) => {
      this.clock.setTimeout(() => resolve(answer), this.delayMs);
    });
  };

  /** Tizen's redirect probe for a source remembered as `none`: it asks only on the re-probe rung. */
  readonly resolveUrl = (url: string, _src: string, fresh: boolean): Promise<string> => {
    if (!fresh) return Promise.resolve(url);
    this.requests.push(`probe ${url}`);
    if (!this.gone.has(url)) return Promise.resolve(url);
    const error: PlaybackError = { kind: 'http', code: 'PROBE_HTTP', status: 404 };
    return Promise.reject<string>(error);
  };

  /** AVPlay: six tries over 2.6 s on a lost URL, then CONNECTION_FAILED; a URL it has plays. */
  readonly avplay = (source: EngineSource): FakeScript => {
    if (!this.gone.has(source.url)) {
      this.requests.push(`engine ${source.url}`);
      return {};
    }
    for (let i = 0; i < 6; i++) this.requests.push(`engine ${source.url}`);
    if (this.silentPlaylist && source.container === 'hls') return { frameMs: null };
    return { frameMs: null, error: { atMs: 2600, error: CONNECTION_FAILED } };
  };

  /** A `<video>` (webOS, the desktop): one request, and a lost URL is refused at once. */
  readonly video = (source: EngineSource): FakeScript => {
    this.requests.push(`engine ${source.url}`);
    return this.refuseAll || this.gone.has(source.url) ? { loadError: VIDEO_REFUSED } : {};
  };

  count(prefix: string): number {
    return this.requests.filter((r) => r.indexOf(prefix) === 0).length;
  }
}

interface Rig {
  clock: FakeClock;
  engine: FakeEngine;
  panel: FakePanel;
  player: PlayerController;
}

function rig(engineKind: 'avplay' | 'video', options: (panel: FakePanel) => ControllerOptions): Rig {
  const clock = new FakeClock();
  let engine: FakeEngine | null = null;
  const panel = new FakePanel(clock, () => engine!);
  engine = new FakeEngine(clock, (source) => (engineKind === 'avplay' ? panel.avplay(source) : panel.video(source)));
  const player = new PlayerController(engine, { clock, ...options(panel) });
  return { clock, engine, panel, player };
}

/** The Samsung: the redirect probe (source `none`) and the status check. */
const samsung = (panel: FakePanel): ControllerOptions => ({ resolveUrl: panel.resolveUrl, checkStatus: panel.checkStatus });

describe('PlayerController: the status check (RELAY step 42b)', () => {
  it("ends a lost channel's play after one AVPlay open and two checks, where it made 25 requests", async () => {
    const r = rig('avplay', samsung);
    r.panel.gone.add(ts(101));
    r.panel.gone.add(m3u8(101));
    void r.player.play(live(101));
    // It gives up as soon as the answers come: AVPlay's 2.6 s and the close.
    await r.clock.advance(3000);
    expect(r.player.status).toMatchObject({ state: 'failed', failure: { category: 'provider', code: 'PRV-HTTP-404' } });
    await r.clock.advance(30_000);
    // Without the check: .ts, .m3u8, .m3u8, the re-probe, .ts: 6 + 6 + 6 + 1 + 6 requests.
    expect(r.panel.requests).toEqual([...Array<string>(6).fill(`engine ${ts(101)}`), `check ${ts(101)}`, `check ${m3u8(101)}`]);
    expect(r.engine.loads.map((l) => l.source.container)).toEqual(['ts']);
  });

  it('asks before opening on the next plays, so a resume and two previews cost two checks each', async () => {
    const r = rig('avplay', samsung);
    r.panel.gone.add(ts(101));
    r.panel.gone.add(m3u8(101));
    void r.player.play(live(101));
    await r.clock.advance(30_000);
    const first = r.panel.requests.length;
    for (let play = 0; play < 2; play++) {
      void r.player.play(live(101));
      await r.clock.advance(1000);
      expect(r.player.status).toMatchObject({ state: 'failed', failure: { code: 'PRV-HTTP-404' } });
    }
    expect(r.panel.requests.slice(first)).toEqual([`check ${ts(101)}`, `check ${m3u8(101)}`, `check ${ts(101)}`, `check ${m3u8(101)}`]);
    expect(r.engine.loads).toHaveLength(1);
    // 12 requests for the three plays, where the Samsung's mock logged 75.
    expect(r.panel.requests).toHaveLength(12);
  });

  it('plays a channel that came back, and forgets it was gone', async () => {
    const r = rig('avplay', samsung);
    r.panel.gone.add(ts(101));
    r.panel.gone.add(m3u8(101));
    void r.player.play(live(101));
    await r.clock.advance(30_000);
    r.panel.gone.clear();
    const before = r.panel.requests.length;
    // "Try again": the check says it is back, and AVPlay opens it.
    void r.player.play(live(101));
    await r.clock.advance(1000);
    expect(r.player.status).toMatchObject({ state: 'playing', container: 'ts', failure: null });
    expect(r.panel.requests.slice(before)).toEqual([`check ${ts(101)}`, `engine ${ts(101)}`]);
    // Once it played, its next play asks nothing.
    void r.player.play(live(102));
    await r.clock.advance(1000);
    void r.player.play(live(101));
    await r.clock.advance(1000);
    expect(r.panel.count('check')).toBe(3);
    expect(r.player.status).toMatchObject({ state: 'playing', container: 'ts' });
  });

  it("catches the playlist AVPlay keeps asking for at the fallback's cap (a timeout)", async () => {
    const memory = new MemorySourceMemory();
    memory.remember('s1', 'hls');
    const r = rig('avplay', (panel) => ({ memory, checkStatus: panel.checkStatus }));
    r.panel.gone.add(ts(101));
    r.panel.gone.add(m3u8(101));
    // The .m3u8 first: AVPlay asks for a 404 playlist with no error, so the cap's 6 s end it.
    r.panel.silentPlaylist = true;
    void r.player.play(live(101));
    await r.clock.advance(5900);
    expect(r.panel.count('check')).toBe(0);
    await r.clock.advance(1000);
    expect(r.panel.requests.slice(-2)).toEqual([`check ${m3u8(101)}`, `check ${ts(101)}`]);
    expect(r.engine.loads.map((l) => l.source.container)).toEqual(['hls']);
    expect(r.player.status).toMatchObject({ state: 'failed', failure: { code: 'PRV-HTTP-404' } });
  });

  it("ends a `<video>`'s lost channel the same way (webOS, the desktop)", async () => {
    const r = rig('video', (panel) => ({ checkStatus: panel.checkStatus }));
    r.panel.gone.add(ts(104));
    r.panel.gone.add(m3u8(104));
    void r.player.play(live(104));
    await r.clock.advance(30_000);
    expect(r.panel.requests).toEqual([`engine ${ts(104)}`, `check ${ts(104)}`, `check ${m3u8(104)}`]);
    expect(r.player.status).toMatchObject({ state: 'failed', failure: { code: 'PRV-HTTP-404' } });
  });

  it('takes a 410 as gone too', async () => {
    const r = rig('video', (panel) => ({ checkStatus: (url) => panel.checkStatus(url).then((s) => (s === 404 ? 410 : s)) }));
    r.panel.gone.add(ts(104));
    r.panel.gone.add(m3u8(104));
    void r.player.play(live(104));
    await r.clock.advance(30_000);
    expect(r.engine.loads).toHaveLength(1);
    expect(r.player.status).toMatchObject({ state: 'failed', failure: { code: 'PRV-HTTP-410' } });
  });

  for (const [answer, name] of [
    [null, 'no answer (the panel is down)'],
    [403, 'a 403'],
    [500, 'a 500'],
    [200, 'a 200'],
  ] as const) {
    it(`keeps the ladder and the engine's error on ${name}, asking each URL once`, async () => {
      const make = (check: boolean): Rig => {
        const r = rig('video', (panel) => (check ? { checkStatus: panel.checkStatus } : {}));
        // The engine is refused every time; the check answers `answer`.
        r.panel.refuseAll = true;
        r.panel.present = answer;
        return r;
      };
      const checked = make(true);
      const plain = make(false);
      void checked.player.play(live(104));
      void plain.player.play(live(104));
      await checked.clock.advance(30_000);
      await plain.clock.advance(30_000);
      expect(checked.engine.loads.map((l) => l.source.url)).toEqual(plain.engine.loads.map((l) => l.source.url));
      expect(checked.engine.loads.length).toBeGreaterThan(2);
      expect(checked.panel.requests.filter((r) => r.indexOf('check') === 0)).toEqual([`check ${ts(104)}`, `check ${m3u8(104)}`]);
      expect(checked.player.status).toMatchObject({ state: 'failed', failure: { code: 'PRV-UNREACHABLE' } });
      expect(plain.player.status).toMatchObject({ state: 'failed', failure: { code: 'PRV-UNREACHABLE' } });
    });
  }

  it('does not ask about a URL that played when it drops, and asks after the connection closed', async () => {
    const r = rig('avplay', samsung);
    let n = 0;
    Object.assign(r.panel, {
      avplay: (source: EngineSource): FakeScript => {
        r.panel.requests.push(`engine ${source.url}`);
        n++;
        if (n === 1) return { frameMs: 500, error: { atMs: 3000, error: CONNECTION_FAILED } };
        return n === 2 ? { frameMs: null, error: { atMs: 1000, error: CONNECTION_FAILED } } : {};
      },
    });
    void r.player.play(live(101));
    await r.clock.advance(3500);
    // The .ts played and dropped: reopened, no check.
    expect(r.panel.count('check')).toBe(0);
    expect(r.engine.loads.map((l) => l.source.container)).toEqual(['ts', 'ts']);
    // The reopen fails before a frame, but the .ts showed one in this session: still no check.
    await r.clock.advance(10_000);
    expect(r.panel.count('check')).toBe(0);
    expect(r.player.status.state).toBe('playing');

    // A lost channel's check comes after AVPlay's connection closed (one-connection accounts).
    const lost = rig('avplay', samsung);
    lost.panel.gone.add(ts(101));
    lost.panel.gone.add(m3u8(101));
    void lost.player.play(live(101));
    await lost.clock.advance(30_000);
    expect(lost.panel.checkedAfter[0]).toBe('closed');
  });

  it('drops an answer that comes after a zap', async () => {
    const r = rig('avplay', samsung);
    r.panel.gone.add(ts(101));
    r.panel.gone.add(m3u8(101));
    r.panel.delayMs = 1000;
    void r.player.play(live(101));
    await r.clock.advance(2800);
    expect(r.panel.count('check')).toBe(1);
    void r.player.play(live(102));
    await r.clock.advance(3000);
    expect(r.engine.loads.map((l) => l.source.url)).toEqual([ts(101), ts(102)]);
    expect(r.player.status).toMatchObject({ state: 'playing', key: 's1:live:102', failure: null });
    // The late answer still taught the controller the .ts is gone: the next play asks first.
    void r.player.play(live(101));
    await r.clock.advance(5000);
    expect(r.engine.loads).toHaveLength(2);
    expect(r.player.status).toMatchObject({ state: 'failed', failure: { code: 'PRV-HTTP-404' } });
  });
});
