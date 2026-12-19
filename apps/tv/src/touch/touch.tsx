import type { Platform, PlatformOptions, ScreenMetrics } from '@lablo/platform-api';
import type { StyleTarget } from '@lablo/ui/touch';
import { applyTouchMetrics } from '@lablo/ui/touch';
import type { OnboardingFile } from '../onboarding/onboarding';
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

/** Setup's file for the touch app: its screens drawn for touch (`OnboardingApp`'s `touch`). */
export function touchOnboarding(file: OnboardingFile): OnboardingFile {
  const { OnboardingApp } = file;
  const TouchOnboardingApp: OnboardingFile['OnboardingApp'] = (props) => <OnboardingApp {...props} touch />;
  return { createOnboarding: file.createOnboarding, OnboardingApp: TouchOnboardingApp };
}

export interface TouchFile {
  readonly touchPlatform: typeof touchPlatform;
  readonly touchOnboarding: typeof touchOnboarding;
}

export function openTouch(): TouchFile {
  return { touchPlatform, touchOnboarding };
}
