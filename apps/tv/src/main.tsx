import { createApp } from './create-app';
import { previewBox } from './live/live-state';
import { createPlatform } from './platform';
import { TV_VIEWS } from './tv-views';

/**
 * The TV app's entry (RELAY steps 102a and 102b): the wiring is `createApp`'s, shared with the
 * touch app (PLAN-3 §102); the TV gives it the build's platform, its views with its lazy files
 * (./tv-views.tsx) and the 1920x1080 layout's shape.
 */
createApp({ platform: createPlatform, views: TV_VIEWS, shape: { previewBox } });
