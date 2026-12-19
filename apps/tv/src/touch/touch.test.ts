import type { ScreenMetrics, TouchScreen } from '@lablo/platform-api';
import { touchRoot } from '@lablo/ui/touch';
import type { VNode } from 'preact';
import { describe, expect, it } from 'vitest';
import { devMetrics, devTouchAsked, devTouchScreen } from '../dev/dev-touch';
import type { OnboardingFile } from '../onboarding/onboarding';
import type { TouchRoot } from './touch';
import { followScreen, touchOnboarding } from './touch';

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
