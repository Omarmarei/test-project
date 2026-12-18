import { describe, expect, it } from 'vitest';
import { tvDefines } from '../../../tv-defines.config';
import { contentPolicy, contentPolicyTag, inlineScriptSource } from './content-policy';

/** The hash of `alert(1)`, from `printf 'alert(1)' | openssl dgst -sha256 -binary | base64`. */
const ALERT = 'bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI=';
const RELAY = 'https://relay.example';

const policy = (platform: 'tizen' | 'webos' | 'android', paymentwall = false, relayBase = RELAY) => contentPolicy(platform, 'alert(1)', { relayBase, paymentwall }).split('; ');

describe('the TV page\'s content policy (step 99a)', () => {
  /*
   * Pinned whole: each source is a place the page may load from. A change here is a decision, not a
   * fix for a red test: say in the module's comment why the page needs it, and try it on both TVs.
   */
  it('names exactly what each platform\'s page may load', () => {
    const shared = [
      "default-src 'none'",
      // `file:` beside `'self'`: on an LG `'self'` is the app's own origin, not where its files are (step 99c).
      `script-src 'self' file: 'sha256-${ALERT}'`,
      "style-src 'self' file:",
      "font-src 'self' file:",
      'worker-src blob:',
      'connect-src http: https: wss://relay.example',
      'img-src http: https: data:',
    ];
    expect(policy('tizen')).toEqual([...shared, 'media-src http: https:', "object-src 'self' file:", "base-uri 'none'", "form-action 'none'"]);
    expect(policy('webos')).toEqual([...shared, 'media-src http: https: rtsp:', "object-src 'none'", "base-uri 'none'", "form-action 'none'"]);
  });

  it("names Android's page's own https origin alone for its files (step 101a): no file:, no object, no rtsp", () => {
    expect(policy('android')).toEqual([
      "default-src 'none'",
      `script-src 'self' 'sha256-${ALERT}'`,
      "style-src 'self'",
      "font-src 'self'",
      'worker-src blob:',
      // `http:` is for the debug builds (mixed content allowed there); a store build's WebView never loads it.
      'connect-src http: https: wss://relay.example',
      'img-src http: https: data:',
      'media-src http: https:',
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    ]);
    // It never sells through Paymentwall, key or not.
    expect(policy('android', true)).toEqual(policy('android'));
  });

  it('Paymentwall\'s screens widen the webOS page only, and only where the build sells through them', () => {
    const added = policy('webos', true).filter((directive) => !policy('webos').includes(directive));
    expect(added).toEqual([
      `script-src 'self' file: 'sha256-${ALERT}' https://api.paymentwall.com 'unsafe-eval'`,
      "script-src-attr 'unsafe-inline'",
      "style-src 'self' file: https://api.paymentwall.com 'unsafe-inline'",
    ]);
    expect(policy('webos', true)).toHaveLength(policy('webos').length + 1);
    // A Samsung never loads it, key or not.
    expect(policy('tizen', true)).toEqual(policy('tizen'));
  });

  it('takes the relay\'s address from the build, as a WebSocket\'s, and refuses one that is no origin', () => {
    const connect = (relayBase: string) => policy('tizen', false, relayBase).find((directive) => directive.startsWith('connect-src'));
    expect(connect('http://127.0.0.1:8790')).toBe('connect-src http: https: ws://127.0.0.1:8790');
    const { relayBase } = tvDefines('package');
    expect(connect(relayBase)).toBe(`connect-src http: https: ${relayBase.replace('https://', 'wss://')}`);
    expect(relayBase).toMatch(/^https:\/\//);
    for (const bad of ['', 'relay.example', 'wss://relay.example', 'https://relay.example/v1', 'https://a b', "https://a;script-src", 'https://*,x']) {
      expect(() => connect(bad), bad).toThrow(/relay's origin/);
    }
  });

  it('names an inline script by the hash of its exact text', () => {
    expect(inlineScriptSource('alert(1)')).toBe(`'sha256-${ALERT}'`);
    expect(inlineScriptSource('alert(1) ')).not.toBe(`'sha256-${ALERT}'`);
  });

  it('is written as one tag, and never out of its attribute', () => {
    expect(contentPolicyTag("default-src 'none'")).toBe(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'">`);
    for (const bad of ['a"b', 'a<b', 'a>b', 'a&b']) expect(() => contentPolicyTag(bad)).toThrow(/attribute/);
  });
});
