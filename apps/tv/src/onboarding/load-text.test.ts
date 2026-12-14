import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { errorText, failedLead, loadFraction, phaseText, retryFirst, slowPhase, sourceText } from './load-text';
import type { LoadErrorCode } from './loader';

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA');

describe('errorText', () => {
  it("says the TV's storage is full (step 39s1), in English and Arabic", () => {
    expect(errorText(en.t, 'storage', null)).toBe("There isn't enough storage left on this TV for Lablo to save this list.");
    expect(errorText(ar.t, 'storage', null)).toBe('لا توجد مساحة تخزين كافية على هذا التلفزيون ليحفظ لابلو هذه القائمة.');
    // The same for a file from the phone.
    expect(errorText(en.t, 'storage', null, true)).toBe(errorText(en.t, 'storage', null));
  });

  it('keeps "something went wrong" for what it has no words for', () => {
    expect(errorText(en.t, 'other', null)).toBe('Something went wrong. Try again.');
    expect(errorText(en.t, 'empty', null)).toBe('The playlist has no channels.');
  });

  it('says what to do after a refused login (S8, step 96g2): the provider\'s message, and capitals', () => {
    expect(errorText(en.t, 'auth', null)).toBe("The provider didn't accept this username and password. Check them against your provider's message; capital letters matter.");
    expect(errorText(ar.t, 'auth', null)).toContain('الأحرف الكبيرة والصغيرة');
  });
});

describe('retryFirst and failedLead (S8, step 96g2)', () => {
  const codes: Array<[LoadErrorCode | 'refused', boolean]> = [
    ['network', true],
    ['http', true],
    ['other', true],
    ['storage', true],
    ['auth', false],
    ['expired', false],
    ['blocked', false],
    ['blocklisted', false],
    ['format', false],
    ['empty', false],
    ['file', false],
    ['refused', false],
  ];

  it.each(codes)('%s: a second try first is %s', (code, retry) => {
    expect(retryFirst(code)).toBe(retry);
    // "Edit details" at 0, "Try again" at 1.
    expect(failedLead(code)).toBe(retry ? 1 : 0);
  });
});

describe('sourceText (S8, step 96g2)', () => {
  it('names a source by its name when one was given, else "your source", in English and Arabic', () => {
    expect(sourceText(en.t, 'loading', 'Home', true)).toBe('Adding Home');
    expect(sourceText(en.t, 'failed', 'Home', true)).toBe("Couldn't add Home");
    expect(sourceText(en.t, 'done', 'Home', true)).toBe('Home is ready.');
    expect(sourceText(en.t, 'loading', 'panel.test', false)).toBe('Adding your source');
    expect(sourceText(en.t, 'failed', 'panel.test', false)).toBe("Couldn't add your source");
    expect(sourceText(en.t, 'done', 'panel.test', false)).toBe('Your source is ready.');
    expect(sourceText(ar.t, 'failed', 'panel.test', false)).toBe('تعذّرت إضافة مصدرك');
    expect(sourceText(ar.t, 'done', 'panel.test', false)).toBe('تمت إضافة مصدرك.');
  });
});

describe('phaseText, loadFraction and slowPhase (S9, step 96g3)', () => {
  it("counts the guide's programmes once it has kept some, in English and Arabic", () => {
    expect(phaseText(en.t, 'guide', 6, 12400)).toBe('Loading the guide: 12,400 programmes');
    expect(phaseText(en.t, 'guide', 6, 1)).toBe('Loading the guide: 1 programme');
    expect(phaseText(en.t, 'guide', 6, 0)).toBe('Loading the guide');
    expect(phaseText(en.t, 'guide', 6)).toBe('Loading the guide');
    // The other phases never show the count.
    expect(phaseText(en.t, 'download', 7, 12400)).toBe('Loading: 7 items');
    expect(phaseText(ar.t, 'guide', 6, 2)).toBe('جارٍ تحميل الدليل: برنامجان');
    expect(phaseText(ar.t, 'guide', 6, 0)).toBe('جارٍ تحميل الدليل');
  });

  it("gives the bar a share only when the server sent a length, else null (an indeterminate bar)", () => {
    expect(loadFraction(null)).toBeNull();
    expect(loadFraction({ phase: 'checking', bytes: 0, total: null, items: 0 })).toBeNull();
    expect(loadFraction({ phase: 'guide', bytes: 40, total: null, items: 6, kept: 9 })).toBeNull();
    expect(loadFraction({ phase: 'guide', bytes: 40, total: 0, items: 6 })).toBeNull();
    expect(loadFraction({ phase: 'download', bytes: 25, total: 100, items: 7 })).toBe(0.25);
  });

  it('marks the list and the guide as the long phases', () => {
    expect(slowPhase('download')).toBe(true);
    expect(slowPhase('guide')).toBe(true);
    expect(slowPhase('checking')).toBe(false);
    expect(slowPhase('saving')).toBe(false);
  });
});
