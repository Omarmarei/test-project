// Build fixture (RELAY steps 30b2, 32b and 77c2a): the app's build constants (tv-defines.config.ts) are replaced.
declare const __API_BASE__: string;
declare const __APP_VERSION__: string;
declare const __CONFIG_KEYS__: string[];
declare const __APP_ID__: string;
declare const __PAYMENTWALL_KEY__: string | null;
declare const __SAMSUNG_CHECKOUT__: boolean;
declare const __RELAY_BASE__: string;
declare const __NEVER_ONLINE_LOCK__: boolean;

(globalThis as unknown as { fixture: unknown }).fixture = { base: __API_BASE__, version: __APP_VERSION__, keys: __CONFIG_KEYS__, appId: __APP_ID__, paymentwall: __PAYMENTWALL_KEY__, checkout: __SAMSUNG_CHECKOUT__, relay: __RELAY_BASE__, neverOnline: __NEVER_ONLINE_LOCK__ };
