import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import { describe, expect, it, vi } from 'vitest';
import type { RemoteFile } from '../remote/remote';
import type { ConnectedHelper } from './helper-link';
import { HelperMarkRoot, loadMarkOnConnect } from './helper-mark-root';

/**
 * Main's side of the helper's mark (RELAY step 79b3b): remote.js loaded quietly the first time a
 * helper connects (and again after a failed load, at the next change), and the root that paints
 * remote.js's mark once it is in, inside a live region that is always in the page.
 */

type Props = Record<string, unknown> & { children?: unknown };

const helper = (id: number): ConnectedHelper => ({ id, phone: `p${id}`, name: `Phone ${id}` });

function setup() {
  const loaded = signal<RemoteFile | null>(null);
  const fetch = vi.fn();
  const host = signal<{ file: { loaded: typeof loaded; fetch: () => void } } | null>(null);
  const connected = signal<readonly ConnectedHelper[]>([]);
  return { loaded, fetch, host, connected, link: { connected } };
}

describe("main's helper mark (RELAY step 79b3b)", () => {
  it('loads remote.js quietly when a helper connects, once the live screen has made its host', () => {
    const t = setup();
    const stop = loadMarkOnConnect(t.link, t.host as never);
    // No host yet (onboarding): nothing to load.
    t.connected.value = [helper(1)];
    expect(t.fetch).not.toHaveBeenCalled();
    t.host.value = { file: { loaded: t.loaded, fetch: t.fetch } };
    expect(t.fetch).toHaveBeenCalledTimes(1);
    stop();
  });

  it('loads nothing with no helper, and nothing more once the file is in', () => {
    const t = setup();
    t.host.value = { file: { loaded: t.loaded, fetch: t.fetch } };
    const stop = loadMarkOnConnect(t.link, t.host as never);
    expect(t.fetch).not.toHaveBeenCalled();
    t.connected.value = [helper(1)];
    expect(t.fetch).toHaveBeenCalledTimes(1);
    t.loaded.value = {} as RemoteFile;
    t.connected.value = [helper(1), helper(2)];
    t.connected.value = [];
    t.connected.value = [helper(3)];
    expect(t.fetch).toHaveBeenCalledTimes(1);
    stop();
  });

  it('asks again at the next change after a load that failed (the file still out)', () => {
    const t = setup();
    t.host.value = { file: { loaded: t.loaded, fetch: t.fetch } };
    const stop = loadMarkOnConnect(t.link, t.host as never);
    t.connected.value = [helper(1)];
    t.connected.value = [helper(1), helper(2)];
    expect(t.fetch).toHaveBeenCalledTimes(2);
    // Nobody left: nothing to show, nothing loaded.
    t.connected.value = [];
    expect(t.fetch).toHaveBeenCalledTimes(2);
    stop();
    t.connected.value = [helper(4)];
    expect(t.fetch).toHaveBeenCalledTimes(2);
  });

  it("paints remote.js's mark with the connected helpers, inside a polite live region that is always there", () => {
    const t = setup();
    const platform = { info: vi.fn() };
    const Mark = vi.fn(() => null);
    const empty = HelperMarkRoot({ platform, host: t.host as never, link: t.link }) as VNode;
    expect(empty.props).toMatchObject({ role: 'status', 'aria-live': 'polite', 'data-testid': 'helper-mark-root' });
    expect((empty.props as Props).children).toBe(false);
    t.host.value = { file: { loaded: t.loaded, fetch: t.fetch } };
    expect(((HelperMarkRoot({ platform, host: t.host as never, link: t.link }) as VNode).props as Props).children).toBe(false);
    const typing = signal(false);
    const muted = signal(false);
    t.loaded.value = { Mark, companion: { typing, muted } } as unknown as RemoteFile;
    t.connected.value = [helper(1), helper(2)];
    const shown = (HelperMarkRoot({ platform, host: t.host as never, link: t.link }) as VNode).props as Props;
    const mark = shown.children as VNode;
    expect(mark.type).toBe(Mark);
    expect(mark.props).toEqual({ platform, helpers: [helper(1), helper(2)], typing: false, muted: false });
    // Mounted from the load on, with no helper too (the mark draws nothing then): its language is read once.
    t.connected.value = [];
    // The keyboard's "Phone" key (step 96x): the companion says when to type on the phone.
    typing.value = true;
    // The phone's mute, where the TV's remote can't end it.
    muted.value = true;
    const none = ((HelperMarkRoot({ platform, host: t.host as never, link: t.link }) as VNode).props as Props).children as VNode;
    expect(none.type).toBe(Mark);
    expect(none.props).toEqual({ platform, helpers: [], typing: true, muted: true });
  });
});
