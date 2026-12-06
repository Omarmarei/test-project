import { afterEach, describe, expect, it } from 'vitest';
import { createBackupStart } from '../backup/backup-start';
import { BackupStartApp } from '../backup/BackupStartApp';
import { EN } from '../i18n/en';
import { EN_VIEWERS } from '../i18n/en-viewers';
import type { ENGLISH } from '../i18n/english';
import { LOADED } from '../i18n/loaded';
import { createWho } from '../startup/who';
import { WhoApp } from '../startup/WhoApp';
import { loadStartup } from './startup-file';

describe("main's loader of startup.js (RELAY step 81c1)", () => {
  const kept = LOADED.en;
  afterEach(() => {
    LOADED.en = kept;
  });

  it('gives "Looking for your backup" and "Welcome back" from the file', async () => {
    const file = await loadStartup();
    expect(file.createBackupStart).toBe(createBackupStart);
    expect(file.BackupStartApp).toBe(BackupStartApp);
  });

  it('gives the "Who\'s watching?" picker, and adds its English words as the file opens (step 81c2)', async () => {
    LOADED.en = EN as Partial<typeof ENGLISH> as typeof ENGLISH;
    expect(LOADED.en['viewers.pickTitle']).toBeUndefined();
    const file = await loadStartup();
    expect(file.createWho).toBe(createWho);
    expect(file.WhoApp).toBe(WhoApp);
    expect(LOADED.en).toEqual({ ...EN, ...EN_VIEWERS });
  });
});
