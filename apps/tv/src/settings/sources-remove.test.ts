import type { LoadedProfile, ProfileDoc, ProfileEdit, SourceMeta, StoredSource } from '@lablo/data';
import { emptyProfile } from '@lablo/data';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stripIsolates } from '@lablo/core';
import { appI18n, loadLanguage } from '../i18n';
import { createFakeLoader } from '../onboarding/loader';
import { statusText } from './SettingsScreen';
import { ADD_SCREEN } from './source-add';
import { SourceRenameView } from './SourceDialogs';
import type { SourcesEngine, SourcesOptions } from './sources-state';
import {
  REMOVE_CANCEL,
  REMOVE_CONFIRM,
  SOURCE_MENU,
  SOURCE_NAME_FIELD,
  SOURCE_NAME_MAX,
  SOURCE_REMOVE,
  SOURCE_RENAME,
  SOURCE_RENAME_CANCEL,
  SOURCE_RENAME_SAVE,
  SOURCES_SCREEN,
  createSourcesList,
  defaultSourceName,
  menuActions,
} from './sources-state';

/**
 * A source's menu, its removal and the header's two add buttons (RELAY step 40f), over a fake
 * engine. The data side (what a removal takes) is `source-removal.test.ts`; the add form is
 * `source-add.test.ts`.
 */

const sources: StoredSource[] = [
  { id: 's1', type: 'xtream', name: 'My panel', account: { base: 'http://panel.test', username: 'u', password: 'p' }, added: 1 },
  { id: 's2', type: 'm3u', name: 'List', url: 'http://lists.test/a.m3u', added: 2 },
  { id: 's3', type: 'm3u-file', name: 'Phone', added: 3 },
];
const fav = (src: string, n: number): ProfileDoc['favourites'][number] => ({ key: `x:${src}:live:${n}`, src, kind: 'live', normName: `ch ${n}`, added: n, missingSince: null });

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

class FakeEngine implements SourcesEngine {
  sources: StoredSource[] = sources.slice();
  favourites = [fav('s1', 1), fav('s1', 2), fav('s2', 3)];
  readonly removed: string[] = [];
  readonly edits: ProfileEdit[] = [];
  fail = false;
  /** Refuses each profile edit (the rename's write, step 96f3). */
  failEdit = false;
  /** Holds each removal until `release()`. */
  hold = false;
  private held: (() => void)[] = [];

  profile(): Promise<LoadedProfile | null> {
    return Promise.resolve({ doc: { ...emptyProfile(), sources: this.sources, favourites: this.favourites } as LoadedProfile['doc'], newer: false, migratedFrom: null });
  }
  sourceStatus(): Promise<SourceMeta[]> {
    return Promise.resolve([]);
  }
  blocked(urls: string[]): Promise<boolean[]> {
    return Promise.resolve(urls.map(() => false));
  }
  editProfile(edit: ProfileEdit): Promise<boolean> {
    this.edits.push(edit);
    if (this.failEdit) return Promise.reject(new Error('The profile could not be written'));
    // A source edit replaces the stored one under its id, as the query worker's does.
    if (edit.kind === 'source') this.sources = this.sources.map((s) => (s.id === edit.source.id ? edit.source : s));
    return Promise.resolve(true);
  }
  removeSource(src: string): Promise<boolean> {
    this.removed.push(src);
    const run = (): boolean => {
      if (this.fail) throw new Error('A catalog refresh is already running');
      this.sources = this.sources.filter((s) => s.id !== src);
      return true;
    };
    if (!this.hold) {
      try {
        return Promise.resolve(run());
      } catch (error) {
        return Promise.reject(error);
      }
    }
    return new Promise<boolean>((resolve, reject) => {
      this.held.push(() => {
        try {
          resolve(run());
        } catch (error) {
          reject(error);
        }
      });
    });
  }
  release(): void {
    for (const run of this.held.splice(0)) run();
  }
}

const keys = { platform: { textKey: () => null, onSoftKeyboard: () => () => undefined }, find: () => null } as unknown as NonNullable<SourcesOptions['login']>;

