import type { VNode } from 'preact';
import type { Intent, KeyLike } from '@lablo/platform-api';
import { connectRemote } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppI18n } from '../i18n';
import { STRIP_ABOVE_GAP, StripLine, TipStrip, bottomAbove, followAbove } from '../tips/TipStrip';
import { openTips } from '../tips/tips';
import { STRIP_MS, TipStripRoot, createTipStrip } from './tip-strip';

/**
 * The key strip (RELAY step 96i4, docs/design/ux-pass.md L2): tips.js's line in main's own root,
 * shown by main's host and hidden at 8 s or at the first key the live screen or an alert hears. It
 * has no key listener: a key while it shows goes on to the screen under it.
 */

type Props = Record<string, unknown> & { children?: unknown };

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

const platform = { info: vi.fn() };
const text = (i18n: AppI18n): string => `strip ${i18n.t('tips.showMe')}`;

/** Every `on…` prop in a VNode tree: a strip with none can hear no key. */
function handlers(node: unknown): string[] {
  if (node === null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(handlers);
  const props = (node as VNode).props as Props;
  return [...Object.keys(props).filter((name) => /^on/i.test(name)), ...handlers(props.children)];
}

function setup(load: () => Promise<{ Strip: typeof TipStrip }> = () => Promise.resolve(openTips())) {
  const host = createTipStrip(load);
  const root = (): Props => (TipStripRoot({ platform, host }) as VNode).props as Props;
  return { host, root };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the key strip (RELAY step 96i4)', () => {
  it("draws its words on an opaque line, with no handler: nothing in it can take a key", () => {
    const line = StripLine({ words: 'Rewind · Pause' }) as VNode;
    expect(line.props).toMatchObject({ class: 'tip-strip', 'data-testid': 'tip-strip' });
    const p = (line.props as Props).children as VNode;
    expect(p.type).toBe('p');
    expect(p.props).toEqual({ class: 'tip-strip__line', children: 'Rewind · Pause' });
    expect(handlers(line)).toEqual([]);
    expect(handlers(TipStripRoot({ platform, host: createTipStrip(() => Promise.resolve(openTips())) }))).toEqual([]);
  });

  it('draws keys and what they do (step 96o2b): Left as an arrow, OK as its word, each in a cap named for a screen reader, a dot between', () => {
    const parts = [
      { key: 'left', word: 'Rewind', name: 'Left' },
      { key: 'ok', word: 'Pause', name: 'OK' },
    ] as const;
    const line = StripLine({ words: parts }) as VNode;
    const p = (line.props as Props).children as VNode;
    const spans = (p.props as Props).children as VNode[];
    expect(spans.map((span) => (span.props as Props).class)).toEqual(['tip-strip__part', 'tip-strip__part']);
    /** A part's children: [dot or false, key cap, word]. */
    const kids = (span: VNode): unknown[] => (span.props as Props).children as unknown[];
    const [noDot, left, rewind] = kids(spans[0]!);
    const [dot, ok, pause] = kids(spans[1]!);
    expect(noDot).toBe(false);
    expect(rewind).toBe('Rewind');
    expect(pause).toBe('Pause');
    expect((dot as VNode).props).toEqual({ class: 'tip-strip__dot', 'aria-hidden': 'true', children: '·' });
    // The caps render through KeyCap: call it for what it draws.
    const cap = (node: unknown): VNode => {
      const element = node as VNode;
      return (element.type as (props: unknown) => VNode)(element.props);
    };
    const leftCap = cap(left);
    expect(leftCap.props).toMatchObject({ class: 'tip-strip__key', 'data-key': 'left', role: 'img', 'aria-label': 'Left' });
    const arrow = (leftCap.props as Props).children as VNode;
    expect(arrow.type).toBe('svg');
    expect(arrow.props).toMatchObject({ class: 'tip-strip__arrow', 'aria-hidden': 'true' });
    // Pointing left (its tip at the smallest x), and never mirrored: no transform, no class rtlcss could flip.
    expect(((arrow.props as Props).children as VNode).props).toMatchObject({ d: 'M11 2.5 3.5 8 11 13.5Z' });
    expect(arrow.props).not.toHaveProperty('transform');
    const okCap = cap(ok);
    expect(okCap.props).toMatchObject({ class: 'tip-strip__key', 'data-key': 'ok', role: 'img', 'aria-label': 'OK', children: 'OK' });
    expect(handlers(line)).toEqual([]);
  });

  it("sits above an element as it paints (step 96o2b): the distance from the screen's foot to the element's top plus a gap; none found, the safe area's foot", () => {
    const bar = { getBoundingClientRect: () => ({ top: 630 }) };
    const root = { documentElement: { clientHeight: 1080 }, querySelector: vi.fn((selector: string) => (selector === '.player__bar' ? bar : null)) };
    expect(bottomAbove('.player__bar', root as never)).toBe(1080 - 630 + STRIP_ABOVE_GAP);
    expect(STRIP_ABOVE_GAP).toBe(16);
    expect(bottomAbove('.player__gone', root as never)).toBeUndefined();
    expect(bottomAbove(undefined, root as never)).toBeUndefined();
    expect(root.querySelector).toHaveBeenCalledTimes(2);
    expect((StripLine({ words: 'x', bottom: 466 }) as VNode).props).toMatchObject({ style: { bottom: '466px' } });
    expect((StripLine({ words: 'x' }) as VNode).props).toMatchObject({ style: undefined });
  });

  it("follows the element while it shows (96o4): each change of its size measures again, the stop lets go; none found or no observer, measured once", () => {
    let top = 630;
    const bar = { getBoundingClientRect: () => ({ top }) };
    const root = { documentElement: { clientHeight: 1080 }, querySelector: (selector: string) => (selector === '.player__bar' ? bar : null) };
    const made: FakeObserver[] = [];
    class FakeObserver {
      observed: unknown[] = [];
      disconnected = false;
      constructor(readonly changed: () => void) {
        made.push(this);
      }
      observe(element: unknown): void {
        this.observed.push(element);
      }
      disconnect(): void {
        this.disconnected = true;
      }
    }
    const set = vi.fn();
    const stop = followAbove('.player__bar', set, root as never, FakeObserver);
    expect(set.mock.calls).toEqual([[1080 - 630 + STRIP_ABOVE_GAP]]);
    expect(made).toHaveLength(1);
    expect(made[0]!.observed).toEqual([bar]);
    // A line in the bar went: its top 32 px lower, the strip with it.
    top = 662;
    made[0]!.changed();
    expect(set.mock.calls).toEqual([[1080 - 630 + STRIP_ABOVE_GAP], [1080 - 662 + STRIP_ABOVE_GAP]]);
    expect(made[0]!.disconnected).toBe(false);
    stop();
    expect(made[0]!.disconnected).toBe(true);
    const none = vi.fn();
    followAbove('.player__gone', none, root as never, FakeObserver)();
    expect(none.mock.calls).toEqual([[undefined]]);
    const old = vi.fn();
    followAbove('.player__bar', old, root as never, null)();
    expect(old.mock.calls).toEqual([[1080 - 662 + STRIP_ABOVE_GAP]]);
    expect(made).toHaveLength(1);
  });

  it("keeps what a strip sits above, for tips.js's strip; `hide` takes the strip on show away", async () => {
    const t = setup();
    await t.host.show(text, '.player__bar');
    expect(((t.root().children as VNode).props as Props).above).toBe('.player__bar');
    t.host.hide();
    expect(t.host.shown.value).toBeNull();
    t.host.hide();
    expect(t.host.shown.value).toBeNull();
  });

  it("paints tips.js's strip in a polite live region that is always there, its words in the UI's language", async () => {
    const t = setup();
    expect(t.root()).toMatchObject({ role: 'status', 'aria-live': 'polite', 'data-testid': 'tip-strip-root' });
    expect(t.root().children).toBe(false);
    await expect(t.host.show(text)).resolves.toBe(true);
    const strip = t.root().children as VNode;
    expect(strip.type).toBe(TipStrip);
    expect(strip.props).toEqual({ platform, text });
  });

  it('hides at the first key, and only a strip on show: a key before it shows changes nothing', async () => {
    vi.useFakeTimers();
    const t = setup();
    t.host.key();
    expect(t.host.shown.value).toBeNull();
    const shown = t.host.show(text);
    // A key while tips.js loads: the strip still shows once it is in.
    t.host.key();
    await shown;
    expect(t.host.shown.value?.text).toBe(text);
    t.host.key();
    expect(t.host.shown.value).toBeNull();
    // Its 8 s end then does nothing to the next one before its own time.
    await t.host.show(text);
    vi.advanceTimersByTime(STRIP_MS - 1);
    expect(t.host.shown.value).not.toBeNull();
  });

  it('hides at 8 s with no key; a second strip takes the place of the first and counts its own 8 s', async () => {
    vi.useFakeTimers();
    const t = setup();
    await t.host.show(text);
    vi.advanceTimersByTime(STRIP_MS - 1);
    expect(t.host.shown.value).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(t.host.shown.value).toBeNull();
    const other = (): string => 'other';
    await t.host.show(text);
    vi.advanceTimersByTime(STRIP_MS - 1000);
    await t.host.show(other);
    expect(t.host.shown.value?.text).toBe(other);
    vi.advanceTimersByTime(1000);
    expect(t.host.shown.value?.text).toBe(other);
    vi.advanceTimersByTime(STRIP_MS - 1000);
    expect(t.host.shown.value).toBeNull();
  });

  it('shows nothing when tips.js fails to load', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup(() => Promise.reject(new Error('offline')));
    await expect(t.host.show(text)).resolves.toBe(false);
    await flush();
    expect(t.host.shown.value).toBeNull();
    expect(t.root().children).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("OK while it shows still reaches the live screen's handler (the strip adds no listener)", async () => {
    const target = new EventTarget();
    const added = vi.spyOn(target, 'addEventListener');
    const handled: Intent[] = [];
    const t = setup();
    const disconnect = connectRemote({
      platform: { keyToIntent: (event: KeyLike) => (event.keyCode === 13 ? 'OK' : null), onPointer: () => () => undefined },
      nav: { handle: (intent: Intent) => void handled.push(intent), wheel: vi.fn(), pointer: vi.fn() } as never,
      target,
      onIntent: () => t.host.key(),
    });
    const listeners = added.mock.calls.length;
    await t.host.show(text);
    t.root();
    StripLine({ words: 'Rewind' });
    expect(added).toHaveBeenCalledTimes(listeners);
    const ok = Object.assign(new Event('keydown', { cancelable: true }), { keyCode: 13 });
    target.dispatchEvent(ok);
    expect(handled).toEqual(['OK']);
    // The live screen's own handler took it (its default prevented there), and told the host: the strip is gone.
    expect(ok.defaultPrevented).toBe(true);
    expect(t.host.shown.value).toBeNull();
    disconnect();
  });
});
