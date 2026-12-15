import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { generateStaticParams } from '../src/app/remote-icon/[size]/route';
import { GET } from '../src/app/remote.webmanifest/route';
import { t } from '../src/phone/catalog';
import { LANGS } from '../src/phone/lang';
import type { Install, InstallWindow } from '../src/remote/install';
import { createInstall, isIosSafari, pageInstall } from '../src/remote/install';
import { InstallNote } from '../src/remote/InstallNote';
import { remoteApp } from '../src/remote/manifest';

/**
 * The phone remote on the home screen (RELAY step 96x, ux-pass P3): its manifest, and what the page
 * offers by the browser it runs in. The pages that name the manifest and draw the offer are in
 * `helper-tvs.test.ts` and `e2e/remote-page-api.spec.ts`.
 */

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/137.0.0.0 Mobile/15E148 Safari/604.1';
const IPHONE_IN_APP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36';

/** A browser: its user agent, whether the page runs from the home screen, and its events. */
function browser(userAgent: string, more: { readonly display?: boolean; readonly standalone?: boolean; readonly maxTouchPoints?: number } = {}) {
  const heard = new Map<string, (event: Event) => void>();
  const { display = false, ...navigator } = more;
  const win: InstallWindow = {
    addEventListener: (type, listener) => void heard.set(type, listener),
    matchMedia: (query) => ({ matches: display && query === '(display-mode: standalone)' }),
    navigator: { userAgent, ...navigator },
  };
  const fire = (type: string, event: object = {}): void => heard.get(type)!(event as Event);
  return { win, fire };
}

/** Chrome's event: what was asked of it. */
function promptEvent(answer: () => Promise<unknown> = () => Promise.resolve({ outcome: 'accepted' })) {
  return { preventDefault: vi.fn(), prompt: vi.fn(answer) };
}

describe('what the page offers (step 96x)', () => {
  it('is nothing on the server', () => {
    expect(pageInstall.get()).toBe('none');
  });

  it("offers Android's button from the browser's event, until it is asked once", () => {
    const { win, fire } = browser(ANDROID);
    const install = createInstall(win);
    const seen: Install[] = [];
    const stop = install.subscribe(() => seen.push(install.get()));
    expect(install.get()).toBe('none');
    install.ask();
    expect(seen).toEqual([]);
    const event = promptEvent();
    fire('beforeinstallprompt', event);
    expect([install.get(), seen]).toEqual(['offer', ['offer']]);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(event.prompt).not.toHaveBeenCalled();
    install.ask();
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect([install.get(), seen]).toEqual(['none', ['offer', 'none']]);
    install.ask();
    expect(event.prompt).toHaveBeenCalledTimes(1);
    // A later visit's event, and no word to a page that stopped listening.
    stop();
    fire('beforeinstallprompt', promptEvent());
    expect([install.get(), seen.length]).toEqual(['offer', 2]);
  });

  it('takes the button away when the app was installed another way, and lives with a refused ask', async () => {
    const { win, fire } = browser(ANDROID);
    const install = createInstall(win);
    fire('beforeinstallprompt', promptEvent());
    fire('appinstalled');
    expect(install.get()).toBe('none');
    const refused = promptEvent(() => Promise.reject(new Error('NotAllowedError')));
    fire('beforeinstallprompt', refused);
    install.ask();
    await Promise.resolve();
    expect([refused.prompt.mock.calls.length, install.get()]).toEqual([1, 'none']);
  });

  it("tells an iPhone or an iPad in Safari how, no other browser there", () => {
    const kind = (agent: string, more: Parameters<typeof browser>[1] = {}): Install => createInstall(browser(agent, more).win).get();
    expect(kind(IPHONE)).toBe('ios');
    expect(kind(MAC, { maxTouchPoints: 5 })).toBe('ios');
    expect([kind(MAC, { maxTouchPoints: 0 }), kind(MAC), kind(IPHONE_CHROME), kind(IPHONE_IN_APP), kind(ANDROID)]).toEqual(['none', 'none', 'none', 'none', 'none']);
    expect(isIosSafari({ userAgent: IPHONE })).toBe(true);
  });

  it('knows the app on the home screen, on Android and on an iPhone', () => {
    const kind = (agent: string, more: Parameters<typeof browser>[1]): Install => createInstall(browser(agent, more).win).get();
    expect([kind(ANDROID, { display: true }), kind(IPHONE, { standalone: true }), kind(IPHONE, { standalone: false })]).toEqual(['app', 'app', 'ios']);
  });

  it("draws Android's button or the iPhone's line, and nothing else", () => {
    const draw = (kind: Install, lang: (typeof LANGS)[number] = 'en'): string => renderToStaticMarkup(createElement(InstallNote, { t: (key) => t(lang, key), install: { kind, ask: () => undefined }, heading: { current: null } }));
    expect([draw('none'), draw('app')]).toEqual(['', '']);
    for (const lang of LANGS) {
      expect(draw('offer', lang)).toMatch(new RegExp(`<button[^>]*data-testid="install"[^>]*>${t(lang, 'install.add')}</button>`));
      expect(draw('ios', lang)).toBe(`<p class="phone__hint phone__install" data-testid="install-ios">${t(lang, 'install.ios')}</p>`);
    }
  });

  // Apple's own labels (its iPhone guide in each language, read on 2026-12-15).
  it("names the iPhone's two items in Apple's words", () => {
    const nb = String.fromCharCode(0xa0);
    expect(t('en', 'install.ios')).toContain('tap Share, then “Add to Home Screen”');
    expect(t('fr', 'install.ios')).toContain(`touchez Partager, puis «${nb}Sur l’écran d’accueil${nb}»`);
    expect(t('es', 'install.ios')).toContain('toque Compartir y luego “Agregar a Inicio”');
    expect(t('ar', 'install.ios')).toContain('اضغط «مشاركة» ثم «إضافة إلى الشاشة الرئيسية»');
  });
});

