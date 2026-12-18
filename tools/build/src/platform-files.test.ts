import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { netRouteFor } from '../../../tv-defines.config';
import type { PolicyOptions } from './content-policy';
import { contentPolicy, contentPolicyTag, inlineScriptSource } from './content-policy';
import { checkSyntax } from './syntax-gate';
import {
  ANDROID_VIEWPORT,
  BOOT_ERROR_SCRIPT,
  BUILD_PLATFORMS,
  CHECKOUT_PRIVILEGES,
  CHECKOUT_SLOT,
  PRODUCTINFO_PRIVILEGE,
  TIZEN_REQUIRED_VERSION,
  assertAppVersion,
  checkAppinfo,
  checkConfigXml,
  fillCheckout,
  fillTemplate,
  TV_PLATFORMS,
  foreignCode,
  renderIndexHtml,
} from './platform-files';

const POLICY: PolicyOptions = { relayBase: 'https://relay.example', paymentwall: false };
const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');
/** The real config.xml as a build fills it: the Public Seller build, or the Partner build (`checkout`, step 76a2). */
const tizenConfig = (checkout = false, version = '0.1.0'): string => fillCheckout(fillTemplate(read('platforms/tizen/config.xml'), version), checkout);

describe('index.html', () => {
  it('loads the classic-script bundle after the boot-error handler', () => {
    const html = renderIndexHtml('webos', POLICY);
    expect(html).toContain('<script src="main.js"></script>');
    expect(html).not.toContain('type="module"');
    expect(html.indexOf('window.onerror')).toBeLessThan(html.indexOf('main.js'));
    expect(html).not.toContain('webapis.js');
  });

  it('adds Samsung webapis on Tizen only', () => {
    expect(renderIndexHtml('tizen', POLICY)).toContain('<script src="$WEBAPIS/webapis/webapis.js"></script>');
    expect(renderIndexHtml('android', POLICY)).not.toContain('webapis.js');
  });

  it("makes Android's page 1920 CSS px wide, and only Android's (step 101a, ADR-020 decision 2)", () => {
    const viewport = /<meta name="viewport"[^>]*>/g;
    expect(renderIndexHtml('android', POLICY).match(viewport)).toEqual(['<meta name="viewport" content="width=1920">']);
    expect(ANDROID_VIEWPORT).toBe('<meta name="viewport" content="width=1920">');
    for (const platform of ['tizen', 'webos'] as const) expect(renderIndexHtml(platform, POLICY), platform).not.toMatch(viewport);
    // In the head, before the bundle.
    const html = renderIndexHtml('android', POLICY);
    expect(html.indexOf(ANDROID_VIEWPORT)).toBeLessThan(html.indexOf('</head>'));
  });

  it("lists Android for build-tv, not in build:tv's default (step 101a)", () => {
    expect(TV_PLATFORMS).toEqual(['tizen', 'webos']);
    expect(BUILD_PLATFORMS).toEqual(['tizen', 'webos', 'android']);
  });

  it('puts the content policy before everything the page loads (step 99a)', () => {
    for (const platform of ['tizen', 'webos', 'android'] as const) {
      const html = renderIndexHtml(platform, POLICY);
      const tag = contentPolicyTag(contentPolicy(platform, BOOT_ERROR_SCRIPT, POLICY));
      expect(html.split(tag)).toHaveLength(2);
      expect(html.match(/http-equiv/g)).toHaveLength(1);
      for (const loads of ['<link', '<script', '<body']) expect(html.indexOf(tag), loads).toBeLessThan(html.indexOf(loads));
    }
  });

  it('its one inline script is the one the policy names (step 99a)', () => {
    for (const platform of ['tizen', 'webos', 'android'] as const) {
      const html = renderIndexHtml(platform, POLICY);
      const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
      expect(inline).toEqual([BOOT_ERROR_SCRIPT]);
      expect(html).toContain(inlineScriptSource(inline[0]!));
      // No style attribute and no handler attribute: the policy would refuse them.
      expect(html).not.toMatch(/\sstyle=|\son[a-z]+=/);
    }
  });

  it('keeps the inline boot-error script within ES2016', () => {
    expect(checkSyntax(BOOT_ERROR_SCRIPT, 'boot-error')).toBeNull();
  });
});