function setup(extra: Partial<SourcesOptions> = {}, engine = new FakeEngine()) {
  const nav = createNavigator({
    root: { id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 2 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const list = createSourcesList({ nav, engine, ...extra });
  const at = (): string => {
    const f = nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  return { nav, engine, list, at };
}

async function opened(extra: Partial<SourcesOptions> = {}, engine = new FakeEngine()) {
  const t = setup(extra, engine);
  t.list.open();
  await flush();
  return t;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a source’s menu', () => {
  it('offers "Change server and login" only when the screen has the login form, and never for a phone’s file; "Rename" once a source has its login (step 96f3)', async () => {
    const row = (type: StoredSource['type'], needs: 'login' | 'link' | null = null) => ({ type, needs }) as never;
    expect(menuActions(row('xtream'), true)).toEqual(['edit', 'rename', 'remove', 'cancel']);
    expect(menuActions(row('m3u'), true)).toEqual(['edit', 'rename', 'remove', 'cancel']);
    expect(menuActions(row('xtream', 'login'), true)).toEqual(['edit', 'remove', 'cancel']);
    expect(menuActions(row('m3u', 'link'), true)).toEqual(['edit', 'remove', 'cancel']);
    expect(menuActions(row('m3u-file'), true)).toEqual(['remove', 'cancel']);
    expect(menuActions(row('xtream'), false)).toEqual(['remove', 'cancel']);
    const withForm = await opened({ login: keys });
    withForm.nav.handle('OK');
    expect(withForm.list.menu.value!.row.id).toBe('s1');
    expect(withForm.list.menu.value!.actions).toEqual(['edit', 'rename', 'remove', 'cancel']);
    expect(withForm.at()).toBe(`${SOURCE_MENU} · actions 0`);
  });

  it('closes on Back and on "Cancel", changing nothing; "Change server and login" opens the form for that source', async () => {
    const t = await opened({ login: keys });
    t.nav.handle('DOWN');
    t.nav.handle('OK');
    t.nav.handle('BACK');
    expect(t.at()).toBe(`${SOURCES_SCREEN} · sources 1`);
    expect(t.list.menu.value).toBeNull();
    t.nav.handle('OK');
    t.nav.handle('DOWN');
    t.nav.handle('DOWN');
    t.nav.handle('DOWN');
    t.nav.handle('OK');
    expect(t.at()).toBe(`${SOURCES_SCREEN} · sources 1`);
    expect(t.engine.removed).toEqual([]);
    t.nav.handle('OK');
    t.nav.handle('OK');
    expect(t.list.form!.source.value!.id).toBe('s2');
  });
});

describe('a source’s "Rename" (step 96f3)', () => {
  /** The rename form for the `index`-th row: OK on it, Down to "Rename", OK. */
  async function renaming(index: number, extra: Partial<SourcesOptions> = {}, engine = new FakeEngine()) {
    const t = await opened({ login: keys, ...extra }, engine);
    for (let i = 0; i < index; i += 1) t.nav.handle('DOWN');
    t.nav.handle('OK');
    t.nav.handle('DOWN');
    t.nav.handle('OK');
    return t;
  }

  it('opens on the name as it is, for that source', async () => {
    const t = await renaming(1);
    expect(t.at()).toBe(`${SOURCE_RENAME} · field 0`);
    expect(t.list.renaming.value!.id).toBe('s2');
    expect(t.list.text.value).toBe('List');
    expect(t.list.menu.value).toBeNull();
  });

  it('"Save" writes the whole source with its new name, trimmed; the rows are read again and the screens told once', async () => {
    const changed = vi.fn();
    const t = await renaming(0, { changed });
    t.list.setText('  Home panel ');
    t.nav.handle('DOWN');
    expect(t.at()).toBe(`${SOURCE_RENAME} · actions ${SOURCE_RENAME_SAVE}`);
    t.nav.handle('OK');
    expect(t.at()).toBe(`${SOURCES_SCREEN} · sources 0`);
    expect(t.list.renaming.value).toBeNull();
    await flush();
    expect(t.engine.edits).toEqual([{ kind: 'source', source: { id: 's1', type: 'xtream', name: 'Home panel', account: { base: 'http://panel.test', username: 'u', password: 'p' }, added: 1 } }]);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(t.list.rows.value.map((row) => row.name)).toEqual(['Home panel', 'List', 'Phone']);
    // Nothing else went: no removal, no refresh.
    expect(t.engine.removed).toEqual([]);
  });

  it('keeps an M3U link’s link and when it was added', async () => {
    const t = await renaming(1);
    t.list.setText('Sports list');
    t.nav.handle('DOWN');
    t.nav.handle('OK');
    await flush();
    expect(t.engine.edits).toEqual([{ kind: 'source', source: { id: 's2', type: 'm3u', name: 'Sports list', url: 'http://lists.test/a.m3u', added: 2 } }]);
  });

  it('gives an empty name the server’s host, without its port', async () => {
    const engine = new FakeEngine();
    engine.sources = [{ id: 's1', type: 'xtream', name: 'My panel', account: { base: 'http://panel.test:8080', username: 'u', password: 'p' }, added: 1 }];
    const t = await renaming(0, {}, engine);
    t.list.setText('   ');
    t.nav.handle('DOWN');
    t.nav.handle('OK');
    await flush();
    expect(t.engine.edits).toEqual([{ kind: 'source', source: { id: 's1', type: 'xtream', name: 'panel.test', account: { base: 'http://panel.test:8080', username: 'u', password: 'p' }, added: 1 } }]);
    expect(defaultSourceName('panel.test:8080')).toBe('panel.test');
    expect(defaultSourceName('panel.test')).toBe('panel.test');
    expect(defaultSourceName('[2001:db8::1]:8080')).toBe('[2001:db8::1]');
  });

  it('writes nothing for the same name, on "Cancel" or on Back', async () => {
    const changed = vi.fn();
    const t = await renaming(0, { changed });
    t.list.setText(' My panel ');
    t.nav.handle('DOWN');
    t.nav.handle('OK');
    expect(t.at()).toBe(`${SOURCES_SCREEN} · sources 0`);
    t.nav.handle('OK');
    t.nav.handle('DOWN');
    t.nav.handle('OK');
    t.list.setText('Other');
    t.nav.handle('DOWN');
    t.nav.handle('RIGHT');
    expect(t.at()).toBe(`${SOURCE_RENAME} · actions ${SOURCE_RENAME_CANCEL}`);
    t.nav.handle('OK');
    expect(t.at()).toBe(`${SOURCES_SCREEN} · sources 0`);
    t.nav.handle('OK');
    t.nav.handle('DOWN');
    t.nav.handle('OK');
    t.list.setText('Other');
    t.nav.handle('BACK');
    expect(t.at()).toBe(`${SOURCES_SCREEN} · sources 0`);
    expect(t.list.renaming.value).toBeNull();
    await flush();
    expect(t.engine.edits).toEqual([]);
    expect(changed).not.toHaveBeenCalled();
  });

  it('leaves the old name when the write fails, and the screens are not told', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const changed = vi.fn();
    const engine = new FakeEngine();
    engine.failEdit = true;
    const t = await renaming(0, { changed }, engine);
    t.list.setText('Home panel');
    t.nav.handle('DOWN');
    t.nav.handle('OK');
    await flush();
    expect(t.engine.edits).toHaveLength(1);
    expect(changed).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('The source was not renamed', expect.any(Error));
    expect(t.list.rows.value[0]).toMatchObject({ name: 'My panel', answer: null });
  });

  it('is not in the menu of a phone’s file, nor of a source without its login', async () => {
    const engine = new FakeEngine();
    engine.sources = [{ id: 's4', type: 'xtream', name: 'Restored', account: null, base: 'http://panel.test', added: 4 }, sources[2]!];
    const t = await opened({ login: keys }, engine);
    t.nav.handle('OK');
    expect(t.list.menu.value!.actions).toEqual(['edit', 'remove', 'cancel']);
    t.nav.handle('BACK');
    t.nav.handle('DOWN');
    t.nav.handle('OK');
    expect(t.list.menu.value!.actions).toEqual(['remove', 'cancel']);
  });

  it('has no form without the keyboard (the login options)', async () => {
    const t = await opened();
    expect(t.list.editor).toBeNull();
    t.nav.handle('OK');
    expect(t.list.menu.value!.actions).toEqual(['remove', 'cancel']);
  });
});

describe('a source’s removal', () => {
  it('asks first, names the favourites that go, and has "Cancel" focused; Back and "Cancel" remove nothing', async () => {
    const t = await opened();
    t.nav.handle('OK');
    t.nav.handle('OK');
    expect(t.at()).toBe(`${SOURCE_REMOVE} · actions ${REMOVE_CANCEL}`);
    expect(t.list.removing.value).toMatchObject({ row: { id: 's1' }, favourites: 2 });
    t.nav.handle('BACK');
    expect(t.at()).toBe(`${SOURCES_SCREEN} · sources 0`);
    expect(t.list.removing.value).toBeNull();
    t.nav.handle('OK');
    t.nav.handle('OK');
    t.nav.handle('OK');
    expect(t.at()).toBe(`${SOURCES_SCREEN} · sources 0`);
    expect(t.engine.removed).toEqual([]);
    expect(t.list.rows.value.map((r) => r.id)).toEqual(['s1', 's2', 's3']);
    // A source with no favourites says none; a phone's file is asked the same way.
    t.nav.handle('DOWN');
    t.nav.handle('DOWN');
    t.nav.handle('OK');
    t.nav.handle('OK');
    expect(t.list.removing.value).toMatchObject({ row: { id: 's3' }, favourites: 0 });
  });

  it('removes on "Remove": "Removing…" on the row until the engine is done, the rows then read again, the screens told once', async () => {
    const changed = vi.fn();
    const engine = new FakeEngine();
    engine.hold = true;
    const t = await opened({ changed }, engine);
    t.nav.handle('OK');
    t.nav.handle('OK');
    t.nav.handle('LEFT');
    expect(t.at()).toBe(`${SOURCE_REMOVE} · actions ${REMOVE_CONFIRM}`);
    t.nav.handle('OK');
    expect(t.at()).toBe(`${SOURCES_SCREEN} · sources 0`);
    expect(engine.removed).toEqual(['s1']);
    expect(t.list.rows.value[0]!.answer).toEqual({ state: 'removing' });
    expect(t.list.pending.value).toBeGreaterThan(0);
    // A row being removed has no menu.
    t.nav.handle('OK');
    expect(t.at()).toBe(`${SOURCES_SCREEN} · sources 0`);
    expect(changed).not.toHaveBeenCalled();
    engine.release();
    await flush();
    expect(t.list.rows.value.map((r) => [r.id, r.answer])).toEqual([
      ['s2', null],
      ['s3', null],
    ]);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(t.list.pending.value).toBe(0);
  });

  it('runs inside `quiet` when the app gives one', async () => {
    const order: string[] = [];
    const calls: number[] = [];
    const quiet = <T>(job: () => Promise<T>): Promise<T> => {
      calls.push(1);
      order.push('held');
      return job().then((value) => {
        order.push('done');
        return value;
      });
    };
    const t = await opened({ quiet });
    t.nav.handle('OK');
    t.nav.handle('OK');
    t.nav.handle('LEFT');
    t.nav.handle('OK');
    await flush();
    expect(calls).toHaveLength(1);
    expect(order).toEqual(['held', 'done']);
    expect(t.engine.removed).toEqual(['s1']);
  });

  it('keeps the row with its failure line when the engine refuses (a refresh running), and the screens are not told', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const changed = vi.fn();
    const engine = new FakeEngine();
    engine.fail = true;
    const t = await opened({ changed }, engine);
    t.nav.handle('OK');
    t.nav.handle('OK');
    t.nav.handle('LEFT');
    t.nav.handle('OK');
    await flush();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(changed).not.toHaveBeenCalled();
    expect(t.list.rows.value.map((r) => r.id)).toEqual(['s1', 's2', 's3']);
    expect(t.list.rows.value[0]!.answer).toMatchObject({ state: 'failed' });
    // OK on it opens the menu again: it can be tried again.
    t.nav.handle('OK');
    expect(t.at()).toBe(`${SOURCE_MENU} · actions 0`);
  });
});

describe('the header’s add buttons (step 40f)', () => {
  const add = { loader: createFakeLoader() };

  it('has "Add a source" after "Add from your phone", each its own header button', async () => {
    const opens: string[] = [];
    const t = await opened({ addFromPhone: () => opens.push('phone'), add, login: keys });
    expect(t.list.canAdd).toBe(true);
    expect(t.list.phone).toBe(true);
    expect(t.list.add).not.toBeNull();
    t.nav.handle('UP');
    expect(t.at()).toBe('sources · header 0');
    t.nav.handle('OK');
    expect(opens).toEqual(['phone']);
    t.nav.handle('RIGHT');
    expect(t.at()).toBe('sources · header 1');
    t.nav.handle('OK');
    expect(t.at()).toBe(`${ADD_SCREEN} · fields 0`);
    expect(t.list.add!.shown.value).toBe(true);
  });

  it('has "Add a source" alone as the first button when the app cannot pair', async () => {
    const t = await opened({ add, login: keys });
    expect(t.list.phone).toBe(false);
    t.nav.handle('UP');
    expect(t.at()).toBe('sources · header 0');
    t.nav.handle('OK');
    expect(t.at()).toBe(`${ADD_SCREEN} · fields 0`);
  });

  it('has no such button without the keyboard (the login options), and no header at all without either add', async () => {
    const none = await opened({ add });
    expect(none.list.add).toBeNull();
    expect(none.list.canAdd).toBe(false);
    const plain = await opened();
    expect(plain.list.canAdd).toBe(false);
  });

  it('reads the rows again and tells the screens once a source is added', async () => {
    const changed = vi.fn();
    const t = await opened({ add: { loader: createFakeLoader({ stepMs: 0, setTimeout: (run: () => void) => void run() }) }, login: keys, changed });
    t.nav.handle('UP');
    t.nav.handle('OK');
    const form = t.list.add!;
    form.setValue('server', 'panel.test');
    form.setValue('username', 'u');
    form.setValue('password', 'p');
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    await flush();
    expect(form.view.value).toBe('done');
    expect(changed).toHaveBeenCalledTimes(1);
  });
});

describe('the words of the removal (step 40f)', () => {
  const en = appI18n('en-US', { isolate: false });
  const ar = appI18n('ar-SA');

  it('says "Removing…" on the row while the engine works', () => {
    const row = { id: 's1', name: 'A', type: 'xtream', host: 'a.test', checkedAt: null, blocked: false, storage: false, needs: null, answer: { state: 'removing' } } as const;
    expect(statusText(en, row)).toBe('Removing…');
    expect(statusText(ar, row)).toBe('جارٍ الإزالة…');
  });

  it('counts the favourites that go in English: none are not mentioned, one, many', () => {
    expect(en.t('sources.removeBody', { n: 0 })).toBe('Its channels, places and settings go from this TV. Adding it again starts fresh.');
    expect(en.t('sources.removeBody', { n: 1 })).toContain('and one favourite with them');
    expect(en.t('sources.removeBody', { n: 12 })).toContain('and 12 favourites with them');
    expect(en.t('sources.removeTitle', { name: 'My panel' })).toBe('Remove My panel?');
  });

  it('has the six Arabic forms of the count', () => {
    const body = (n: number): string => stripIsolates(ar.t('sources.removeBody', { n }));
    expect(body(0)).not.toContain('مفضل');
    expect(body(1)).toContain('مفضلة واحدة');
    expect(body(2)).toContain('مفضلتان');
    expect(body(3)).toContain('3 مفضلات');
    expect(body(11)).toContain('11 مفضلةً');
    expect(body(100)).toContain('100 مفضلة.');
  });
});

describe('the rename form as drawn (step 96f3)', () => {
  const item = { focused: false, onPointer: () => undefined } as unknown as ItemBinding;
  /** Every element under `node` with a `testId`, by it (components are not expanded: their props are read). */
  function byTestId(node: unknown, found: Record<string, Record<string, unknown>> = {}): Record<string, Record<string, unknown>> {
    if (node === null || typeof node !== 'object') return found;
    if (Array.isArray(node)) {
      for (const child of node) byTestId(child, found);
      return found;
    }
    const props = (node as { props?: Record<string, unknown> }).props;
    if (props === undefined) return found;
    if (typeof props.testId === 'string') found[props.testId] = props;
    byTestId(props.children, found);
    return found;
  }

  it('draws the name, the hint with the server’s host, "Save" then "Cancel", in each language', async () => {
    // A French or Spanish catalog reads English until its file has loaded.
    expect(await loadLanguage('fr')).toBe('fr');
    expect(await loadLanguage('es')).toBe('es');
    // A server with a port: the hint names the host alone, as the name it would take.
    const engine = new FakeEngine();
    engine.sources = [{ id: 's1', type: 'xtream', name: 'My panel', account: { base: 'http://panel.test:8080', username: 'u', password: 'p' }, added: 1 }];
    const t = await opened({ login: keys }, engine);
    t.nav.handle('OK');
    t.nav.handle('DOWN');
    t.nav.handle('OK');
    const row = t.list.renaming.value!;
    const words = {
      'en-US': ['Rename the source', 'Leave it empty to call it panel.test', 'Rename'],
      'ar-SA': ['إعادة تسمية المصدر', 'اتركه فارغًا ليُسمّى «panel.test»', 'إعادة التسمية'],
      'fr-CA': ['Renommer la source', 'Laissez vide pour la nommer panel.test', 'Renommer'],
      'es-US': ['Renombrar la fuente', 'Déjelo vacío para que se llame panel.test', 'Renombrar'],
    } as const;
    for (const locale of Object.keys(words) as (keyof typeof words)[]) {
      const i18n = appI18n(locale);
      const drawn = byTestId(SourceRenameView({ i18n, list: t.list, row, field: item, action: () => item }));
      expect(stripIsolates(String(drawn['source-rename']!.title))).toBe(words[locale][0]);
      expect(stripIsolates(String(drawn['source-rename-name']!.hint))).toBe(words[locale][1]);
      expect(stripIsolates(i18n.t('sources.rename'))).toBe(words[locale][2]);
      expect(drawn['source-rename-name']).toMatchObject({ id: SOURCE_NAME_FIELD, value: 'My panel', maxLength: SOURCE_NAME_MAX });
      expect(drawn['source-rename-save']!.label).toBe(i18n.t('sources.save'));
      expect(drawn['source-rename-cancel']!.label).toBe(i18n.t('action.cancel'));
    }
    expect(SOURCE_NAME_MAX).toBe(80);
  });
});
