import type { VNode } from 'preact';
import type { Intent, KeyLike } from '@lablo/platform-api';
import { connectRemote } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppI18n } from '../i18n';
import { StripLine, TipStrip } from '../tips/TipStrip';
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
    const line = StripLine({ text: 'Rewind · Pause' }) as VNode;
    expect(line.props).toMatchObject({ class: 'tip-strip', 'data-testid': 'tip-strip' });
    const p = (line.props as Props).children as VNode;
    expect(p.type).toBe('p');
    expect(p.props).toEqual({ class: 'tip-strip__line', children: 'Rewind · Pause' });
    expect(handlers(line)).toEqual([]);
    expect(handlers(TipStripRoot({ platform, host: createTipStrip() }))).toEqual([]);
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
    StripLine({ text: 'Rewind' });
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