describe('platform manifests', () => {
  it('accepts valid versions and rejects others', () => {
    expect(() => assertAppVersion('0.1.0')).not.toThrow();
    expect(() => assertAppVersion('255.255.65535')).not.toThrow();
    for (const bad of ['1.0', '1.0.0-beta', '256.0.0', '1.0.65536', 'v1.0.0']) {
      expect(() => assertAppVersion(bad)).toThrow(/major\.minor\.patch/);
    }
  });

  it('fills the version placeholder', () => {
    expect(fillTemplate('a {{version}} b {{version}}', '1.2.3')).toBe('a 1.2.3 b 1.2.3');
    expect(() => fillTemplate('no placeholder', '1.2.3')).toThrow(/placeholder/);
  });

  it("the real webOS appinfo.json passes, keeps disableBackHistoryAPI and declares the device ID's ACG group (step 32b)", () => {
    const info = checkAppinfo(fillTemplate(read('platforms/webos/appinfo.json'), '0.1.0'), '0.1.0');
    expect(info).toEqual({ id: 'com.lablo.iptv', version: '0.1.0', requiredACG: ['deviceinfo.query', 'settings.query'] });
  });

  it('rejects an appinfo.json without disableBackHistoryAPI', () => {
    const text = JSON.stringify({ id: 'a.b', version: '1.0.0', main: 'index.html', type: 'web', accessibility: { supportsAudioGuidance: true }, requiredACG: [] });
    expect(() => checkAppinfo(text, '1.0.0')).toThrow(/disableBackHistoryAPI/);
  });

  it.each([undefined, {}, { supportsAudioGuidance: 'yes' }])("rejects an appinfo.json whose accessibility is %j: LG's Audio Guidance would read nothing", (accessibility) => {
    const text = JSON.stringify({ id: 'a.b', version: '1.0.0', main: 'index.html', type: 'web', disableBackHistoryAPI: true, accessibility, requiredACG: [] });
    expect(() => checkAppinfo(text, '1.0.0')).toThrow(/supportsAudioGuidance/);
  });

  it.each([undefined, 'deviceinfo.query', [7]])('rejects an appinfo.json whose requiredACG is %j (ADR-012)', (requiredACG) => {
    const text = JSON.stringify({ id: 'a.b', version: '1.0.0', main: 'index.html', type: 'web', disableBackHistoryAPI: true, requiredACG });
    expect(() => checkAppinfo(text, '1.0.0')).toThrow(/requiredACG/);
  });

  it('the real Tizen config.xml passes', () => {
    expect(checkConfigXml(tizenConfig(), '0.1.0', false)).toEqual({
      appId: 'LabloIPTV1.Lablo',
    });
    expect(checkConfigXml(tizenConfig(true), '0.1.0', true)).toEqual({ appId: 'LabloIPTV1.Lablo' });
  });

  it('rejects a config.xml with the wrong version', () => {
    const text = tizenConfig();
    expect(() => checkConfigXml(text, '0.2.0', false)).toThrow(/widget version/);
  });

  it('pins the oldest Tizen the app installs on: 5.5, the 2020 sets (ADR-015)', () => {
    expect(TIZEN_REQUIRED_VERSION).toBe('5.5');
    expect(read('platforms/tizen/config.xml')).toContain('<tizen:application id="LabloIPTV1.Lablo" package="LabloIPTV1" required_version="5.5"/>');
  });

  it.each(['4.0', '5.0', '6.0', ''])('rejects a config.xml whose required_version is %j (ADR-015)', (version) => {
    const text = tizenConfig().replace('required_version="5.5"', `required_version="${version}"`);
    expect(() => checkConfigXml(text, '0.1.0', false)).toThrow(`required_version is "${version}", expected "5.5" (ADR-015)`);
  });

  it('rejects a config.xml without required_version (ADR-015)', () => {
    const text = tizenConfig().replace(' required_version="5.5"', '');
    expect(() => checkConfigXml(text, '0.1.0', false)).toThrow('required_version is missing, expected "5.5" (ADR-015)');
  });

  it('rejects a config.xml without the unlimitedstorage privilege (step 39s1)', () => {
    const text = tizenConfig();
    expect(text).toContain('<tizen:privilege name="http://tizen.org/privilege/unlimitedstorage"/>');
    const without = text.replace('<tizen:privilege name="http://tizen.org/privilege/unlimitedstorage"/>', '');
    expect(() => checkConfigXml(without, '0.1.0', false)).toThrow(/the unlimitedstorage privilege is missing/);
  });

  it('declares productinfo in every build, Samsung Checkout’s two privileges only in the Partner build (step 76a2)', () => {
    expect(PRODUCTINFO_PRIVILEGE).toBe('http://developer.samsung.com/privilege/productinfo');
    expect(CHECKOUT_PRIVILEGES).toEqual(['http://developer.samsung.com/privilege/billing', 'http://developer.samsung.com/privilege/sso.partner']);
    expect(CHECKOUT_SLOT).toBe('<!-- {{checkout}} -->');
    expect(read('platforms/tizen/config.xml')).toContain('    ' + CHECKOUT_SLOT + '\n');
    const plain = tizenConfig();
    const partner = tizenConfig(true);
    for (const text of [plain, partner]) {
      expect(text).toContain('<tizen:privilege name="' + PRODUCTINFO_PRIVILEGE + '"/>');
      expect(text).not.toContain('{{checkout}}');
    }
    for (const name of CHECKOUT_PRIVILEGES) {
      expect(plain).not.toContain('"' + name + '"');
      expect(partner).toContain('    <tizen:privilege name="' + name + '"/>\n');
    }
    // Only the slot changes: the two builds' manifests are otherwise the same.
    expect(partner.replace(/\s*<tizen:privilege name="http:\/\/developer\.samsung\.com\/privilege\/(billing|sso\.partner)"\/>/g, '')).toBe(plain.replace(/\n[ ]*\n/, '\n'));
  });

  it('rejects a build whose Checkout privileges don’t match it, productinfo missing, or the slot left (step 76a2)', () => {
    expect(() => checkConfigXml(tizenConfig(true), '0.1.0', false)).toThrow('the billing privilege is declared, but only the Partner build may declare it (step 76a2); the sso.partner privilege is declared, but only the Partner build may declare it (step 76a2)');
    expect(() => checkConfigXml(tizenConfig(false), '0.1.0', true)).toThrow('the billing privilege is missing from the Partner build (step 76a2); the sso.partner privilege is missing from the Partner build (step 76a2)');
    const half = tizenConfig(true).replace('<tizen:privilege name="http://developer.samsung.com/privilege/sso.partner"/>', '');
    expect(() => checkConfigXml(half, '0.1.0', true)).toThrow(/^platforms\/tizen\/config\.xml: the sso\.partner privilege is missing from the Partner build \(step 76a2\)$/);
    const noInfo = tizenConfig().replace('<tizen:privilege name="' + PRODUCTINFO_PRIVILEGE + '"/>', '');
    expect(() => checkConfigXml(noInfo, '0.1.0', false)).toThrow(/the productinfo privilege is missing/);
    const unfilled = fillTemplate(read('platforms/tizen/config.xml'), '0.1.0');
    expect(() => checkConfigXml(unfilled, '0.1.0', false)).toThrow('the <!-- {{checkout}} --> slot is not filled');
  });

  it('fills the slot everywhere it is, and refuses a template without it', () => {
    expect(fillCheckout('a ' + CHECKOUT_SLOT + ' b', false)).toBe('a  b');
    expect(fillCheckout(CHECKOUT_SLOT + CHECKOUT_SLOT, true)).toBe(
      ['billing', 'sso.partner', 'billing', 'sso.partner'].map((name, i) => '<tizen:privilege name="http://developer.samsung.com/privilege/' + name + '"/>' + (i % 2 === 0 ? '\n    ' : '')).join(''),
    );
    expect(() => fillCheckout('<widget/>', false)).toThrow('platforms/tizen/config.xml has no <!-- {{checkout}} --> slot');
  });
});

