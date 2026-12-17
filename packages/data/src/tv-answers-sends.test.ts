// What leaves the TV follows this TV's own answers (`tv.answers`), service by service: nothing goes
// without a yes given here, and no restore brings one.
import { createHash } from 'node:crypto';
import { backupCodeText, backupKeys, newHouseholdCode, sealBackup, toBase64Url } from '@lablo/crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { envelopeBody } from './backup-api';
import { backupPlain } from './backup-plain';
import type { BackupCallRequest, SentRecord } from './backup-service';
import { BACKUP_CODE_KEY, BACKUP_SENT_KEY, BackupService } from './backup-service';
import type { BackupStandIn } from './backup-stand-in';
import { backupStandIn } from './backup-stand-in';
import type { ByteTransport } from './bytes';
import { LICENCE_HOUSEHOLD_KEY } from './household-record';
import { getValue, openDatabase, transact } from './idb';
import { LICENCE_MASTER_KEY } from './licence-master';
import type { ProfileDoc } from './profile';
import { emptyProfile, saveProfile } from './profile';
import { STORE } from './schema';
import { SyncService } from './sync-service';
import { TELEMETRY_CAPABILITY_KEY, TELEMETRY_FUNNEL_KEY, TELEMETRY_ID_KEY, TELEMETRY_QUEUE_KEY, telemetryHandlers } from './telemetry-service';
import { freshFactory, giveAnswers } from './test-support';
import type { Clock } from './throttle';
import type { TvAnswers } from './tv-answers';
import { TV_ANSWERS_KEY } from './tv-answers';

const BASE = 'http://api.test';
const NOW = 1_800_000_000_000;
const DEVICE: BackupCallRequest = { platform: 'webos', appId: 'com.lablo.iptv', secret: 'LGUDID-1', base: BASE };
const CODE_SECRET = backupCodeText(Uint8Array.from({ length: 16 }, (_, i) => (i * i + 3) & 255));
const clock: Clock = { now: () => NOW, sleep: () => new Promise<void>(() => undefined) };

/** A profile that says yes to everything in its own fields, as one from before this TV's own answers does. */
const SAID_YES: ProfileDoc = {
  ...emptyProfile(),
  onboarding: { language: 'ar', disclaimerAt: 5, consent: true },
  sources: [{ id: 's1', type: 'm3u', name: 'Cedar', url: 'http://p.test/a.m3u', added: 1 }],
} as ProfileDoc;

