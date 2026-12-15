import { describe, expect, it } from 'vitest';
import { backupDoc, withoutLogins } from './logins';
import type { ProfileDoc } from './profile';
import { applyProfileEdit, emptyProfile } from './profile';
import { MAX_SEARCHES, MAX_SEARCH_CHARS, searchesOf, withSearch } from './searches';
import { removeSourceFromProfile } from './source-removal';
import type { ViewerData } from './viewers';
import { asViewer, fromViewer } from './viewers';

const search = (doc: ProfileDoc, text: string): ProfileDoc | null => applyProfileEdit(doc, { kind: 'search', text });
const noData = (): ViewerData => ({ favourites: [], progress: {}, shows: {}, channels: [] });

/** A household: the main viewer and Sara, each with searches of their own. */
function household(): ProfileDoc {
  const doc: ProfileDoc = { ...emptyProfile(), searches: ['main one'] };
  doc.sources = [{ id: 's1', type: 'm3u', name: 'L', url: 'http://lists.test/tv.m3u', added: 2 }];
  doc.viewers = [doc.viewers[0]!, { id: 'sara', name: 'Sara', colour: 1, kind: 'adult', data: { ...noData(), searches: ['sara one'] } }];
  return doc;
}

describe('recent searches (step 96p3, ux-pass W8)', () => {
  it('reads texts only, newest first, the first MAX_SEARCHES', () => {
    expect(searchesOf(undefined)).toEqual([]);
    expect(searchesOf('news')).toEqual([]);
    expect(searchesOf(['a', 7, '', null, 'b'])).toEqual(['a', 'b']);
    expect(searchesOf(['1', '2', '3', '4', '5', '6'])).toEqual(['1', '2', '3', '4', '5']);
    expect(MAX_SEARCHES).toBe(5);
  });

  it('puts a search first, once (letter case aside), and keeps the latest five', () => {
    let doc: ProfileDoc = emptyProfile();
    for (const text of ['one', 'two', 'three', 'four', 'five', 'six']) doc = search(doc, text)!;
    expect(doc.searches).toEqual(['six', 'five', 'four', 'three', 'two']);
    // Again, typed another way: moved to the front as typed now, its older copy out.
    doc = search(doc, '  FOUR ')!;
    expect(doc.searches).toEqual(['FOUR', 'six', 'five', 'three', 'two']);
    // The first again, as typed: no write.
    expect(search(doc, 'FOUR')).toBeNull();
    expect(search(doc, ' FOUR')).toBeNull();
    // Blank, or not a text: no write.
    expect(search(doc, '   ')).toBeNull();
    expect(applyProfileEdit(doc, { kind: 'search', text: 7 as unknown as string })).toBeNull();
    // Arabic as typed.
    expect(search(doc, 'قناة الأخبار')!.searches![0]).toBe('قناة الأخبار');
  });

  it('keeps a text of MAX_SEARCH_CHARS at most (after the trim); a longer one, or a stored one not a text, is not kept', () => {
    expect(MAX_SEARCH_CHARS).toBe(60);
    const full = 'x'.repeat(MAX_SEARCH_CHARS);
    expect(withSearch(undefined, ` ${full} `)).toEqual([full]);
    expect(withSearch(['a'], full + 'x')).toBeNull();
    expect(withSearch(['a', 7, null, 'b'], 'c')).toEqual(['c', 'a', 'b']);
    expect(withSearch('news', 'c')).toEqual(['c']);
  });

  it('"Clear recent searches" takes the field away; none kept writes nothing', () => {
    const doc = search(emptyProfile(), 'news')!;
    const cleared = applyProfileEdit(doc, { kind: 'searchesClear' })!;
    expect(cleared).not.toHaveProperty('searches');
    expect(applyProfileEdit(cleared, { kind: 'searchesClear' })).toBeNull();
  });

  it("are each viewer's own: a view swaps them in and back", () => {
    const doc = household();
    const view = asViewer(doc, 'sara')!;
    expect(view.searches).toEqual(['sara one']);
    const back = fromViewer(search(view, 'sara two')!, 'sara');
    expect(back.searches).toEqual(['main one']);
    expect(back.viewers[1]!.data!.searches).toEqual(['sara two', 'sara one']);
    // Cleared in the view: the viewer's field goes, the main viewer's stays.
    const cleared = fromViewer(applyProfileEdit(asViewer(back, 'sara')!, { kind: 'searchesClear' })!, 'sara');
    expect(cleared.viewers[1]!.data).not.toHaveProperty('searches');
    expect(cleared.searches).toEqual(['main one']);
    // A viewer with none sees none: never the main viewer's, and its first one leaves theirs alone.
    const empty = asViewer(cleared, 'sara')!;
    expect(empty).not.toHaveProperty('searches');
    const first = fromViewer(search(empty, 'sara three')!, 'sara');
    expect(first.viewers[1]!.data!.searches).toEqual(['sara three']);
    expect(first.searches).toEqual(['main one']);
  });

  it("stay when a source is removed (they name none), a viewer's too", () => {
    const doc = household();
    doc.viewers[1]!.data!.progress = { 'x:s1:movie:1': { positionMs: 1_000, lengthMs: 9_000, updated: 1 } };
    const next = removeSourceFromProfile(doc, 's1')!;
    expect(next.viewers[1]!.data!.progress).toEqual({});
    expect(next.viewers[1]!.data!.searches).toEqual(['sara one']);
    expect(next.searches).toEqual(['main one']);
  });

  it('never go into the backup, with or without the logins; a profile without any is sent as it is', () => {
    const doc = household();
    const sent = backupDoc(doc);
    expect(sent).not.toHaveProperty('searches');
    expect((sent['viewers'] as ProfileDoc['viewers'])[1]!.data).not.toHaveProperty('searches');
    const leaks = (text: string): boolean => text.indexOf('main one') !== -1 || text.indexOf('sara one') !== -1;
    expect(leaks(JSON.stringify(sent))).toBe(false);
    expect(leaks(JSON.stringify(doc))).toBe(true);
    // The document itself is left alone.
    expect(doc.searches).toEqual(['main one']);
    expect(doc.viewers[1]!.data!.searches).toEqual(['sara one']);
    // Without the logins too, everything else as `withoutLogins` sends it.
    const off: ProfileDoc = { ...doc, backupLogins: false };
    const bare = backupDoc(off);
    expect(leaks(JSON.stringify(bare))).toBe(false);
    expect(bare['sources']).toEqual(withoutLogins(off)['sources']);
    // None kept: the same document.
    const none = emptyProfile();
    expect(backupDoc(none)).toBe(none);
    // The same JSON whatever was searched: no send for a search.
    expect(JSON.stringify(backupDoc(search(doc, 'other')!))).toBe(JSON.stringify(sent));
  });
});
