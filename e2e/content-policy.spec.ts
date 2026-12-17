import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { PAYMENTWALL_ASSETS, PAYMENTWALL_SDK_URL } from '../packages/platform-webos/src/paymentwall';
import { contentPolicy, contentPolicyTag } from '../tools/build/src/content-policy';
import { BOOT_ERROR_SCRIPT } from '../tools/build/src/platform-files';
import { devSignedAnswer } from '../tools/engines/src/config';
import { TV_KEYS } from '../tools/engines/src/live';
import { tvDefines } from '../tv-defines.config';
import { doc, startConfigServer } from './config-server';
import { settled, toSourceRow, toSourceTypes, toStartButton, trackErrors, typeInto } from './onboard';
import { RemoteDriver } from './remote-driver';
import { SETTINGS_FIRST, toSettingsRow } from './settings-rows';

/**
 * The content policy on both store builds (RELAY step 99a; tools/build/src/content-policy.ts), from
 * file:// as a TV opens them:
 *
 * - the built page carries the policy the build makes for its platform (the test copy too);
 * - what the policy doesn't name is refused, each try by the directive that should refuse it, and
 *   nothing of it reaches the server: inline code, `eval`, a script, a stylesheet or a frame from
 *   the network, another WebSocket. A looser policy lets one of them through;
 * - the app's own files load where the TV gives the app an origin of its own, as webOS does;
 * - a provider's picture is drawn, from plain http or written into the playlist;
 * - the app works under it with nothing refused: a playlist over http added, a channel that really
 *   plays, a backup stored and, on a new TV, brought back by its code, the playlist read again.
 *
 * The old engine's turn is `pnpm verify:engines`, whose walks fail on a refusal too.
 */
const DIST = path.resolve(import.meta.dirname, '../dist/tv');
const PLATFORMS = ['tizen', 'webos'] as const;
type TvPlatform = (typeof PLATFORMS)[number];

const index = (platform: TvPlatform, dist = DIST): string => path.join(dist, platform, 'index.html');

/** A quiet tone as a WAV file: a stream desktop Chromium plays with no codec. */
function tone(seconds = 20, rate = 8000): Buffer {
  const samples = seconds * rate;
  const wav = Buffer.alloc(44 + samples, 128);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples, 40);
  for (let i = 0; i < samples; i += 1) wav[44 + i] = 128 + Math.round(8 * Math.sin((i * 2 * Math.PI * 220) / rate));
  return wav;
}

/** A 1x1 PNG. */
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

interface Provider {
  readonly origin: string;
  /** What was asked of it, in order. */
  readonly asked: string[];
  close(): Promise<void>;
}

/** A provider on plain http: a playlist, a picture, two streams. Anything else is a 404, and kept. */
async function startProvider(): Promise<Provider> {
  const asked: string[] = [];
  const wav = tone();
  const server: Server = createServer((request, response) => {
    const url = request.url ?? '';
    asked.push(url);
    const origin = `http://${request.headers.host}`;
    const cors = { 'access-control-allow-origin': '*' };
    if (url === '/list.m3u') {
      response.writeHead(200, { ...cors, 'content-type': 'audio/x-mpegurl' });
      response.end(
        `#EXTM3U\n#EXTINF:-1 tvg-id="one" group-title="News",First Tone\n${origin}/one.wav\n` +
          `#EXTINF:-1 tvg-id="two" group-title="News",Second Tone\n${origin}/two.wav\n`,
      );
    } else if (url === '/logo.png') {
      response.writeHead(200, { ...cors, 'content-type': 'image/png' });
      response.end(Buffer.from(PIXEL, 'base64'));
    } else if (url.endsWith('.wav')) {
      response.writeHead(200, { ...cors, 'content-type': 'audio/wav', 'content-length': wav.length });
      response.end(wav);
    } else {
      response.writeHead(404, cors);
      response.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    asked,
    close: () => new Promise((resolve) => (server.closeAllConnections(), server.close(() => resolve()))),
  };
}

/** The page's refusals from its first line on, as `directive address` (a worker's are console errors). */
async function watchRefusals(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const refusals: string[] = [];
    (window as unknown as { __refusals: string[] }).__refusals = refusals;
    document.addEventListener('securitypolicyviolation', (event) => refusals.push(`${event.effectiveDirective} ${event.blockedURI}`));
  });
  return () => page.evaluate(() => (window as unknown as { __refusals: string[] }).__refusals.slice());
}

