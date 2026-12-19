import type { ScreenMetrics, TouchScreen } from '@lablo/platform-api';
import { touchRoot } from '@lablo/ui/touch';
import type { VNode } from 'preact';
import { describe, expect, it } from 'vitest';
import { devMetrics, devTouchAsked, devTouchScreen } from '../dev/dev-touch';
import type { OnboardingFile } from '../onboarding/onboarding';
import type { Tag, TouchRoot, ViewportPage } from './touch';
import { TOUCH_VIEWPORT, fitViewport, followScreen, touchOnboarding } from './touch';

/** A page root that records its attributes and style. */
function fakeRoot(): TouchRoot & { readonly attributes: Map<string, string>; readonly styles: Map<string, string> } {
  const attributes = new Map<string, string>();
  const styles = new Map<string, string>();
  return {
    attributes,
    styles,
    setAttribute: (name, value) => attributes.set(name, value),
    getAttribute: (name) => attributes.get(name) ?? null,
    style: { setProperty: (name, value) => styles.set(name, value) },
  };
}

/** A shell's screen whose changes the test sends. */
function fakeScreen(first: ScreenMetrics): TouchScreen & { send(metrics: ScreenMetrics): void; readonly listeners: number } {
  const listeners = new Set<(metrics: ScreenMetrics) => void>();
  return {
    phone: true,
    metrics: () => first,
    onMetrics(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    send: (metrics) => {
      for (const listener of [...listeners]) listener(metrics);
    },
    get listeners() {
      return listeners.size;
    },
  };
}

describe("the touch app's page (step 103a1)", () => {
  it("marks the page, and sizes its text and edges by the shell's screen and Larger text, now and on each change", () => {
    const root = fakeRoot();
    const screen = fakeScreen({ fontScale: 1.3, insets: { top: 24, right: 0, bottom: 48, left: 0 } });
    let largeTextChanged = (): void => undefined;
    let watching = true;
    const stop = followScreen(root, screen, (changed) => {
      largeTextChanged = changed;
      return () => {
        watching = false;
      };
    });
    expect(root.attributes.get('data-ui')).toBe('touch');
    expect(root.styles.get('font-size')).toBe('20.8px');
    expect(root.styles.get('--tk-safe-top')).toBe('24px');
    expect(root.styles.get('--tk-safe-bottom')).toBe('48px');
    expect(touchRoot.value).toBe(20.8);
    // The phone turned: the bars move to a side.
    screen.send({ fontScale: 1.3, insets: { top: 0, right: 0, bottom: 0, left: 44 } });
    expect(root.styles.get('--tk-safe-top')).toBe('0px');
    expect(root.styles.get('--tk-safe-left')).toBe('44px');
    // Larger text on (appearance.ts sets the attribute): 1.25 times more, the insets kept.
    root.setAttribute('data-large-text', 'on');
    largeTextChanged();
    expect(root.styles.get('font-size')).toBe('26px');
    expect(root.styles.get('--tk-safe-left')).toBe('44px');
    stop();
    expect(screen.listeners).toBe(0);
    expect(watching).toBe(false);
  });

  it('takes the default size and no insets with no touch screen', () => {
    const root = fakeRoot();
    followScreen(root, undefined, () => () => undefined)();
    expect(root.styles.get('font-size')).toBe('16px');
    expect(root.styles.get('--tk-safe-right')).toBe('0px');
  });

  it("draws setup's screens for touch, with the state onboarding.js makes", () => {
    const TvApp = (() => null) as unknown as OnboardingFile['OnboardingApp'];
    const createOnboarding = (() => null) as unknown as OnboardingFile['createOnboarding'];
    const file = touchOnboarding({ createOnboarding, OnboardingApp: TvApp });
    expect(file.createOnboarding).toBe(createOnboarding);
    const props = { onFinish: () => undefined } as unknown as Parameters<OnboardingFile['OnboardingApp']>[0];
    const drawn = file.OnboardingApp(props) as unknown as VNode<{ touch?: boolean; onFinish?: unknown }>;
    expect(drawn.type).toBe(TvApp);
    expect(drawn.props.touch).toBe(true);
    expect(drawn.props.onFinish).toBe(props.onFinish);
  });

  /** A tag whose attributes the test reads. */
  interface FakeTag extends Tag {
    readonly attributes: Map<string, string>;
  }
  const tagOf = (attributes: Map<string, string>): FakeTag => ({ attributes, setAttribute: (name, value) => void attributes.set(name, value) });

  /** A page with a viewport tag saying `content` (Android's), or none (null: the desktop loop's). */
  function fakePage(content: string | null) {
    const made: Array<Map<string, string>> = [];
    const appended: Array<Map<string, string>> = [];
    const android = content === null ? null : tagOf(new Map([['name', 'viewport'], ['content', content]]));
    const page: ViewportPage<FakeTag> = {
      querySelector: (selector) => (selector === 'meta[name="viewport"]' ? android : null),
      createElement: (name) => {
        const tag = tagOf(new Map([['tag', name]]));
        made.push(tag.attributes);
        return tag;
      },
      head: { appendChild: (tag) => appended.push(tag.attributes) },
    };
    return { page, android, made, appended };
  }

  it("makes the page as wide as the phone: Android's TV width replaced, a tag added where none is (step 103b0)", () => {
    expect(TOUCH_VIEWPORT).toBe('width=device-width, initial-scale=1');
    const android = fakePage('width=1920');
    fitViewport(android.page);
    expect(Object.fromEntries(android.android!.attributes)).toEqual({ name: 'viewport', content: TOUCH_VIEWPORT });
    expect(android.made).toEqual([]);
    expect(android.appended).toEqual([]);
    const loop = fakePage(null);
    fitViewport(loop.page);
    expect(loop.made.map((attributes) => Object.fromEntries(attributes))).toEqual([{ tag: 'meta', name: 'viewport', content: TOUCH_VIEWPORT }]);
    expect(loop.appended).toEqual(loop.made);
    expect(loop.appended[0]).toBe(loop.made[0]);
  });
});

describe("the desktop loop's fake phone screen (?ui=touch)", () => {
  it('reads the font size and insets from the address, a wrong value taking its default', () => {
    expect(devTouchAsked('?ui=touch&locale=ar-SA')).toBe(true);
    expect(devTouchAsked('?locale=ar-SA&ui=touch')).toBe(true);
    expect(devTouchAsked('?ui=kit')).toBe(false);
    expect(devTouchAsked('?ui=touchy')).toBe(false);
    expect(devMetrics('?ui=touch&fontScale=1.3&insets=24,0,48,0')).toEqual({ fontScale: 1.3, insets: { top: 24, right: 0, bottom: 48, left: 0 } });
    expect(devMetrics('?ui=touch')).toEqual({ fontScale: 1, insets: { top: 0, right: 0, bottom: 0, left: 0 } });
    expect(devMetrics('?fontScale=x&insets=-4,a')).toEqual({ fontScale: 1, insets: { top: 0, right: 0, bottom: 0, left: 0 } });
  });

  it("sends a change from window.labloMetrics, as a shell's rotation does", () => {
    const host: Record<string, unknown> = {};
    const screen = devTouchScreen('?ui=touch&fontScale=0.85', host, { width: 360, height: 800 });
    expect(screen.metrics().fontScale).toBe(0.85);
    // A phone by its short side, a tablet from 600 (step 103a2a).
    expect(screen.phone).toBe(true);
    expect(devTouchScreen('?ui=touch', {}, { width: 1280, height: 800 }).phone).toBe(false);
    const seen: ScreenMetrics[] = [];
    const stop = screen.onMetrics((metrics) => seen.push(metrics));
    (host.labloMetrics as (query: string) => void)('fontScale=2&insets=0,10,0,0');
    stop();
    (host.labloMetrics as (query: string) => void)('fontScale=1');
    expect(seen).toEqual([{ fontScale: 2, insets: { top: 0, right: 10, bottom: 0, left: 0 } }]);
    expect(screen.metrics().fontScale).toBe(1);
  });
});
