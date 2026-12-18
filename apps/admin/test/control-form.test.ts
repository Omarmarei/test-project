import type { ConfigDoc } from '@lablo/protocol';
import { describe, expect, it } from 'vitest';
import { applyEdit, draftOf } from '../src/server/control-draft';
import { editOf } from '../src/server/control';
import type { FormKind } from '../src/ui/control-form';
import { FORM_FIELDS, FORM_KINDS, formEdit, messageLanguages } from '../src/ui/control-form';
import { WORDS } from '../src/ui/words';

/**
 * The control room's forms (RELAY step 94g2b): the edit each form's values make, that the action's
 * input check (`editOf`) keeps it whole, and that the draft module takes it: the wire from a form
 * to a saved draft, short of the database (control.admin.test.ts has that part).
 */

function liveDoc(): ConfigDoc {
  return {
    v: 1,
    issuedAt: Date.UTC(2026, 11, 1),
    expiresAt: Date.UTC(2027, 5, 1),
    minVersion: {},
    kill: [],
    blocklist: { salt: 'QtHj17D-F3HxhSWwfvhERM83_Cu0K5lHS7cQ_PczpBA', hashes: [] },
    flags: {},
    tunables: {},
    licence: { rules: [], trialDays: 42, graceDays: 7, tokenKeys: ['bnD_KQ-9CR7uhghFsEOpqQxbdoskR8SHZQKr5oBjG8s'] },
  };
}

/** A filled form per kind, as `FormData` reads it (every field a string). */
const FILLED: Readonly<Record<FormKind, Readonly<Record<string, string>>>> = {
  'kill.add': { id: 'hello', mode: 'notice', messageEn: ' Hello ', messageAr: 'مرحبا', platform: 'webos', versionMin: '1.0.0', versionMax: '', countries: 'sa, ae  kw' },
  minVersion: { forPlatform: 'tizen', version: '1.2.0' },
  block: { hosts: 'one.example\n two.example \n\n' },
  unblock: { hosts: 'one.example' },
  grace: { days: '3' },
  offer: { offerCountries: 'us, eg\n sa US' },
  'lock.add': { id: 'aq-lock', lock: 'on', lockFrom: '2027-01-15', place: 'last', platform: '', versionMin: '', versionMax: '2.0.0', countries: '' },
  'web.add': { id: 'qr-off', on: 'off', place: 'first', platform: 'tizen', versionMin: '', versionMax: '', countries: 'US' },
  tunable: { name: 'openTimeoutMs', value: '20000' },
  sampling: { event: 'stall', share: '0.25' },
};