describe("the remote's manifest (step 96x)", () => {
  const read = async (path: string, accept?: string): Promise<{ readonly type: string | null; readonly body: Record<string, unknown> }> => {
    const answer = GET(new Request(`https://lablo.net${path}`, accept === undefined ? {} : { headers: { 'accept-language': accept } }));
    return { type: answer.headers.get('content-type'), body: (await answer.json()) as Record<string, unknown> };
  };

  it.each(LANGS)("opens this phone's TVs as an app, in the page's language: %s", async (lang) => {
    const { type, body } = await read(remoteApp(lang).manifest as string, 'de');
    expect(type).toBe('application/manifest+json; charset=utf-8');
    expect(body).toMatchObject({ id: '/h', start_url: `/h?lang=${lang}`, scope: '/', display: 'standalone', name: t(lang, 'install.name'), short_name: 'Lablo', lang, dir: lang === 'ar' ? 'rtl' : 'ltr' });
  });

  it("falls back to the browser's language, then English", async () => {
    expect((await read('/remote.webmanifest', 'fr-CA,fr;q=0.9')).body.start_url).toBe('/h?lang=fr');
    expect((await read('/remote.webmanifest?lang=xx')).body.start_url).toBe('/h?lang=en');
  });

  it('names the two icons that are drawn, and one a phone may cut to its own shape', async () => {
    const icons = (await read('/remote.webmanifest')).body.icons as { readonly src: string; readonly sizes: string; readonly purpose: string }[];
    expect(icons.map(({ sizes, purpose }) => `${sizes} ${purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
    const drawn = generateStaticParams().map(({ size }) => `/remote-icon/${size}`);
    expect([...new Set(icons.map(({ src }) => src))]).toEqual(drawn);
    for (const { src, sizes } of icons) expect(sizes).toBe(`${src.split('/').pop()}x${src.split('/').pop()}`);
  });
});
