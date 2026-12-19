import type { Platform, PlatformOptions, ScreenMetrics } from '@lablo/platform-api';
import type { StyleTarget } from '@lablo/ui/touch';
import { applyTouchMetrics } from '@lablo/ui/touch';
import { EN_TOUCH } from '../i18n/en-touch';
import { addEnglish } from '../i18n/loaded';
import type { OnboardingFile } from '../onboarding/onboarding';
import { touchLive } from './touch-live';
import './touch-app.css';

/**
 * touch.js (RELAY step 103a1): the touch app's own part, for a phone or tablet. Android's build and
 * the desktop loop's `?ui=touch` load it from main.tsx (`touchApp()`), never a TV's build. It gives
 * main the touch app's platform and its setup, and holds the touch app's CSS (`html[data-ui='touch']`,
 * ./touch-app.css), so a TV's app.css never does.
 *
 * Setup's screens are the TV's (onboarding.js) drawn for a touch screen: a tap is an item's press,
 * as a pointer's click is on the LG. A lazy file may load no other, so main loads onboarding.js and
 * hands it here (`touchOnboarding`).
 */

/** The page's root as the touch app sets it: `data-ui`, Larger text's attribute, its style. */
export interface TouchRoot extends StyleTarget {
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
}

/** Where Larger text is said: appearance.ts sets it on `<html>` from the profile, as on a TV. */
const LARGE_TEXT = 'data-large-text';

/**
 * Marks the page as the touch app's and keeps its text size and edges on the system's: the font
 * size and insets `touch` gives (now and on each change) with the profile's Larger text (each change
 * of `data-large-text`, `watch`). Returns a stop function.
 */
export function followScreen(root: TouchRoot, touch: Platform['touch'], watch: (changed: () => void) => () => void): () => void {
  root.setAttribute('data-ui', 'touch');
  let metrics: ScreenMetrics = touch?.metrics() ?? { fontScale: 1, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
  const apply = (): void => applyTouchMetrics(root, { fontScale: metrics.fontScale, largeText: root.getAttribute(LARGE_TEXT) === 'on', insets: metrics.insets });
  apply();
  const stopScreen =
    touch?.onMetrics((now) => {
      metrics = now;
      apply();
    }) ?? ((): void => undefined);
  const stopWatch = watch(apply);
  return () => {
    stopScreen();
    stopWatch();
  };
}

/** Each change of `<html>`'s Larger text attribute. */
function watchLargeText(changed: () => void): () => void {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: [LARGE_TEXT] });
  return () => observer.disconnect();
}

/** The platform `make` builds, its screen followed from the start. */
export function touchPlatform(make: (options: PlatformOptions) => Platform): (options: PlatformOptions) => Platform {
  return (options) => {
    const platform = make(options);
    followScreen(document.documentElement, platform.touch, watchLargeText);
    return platform;
  };
}

/**
 * The page's viewport as the touch app sets it (RELAY step 103b0): as wide as the phone or tablet,
 * at its own scale, so the touch sizes (48 px buttons, 16 px text) are the screen's. Android's
 * page says `width=1920` for a TV's layout (ADR-020, decision 2), which a phone drew at a quarter
 * of its size, and its browser zoomed in on a field being typed in.
 */
export const TOUCH_VIEWPORT = 'width=device-width, initial-scale=1';

/** A tag of the page, as `fitViewport` sets it. */
export interface Tag {
  setAttribute(name: string, value: string): void;
}

/** The parts of the page `fitViewport` touches (`document`), its tags of type `T`. */
export interface ViewportPage<T extends Tag> {
  querySelector(selector: string): T | null;
  createElement(name: 'meta'): T;
  readonly head: { appendChild(tag: T): unknown };
}

/** Sets the page's viewport tag to `TOUCH_VIEWPORT`, adding the tag where the page has none (the desktop loop). */
export function fitViewport<T extends Tag>(page: ViewportPage<T>): void {
  let tag = page.querySelector('meta[name="viewport"]');
  if (tag === null) {
    tag = page.createElement('meta');
    tag.setAttribute('name', 'viewport');
    page.head.appendChild(tag);
  }
  tag.setAttribute('content', TOUCH_VIEWPORT);
}

/** Setup's file for the touch app: its screens drawn for touch (`OnboardingApp`'s `touch`). */
export function touchOnboarding(file: OnboardingFile): OnboardingFile {
  const { OnboardingApp } = file;
  const TouchOnboardingApp: OnboardingFile['OnboardingApp'] = (props) => <OnboardingApp {...props} touch />;
  return { createOnboarding: file.createOnboarding, OnboardingApp: TouchOnboardingApp };
}

export interface TouchFile {
  readonly touchPlatform: typeof touchPlatform;
  readonly touchOnboarding: typeof touchOnboarding;
  /** The live view with the tab bar (step 103b1), around the TV's. */
  readonly touchLive: typeof touchLive;
}

/** touch.js's start: the page made as wide as the screen, before main draws anything, and touch.js's English words in (../i18n/en-touch.ts). */
export function openTouch(): TouchFile {
  fitViewport<Element>(document);
  addEnglish(EN_TOUCH);
  return { touchPlatform, touchOnboarding, touchLive };
}
