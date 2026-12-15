import { describe, expect, it } from 'vitest';
import { SCAN_TEXTS_MAX } from './extras-service';
import type { Follow } from './follows';
import { FOLLOW_TEXT_MAX, MAX_FOLLOWS, applyFollowChange, followText, followsOf, sameFollow, titleFollow } from './follows';
import type { ProfileDoc } from './profile';
import { applyProfileEdit, emptyProfile } from './profile';

const withFollows = (follows: unknown): ProfileDoc => ({ ...emptyProfile(), follows } as ProfileDoc);
const add = (doc: unknown, text: string): Follow[] | null => applyFollowChange(doc, { op: 'add', text });
const remove = (doc: unknown, text: string): Follow[] | null => applyFollowChange(doc, { op: 'remove', text });
const texts = (list: Follow[] | null): string[] | null => (list === null ? null : list.map((f) => f.text));
/** `count` follows: "Text 1", "Text 2"… */
const many = (count: number): Follow[] => Array.from({ length: count }, (_, i) => ({ text: `Text ${i + 1}` }));
/** A high and a low surrogate, and a no-break space (written as code units). */
const HIGH = String.fromCharCode(0xd83d);
const LOW = String.fromCharCode(0xde00);
const NBSP = String.fromCharCode(0xa0);

describe('followText (step 68d1)', () => {
  it('trims, and makes each run of white space one space', () => {
    expect(followText('  Clock   and\ttone \n')).toBe('Clock and tone');
    expect(followText('نشرة  الاختبار')).toBe('نشرة الاختبار');
    expect(followText(`a${NBSP}${NBSP}b`)).toBe('a b');
  });

  it('is empty for nothing but white space', () => {
    expect(followText('')).toBe('');
    expect(followText('   \t ')).toBe('');
  });

  it(`cuts to ${FOLLOW_TEXT_MAX} code units, never leaving half of a surrogate pair or a space at the end`, () => {
    expect(followText('x'.repeat(FOLLOW_TEXT_MAX))).toBe('x'.repeat(FOLLOW_TEXT_MAX));
    expect(followText('x'.repeat(FOLLOW_TEXT_MAX + 5))).toBe('x'.repeat(FOLLOW_TEXT_MAX));
    // A pair across the cut goes whole.
    const paired = `${'x'.repeat(FOLLOW_TEXT_MAX - 1)}${HIGH}${LOW}`;
    expect(followText(paired)).toBe('x'.repeat(FOLLOW_TEXT_MAX - 1));
    // A pair that ends at the cut stays.
    const fits = `${'x'.repeat(FOLLOW_TEXT_MAX - 2)}${HIGH}${LOW}y`;
    expect(followText(fits)).toBe(`${'x'.repeat(FOLLOW_TEXT_MAX - 2)}${HIGH}${LOW}`);
    // At the cap, nothing is cut: not even a lone high surrogate at the end.
    expect(followText(`${'x'.repeat(FOLLOW_TEXT_MAX - 1)}${HIGH}`)).toBe(`${'x'.repeat(FOLLOW_TEXT_MAX - 1)}${HIGH}`);
    // A space just before the cut doesn't stay at the end.
    expect(followText(`${'x'.repeat(FOLLOW_TEXT_MAX - 1)} yz`)).toBe('x'.repeat(FOLLOW_TEXT_MAX - 1));
  });
});

describe('sameFollow (step 68d1)', () => {
  it('ignores case only', () => {
    expect(sameFollow('Clock', 'cLOCK')).toBe(true);
    expect(sameFollow('Clock', 'Clocks')).toBe(false);
    expect(sameFollow('نشرة', 'نشرة')).toBe(true);
  });
});

describe('followsOf (step 68d1)', () => {
  it('is none for a document without them, or one that holds no list', () => {
    expect(followsOf(emptyProfile())).toEqual([]);
    expect(followsOf(null)).toEqual([]);
    expect(followsOf('x')).toEqual([]);
    expect(followsOf(withFollows({ 0: { text: 'a' } }))).toEqual([]);
    expect(followsOf(withFollows('[]'))).toEqual([]);
  });

  it('keeps the order added, and leaves out what isn’t a follow and a text’s repeats', () => {
    const doc = withFollows([{ text: 'Clock' }, 'Bars', { text: '' }, { text: 7 }, null, { text: ' padded ' }, { text: 'a  b' }, { text: 'x'.repeat(FOLLOW_TEXT_MAX + 1) }, { text: 'CLOCK' }, { text: 'Bars' }]);
    expect(followsOf(doc)).toEqual([{ text: 'Clock' }, { text: 'Bars' }]);
  });

  it(`keeps the first ${MAX_FOLLOWS}`, () => {
    expect(followsOf(withFollows(many(MAX_FOLLOWS + 2)))).toEqual(many(MAX_FOLLOWS));
  });

  it('gives copies, without other fields', () => {
    const stored = [{ text: 'Clock', extra: 1 }];
    const read = followsOf(withFollows(stored));
    expect(read).toEqual([{ text: 'Clock' }]);
    read[0]!.text = 'changed';
    expect(stored[0]!.text).toBe('Clock');
  });
});

