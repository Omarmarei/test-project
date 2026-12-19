import { createApp } from './create-app';
import { devScreen } from './dev/dev-screen';
import { previewBox } from './live/live-state';
import { createPlatform, touchApp } from './platform';
import { TV_VIEWS } from './tv-views';

/**
 * The app's entry (RELAY steps 102a and 102b): the wiring is `createApp`'s, shared by the TV and the
 * touch app (PLAN-3 §102); the TV gives it the build's platform, its views with its lazy files
 * (./tv-views.tsx) and the 1920x1080 layout's shape. The TVs' screen is `SCREEN`; the desktop loop
 * alone may size the screens for a touch screen (`?viewport=`, ./dev/dev-screen.ts, step 102d3),
 * and show the touch kit's page instead of the app (`?ui=kit`, ./dev/touch-kit.tsx, step 102e1).
 *
 * The touch app (step 103a1: a phone or tablet in Android's shell, or the desktop loop's
 * `?ui=touch`) loads touch.js first, which follows the phone's screen and draws setup for touch,
 * and the live view with its tab bar (step 103b1).
 * A TV's build folds `touchApp()` to false, so it holds none of it.
 */
const shape = { previewBox, screen: __PLATFORM__ === 'browser' ? devScreen(location.search) : undefined };
if (__PLATFORM__ === 'browser' && /[?&]ui=kit(&|$)/.test(location.search)) {
  void import('./dev/touch-kit').then(({ showTouchKit }) => showTouchKit(location.search));
} else if ((__PLATFORM__ === 'android' || __PLATFORM__ === 'browser') && touchApp()) {
  void import('./touch/touch').then((file) => {
    const touch = file.openTouch();
    // (A lazy file loads no other: main loads onboarding.js and hands it to touch.js.)
    const files = { ...TV_VIEWS.files, onboarding: () => TV_VIEWS.files.onboarding().then(touch.touchOnboarding) };
    createApp({ platform: touch.touchPlatform(createPlatform), views: { ...TV_VIEWS, Live: touch.touchLive(TV_VIEWS.Live), files }, shape });
  });
} else {
  createApp({ platform: createPlatform, views: TV_VIEWS, shape });
}
