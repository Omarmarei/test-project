import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BackupCheckVector } from './check-backup';
import { BACKUP_CHECK_DB, BACKUP_CHECK_NAMES, backupLeaks, checkBackup, checkProfile, loginsProfile, otherProfile } from './check-backup';
import { backupDoc, withoutLogins } from './logins';
import { toBase64Url } from '@lablo/crypto';
import { BACKUP_CODE_KEY, BACKUP_MASTER_KEY, secretCheck } from './backup-service';
import { getValue, openDatabase, transact } from './idb';
import { DB_NAME, STORE } from './schema';
import { freshFactory } from './test-support';

const VECTOR = (JSON.parse(readFileSync(join(import.meta.dirname, '../../crypto/test/vectors.json'), 'utf8')) as { backup: BackupCheckVector[] }).backup[0]!;

/** The names of the checks that failed. */
const failed = (results: ReadonlyArray<{ name: string; ok: boolean }>): string[] => results.filter((r) => !r.ok).map((r) => r.name);

async function names(factory: IDBFactory): Promise<string[]> {
  return (await factory.databases()).map((d) => d.name ?? '');
}

describe('checkBackup (the backup worker on the old engines, steps 32b, 32c1, 32d2a and 32d4a)', () => {
  it('passes every check, in order, under its names, and leaves no database behind', async () => {
    const factory = freshFactory();
    const results = await checkBackup(VECTOR, factory);
    expect(results.map((r) => r.name)).toEqual(BACKUP_CHECK_NAMES);
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(results.every((r) => r.detail === '' && r.ms >= 0)).toBe(true);
    expect(BACKUP_CHECK_DB).toBe('lablo-backup-check');
    expect(await names(factory)).toEqual([]);
  }, 20_000);

  it('names every login the profile without logins holds, and every server it keeps (step 32d4a)', () => {
    const bare = JSON.stringify(backupDoc(loginsProfile()));
    expect(backupLeaks(bare)).toBe('');
    expect(backupLeaks(JSON.stringify(loginsProfile()))).toBe(
      'holds check-user; holds check-pass; holds check-token; holds get.php; holds guide.xml; holds /live/; holds Search never sent; lacks "origin":"http://lists.invalid"; lacks "origin":"http://epg.invalid"; ',
    );
    expect(backupLeaks('{}')).toBe(
      'lacks "base":"http://panel.invalid:8080"; lacks "origin":"http://lists.invalid"; lacks "origin":"http://epg.invalid"; lacks "backupLogins":false; lacks "title":"Reminder kept"; lacks "text":"Follow kept","remind":true; lacks "reminderSkips":[{"key":"x:s1:live:7","start":29000120}]; lacks "en":"Prayer city kept"; lacks "hijri":{"show":true,"adjust":-1}; lacks "prayerOff":true; lacks "watched":[{"key":"x:s1:movie:9","kind":"movie","updated":4}]; lacks "trialWarned":{"ends":39000000,"bucket":3}; lacks "tipsShown":["follow-after-reminder","new-1.1.0"]; ',
    );
    expect(loginsProfile().backupLogins).toBe(false);
    // A reminder holds no login (step 68a): the backup without logins keeps it whole.
    expect(withoutLogins(loginsProfile())['reminders']).toEqual(loginsProfile().reminders);
    // Nor does a followed text (step 68d1).
    expect(withoutLogins(loginsProfile())['follows']).toEqual([{ text: 'Follow kept', remind: true }]);
    // Nor does a skip (step 68e1).
    expect(withoutLogins(loginsProfile())['reminderSkips']).toEqual([{ key: 'x:s1:live:7', start: 29_000_120 }]);
    // Nor do the prayer settings (step 69e1).
    expect(withoutLogins(loginsProfile())['prayer']).toEqual(loginsProfile().prayer);
    // Nor do the Hijri date's settings (step 69f2).
    expect(withoutLogins(loginsProfile())['hijri']).toEqual({ show: true, adjust: -1 });
    // Nor does the prayer feature's switch (step 69h).
    expect(withoutLogins(loginsProfile())['prayerOff']).toBe(true);
    // Nor does the trial's warning shown (step 96h2).
    expect(withoutLogins(loginsProfile())['trialWarned']).toEqual({ ends: 39_000_000, bucket: 3 });
    // Nor do the tips shown (step 96i1).
    expect(withoutLogins(loginsProfile())['tipsShown']).toEqual(['follow-after-reminder', 'new-1.1.0']);
  });

  it("holds a new install's profile unlike the backup's (its source and language), so a restore that wrote nothing shows", () => {
    expect(otherProfile().sources).not.toEqual(checkProfile().sources);
    expect(otherProfile().onboarding.language).not.toBe(checkProfile().onboarding.language);
  });

  it("never touches the app's database", async () => {
    const factory = freshFactory();
    const db = await openDatabase(factory);
    await transact(db, STORE.kv, 'readwrite', (tx) => {
      tx.objectStore(STORE.kv).put('kept', BACKUP_CODE_KEY);
    });
    db.close();
    expect(failed(await checkBackup(VECTOR, factory))).toEqual([]);
    expect(await names(factory)).toEqual([DB_NAME]);
    const again = await openDatabase(factory);
    expect(await getValue(again, STORE.kv, BACKUP_CODE_KEY)).toBe('kept');
    expect(await getValue(again, STORE.kv, BACKUP_MASTER_KEY)).toBeUndefined();
    again.close();
  }, 20_000);

  it('starts from nothing, whatever an earlier run left', async () => {
    const factory = freshFactory();
    const left = await openDatabase(factory, { name: BACKUP_CHECK_DB });
    // A master kept for the vector's own secret (a wrong one): without the reset, scrypt wouldn't run.
    const check = secretCheck(VECTOR.platform, VECTOR.appId, VECTOR.deviceSecret);
    await transact(left, STORE.kv, 'readwrite', (tx) => {
      tx.objectStore(STORE.kv).put({ source: 'device', check, master: toBase64Url(new Uint8Array(32)) }, BACKUP_MASTER_KEY);
      tx.objectStore(STORE.kv).put('0000000000000000000000000Z', BACKUP_CODE_KEY);
    });
    left.close();
    expect(failed(await checkBackup(VECTOR, factory))).toEqual([]);
  }, 20_000);

  it.each([
    ['the master', { ...VECTOR, master: VECTOR.master.replace(/^./, (c) => (c === '0' ? '1' : '0')) }, ['backup.master', 'backup.restore']],
    ['the lookup ID', { ...VECTOR, lookupId: `A${VECTOR.lookupId.slice(1)}` }, ['backup.lookupId', 'backup.upload']],
  ])('fails exactly the checks that read %s when it changes', async (_, vector, expected) => {
    expect(failed(await checkBackup(vector, freshFactory()))).toEqual(expected);
  }, 20_000);

  it('reports each failure as its own, with the error', async () => {
    const factory = freshFactory();
    // A database that can't be opened: every check that needs it fails with the error; the rest pass.
    const broken = { ...factory, open: () => {
      throw new Error('no IndexedDB here');
    }, deleteDatabase: factory.deleteDatabase.bind(factory), databases: factory.databases.bind(factory), cmp: factory.cmp.bind(factory) } as IDBFactory;
    const results = await checkBackup(VECTOR, broken);
    expect(results.map((r) => r.name)).toEqual(BACKUP_CHECK_NAMES);
    expect(failed(results)).toEqual(['backup.device', 'backup.master', 'backup.lookupId', 'backup.cached', 'backup.upload', 'backup.same', 'backup.code', 'backup.codeKept', 'backup.restore', 'backup.held', 'backup.restoreHeld', 'backup.replaceHeld', 'backup.off', 'backup.on', 'backup.noLogins', 'backup.restoreNoLogins', 'backup.codeUpload', 'backup.restoreCode']);
    expect(results.find((r) => r.name === 'backup.device')?.detail).toContain('no IndexedDB here');
    expect(results.find((r) => r.name === 'backup.lookupId')?.detail).toBe('no master kept for the secret');
  });
});