describe('applyFollowChange (step 68d1)', () => {
  it('adds a text after the others, as followText leaves it', () => {
    expect(texts(add(emptyProfile(), '  Clock  and tone '))).toEqual(['Clock and tone']);
    expect(texts(add(withFollows([{ text: 'Bars' }]), 'Clock'))).toEqual(['Bars', 'Clock']);
  });

  it('writes nothing for an empty text, or one followed already (case ignored)', () => {
    expect(add(emptyProfile(), '   ')).toBeNull();
    expect(add(withFollows([{ text: 'Clock' }]), ' clock ')).toBeNull();
    expect(applyFollowChange(emptyProfile(), { op: 'add', text: 7 as unknown as string })).toBeNull();
  });

  it(`writes nothing at ${MAX_FOLLOWS}; one below takes one more`, () => {
    expect(add(withFollows(many(MAX_FOLLOWS)), 'One more')).toBeNull();
    expect(texts(add(withFollows(many(MAX_FOLLOWS - 1)), 'One more'))).toEqual([...many(MAX_FOLLOWS - 1).map((f) => f.text), 'One more']);
  });

  it('removes the text stored as given, and nothing else', () => {
    const doc = withFollows([{ text: 'Bars' }, { text: 'Clock' }, { text: 'Tone' }]);
    expect(texts(remove(doc, 'Clock'))).toEqual(['Bars', 'Tone']);
    expect(remove(doc, 'clock')).toBeNull();
    expect(remove(doc, 'Nope')).toBeNull();
    expect(texts(remove(withFollows([{ text: 'Clock' }]), 'Clock'))).toEqual([]);
    expect(applyFollowChange(doc, { op: 'remove', text: null as unknown as string })).toBeNull();
  });

  it('drops what isn’t a follow in the same write', () => {
    expect(texts(add(withFollows([{ text: 'Bars' }, 'junk']), 'Clock'))).toEqual(['Bars', 'Clock']);
  });

  it(`is the scan's limit of texts (SCAN_TEXTS_MAX)`, () => {
    expect(MAX_FOLLOWS).toBe(SCAN_TEXTS_MAX);
  });
});

describe("applyProfileEdit's follows (step 68d1)", () => {
  it('keeps them in the optional field, and takes the field away with the last', () => {
    const one = applyProfileEdit(emptyProfile(), { kind: 'follow', change: { op: 'add', text: 'Clock' } })!;
    expect(one.follows).toEqual([{ text: 'Clock' }]);
    expect(one.v).toBe(10);
    const none = applyProfileEdit(one, { kind: 'follow', change: { op: 'remove', text: 'Clock' } })!;
    expect('follows' in none).toBe(false);
    expect(none).toEqual(emptyProfile());
  });

  it('writes nothing when the change changes nothing', () => {
    const one = applyProfileEdit(emptyProfile(), { kind: 'follow', change: { op: 'add', text: 'Clock' } })!;
    expect(applyProfileEdit(one, { kind: 'follow', change: { op: 'add', text: 'CLOCK' } })).toBeNull();
    expect(applyProfileEdit(emptyProfile(), { kind: 'follow', change: { op: 'remove', text: 'Clock' } })).toBeNull();
  });

  it('keeps the rest of the document', () => {
    const doc: ProfileDoc = { ...emptyProfile(), cleanNames: true, reminders: [{ key: 'x:s1:live:7', start: 29_000_000, end: 29_000_060, title: 'Late show' }] };
    expect(applyProfileEdit(doc, { kind: 'follow', change: { op: 'add', text: 'Clock' } })).toEqual({ ...doc, follows: [{ text: 'Clock' }] });
  });
});

