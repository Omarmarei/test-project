import { createApp } from './create-app';
import { LiveApp } from './live/LiveApp';
import { previewBox } from './live/live-state';
import { createPlatform } from './platform';

/**
 * The TV app's entry (RELAY step 102a): the wiring is `createApp`'s, shared with the touch app
 * (PLAN-3 §102); the TV gives it the build's platform, its views and the 1920x1080 layout's shape.
 */
createApp({ platform: createPlatform, views: { Live: LiveApp }, shape: { previewBox } });
