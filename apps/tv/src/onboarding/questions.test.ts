import type { TvAgreement, TvAnswers } from '@lablo/data';
import { ABROAD_VERSION, POLICY_VERSION, TERMS_VERSION } from '@lablo/protocol/legal-version';
import { describe, expect, it } from 'vitest';
import { abroadDue, agreeDue, missingQuestions } from './questions';

const DAY = 86_400_000;
const NOW = 100 * DAY;
const yes = { yes: true, at: 1, lang: 'en' };
const no = { yes: false, at: 1, lang: 'en' };
const said = (version: string, at = 1): TvAgreement => ({ version, lang: 'en', at, sentFor: null });
const none: TvAnswers = { v: 1 };
/** Agreed to today's terms, with today's policy. */
const agreed: TvAnswers = { v: 1, agreed: said(TERMS_VERSION), policy: said(POLICY_VERSION) };
/** Agreed to older terms. */
const older: TvAnswers = { v: 1, agreed: said('2020-01-01'), policy: said(POLICY_VERSION) };

describe('agreeDue', () => {
  it('asks a TV that never agreed, and not one that agreed to these terms', () => {
    expect(agreeDue(none, NOW)).toBe('first');
    expect(agreeDue(agreed, NOW)).toBeNull();
    // A "no" to a change means nothing without an agreement before it.
    expect(agreeDue({ v: 1, kept: said(TERMS_VERSION), later: said(TERMS_VERSION) }, NOW)).toBe('first');
  });

  it('asks once about changed terms; "Keep the old terms" ends it for that version', () => {
    expect(agreeDue(older, NOW)).toBe('changed');
    expect(agreeDue({ ...older, kept: said(TERMS_VERSION) }, NOW)).toBeNull();
    expect(agreeDue({ ...older, kept: said(TERMS_VERSION, 0) }, NOW + 1000 * DAY)).toBeNull();
    expect(agreeDue({ ...older, kept: said('2021-01-01'), later: said('2021-01-01') }, NOW)).toBe('changed');
  });

  it('"Not now" holds for 30 days, then asks again', () => {
    const later = { ...older, later: said(TERMS_VERSION, NOW) };
    expect(agreeDue(later, NOW)).toBeNull();
    expect(agreeDue(later, NOW + 30 * DAY - 1)).toBeNull();
    expect(agreeDue(later, NOW + 30 * DAY)).toBe('over');
    expect(agreeDue({ ...later, kept: said(TERMS_VERSION) }, NOW + 30 * DAY)).toBeNull();
  });
});

describe('abroadDue', () => {
  it('asks in Egypt and Oman alone, until this version was said yes to', () => {
    expect(abroadDue(none, 'EG')).toBe(true);
    expect(abroadDue(none, 'OM')).toBe(true);
    expect(abroadDue(none, 'SA')).toBe(false);
    expect(abroadDue(none, null)).toBe(false);
    expect(abroadDue({ v: 1, abroad: said(ABROAD_VERSION) }, 'EG')).toBe(false);
    expect(abroadDue({ v: 1, abroad: said('2020-01-01') }, 'EG')).toBe(true);
  });
});

describe('missingQuestions', () => {
  it('asks all that apply, in order, of a TV that answered nothing', () => {
    expect(missingQuestions(none, NOW, true, 'EG')).toEqual(['agree', 'abroad', 'trialId', 'choices']);
    expect(missingQuestions(none, NOW, true, null)).toEqual(['agree', 'trialId', 'choices']);
    expect(missingQuestions(agreed, NOW, true, 'SA')).toEqual(['trialId', 'choices']);
  });

  it('leaves the trial out where no rule locks the TV', () => {
    expect(missingQuestions(agreed, NOW, false, null)).toEqual(['choices']);
  });

  it('asks nothing once all is answered: a no is an answer', () => {
    expect(missingQuestions({ ...agreed, trialId: no, backup: no, reports: no }, NOW, true, 'SA')).toEqual([]);
    // The sync is never setup's question.
    expect(missingQuestions({ ...agreed, trialId: yes, backup: yes, reports: yes, sync: undefined }, NOW, true, 'SA')).toEqual([]);
  });

  it('asks "Your choices" while either of its two has no answer, and the terms again in another version', () => {
    expect(missingQuestions({ ...agreed, trialId: yes, backup: yes }, NOW, true, null)).toEqual(['choices']);
    expect(missingQuestions({ ...agreed, trialId: yes, reports: no }, NOW, true, null)).toEqual(['choices']);
    expect(missingQuestions({ ...older, trialId: yes, backup: yes, reports: yes }, NOW, true, null)).toEqual(['agree']);
  });

  it('tells of a changed privacy policy once, and never before the first agreement', () => {
    const all = { ...agreed, trialId: yes, backup: yes, reports: yes };
    expect(missingQuestions({ ...all, policy: said('2020-01-01') }, NOW, true, null)).toEqual(['policy']);
    expect(missingQuestions({ ...all, policy: undefined }, NOW, true, null)).toEqual(['policy']);
    expect(missingQuestions({ ...none, policy: undefined }, NOW, false, null)).toEqual(['agree', 'choices']);
  });
});