describe('"Remind me of all": a follow’s switch (step 68e1)', () => {
  const remind = (doc: unknown, text: string, on: boolean): Follow[] | null => applyFollowChange(doc, { op: 'remind', text, on });

  it('reads `remind` only when it is true, and keeps it in the copy', () => {
    const doc = withFollows([{ text: 'Clock', remind: true }, { text: 'Bars', remind: false }, { text: 'Tone', remind: 'yes' }, { text: 'Lip', remind: 1 }]);
    expect(followsOf(doc)).toEqual([{ text: 'Clock', remind: true }, { text: 'Bars' }, { text: 'Tone' }, { text: 'Lip' }]);
  });

  it('turns a stored text’s switch on, and off, in its place', () => {
    const doc = withFollows([{ text: 'Bars' }, { text: 'Clock' }, { text: 'Tone' }]);
    const on = remind(doc, 'Clock', true)!;
    expect(on).toEqual([{ text: 'Bars' }, { text: 'Clock', remind: true }, { text: 'Tone' }]);
    expect(remind(withFollows(on), 'Clock', false)).toEqual([{ text: 'Bars' }, { text: 'Clock' }, { text: 'Tone' }]);
  });

  it('writes nothing for a switch already so, a text not stored as given, or a switch that isn’t a boolean', () => {
    const doc = withFollows([{ text: 'Clock', remind: true }, { text: 'Bars' }]);
    expect(remind(doc, 'Clock', true)).toBeNull();
    expect(remind(doc, 'Bars', false)).toBeNull();
    expect(remind(doc, 'clock', false)).toBeNull();
    expect(remind(doc, 'Nope', true)).toBeNull();
    expect(applyFollowChange(doc, { op: 'remind', text: 'Bars', on: 'yes' as unknown as boolean })).toBeNull();
    expect(applyFollowChange(doc, { op: 'remind', text: 7 as unknown as string, on: true })).toBeNull();
  });

  it('keeps the switch through an add and a remove of other texts; a removed text takes its switch', () => {
    const doc = withFollows([{ text: 'Clock', remind: true }, { text: 'Bars', remind: true }]);
    expect(add(doc, 'Tone')).toEqual([{ text: 'Clock', remind: true }, { text: 'Bars', remind: true }, { text: 'Tone' }]);
    expect(remove(doc, 'Clock')).toEqual([{ text: 'Bars', remind: true }]);
  });

  it('is the profile’s edit, the version unchanged', () => {
    const one: ProfileDoc = { ...emptyProfile(), follows: [{ text: 'Clock' }] };
    const on = applyProfileEdit(one, { kind: 'follow', change: { op: 'remind', text: 'Clock', on: true } })!;
    expect(on.follows).toEqual([{ text: 'Clock', remind: true }]);
    expect(on.v).toBe(10);
    expect(applyProfileEdit(on, { kind: 'follow', change: { op: 'remind', text: 'Clock', on: true } })).toBeNull();
    expect(applyProfileEdit(on, { kind: 'follow', change: { op: 'remind', text: 'Clock', on: false } })).toEqual(one);
  });
});

describe("titleFollow (step 96q): a programme's title as a follow", () => {
  it('is the title as followText leaves it, when it fits', () => {
    expect(titleFollow('  Desert   Falcons ')).toBe('Desert Falcons');
    expect(titleFollow('')).toBe('');
    const fits = `${'x'.repeat(FOLLOW_TEXT_MAX - 2)} y`;
    expect(titleFollow(fits)).toBe(fits);
  });

  it("is cut at a word's end when it is longer", () => {
    expect(titleFollow('Desert Falcons against Harbour United: second half')).toBe('Desert Falcons against Harbour United:');
    // The cut falls right after a word: that word stays whole.
    const head = `Falcons ${'x'.repeat(FOLLOW_TEXT_MAX - 8)}`;
    expect(head).toHaveLength(FOLLOW_TEXT_MAX);
    expect(titleFollow(`${head} more`)).toBe(head);
    // One word longer than the limit: cut inside it, as followText.
    expect(titleFollow('y'.repeat(FOLLOW_TEXT_MAX + 5))).toBe('y'.repeat(FOLLOW_TEXT_MAX));
  });

  it('gives a text a follow keeps as it is', () => {
    for (const title of ['Desert Falcons against Harbour United: second half', 'a '.repeat(60), 'short']) expect(followText(titleFollow(title))).toBe(titleFollow(title));
  });
});