describe('the control room’s forms', () => {
  it('make each kind’s edit from its fields', () => {
    const edits = FORM_KINDS.map((kind) => formEdit(kind, FILLED[kind]));
    expect(edits).toStrictEqual([
      { ok: true, edit: { kind: 'kill.add', rule: { id: 'hello', match: { platform: 'webos', versions: { min: '1.0.0' }, countries: ['SA', 'AE', 'KW'] }, mode: 'notice', message: { en: 'Hello', ar: 'مرحبا' } } } },
      { ok: true, edit: { kind: 'minVersion', platform: 'tizen', version: '1.2.0' } },
      { ok: true, edit: { kind: 'block', hosts: ['one.example', 'two.example'] } },
      { ok: true, edit: { kind: 'unblock', hosts: ['one.example'] } },
      { ok: true, edit: { kind: 'grace', days: 3 } },
      { ok: true, edit: { kind: 'offer', countries: ['EG', 'SA', 'US'] } },
      { ok: true, edit: { kind: 'lock.add', place: 'last', rule: { id: 'aq-lock', match: { versions: { max: '2.0.0' } }, lock: true, from: Date.UTC(2027, 0, 15) } } },
      { ok: true, edit: { kind: 'web.add', place: 'first', rule: { id: 'qr-off', match: { platform: 'tizen', countries: ['US'] }, on: false } } },
      { ok: true, edit: { kind: 'tunable', name: 'openTimeoutMs', value: 20000 } },
      { ok: true, edit: { kind: 'sampling', event: 'stall', share: 0.25 } },
    ]);
  });

  it('send each edit whole through the action’s input check, and the draft takes it', () => {
    let draft = draftOf(liveDoc());
    for (const kind of FORM_KINDS) {
      const made = formEdit(kind, FILLED[kind]);
      if (!made.ok) throw new Error(`${kind}: ${made.field}`);
      expect(editOf(JSON.parse(JSON.stringify(made.edit))), kind).toStrictEqual(made.edit);
      const result = applyEdit(draft, made.edit);
      if (!result.ok) throw new Error(`${kind}: ${result.refused} ${result.problems.join('; ')}`);
      draft = result.draft;
    }
    expect(draft.licence?.graceDays).toBe(3);
    expect(draft.offer).toStrictEqual({ countries: ['EG', 'SA', 'US'] });
    expect(draft.blocklist.hashes).toHaveLength(1);
    expect(draft.tunables).toStrictEqual({ openTimeoutMs: 20000, telemetrySampling: { stall: 0.25 } });
  });

  it('leave out the conditions left empty, and the message when both are', () => {
    const empty = { id: 'off', mode: 'disable-app', messageEn: '', messageAr: ' ', platform: '', versionMin: '', versionMax: '', countries: ' , ' };
    expect(formEdit('kill.add', empty)).toStrictEqual({ ok: true, edit: { kind: 'kill.add', rule: { id: 'off', match: {}, mode: 'disable-app' } } });
    // One language only: sent, so the draft refuses it rather than dropping the text.
    expect(formEdit('kill.add', { ...empty, messageEn: 'Hi' })).toMatchObject({ edit: { rule: { message: { en: 'Hi', ar: '' } } } });
    expect(formEdit('lock.add', { id: 'free', lock: 'off', lockFrom: '', place: 'first' })).toStrictEqual({ ok: true, edit: { kind: 'lock.add', place: 'first', rule: { id: 'free', match: {}, lock: false } } });
    expect(formEdit('minVersion', { forPlatform: 'webos', version: '' })).toStrictEqual({ ok: true, edit: { kind: 'minVersion', platform: 'webos', version: null } });
    // Step 100b: Android's minimum; a name Lablo doesn't ship on is still refused.
    expect(formEdit('minVersion', { forPlatform: 'android', version: '1.1.0' })).toStrictEqual({ ok: true, edit: { kind: 'minVersion', platform: 'android', version: '1.1.0' } });
    expect(formEdit('minVersion', { forPlatform: 'zetaos', version: '1.1.0' })).toStrictEqual({ ok: false, field: 'forPlatform' });
    expect(formEdit('tunable', { name: 'epgDaysBack', value: '' })).toStrictEqual({ ok: true, edit: { kind: 'tunable', name: 'epgDaysBack', value: null } });
    expect(formEdit('sampling', { event: 'stall', share: '' })).toStrictEqual({ ok: true, edit: { kind: 'sampling', event: 'stall', share: null } });
  });

  it('name the field whose value is not of its kind', () => {
    for (const offerCountries of ['', ' , ', 'USA', 'US *', 'U5']) expect(formEdit('offer', { offerCountries }), offerCountries).toStrictEqual({ ok: false, field: 'offerCountries' });
    expect(formEdit('grace', { days: '' })).toStrictEqual({ ok: false, field: 'days' });
    expect(formEdit('grace', { days: 'three' })).toStrictEqual({ ok: false, field: 'days' });
    expect(formEdit('tunable', { name: 'openTimeoutMs', value: '1e999' })).toStrictEqual({ ok: false, field: 'value' });
    expect(formEdit('sampling', { event: 'stall', share: 'half' })).toStrictEqual({ ok: false, field: 'share' });
    expect(formEdit('lock.add', { id: 'x', lock: 'on', lockFrom: '', place: 'first' })).toStrictEqual({ ok: false, field: 'lockFrom' });
    expect(formEdit('lock.add', { id: 'x', lock: 'on', lockFrom: '2027-01-15', place: 'middle' })).toStrictEqual({ ok: false, field: 'place' });
    expect(formEdit('web.add', { id: 'x', on: 'on' })).toStrictEqual({ ok: false, field: 'place' });
    expect(formEdit('minVersion', { forPlatform: '', version: '1.0.0' })).toStrictEqual({ ok: false, field: 'forPlatform' });
    expect(formEdit('block', { hosts: ' \n ' })).toStrictEqual({ ok: false, field: 'hosts' });
  });

  // Step 100b: every platform Lablo ships on, Android's too, in the rules' and the forced update's choices.
  it('offer each platform Lablo ships on, Android included', () => {
    const options = (kind: FormKind, name: string) => FORM_FIELDS[kind].find((field) => field.name === name)?.options;
    expect(options('minVersion', 'forPlatform')).toStrictEqual(['tizen', 'webos', 'android']);
    for (const kind of ['kill.add', 'lock.add', 'web.add'] as const) expect([kind, options(kind, 'platform')]).toStrictEqual([kind, ['', 'tizen', 'webos', 'android']]);
  });

  it('send French and Spanish only when filled, and the draft keeps them (step 94h1)', () => {
    expect(FORM_FIELDS['kill.add'].filter((field) => field.name.startsWith('message')).map((field) => [field.name, field.type])).toStrictEqual([
      ['messageEn', 'textarea'],
      ['messageAr', 'textarea'],
      ['messageFr', 'textarea'],
      ['messageEs', 'textarea'],
    ]);
    const base = { ...FILLED['kill.add'], messageFr: ' Bonjour ', messageEs: '' };
    const fr = formEdit('kill.add', base);
    expect(fr).toMatchObject({ ok: true, edit: { rule: { message: { en: 'Hello', ar: 'مرحبا', fr: 'Bonjour' } } } });
    if (!fr.ok || fr.edit.kind !== 'kill.add') throw new Error('no edit');
    expect(Object.keys((fr.edit.rule as { message: object }).message)).toStrictEqual(['en', 'ar', 'fr']);
    const both = formEdit('kill.add', { ...base, messageEs: 'Hola' });
    if (!both.ok) throw new Error(both.field);
    expect(editOf(JSON.parse(JSON.stringify(both.edit)))).toStrictEqual(both.edit);
    const saved = applyEdit(draftOf(liveDoc()), both.edit);
    if (!saved.ok) throw new Error(saved.refused);
    expect(saved.draft.kill[0]!.message).toStrictEqual({ en: 'Hello', ar: 'مرحبا', fr: 'Bonjour', es: 'Hola' });
    expect(messageLanguages(saved.draft.kill[0]!.message!)).toStrictEqual(['en', 'ar', 'fr', 'es']);
    expect(messageLanguages({ en: 'Hello', ar: 'مرحبا', es: 'Hola' })).toStrictEqual(['en', 'ar', 'es']);
    // French alone is sent, so the draft refuses it (English and Arabic are required) rather than dropping it.
    const alone = formEdit('kill.add', { id: 'hello', mode: 'notice', messageEn: '', messageAr: '', messageFr: 'Bonjour' });
    expect(alone).toMatchObject({ ok: true, edit: { rule: { message: { en: '', ar: '', fr: 'Bonjour' } } } });
    if (!alone.ok) throw new Error(alone.field);
    expect(applyEdit(draftOf(liveDoc()), alone.edit)).toMatchObject({ ok: false, refused: 'bad-rule' });
  });

  it('label every field and title every form', () => {
    for (const kind of FORM_KINDS) {
      expect(WORDS.control.forms[kind], kind).toMatch(/\S/);
      for (const field of FORM_FIELDS[kind]) expect(WORDS.control.fields[field.name], `${kind} ${field.name}`).toMatch(/\S/);
    }
  });
});
