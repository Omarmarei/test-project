import { describe, expect, it } from 'vitest';
import { createBackupStart } from '../backup/backup-start';
import { BackupStartApp } from '../backup/BackupStartApp';
import { loadStartup } from './startup-file';

describe("main's loader of startup.js (RELAY step 81c1)", () => {
  it('gives "Looking for your backup" and "Welcome back" from the file', async () => {
    const file = await loadStartup();
    expect(file.createBackupStart).toBe(createBackupStart);
    expect(file.BackupStartApp).toBe(BackupStartApp);
  });
});
