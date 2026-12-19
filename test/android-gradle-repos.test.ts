// RELAY step 101k: where the Android build fetches its plugins and libraries. CI's runners got Maven Central's
// "429 Too Many Requests" three times on 2026-12-19, so Google's copy of Maven Central is asked before it.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const android = join(import.meta.dirname, '..', 'platforms', 'android');
const GOOGLE_COPY = 'https://maven-central.storage-download.googleapis.com/maven2/';

/** A Gradle Kotlin script without its comments (a `//` after a space or at a line's start; an address's `://` stays). */
function script(file: string): string {
  return readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '$1');
}

/** The text between the braces that open after `<outer> {` … `repositories {`, braces nested inside counted. */
function repositoriesOf(text: string, outer: string): string {
  const start = new RegExp(`\\b${outer}\\s*\\{`).exec(text);
  if (!start) throw new Error(`no ${outer} block`);
  const open = text.indexOf('{', text.indexOf('repositories', start.index));
  let depth = 0;
  for (let at = open; at < text.length; at++) {
    if (text[at] === '{') depth++;
    if (text[at] === '}' && --depth === 0) return text.slice(open + 1, at);
  }
  throw new Error(`${outer}'s repositories never close`);
}

/** The repositories a block lists, in the order Gradle asks them. */
function order(block: string): string[] {
  return [...block.matchAll(/\bgoogle\(\)|\bmavenCentral\(\)|\bgradlePluginPortal\(\)|\bmaven\s*\{[^}]*\}/g)].map(([entry]) => {
    if (!entry.startsWith('maven') || entry.startsWith('mavenCentral')) return entry;
    return /url\s*=\s*uri\("([^"]+)"\)/.exec(entry)?.[1] ?? 'a maven repository without an address';
  });
}

/** Every Gradle script of the Android build, the settings script too. */
function gradleScripts(dir: string = android): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return ['build', '.gradle', 'native'].includes(entry.name) ? [] : gradleScripts(join(dir, entry.name));
    return entry.name.endsWith('.gradle.kts') ? [join(dir, entry.name)] : [];
  });
}

describe("the Android build's repositories (step 101k)", () => {
  const settings = script(join(android, 'settings.gradle.kts'));

  it("asks Google's copy of Maven Central before Maven Central for the plugins", () => {
    expect(order(repositoriesOf(settings, 'pluginManagement'))).toEqual(['google()', GOOGLE_COPY, 'mavenCentral()', 'gradlePluginPortal()']);
  });

  it("asks Google's copy of Maven Central before Maven Central for the libraries", () => {
    expect(order(repositoriesOf(settings, 'dependencyResolutionManagement'))).toEqual(['google()', GOOGLE_COPY, 'mavenCentral()']);
  });

  it('lets no module list repositories of its own, which would skip the copy', () => {
    expect(settings).toMatch(/repositoriesMode\.set\(RepositoriesMode\.FAIL_ON_PROJECT_REPOS\)/);
    const scripts = gradleScripts();
    expect(scripts.map((file) => file.slice(android.length + 1).replace(/\\/g, '/')).sort()).toEqual([
      'app/build.gradle.kts',
      'build.gradle.kts',
      'ffmpeg/build.gradle.kts',
      'settings.gradle.kts',
    ]);
    const withRepositories = scripts.filter((file) => !file.endsWith('settings.gradle.kts') && /\brepositories\s*\{/.test(script(file)));
    expect(withRepositories).toEqual([]);
  });
});