const opened: IDBDatabase[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

async function open(factory: IDBFactory): Promise<IDBDatabase> {
  const db = await openDatabase(factory);
  opened.push(db);
  return db;
}
const kv = async (factory: IDBFactory, key: string): Promise<unknown> => getValue(await open(factory), STORE.kv, key);
async function putKv(factory: IDBFactory, key: string, value: unknown): Promise<void> {
  await transact(await open(factory), STORE.kv, 'readwrite', (tx) => void tx.objectStore(STORE.kv).put(value, key));
}
const save = async (factory: IDBFactory, doc: ProfileDoc): Promise<void> => saveProfile(await open(factory), doc, { now: 1 });

const masterOf = (secret: string): Uint8Array => new Uint8Array(createHash('sha256').update(secret).digest());
const lookupIdOf = (secret: string): string => backupKeys(masterOf(secret)).lookupId;

function backupOf(factory: IDBFactory, api: BackupStandIn): BackupService {
  return new BackupService({ openDb: () => open(factory), derive: (secret) => Promise.resolve(masterOf(secret)), transport: api.transport, clock });
}

/** `doc` on the server under `secret`. */
async function putCopy(api: BackupStandIn, secret: string, doc: ProfileDoc): Promise<void> {
  const keys = backupKeys(masterOf(secret));
  await api.transport.get(`${BASE}/v1/backup/${keys.lookupId}`, { method: 'PUT', headers: { 'x-write-token': keys.writeToken }, body: envelopeBody(sealBackup(backupPlain(JSON.stringify(doc)), keys.encKey)) });
  expect(api.blobs.has(keys.lookupId)).toBe(true);
  api.requests.length = 0;
}

/** A transport that counts its requests and answers 200. */
function counting() {
  const seen: string[] = [];
  const transport: ByteTransport = {
    get: (url) => {
      seen.push(url);
      return Promise.resolve({ status: 200, header: () => null, read: () => Promise.resolve(null), cancel: () => undefined });
    },
  };
  return { transport, seen };
}

const reportsOf = (factory: IDBFactory, transport: ByteTransport) => telemetryHandlers({ openDb: () => open(factory), transport, clock, random: (n) => new Uint8Array(n).fill(7) });
const batch = { events: [{ kind: 'app_start' as const, at: 1, tier: 'full' as const, coldStartMs: 900, catalog: '1k+' as const }], base: BASE, platform: 'webos', appVersion: '1.2.3', sampling: null };

describe('the backup', () => {
  it.each([
    ['no answer', {}],
    ['a no', { backup: false }],
    ["a yes to the trial's ID alone", { trialId: true, reports: true, sync: true }],
  ])('sends nothing with %s, whatever the profile says', async (_, answers) => {
    const factory = freshFactory();
    const api = backupStandIn();
    await save(factory, SAID_YES);
    await giveAnswers(factory, answers);
    const backup = backupOf(factory, api);
    expect(await backup.upload(DEVICE)).toEqual({ state: 'off' });
    expect(await backup.replaceHeld(DEVICE)).toEqual({ state: 'off' });
    expect(api.requests).toEqual([]);
    expect(await backup.status(DEVICE)).toEqual({ on: false, source: 'device', code: null, sentAt: null, deleting: false });
  });

  it('goes with a yes to it alone', async () => {
    const factory = freshFactory();
    const api = backupStandIn();
    await save(factory, { ...SAID_YES, onboarding: { language: 'ar', disclaimerAt: 5, consent: false } });
    await giveAnswers(factory, { trialId: false, backup: true });
    expect(await backupOf(factory, api).upload(DEVICE)).toEqual({ state: 'sent' });
  });

  it('keeps a switch as this TV\'s answer, with when and in which language, and the other answers as they are', async () => {
    const factory = freshFactory();
    const backup = backupOf(factory, backupStandIn());
    await giveAnswers(factory, { trialId: false });
    expect(await backup.setEnabled({ ...DEVICE, on: true, lang: 'fr' })).toEqual({ state: 'on' });
    const trialId = { yes: false, at: 1, lang: 'en' };
    expect(await kv(factory, TV_ANSWERS_KEY)).toEqual({ v: 1, trialId, backup: { yes: true, at: NOW, lang: 'fr' } });
    await backup.setEnabled({ ...DEVICE, on: false, lang: 'es' });
    expect(await kv(factory, TV_ANSWERS_KEY)).toEqual({ v: 1, trialId, backup: { yes: false, at: NOW, lang: 'es' } });
  });
});

describe('a restore brings no yes', () => {
  const restores: [string, (factory: IDBFactory, api: BackupStandIn) => Promise<void>][] = [
    [
      'found by the TV\'s ID at a first start',
      async (factory, api) => {
        await putCopy(api, 'LGUDID-1', SAID_YES);
        expect(await backupOf(factory, api).restore(DEVICE)).toMatchObject({ state: 'restored' });
      },
    ],
    [
      'found by a typed code',
      async (factory, api) => {
        await putCopy(api, CODE_SECRET, SAID_YES);
        expect(await backupOf(factory, api).restoreCode({ platform: DEVICE.platform, appId: DEVICE.appId, base: BASE, code: CODE_SECRET, underId: false })).toMatchObject({ state: 'restored' });
      },
    ],
    [
      'over the profile',
      async (factory, api) => {
        await putCopy(api, 'LGUDID-1', SAID_YES);
        await save(factory, emptyProfile());
        expect(await backupOf(factory, api).restoreHeld(DEVICE)).toMatchObject({ state: 'restored' });
      },
    ],
  ];

  it.each(restores)('%s: the backup and the reports stay off, and the copy on the server stays', async (_, restore) => {
    const factory = freshFactory();
    const api = backupStandIn();
    await restore(factory, api);
    api.requests.length = 0;
    expect(await backupOf(factory, api).upload(DEVICE)).toEqual({ state: 'off' });
    expect(api.requests).toEqual([]);
    expect(api.blobs.size).toBe(1);
    const net = counting();
    expect(await reportsOf(factory, net.transport).send(batch)).toEqual({ state: 'off' });
    expect(net.seen).toEqual([]);
  });

  it('a no after a restore by the TV\'s ID deletes the copy at the next run', async () => {
    const factory = freshFactory();
    const api = backupStandIn();
    await putCopy(api, 'LGUDID-1', SAID_YES);
    await backupOf(factory, api).restore(DEVICE);
    await giveAnswers(factory, { backup: false });
    expect((await backupOf(factory, api).status(DEVICE)).deleting).toBe(true);
    expect(await backupOf(factory, api).upload(DEVICE)).toEqual({ state: 'off' });
    expect(api.blobs.size).toBe(0);
  });

  it('a code typed on a TV that said no keeps the copy of the TV it came from: this TV never wrote it', async () => {
    const factory = freshFactory();
    const api = backupStandIn();
    await putCopy(api, CODE_SECRET, SAID_YES);
    await giveAnswers(factory, { backup: false });
    const backup = backupOf(factory, api);
    expect(await backup.restoreCode({ platform: DEVICE.platform, appId: DEVICE.appId, base: BASE, code: CODE_SECRET, underId: false })).toMatchObject({ state: 'restored' });
    expect(await kv(factory, BACKUP_SENT_KEY)).toBeUndefined();
    // The code is kept: a yes later, on a TV that gives no ID, goes on with it.
    expect(await kv(factory, BACKUP_CODE_KEY)).toBe(CODE_SECRET);
    api.requests.length = 0;
    expect(await backup.upload({ ...DEVICE, secret: null })).toEqual({ state: 'off' });
    expect(api.requests).toEqual([]);
    expect(api.blobs.has(lookupIdOf(CODE_SECRET))).toBe(true);
  });

  it('with no answer yet, a typed code becomes this TV\'s own, its copy known as sent', async () => {
    const factory = freshFactory();
    const api = backupStandIn();
    await putCopy(api, CODE_SECRET, SAID_YES);
    await backupOf(factory, api).restoreCode({ platform: DEVICE.platform, appId: DEVICE.appId, base: BASE, code: CODE_SECRET, underId: false });
    expect(((await kv(factory, BACKUP_SENT_KEY)) as SentRecord).lookupId).toBe(lookupIdOf(CODE_SECRET));
    await giveAnswers(factory, { backup: true });
    expect(await backupOf(factory, api).upload({ ...DEVICE, secret: null })).toEqual({ state: 'same' });
  });
});

describe('the usage reports', () => {
  it.each([
    ['no answer', {}],
    ['a no', { reports: false }],
    ['a yes to the others', { trialId: true, backup: true, sync: true }],
  ])('send nothing with %s, and what was kept for them goes', async (_, answers) => {
    const factory = freshFactory();
    const net = counting();
    await save(factory, SAID_YES);
    await giveAnswers(factory, answers);
    const keys = [TELEMETRY_ID_KEY, TELEMETRY_QUEUE_KEY, TELEMETRY_CAPABILITY_KEY, TELEMETRY_FUNNEL_KEY];
    for (const key of keys) await putKv(factory, key, key === TELEMETRY_QUEUE_KEY ? [] : 'x');
    expect(await reportsOf(factory, net.transport).send(batch)).toEqual({ state: 'off' });
    expect(net.seen).toEqual([]);
    for (const key of keys) expect([key, await kv(factory, key)]).toEqual([key, undefined]);
  });

  it('go with a yes, whatever the profile\'s old switch says', async () => {
    const factory = freshFactory();
    const net = counting();
    await save(factory, { ...SAID_YES, telemetry: false });
    await giveAnswers(factory, { reports: true });
    expect(await reportsOf(factory, net.transport).send(batch)).toEqual({ state: 'sent', sent: 1, queued: 0 });
    expect(net.seen).toEqual([`${BASE}/v1/telemetry`]);
  });
});

describe('the sync', () => {
  /** A seated TV on a code, which would sync if it may. */
  async function seated(answers: Parameters<typeof giveAnswers>[1]) {
    const factory = freshFactory();
    const net = counting();
    await save(factory, SAID_YES);
    await putKv(factory, LICENCE_MASTER_KEY, { source: 'seed', master: toBase64Url(new Uint8Array(32).fill(3)) });
    await putKv(factory, LICENCE_HOUSEHOLD_KEY, { code: newHouseholdCode(), key: toBase64Url(new Uint8Array(32).fill(4)) });
    await giveAnswers(factory, answers);
    return { factory, net, sync: new SyncService({ openDb: () => open(factory), transport: net.transport, clock }) };
  }

  it.each([
    ['no answer', {}],
    ['a no', { sync: false }],
    ['a yes to the others', { trialId: true, backup: true, reports: true }],
  ])('asks nothing of the server with %s', async (_, answers) => {
    const { sync, net } = await seated(answers);
    expect(await sync.run({ base: BASE })).toEqual({ state: 'off' });
    expect(net.seen).toEqual([]);
  });

  it('runs with a yes, kept from the run that carries the switch', async () => {
    const { factory, sync, net } = await seated({ backup: false });
    await sync.run({ base: BASE, on: true, lang: 'ar' });
    expect(net.seen.length).toBeGreaterThan(0);
    const kept = (await kv(factory, TV_ANSWERS_KEY)) as TvAnswers;
    expect(kept.sync).toEqual({ yes: true, at: NOW, lang: 'ar' });
    expect(kept.backup?.yes).toBe(false);
    net.seen.length = 0;
    expect(await sync.run({ base: BASE, on: false, lang: 'ar' })).toEqual({ state: 'off' });
    expect(await sync.run({ base: BASE })).toEqual({ state: 'off' });
    expect(net.seen).toEqual([]);
  });
});
