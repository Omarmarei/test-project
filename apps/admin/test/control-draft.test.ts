import { blocklistHash } from '@lablo/crypto';
import type { ConfigDoc } from '@lablo/protocol';
import { BLOCKLIST_MAX } from '@lablo/protocol';
import { describe, expect, it } from 'vitest';
import type { Draft, DraftEdit } from '../src/server/control-draft';
import { applyEdit, draftOf, draftProblems, draftText, readDraft } from '../src/server/control-draft';

const SALT = 'QtHj17D-F3HxhSWwfvhERM83_Cu0K5lHS7cQ_PczpBA';
const KEY = 'bnD_KQ-9CR7uhghFsEOpqQxbdoskR8SHZQKr5oBjG8s';
const OTHER_KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

function liveDoc(): ConfigDoc {
  return {
    v: 1,
    issuedAt: Date.UTC(2026, 11, 1),
    expiresAt: Date.UTC(2027, 5, 1),
    minVersion: { webos: '1.0.0' },
    kill: [{ id: 'old-notice', match: {}, mode: 'notice', message: { en: 'Hello', ar: 'مرحبا' } }],
    blocklist: { salt: SALT, hashes: [] },
    flags: { guide: true },
    tunables: { openTimeoutMs: 15000 },
    testStream: { url: 'https://media.example/test/pattern.m3u8' },
    licence: { rules: [{ id: 'sa-lock', match: { countries: ['SA'] }, lock: true, from: Date.UTC(2026, 10, 1) }], trialDays: 42, graceDays: 7, tokenKeys: [KEY] },
  };
}

function draft(): Draft {
  return draftOf(liveDoc());
}

/** The draft after an edit that must pass. */
function edit(start: Draft, change: DraftEdit): Draft {
  const result = applyEdit(start, change);
  if (!result.ok) throw new Error(`refused: ${result.refused} ${result.problems.join('; ')}`);
  return result.draft;
}

function refusal(start: Draft, change: DraftEdit): string {
  const result = applyEdit(start, change);
  return result.ok ? 'ok' : result.refused;
}

describe('a draft', () => {
  it('is the live doc without its dates, a copy, and reads back from its text', () => {
    const doc = liveDoc();
    const made = draftOf(doc);
    expect('issuedAt' in made || 'expiresAt' in made).toBe(false);
    expect(made.flags).toStrictEqual({ guide: true });
    made.kill.pop();
    expect(doc.kill).toHaveLength(1);
    const text = draftText(draft());
    expect(text.endsWith('}\n')).toBe(true);
    expect(text).toContain('\n  "minVersion": {');
    expect(readDraft(text)).toStrictEqual(draft());
    expect(draftProblems(draft())).toStrictEqual([]);
  });

  it('refuses what the signer refuses', () => {
    expect(readDraft('{"v": 1,')).toBeNull();
    expect(readDraft('[]')).toBeNull();
    const dated = { ...draft(), issuedAt: 1 };
    expect(draftProblems(dated)).toStrictEqual(['(draft): has issuedAt or expiresAt (the signer dates the draft)']);
    expect(readDraft(JSON.stringify(dated))).toBeNull();
    expect(draftProblems({ ...draft(), minVersoin: {} })).toStrictEqual(['minVersoin: not a field of the config (a typo?)']);
    expect(draftProblems({ ...draft(), v: 2 })[0]).toMatch(/^v: /);
    expect(draftProblems({ ...draft(), testStream: { url: 'http://media.example/a.m3u8' } })).toStrictEqual(['testStream.url: must be an https:// link']);
    expect(draftProblems({ ...draft(), speedTest: { url: 'http://media.example/a.bin', bytes: 25000000 } })).toStrictEqual(['speedTest.url: must be an https:// link']);
    const [a, b] = [blocklistHash(SALT, 'a.example'), blocklistHash(SALT, 'b.example')].sort();
    expect(draftProblems({ ...draft(), blocklist: { salt: SALT, hashes: [b, a] } })).toStrictEqual(['blocklist.hashes: must be sorted and unique']);
    expect(draftProblems({ ...draft(), blocklist: { salt: SALT, hashes: [a, a] } })).toStrictEqual(['blocklist.hashes: must be sorted and unique']);
    const twice = { ...draft(), kill: [...draft().kill, ...draft().kill] };
    expect(draftProblems(twice)).toStrictEqual(['kill[1].id: old-notice is used twice']);
    const licence = draft().licence!;
    const shadowed = { ...draft(), licence: { ...licence, rules: [{ id: 'all', match: { versions: {} }, lock: false as const }, ...licence.rules] } };
    expect(draftProblems(shadowed)).toStrictEqual(['licence.rules[1]: never applies: licence.rules[0] (all) before it matches every TV']);
    const shadowedWeb = { ...draft(), licence: { ...licence, web: [{ id: 'all', match: {}, on: true }, { id: 'us', match: { countries: ['US'] }, on: false }] } };
    expect(draftProblems(shadowedWeb)).toStrictEqual(['licence.web[1]: never applies: licence.web[0] (all) before it matches every TV']);
    expect(draftProblems({ ...draft(), licence: { ...licence, tokenKeys: [KEY, OTHER_KEY, KEY] } })).toStrictEqual(['licence.tokenKeys[2]: listed twice']);
  });

  it('refuses a draft whose dated text is over the doc cap', () => {
    // The most hashes the schema takes, with a long flag list on top, is over 1 MiB once compact.
    const hashes = Array.from({ length: BLOCKLIST_MAX }, (_, i) => blocklistHash(SALT, `h${i}.example`)).sort();
    const flags: Record<string, boolean> = {};
    for (let i = 0; i < 8000; i++) flags[`flag${String(i).padStart(30, '0')}`] = true;
    const big = { ...draft(), blocklist: { salt: SALT, hashes }, flags };
    expect(draftProblems(big)).toStrictEqual(['(draft): over 1048576 characters once dated']);
    expect(draftProblems({ ...big, flags: {} })).toStrictEqual([]);
  });
});