/** The TV's own Back key: the TV builds read the key code (tv-bundle.spec.ts). */
async function pressBack(page: Page, platform: TvPlatform): Promise<void> {
  const { key, keyCode } = TV_KEYS[platform].back;
  const cdp = await page.context().newCDPSession(page);
  for (const type of ['rawKeyDown', 'keyUp'] as const) await cdp.send('Input.dispatchKeyEvent', { type, key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  await cdp.detach();
}

/** The errors a desktop gives either way: Samsung's own script is only on a Samsung. */
const realErrors = (errors: readonly string[]): string[] => errors.filter((error) => !error.includes('ERR_FILE_NOT_FOUND'));

test("an LG that sells takes Paymentwall's script and styles from where its store loads them (step 99a)", () => {
  const policy = contentPolicy('webos', BOOT_ERROR_SCRIPT, { relayBase: 'https://relay.example', paymentwall: true });
  for (const url of [PAYMENTWALL_ASSETS, PAYMENTWALL_SDK_URL]) {
    for (const name of ['script-src', 'style-src']) expect(policy.split('; ').find((each) => each.startsWith(`${name} `))!.split(' ')).toContain(new URL(url).origin);
  }
});

for (const platform of PLATFORMS) {
  test(`the built ${platform} page carries its content policy, above everything it loads (step 99a)`, () => {
    const { relayBase, paymentwallKey } = tvDefines('package');
    const tag = contentPolicyTag(contentPolicy(platform, BOOT_ERROR_SCRIPT, { relayBase, paymentwall: paymentwallKey !== null }));
    for (const dist of [DIST, `${DIST}-dev`]) {
      expect(existsSync(index(platform, dist)), `${dist} is missing: run pnpm build:tv before pnpm e2e`).toBe(true);
      const html = readFileSync(index(platform, dist), 'utf8');
      const at = html.indexOf(tag);
      expect(at, `${dist} has another policy, or none`).toBeGreaterThan(0);
      expect(at).toBeLessThan(html.search(/<(link|script|body)/));
    }
  });

  test(`the ${platform} page starts where the TV gives the app an origin of its own (step 99c)`, async ({ page }, testInfo) => {
    // On webOS `'self'` is `file://com.lablo.iptv-webos`, and no file of the app is there: a policy
    // with `'self'` alone refused main.js and app.css on the LG. A desktop gives no app an origin of
    // its own, so a copy of the build has one written in `'self'`'s place that nothing matches.
    const copy = testInfo.outputPath('own-origin');
    cpSync(path.dirname(index(platform)), copy, { recursive: true });
    const html = readFileSync(index(platform), 'utf8');
    const elsewhere = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, (tag) => tag.replaceAll("'self'", 'https://own-origin.invalid'));
    expect(elsewhere).toContain("script-src https://own-origin.invalid");
    expect(elsewhere).not.toContain("'self'");
    writeFileSync(path.join(copy, 'index.html'), elsewhere);

    const refusals = await watchRefusals(page);
    await page.goto(pathToFileURL(path.join(copy, 'index.html')).href);
    await expect.poll(refusals).toEqual([]);
    await expect(page.getByTestId('onboarding')).toHaveAttribute('data-ready', 'true');
    // The page's fonts, and a Samsung's picture: checked as the app's own files too.
    const fonts = await page.evaluate(async (avplay) => {
      if (avplay) document.body.appendChild(Object.assign(document.createElement('object'), { type: 'application/avplayer' }));
      await Promise.all(Array.from(document.fonts, (font) => font.load()));
      return Array.from(document.fonts, (font) => font.status);
    }, platform === 'tizen');
    expect(fonts.length).toBeGreaterThan(0);
    expect(new Set(fonts)).toEqual(new Set(['loaded']));
    expect(await refusals()).toEqual([]);
  });

  test(`the ${platform} page refuses what its policy doesn't name (step 99a)`, async ({ page }) => {
    const provider = await startProvider();
    try {
      const refusals = await watchRefusals(page);
      await page.goto(pathToFileURL(index(platform)).href);
      await expect(page.getByTestId('onboarding')).toHaveAttribute('data-ready', 'true');
      expect(await refusals()).toEqual([]);

      const seen = await page.evaluate(
        async ({ origin, socket }) => {
          const refused = (window as unknown as { __refusals: string[] }).__refusals;
          const ran: string[] = [];
          (window as unknown as { __ran: (name: string) => void }).__ran = (name) => ran.push(name);
          const add = (tag: string, attributes: Record<string, string>, text = ''): HTMLElement => {
            const el = document.createElement(tag);
            for (const name of Object.keys(attributes)) el.setAttribute(name, attributes[name]!);
            el.textContent = text;
            document.body.appendChild(el);
            return el;
          };
          const tries: Record<string, () => void> = {
            'inline script': () => void add('script', {}, '__ran("inline script")'),
            'handler attribute': () => add('div', { onclick: '__ran("handler attribute")' }).click(),
            'script from the network': () => void add('script', { src: `${origin}/evil.js` }),
            'script in an address': () => void add('script', { src: 'data:text/javascript,__ran("script in an address")' }),
            // (In a task of its own: DevTools lets what it runs itself use `eval`.)
            eval: () =>
              void setTimeout(() => {
                try {
                  new Function('__ran("eval")')();
                } catch {
                  // Refused.
                }
              }, 0),
            'inline style': () => void add('style', {}, 'body{outline:1px solid red}'),
            'style attribute': () => void add('div', { style: 'color:red' }),
            'stylesheet from the network': () => void add('link', { rel: 'stylesheet', href: `${origin}/evil.css` }),
            frame: () => void add('iframe', { src: `${origin}/evil.html` }),
            'frame in an address': () => void add('iframe', { src: 'data:text/html,hi' }),
            plugin: () => void add('object', { data: `${origin}/evil.bin`, type: 'application/x-evil' }),
            "AVPlay's object": () => void add('object', { type: 'application/avplayer' }),
            'worker in an address': () => void new Worker('data:text/javascript,0'),
            'another WebSocket': () => void new WebSocket(socket),
            base: () => void add('base', { href: `${origin}/` }),
            form: () => (add('form', { action: `${origin}/form` }) as HTMLFormElement).submit(),
          };
          const out: Record<string, string[]> = {};
          for (const name of Object.keys(tries)) {
            const before = refused.length;
            try {
              tries[name]!();
            } catch (error) {
              ran.push(`${name} threw ${String(error)}`);
            }
            await new Promise((resolve) => setTimeout(resolve, 150));
            out[name] = refused.slice(before).map((line) => line.split(' ')[0]!);
          }
          return { out, ran, base: document.baseURI };
        },
        { origin: provider.origin, socket: provider.origin.replace('http', 'ws') },
      );
      // A provider's pictures, as a row or a poster draws them: allowed, over http too.
      const drawn = await page.evaluate(
        (sources) => Promise.all(sources.map((src) => new Promise<number>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img.naturalWidth);
          img.onerror = () => resolve(0);
          img.src = src;
        }))),
        [`${provider.origin}/logo.png`, `data:image/png;base64,${PIXEL}`],
      );

      expect(seen.out).toEqual({
        'inline script': ['script-src-elem'],
        'handler attribute': ['script-src-attr'],
        'script from the network': ['script-src-elem'],
        'script in an address': ['script-src-elem'],
        eval: ['script-src'],
        'inline style': ['style-src-elem'],
        'style attribute': ['style-src-attr'],
        'stylesheet from the network': ['style-src-elem'],
        frame: ['frame-src'],
        'frame in an address': ['frame-src'],
        plugin: ['object-src'],
        // A Samsung's picture: refused there, the player would stay black.
        "AVPlay's object": platform === 'tizen' ? [] : ['object-src'],
        'worker in an address': ['worker-src'],
        'another WebSocket': ['connect-src'],
        base: ['base-uri'],
        form: ['form-action'],
      });
      expect(seen.ran).toEqual([]);
      expect(seen.base).toBe(page.url());
      expect(drawn).toEqual([1, 1]);
      expect(provider.asked).toEqual(['/logo.png']);
    } finally {
      await provider.close();
    }
  });

  test(`the ${platform} bundle adds a playlist, plays, backs up and restores with nothing refused (step 99a)`, async ({ browser, page }) => {
    test.setTimeout(120_000);
    const provider = await startProvider();
    const server = await startConfigServer(devSignedAnswer(doc()));
    const start = pathToFileURL(index(platform)).href;
    // (The TVs' own keyboard, so the text is typed as in the dev app's specs.)
    const query = `api=${server.origin}&keyboard=native`;
    try {
      const errors = trackErrors(page);
      const refusals = await watchRefusals(page);
      const remote = new RemoteDriver(page, start);
      const asked = (url: string): number => provider.asked.filter((each) => each === url).length;

      await test.step('a playlist over http is added', async () => {
        const onboarding = await toSourceTypes(remote, query);
        await toSourceRow(remote, 'm3u');
        await remote.go('OK', 'form/fields/0');
        await typeInto(remote, onboarding, 'playlist', `${provider.origin}/list.m3u`);
        await remote.go('DOWN', 'form/fields/2');
        await remote.go('DOWN', 'form/actions/0');
        await remote.press('OK');
        await expect(onboarding).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
        await toStartButton(remote, onboarding);
        // A store build shows the one viewer's intro after "Allow" (step 96w): "Start watching" again.
        await remote.go('OK', 'who/start/0');
        await remote.go('OK', 'live/channels/0');
        await settled(page.getByTestId('live'));
      });

      await test.step('a channel plays', async () => {
        await remote.press('OK');
        await remote.expectFocus('player/actions/1', 20_000);
        await expect.poll(() => page.evaluate(() => document.querySelector('video')?.currentTime ?? 0), { timeout: 20_000 }).toBeGreaterThan(0.2);
        expect(asked('/one.wav')).toBeGreaterThan(0);
        await pressBack(page, platform);
        await expect.poll(() => remote.focusPath(), { timeout: 10_000 }).toMatch(/^live\/channels\//);
        // (No welcome tour after the first play: this start has shown the intro.)
      });

      let code = '';
      await test.step('a backup is stored, and Settings shows its code', async () => {
        await remote.go('UP', 'live/header/0');
        for (let i = 1; i <= 5; i += 1) await remote.go('RIGHT', `live/header/${i}`);
        await remote.go('OK', SETTINGS_FIRST);
        await toSettingsRow(remote, 'backup');
        await remote.go('OK', 'backup/switch/0');
        const shown = page.getByTestId('backup-code');
        await expect(shown).toHaveAttribute('data-code', /^[0-9A-Z]{26}$/, { timeout: 20_000 });
        code = (await shown.getAttribute('data-code'))!;
        await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__!.uploadBackup()), { timeout: 20_000 }).toBe('same');
        expect(server.backup.requests.map((r) => `${r.method} ${r.status}`)).toContain('PUT 200');
      });
      expect(await refusals()).toEqual([]);
      expect(realErrors(errors)).toEqual([]);

      await test.step('a new TV takes the code: the list is read again and the channels are back', async () => {
        const context = await browser.newContext();
        try {
          const tv = await context.newPage();
          const tvErrors = trackErrors(tv);
          const tvRefusals = await watchRefusals(tv);
          const keys = new RemoteDriver(tv, start);
          const before = asked('/list.m3u');
          const onboarding = await toSourceTypes(keys, query);
          await toSourceRow(keys, 'restore');
          await keys.go('OK', 'restore-code/field/0');
          await typeInto(keys, onboarding, 'code', code);
          await keys.expectFocus('restore-code/actions/0');
          await keys.press('OK');
          await expect(tv.getByTestId('backup-start')).toHaveAttribute('data-screen', 'welcome', { timeout: 20_000 });
          const live = tv.getByTestId('live');
          await expect(live).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
          await expect(live).toContainText('Second Tone');
          expect(asked('/list.m3u')).toBeGreaterThan(before);
          expect(await tvRefusals()).toEqual([]);
          expect(realErrors(tvErrors)).toEqual([]);
        } finally {
          await context.close();
        }
      });
    } finally {
      await server.close();
      await provider.close();
    }
  });
}
