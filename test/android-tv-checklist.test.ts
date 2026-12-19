// RELAY step 101i: the parts of Google's TV checklist (developer.android.com/docs/quality-guidelines/tv-app-quality)
// that the Android shell's files decide. The rest is proved on the emulator (`pnpm android:walk`) or in other tests;
// docs/runbooks/android.md lists every item with its proof.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const app = join(import.meta.dirname, '..', 'platforms', 'android', 'app');
const main = join(app, 'src', 'main');
const manifest = readFileSync(join(main, 'AndroidManifest.xml'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');

/** One attribute of the manifest's `<application>` tag. */
function applicationAttribute(name: string): string | undefined {
  const tag = /<application\b[^>]*>/.exec(manifest)?.[0] ?? '';
  return new RegExp(`android:${name}="([^"]*)"`).exec(tag)?.[1];
}

/** A PNG's width and height, from its IHDR chunk. */
function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** Every Kotlin file the app ships. */
function kotlinSources(dir: string = join(main, 'kotlin')): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? kotlinSources(join(dir, entry.name)) : entry.name.endsWith('.kt') ? [join(dir, entry.name)] : [],
  );
}

describe("Google's TV checklist in the Android shell's files (step 101i)", () => {
  it('TV-ML: the activity is in the TV launcher (ACTION_MAIN with CATEGORY_LEANBACK_LAUNCHER)', () => {
    const filters = manifest.match(/<intent-filter>[\s\S]*?<\/intent-filter>/g) ?? [];
    const launcher = filters.filter(
      (filter) => filter.includes('"android.intent.action.MAIN"') && filter.includes('"android.intent.category.LEANBACK_LAUNCHER"'),
    );
    expect(launcher).toHaveLength(1);
  });

  it('TV-LB, TV-BN: a 320x180 xhdpi banner on the application, the same 160x90 dp at every density (the name is drawn in it)', () => {
    expect(applicationAttribute('banner')).toBe('@drawable/banner');
    const scales = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
    for (const [density, scale] of Object.entries(scales)) {
      expect(pngSize(join(main, 'res', `drawable-${density}`, 'banner.png')), density).toEqual({ width: 160 * scale, height: 90 * scale });
    }
  });

  it('TV-LB: an adaptive launcher icon drawn as a vector, so it is sharp at 160x160 xhdpi and every other size', () => {
    expect(applicationAttribute('icon')).toBe('@mipmap/ic_launcher');
    const icon = readFileSync(join(main, 'res', 'mipmap-anydpi', 'ic_launcher.xml'), 'utf8');
    expect(icon).toContain('<adaptive-icon');
    const foreground = /<foreground android:drawable="@drawable\/([a-z_]+)"/.exec(icon)?.[1];
    expect(foreground).toBeDefined();
    expect(readFileSync(join(main, 'res', 'drawable', `${foreground ?? ''}.xml`), 'utf8')).toContain('<vector');
  });

  it('TV-MT: neither the touch screen nor the TV launcher is required, and nothing else is', () => {
    const features = [...manifest.matchAll(/<uses-feature\b[^>]*>/g)].map((match) => match[0]);
    const named = (feature: string): string | undefined => /android:name="([^"]+)"/.exec(feature)?.[1];
    expect(features.map(named).sort()).toEqual(['android.hardware.touchscreen', 'android.software.leanback']);
    for (const feature of features) expect(feature).toContain('android:required="false"');
  });

  it('TV-WB: no Kotlin code opens another app or a browser (web content stays in our WebView)', () => {
    const opens = /\bstartActivit(?:y|ies)\w*\(|ACTION_VIEW|CustomTabs|\bonCreateWindow\b|setSupportMultipleWindows\(\s*true/;
    const sources = kotlinSources();
    expect(sources.length).toBeGreaterThan(0);
    // The one exception (step 103a2b): a phone's or tablet's file picker, the system's own document
    // screen, which a TV never opens (`pickFile` refuses on a television).
    const picker = 'startActivityForResult(open, PICK_FILE)';
    const read = (file: string): string => readFileSync(file, 'utf8').replace(picker, '');
    expect(sources.filter((file) => opens.test(read(file)))).toEqual([]);
    const activity = readFileSync(sources.find((file) => file.endsWith('MainActivity.kt'))!, 'utf8');
    expect(activity.split(picker).length - 1).toBe(1);
    expect(activity).toContain('val open = Intent(Intent.ACTION_OPEN_DOCUMENT)');
    expect(activity).toContain('if (television || picking) return false');
  });

  it('Android lint runs with no baseline: every warning, the TV ones included, fails the build', () => {
    expect(existsSync(join(app, 'lint-baseline.xml'))).toBe(false);
    const gradle = readFileSync(join(app, 'build.gradle.kts'), 'utf8');
    expect(gradle).not.toMatch(/^\s*baseline\s*=/m);
    expect(gradle).toMatch(/^\s*warningsAsErrors = true$/m);
  });
});
