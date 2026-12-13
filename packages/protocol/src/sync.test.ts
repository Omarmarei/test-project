import { describe, expect, it } from 'vitest';
import { BACKUP_BODY_MAX_BYTES } from './backup-limits';
import type { SampleSchema } from './check-samples';
import { SAMPLE_SCHEMAS, SAMPLES } from './check-samples';
import * as index from './index';
import * as sync from './sync';
import * as limits from './sync-limits';

const WIRE: readonly SampleSchema[] = ['syncEnvelope', 'syncPullRequest', 'syncPullResponse', 'syncPushRequest', 'syncPushResponse'];
const valid = (schema: SampleSchema) => SAMPLES.filter((s) => s.schema === schema && s.issues.length === 0);

/**
 * A copy of `value` for each string in it, and for each slot (a key of `have` or `slots`), with
 * `text` in its place.
 */
function withEachString(value: unknown, text: string, slotMap = false): unknown[] {
  if (typeof value === 'string') return [text];
  if (typeof value !== 'object' || value === null) return [];
  const out: unknown[] = [];
  const entries = Object.entries(value);
  entries.forEach(([key, item], i) => {
    for (const changed of withEachString(item, text, key === 'have' || key === 'slots')) out.push(Object.fromEntries(entries.map((e, j) => (j === i ? [key, changed] : e))));
    if (slotMap) out.push(Object.fromEntries(entries.map((e, j) => (j === i ? [text, item] : e))));
  });
  return out;
}

describe('the sync limits (ADR-018 §A, §D, §G)', () => {
  it("are ADR-018's seven sections and step 81g4's viewers, each a name crypto's syncKeys takes", () => {
    expect(limits.SYNC_SECTIONS).toEqual(['fav', 'lineup', 'watch', 'recent', 'settings', 'parental', 'sources', 'viewers']);
    for (const section of limits.SYNC_SECTIONS) expect(section).toMatch(/^[a-z][a-z0-9]{0,15}$/);
    expect(limits.SYNC_SECTIONS).not.toContain('id');
    expect(limits.SYNC_SECTIONS.length).toBeLessThanOrEqual(limits.SYNC_SLOTS_MAX);
  });

  it("cap an envelope at the backup's body, a push at 1 MB, a household at 2 MB, 16 slots", () => {
    expect(limits.SYNC_ENVELOPE_MAX_BYTES).toBe(BACKUP_BODY_MAX_BYTES);
    expect(limits.SYNC_CT_MAX_BYTES).toBe(Math.floor(((524288 - 1024) * 3) / 4));
    expect([limits.SYNC_PUSH_MAX_BYTES, limits.SYNC_HOUSEHOLD_MAX_BYTES, limits.SYNC_SLOTS_MAX]).toEqual([1048576, 2097152, 16]);
    expect(limits.SYNC_PULL_MAX_BYTES).toBeLessThan(limits.SYNC_PUSH_MAX_BYTES);
    expect(limits.SYNC_REV_MAX).toBe(2 ** 31 - 1);
  });

  it('time a pull every 30 minutes, a push 30 s after an edit and at most once a minute, 60 calls in 10 minutes', () => {
    expect([limits.SYNC_PULL_MS, limits.SYNC_PUSH_DEBOUNCE_MS, limits.SYNC_PUSH_MIN_MS, limits.SYNC_PUSH_TRIES]).toEqual([1800000, 30000, 60000, 3]);
    expect([limits.SYNC_RATE_MAX, limits.SYNC_RATE_WINDOW_MS, limits.SYNC_KEEP_DAYS, limits.SYNC_DOC_VERSION]).toEqual([60, 600000, 180, 1]);
    // Five TVs behind one address stay below the rate: a pull each 30 minutes, a push each minute at most.
    expect(5 * (limits.SYNC_RATE_WINDOW_MS / limits.SYNC_PUSH_MIN_MS)).toBeLessThanOrEqual(limits.SYNC_RATE_MAX);
  });

  it('are re-exported by sync.ts, and the protocol index carries neither', () => {
    for (const [name, value] of Object.entries(limits)) expect([name, (sync as Record<string, unknown>)[name]]).toEqual([name, value]);
    for (const name of [...Object.keys(limits), ...Object.keys(sync)]) expect(name in index, name).toBe(false);
  });
});

describe('the sync wire (ADR-018 §C, §D)', () => {
  it('has valid and refused samples of each body', () => {
    for (const schema of WIRE) {
      expect([schema, valid(schema).length > 0]).toEqual([schema, true]);
      expect([schema, SAMPLES.some((s) => s.schema === schema && s.issues.length > 0)]).toEqual([schema, true]);
    }
  });

  it('takes no free text: a panel link, a name or an email in any string or slot is refused', () => {
    const intruders = ['https://panel.example/get.php?username=u&password=p', 'Living room', 'user@example.com'];
    let checked = 0;
    for (const schema of WIRE) {
      for (const sample of valid(schema)) {
        const kept = sample.output === undefined ? sample.input : sample.output;
        for (const text of intruders) {
          for (const changed of withEachString(kept, text)) {
            expect([sample.name, text, SAMPLE_SCHEMAS[schema].safeParse(changed).success]).toEqual([sample.name, text, false]);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('sends the seat list\'s proof on both requests', () => {
    const proof = { tvId: 'x', secret: 'x', householdId: 'x', auth: 'x' };
    for (const schema of [sync.syncPullRequestSchema, sync.syncPushRequestSchema]) {
      const fields = Object.keys(schema.def.shape);
      for (const field of Object.keys(proof)) expect(fields).toContain(field);
    }
  });
});