describe('the forms’ edits', () => {
  it('add an announcement only with its text, add a switch, refuse a known id, and remove a rule', () => {
    const start = draft();
    expect(refusal(start, { kind: 'kill.add', rule: { id: 'eid', match: {}, mode: 'notice' } })).toBe('bad-rule');
    expect(refusal(start, { kind: 'kill.add', rule: { id: 'eid', match: {}, mode: 'reboot' } })).toBe('bad-rule');
    expect(refusal(start, { kind: 'kill.add', rule: { id: 'Eid!', match: {}, mode: 'disable-app' } })).toBe('bad-rule');
    expect(refusal(start, { kind: 'kill.add', rule: { id: 'old-notice', match: {}, mode: 'disable-app' } })).toBe('rule-exists');
    const notice = { id: 'eid', match: { countries: ['SA', 'AE'] }, mode: 'notice', message: { en: 'Eid hours', ar: 'العيد' } };
    const switched = { id: 'stop-old', match: { platform: 'webos', versions: { max: '1.0.9' } }, mode: 'disable-playback' };
    const after = edit(edit(start, { kind: 'kill.add', rule: notice }), { kind: 'kill.add', rule: switched });
    expect(after.kill.map((rule) => rule.id)).toStrictEqual(['old-notice', 'eid', 'stop-old']);
    expect(after.kill[2]).toStrictEqual(switched);
    expect(refusal(after, { kind: 'kill.remove', id: 'nope' })).toBe('no-rule');
    expect(edit(after, { kind: 'kill.remove', id: 'eid' }).kill.map((rule) => rule.id)).toStrictEqual(['old-notice', 'stop-old']);
  });

  it('set and clear the forced update, refusing a version that is not one', () => {
    const set = edit(draft(), { kind: 'minVersion', platform: 'tizen', version: '1.2.0' });
    expect(set.minVersion).toStrictEqual({ webos: '1.0.0', tizen: '1.2.0' });
    expect(edit(set, { kind: 'minVersion', platform: 'webos', version: null }).minVersion).toStrictEqual({ tizen: '1.2.0' });
    expect(refusal(draft(), { kind: 'minVersion', platform: 'tizen', version: '1.2' })).toBe('bad-value');
    // Step 100b: Android's minimum, kept beside the TVs' (an older TV drops the name).
    expect(edit(set, { kind: 'minVersion', platform: 'android', version: '1.1.0' }).minVersion).toStrictEqual({ webos: '1.0.0', tizen: '1.2.0', android: '1.1.0' });
  });

  it('block and unblock hosts in the blocklist’s form, sorted, all or none', () => {
    const start = draft();
    const result = applyEdit(start, { kind: 'block', hosts: [' Live.Example.COM. ', 'b.example', 'live.example.com'] });
    expect(result.ok && result.hosts).toStrictEqual({ changed: ['live.example.com', 'b.example'], unchanged: [] });
    const blocked = edit(start, { kind: 'block', hosts: ['Live.Example.COM.', 'b.example'] });
    expect(blocked.blocklist.hashes).toStrictEqual([blocklistHash(SALT, 'live.example.com'), blocklistHash(SALT, 'b.example')].sort());
    const again = applyEdit(blocked, { kind: 'block', hosts: ['b.example', 'c.example'] });
    expect(again.ok && again.hosts).toStrictEqual({ changed: ['c.example'], unchanged: ['b.example'] });
    const bad = applyEdit(blocked, { kind: 'block', hosts: ['d.example', 'e.example:8080', 'http://f.example/'] });
    expect(bad).toStrictEqual({
      ok: false,
      refused: 'bad-host',
      problems: ['not a host: "e.example:8080" (give the bare host, xn-- for a non-ASCII name)', 'not a host: "http://f.example/" (give the bare host, xn-- for a non-ASCII name)'],
    });
    expect(refusal(blocked, { kind: 'block', hosts: [] })).toBe('bad-host');
    const unblocked = applyEdit(blocked, { kind: 'unblock', hosts: ['B.example', 'z.example'] });
    expect(unblocked.ok && unblocked.hosts).toStrictEqual({ changed: ['b.example'], unchanged: ['z.example'] });
    expect(unblocked.ok && unblocked.draft.blocklist.hashes).toStrictEqual([blocklistHash(SALT, 'live.example.com')]);
  });

  it('set the grace within the schema’s days, and refuse licence forms without a licence policy', () => {
    expect(edit(draft(), { kind: 'offer', countries: ['EG', 'US'] }).offer).toStrictEqual({ countries: ['EG', 'US'] });
    expect(edit({ ...draft(), offer: { countries: ['SA'] } }, { kind: 'offer', countries: ['EG', 'US'] }).offer).toStrictEqual({ countries: ['EG', 'US'] });
    for (const countries of [[], ['us'], ['US', 'US'], ['*']]) expect(refusal(draft(), { kind: 'offer', countries }), countries.join()).toBe('bad-value');
    expect(edit(draft(), { kind: 'grace', days: 14 }).licence?.graceDays).toBe(14);
    expect(refusal(draft(), { kind: 'grace', days: 91 })).toBe('bad-value');
    const { licence: _licence, ...bare } = draft();
    expect(refusal(bare, { kind: 'grace', days: 14 })).toBe('no-licence');
    expect(refusal(bare, { kind: 'lock.remove', id: 'sa-lock' })).toBe('no-licence');
    expect(refusal(bare, { kind: 'web.add', rule: { id: 'us', match: {}, on: true }, place: 'last' })).toBe('no-licence');
  });

  it('add lock rules first or last, refusing one that never applies, and remove them', () => {
    const start = draft();
    const ae = { id: 'ae-lock', match: { countries: ['AE'] }, lock: true, from: Date.UTC(2027, 0, 1) };
    expect(edit(start, { kind: 'lock.add', rule: ae, place: 'first' }).licence?.rules.map((rule) => rule.id)).toStrictEqual(['ae-lock', 'sa-lock']);
    expect(edit(start, { kind: 'lock.add', rule: ae, place: 'last' }).licence?.rules.map((rule) => rule.id)).toStrictEqual(['sa-lock', 'ae-lock']);
    expect(refusal(start, { kind: 'lock.add', rule: { id: 'no-day', match: {}, lock: true }, place: 'last' })).toBe('bad-rule');
    expect(refusal(start, { kind: 'lock.add', rule: { ...ae, id: 'sa-lock' }, place: 'last' })).toBe('rule-exists');
    expect(refusal(start, { kind: 'lock.add', rule: { id: 'all-off', match: {}, lock: false }, place: 'first' })).toBe('invalid');
    expect(edit(start, { kind: 'lock.add', rule: { id: 'all-off', match: {}, lock: false }, place: 'last' }).licence?.rules).toHaveLength(2);
    expect(refusal(start, { kind: 'lock.remove', id: 'ae-lock' })).toBe('no-rule');
    expect(edit(start, { kind: 'lock.remove', id: 'sa-lock' }).licence?.rules).toStrictEqual([]);
  });

  it('add and remove the website’s QR rules, dropping the list with its last rule', () => {
    const on = edit(draft(), { kind: 'web.add', rule: { id: 'us', match: { countries: ['US'] }, on: true }, place: 'last' });
    expect(on.licence?.web).toStrictEqual([{ id: 'us', match: { countries: ['US'] }, on: true }]);
    expect(refusal(on, { kind: 'web.add', rule: { id: 'us', match: {}, on: false }, place: 'first' })).toBe('rule-exists');
    expect(refusal(on, { kind: 'web.add', rule: { id: 'ca', match: {} }, place: 'first' })).toBe('bad-rule');
    expect(refusal(on, { kind: 'web.remove', id: 'ca' })).toBe('no-rule');
    const off = edit(on, { kind: 'web.remove', id: 'us' });
    expect(off.licence !== undefined && 'web' in off.licence).toBe(false);
    expect(off).toStrictEqual(draft());
  });

  it('set and clear tuning and sampling values within the schema', () => {
    const tuned = edit(draft(), { kind: 'tunable', name: 'liveBufferSeconds', value: 8 });
    expect(tuned.tunables).toStrictEqual({ openTimeoutMs: 15000, liveBufferSeconds: 8 });
    expect(edit(tuned, { kind: 'tunable', name: 'openTimeoutMs', value: null }).tunables).toStrictEqual({ liveBufferSeconds: 8 });
    expect(refusal(draft(), { kind: 'tunable', name: 'liveBufferSeconds', value: 61 })).toBe('bad-value');
    expect(refusal(draft(), { kind: 'tunable', name: 'openTimeoutMs', value: 1500.5 })).toBe('bad-value');
    expect(applyEdit(draft(), { kind: 'tunable', name: 'telemetrySampling' as never, value: 1 })).toStrictEqual({ ok: false, refused: 'bad-value', problems: ['telemetrySampling: not a tuning value'] });
    const sampled = edit(edit(draft(), { kind: 'sampling', event: 'play_start', share: 0.25 }), { kind: 'sampling', event: 'crash', share: 1 });
    expect(sampled.tunables.telemetrySampling).toStrictEqual({ play_start: 0.25, crash: 1 });
    const fewer = edit(sampled, { kind: 'sampling', event: 'play_start', share: null });
    expect(fewer.tunables.telemetrySampling).toStrictEqual({ crash: 1 });
    expect(edit(fewer, { kind: 'sampling', event: 'crash', share: null }).tunables).toStrictEqual({ openTimeoutMs: 15000 });
    expect(applyEdit(draft(), { kind: 'sampling', event: 'Play-Start', share: 0.5 })).toStrictEqual({ ok: false, refused: 'bad-value', problems: ['"Play-Start": not an event kind (a to z and _, at most 32)'] });
    expect(refusal(draft(), { kind: 'sampling', event: 'crash', share: 1.5 })).toBe('bad-value');
  });

  it('never change the draft they are given', () => {
    const start = draft();
    const before = JSON.stringify(start);
    edit(start, { kind: 'block', hosts: ['a.example'] });
    edit(start, { kind: 'kill.remove', id: 'old-notice' });
    edit(start, { kind: 'lock.add', rule: { id: 'ae', match: { countries: ['AE'] }, lock: false }, place: 'first' });
    edit(start, { kind: 'sampling', event: 'crash', share: 0.5 });
    edit(start, { kind: 'minVersion', platform: 'webos', version: null });
    expect(JSON.stringify(start)).toBe(before);
  });
});
