import type { TvAnswers } from '@lablo/data';
import { describe, expect, it } from 'vitest';
import { missingQuestions } from './questions';

const yes = { yes: true, at: 1, lang: 'en' };
const no = { yes: false, at: 1, lang: 'en' };
const agreed = { version: '1', lang: 'en', at: 1, yes: true, sentFor: null };
const none: TvAnswers = { v: 1 };

describe('missingQuestions', () => {
  it('asks all that apply, in order, of a TV that answered nothing', () => {
    expect(missingQuestions(none, '1', true)).toEqual(['agree', 'trialId', 'choices']);
    expect(missingQuestions(none, null, true)).toEqual(['trialId', 'choices']);
  });

  it('leaves the trial out where no rule locks the TV', () => {
    expect(missingQuestions(none, null, false)).toEqual(['choices']);
  });

  it('asks nothing once all is answered: a no is an answer', () => {
    expect(missingQuestions({ v: 1, trialId: no, backup: no, reports: no, agreed }, '1', true)).toEqual([]);
    expect(missingQuestions({ v: 1, trialId: yes, backup: yes, reports: yes }, null, true)).toEqual([]);
    // The sync is never setup's question.
    expect(missingQuestions({ v: 1, trialId: yes, backup: yes, reports: yes, sync: undefined }, null, true)).toEqual([]);
  });

  it('asks "Your choices" while either of its two has no answer, and the terms again in another version', () => {
    expect(missingQuestions({ v: 1, trialId: yes, backup: yes }, null, true)).toEqual(['choices']);
    expect(missingQuestions({ v: 1, trialId: yes, reports: no }, null, true)).toEqual(['choices']);
    expect(missingQuestions({ v: 1, trialId: yes, backup: yes, reports: yes, agreed }, '2', true)).toEqual(['agree']);
  });
});
