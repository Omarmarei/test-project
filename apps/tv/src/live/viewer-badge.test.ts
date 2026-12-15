import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LoadedProfile } from '@lablo/data';
import type { ItemBinding, ZoneView } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appI18n } from '../i18n';
import { HeaderButtons } from './HeaderButtons';
import type { ViewerBadge } from './viewer-badge';
import { badgeOf, createViewerBadge, viewerMark } from './viewer-badge';

/** Who is watching, on the header's "Who's watching?" (RELAY step 96u2): the viewer read raw, then drawn as the picker's circle. */

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

describe('viewerMark', () => {
  it("is a name's first letter in capitals (a surrogate pair kept whole), else the place's number", () => {
    expect(viewerMark('quill', '1')).toBe('Q');
    expect(viewerMark('نجم', '1')).toBe('ن');
    const smile = String.fromCodePoint(0x1f600);
    expect(viewerMark(smile + 'x', '1')).toBe(smile);
    expect(viewerMark(null, '٣')).toBe('٣');
  });
});

describe('badgeOf', () => {
  const doc = {
    viewers: [
      { id: 'main', name: null, colour: 0, kind: 'adult' },
      null,
      { id: 'zed', name: 'Zed', colour: 7, kind: 'adult' },
      { id: 'odd', name: '', colour: 8 },
      { id: 'odder', name: 5, colour: 1.5 },
      { id: 'oddest', colour: -1 },
    ],
  };

  it("is the viewer's name, place and colour", () => {
    expect(badgeOf(doc, 'zed')).toEqual({ name: 'Zed', place: 3, colour: 7 });
    expect(badgeOf(doc, 'main')).toEqual({ name: null, place: 1, colour: 0 });
  });

  it('reads no name and the first colour for ones that are not', () => {
    expect(badgeOf(doc, 'odd')).toEqual({ name: null, place: 4, colour: 0 });
    expect(badgeOf(doc, 'odder')).toEqual({ name: null, place: 5, colour: 0 });
    expect(badgeOf(doc, 'oddest')).toEqual({ name: null, place: 6, colour: 0 });
  });

  it('is nothing for a viewer not there, or no viewers', () => {
    expect(badgeOf(doc, 'gone')).toBeNull();
    expect(badgeOf({}, 'main')).toBeNull();
    expect(badgeOf({ viewers: 'main' }, 'main')).toBeNull();
  });
});

describe('createViewerBadge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const loaded = (name: string): LoadedProfile => ({ doc: { v: 10, viewers: [{ id: 'main', name: null, colour: 0 }, { id: 'zed', name, colour: 3 }] } as unknown as LoadedProfile['doc'], newer: false, migratedFrom: null });

  it('reads the viewer watching when asked, and again after a change', async () => {
    let name = 'Zed';
    const profile = vi.fn(() => Promise.resolve<LoadedProfile | null>(loaded(name)));
    const reader = createViewerBadge({ profile, viewer: () => Promise.resolve('zed') });
    expect(reader.badge.value).toBeNull();
    expect(profile).not.toHaveBeenCalled();
    reader.read();
    await flush();
    expect(reader.badge.value).toEqual({ name: 'Zed', place: 2, colour: 3 });
    name = 'Ivo';
    reader.read();
    await flush();
    expect(reader.badge.value).toMatchObject({ name: 'Ivo' });
  });

  it('drops an older read that answers last, and keeps what it has when a read fails or finds no profile', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const answers: Array<(value: LoadedProfile | null) => void> = [];
    let fail = false;
    const reader = createViewerBadge({
      profile: () => (fail ? Promise.reject(new Error('no')) : new Promise((resolve) => answers.push(resolve))),
      viewer: () => Promise.resolve('zed'),
    });
    reader.read();
    reader.read();
    answers[1]!(loaded('New'));
    await flush();
    answers[0]!(loaded('Old'));
    await flush();
    expect(reader.badge.value).toMatchObject({ name: 'New' });
    reader.read();
    answers[2]!(null);
    await flush();
    expect(reader.badge.value).toMatchObject({ name: 'New' });
    fail = true;
    reader.read();
    await flush();
    expect(reader.badge.value).toMatchObject({ name: 'New' });
    expect(warn).toHaveBeenCalledWith('The viewer watching could not be read', expect.any(Error));
  });
});

describe('the header\'s "Who\'s watching?" as drawn', () => {
  type Props = Record<string, unknown> & { children?: unknown };
  const walk = (node: unknown, out: VNode[] = []): VNode[] => {
    if (Array.isArray(node)) node.forEach((child) => walk(child, out));
    else if (node !== null && typeof node === 'object' && 'props' in node) {
      out.push(node as VNode);
      walk(((node as VNode).props as Props).children, out);
    }
    return out;
  };
  const item: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined };
  const zone = { item: () => item } as unknown as ZoneView;
  const icon = (viewer: ViewerBadge | null, locale: 'en-US' | 'ar-SA' = 'en-US', on: 'live' | 'home' = 'live'): VNode => {
    const drawn = HeaderButtons({ i18n: appI18n(locale), zone, kids: false, viewerSwitch: true, viewer: signal(viewer), on });
    const button = walk(drawn).find((v) => (v.props as Props)['testId'] === `${on}-who`)!;
    expect((button.props as Props)['label']).toBe(appI18n(locale).t('viewers.switch'));
    return (button.props as Props)['icon'] as VNode;
  };

  it("is the viewer's circle in its colour with its mark, on the live screen and on Home", () => {
    for (const on of ['live', 'home'] as const) {
      const circle = icon({ name: 'zed', place: 2, colour: 5 }, 'en-US', on);
      expect(circle.props as Props).toMatchObject({ class: 'live__viewer', style: { background: 'var(--color-viewer-5)' }, 'data-viewer-colour': 5, children: 'Z' });
    }
    const unnamed = icon({ name: null, place: 3, colour: 0 }, 'ar-SA');
    expect((unnamed.props as Props).children).toBe(appI18n('ar-SA').number(3));
  });

  it('is a person while the viewer is not known', () => {
    expect(icon(null).type).toBe('svg');
    const bare = HeaderButtons({ i18n: appI18n('en-US'), zone, kids: false, viewerSwitch: true, on: 'live' });
    const button = walk(bare).find((v) => (v.props as Props)['testId'] === 'live-who')!;
    expect(((button.props as Props)['icon'] as VNode).type).toBe('svg');
  });
});