describe('foreignCode', () => {
  it('finds the other platform adapters in a bundle', () => {
    expect(foreignCode('tizen', 'x.PalmSystem.deviceInfo')).toEqual(['PalmSystem']);
    expect(foreignCode('webos', 'tizen.tvinputdevice.registerKey')).toEqual(['tvinputdevice']);
    expect(foreignCode('webos', 'model:"Desktop browser"')).toEqual(['Desktop browser']);
    expect(foreignCode('tizen', 'tizen.tvinputdevice')).toEqual([]);
    // The lab's players (RELAY step 15c2): AVPlay only in Tizen's bundle, luna's media service only in webOS's.
    expect(foreignCode('webos', 'o.setAttribute("type","application/avplayer");a.getTotalTrackInfo()')).toEqual(['application/avplayer', 'getTotalTrackInfo']);
    expect(foreignCode('tizen', '"luna://com.webos.media/selectTrack"')).toEqual(['com.webos.media']);
    expect(foreignCode('tizen', 'a.getTotalTrackInfo()')).toEqual([]);
    expect(foreignCode('webos', '"luna://com.webos.media/selectTrack"')).toEqual([]);
    // Paymentwall's SDK, LG's store (step 75a2): only in webOS's.
    expect(foreignCode('tizen', '"https://api.paymentwall.com/js/pwsmart/ver/pwsmart.1.4.js"')).toEqual(['pwsmart']);
    expect(foreignCode('webos', '"https://api.paymentwall.com/js/pwsmart/ver/pwsmart.1.4.js"')).toEqual([]);
    // Samsung Checkout's store (step 76a2): only in Tizen's.
    expect(foreignCode('webos', 'b.getUserPurchaseList(a,c)')).toEqual(['getUserPurchaseList']);
    expect(foreignCode('tizen', 'b.getUserPurchaseList(a,c)')).toEqual([]);
  });

  it("keeps both TVs' adapters out of Android's build, and Android's bridge out of the TVs' (step 101a)", () => {
    const tizen = 'tizen.tvinputdevice.registerKey("ColorF0Red");webapis.productinfo.getDuid();o.type="application/avplayer";a.getTotalTrackInfo();b.getUserPurchaseList(a,c)';
    const webos = 'window.PalmSystem.deviceInfo;document.addEventListener("webOSRelaunch",f);"luna://com.webos.media/selectTrack";"pwsmart.1.4.js"';
    expect(foreignCode('android', tizen)).toEqual(['tvinputdevice', 'productinfo', 'application/avplayer', 'getTotalTrackInfo', 'getUserPurchaseList']);
    expect(foreignCode('android', webos)).toEqual(['PalmSystem', 'webOSRelaunch', 'com.webos.media', 'pwsmart']);
    for (const platform of ['tizen', 'webos'] as const) {
      expect(foreignCode(platform, 'window.LabloShell.sinceCreate()'), platform).toEqual(['LabloShell']);
      expect(foreignCode(platform, 'h.__labloShellEvent=f'), platform).toEqual(['__labloShellEvent']);
    }
    // Since platform-android (step 101c), the desktop's adapter is foreign in Android's build; the bridge is its own.
    expect(foreignCode('android', 'model:"Desktop browser";window.LabloShell')).toEqual(['Desktop browser']);
    expect(foreignCode('android', 'window.LabloShell.deviceInfo();h.__labloShellEvent=f')).toEqual([]);
  });

  it("keeps the shell's network route out of the TVs' builds, and in Android's (step 101d)", () => {
    const routed = `var r="${netRouteFor('android')}";img.src=r+encodeURIComponent(u)`;
    for (const platform of ['tizen', 'webos'] as const) expect(foreignCode(platform, routed), platform).toEqual(['appassets.androidplatform.net']);
    expect(foreignCode('android', routed)).toEqual([]);
  });
});

describe('netRouteFor (the `__NET_ROUTE__` define, step 101d)', () => {
  it("is the shell's route on Android only: the TVs and the desktop load a provider directly", () => {
    expect(netRouteFor('android')).toBe('https://appassets.androidplatform.net/net/?u=');
    expect(new URL(netRouteFor('android') + encodeURIComponent('http://p.example/a?b=1')).searchParams.get('u')).toBe('http://p.example/a?b=1');
    for (const platform of ['tizen', 'webos', 'browser'] as const) expect(netRouteFor(platform), platform).toBe('');
  });

  it('names the host and path the shell answers (MainActivity.kt, NetRules.kt)', () => {
    const kotlin = path.join(import.meta.dirname, '../../../platforms/android/app/src/main/kotlin/net/lablo/player');
    const route = new URL(netRouteFor('android'));
    expect(readFileSync(path.join(kotlin, 'NetRules.kt'), 'utf8')).toContain(`const val OWN_HOST = "${route.host}"`);
    expect(readFileSync(path.join(kotlin, 'MainActivity.kt'), 'utf8')).toContain(`url.path == "${route.pathname}"`);
    expect([...route.searchParams.keys()]).toEqual(['u']);
    expect(readFileSync(path.join(kotlin, 'MainActivity.kt'), 'utf8')).toContain('getQueryParameter("u")');
  });
});
