import { expect } from '@playwright/test';
import { newBoxKeyPair, toBase64Url } from '@lablo/crypto';
import type { PairStatus } from '@lablo/protocol';

/**
 * A new TV played by the test (RELAY step 73b2b2), for the specs of Your TVs › "Add a TV": its
 * link's session on the pairing API (the stand-in's or the real one, at `origin`), with a box key
 * pair of its own, then its poll and its status over the TV's routes, as its link screen sends them.
 */
export interface NewTv {
  readonly origin: string;
  readonly sid: string;
  /** The short code its link screen would show. */
  readonly code: string;
  readonly pollToken: string;
  /** Opens what a TV sends it (`openHouseholdLink`). */
  readonly secretKey: Uint8Array;
}

/** A link's session (`POST /v1/pair` with `purpose: 'link'`). */
export async function newTv(origin: string): Promise<NewTv> {
  const keys = newBoxKeyPair();
  const made = await fetch(`${origin}/v1/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tvPk: toBase64Url(keys.publicKey), purpose: 'link' }) });
  expect(made.status).toBe(201);
  const body = (await made.json()) as { sid: string; code: string; pollToken: string };
  return { origin, sid: body.sid, code: body.code, pollToken: body.pollToken, secretKey: keys.secretKey };
}

/** The new TV's poll: what a TV sent it (`ready`), as its pair worker reads it. */
export async function newTvReads(tv: NewTv): Promise<{ phonePk: string; nonce: string; ct: string }> {
  const read = await fetch(`${tv.origin}/v1/pair/s/${tv.sid}`, { headers: { authorization: `Bearer ${tv.pollToken}` } });
  const got = (await read.json()) as { state: string; payload: { phonePk: string; nonce: string; ct: string } };
  expect(got.state).toBe('ready');
  return got.payload;
}

/** The new TV's status after its join. */
export async function newTvSays(tv: NewTv, status: PairStatus): Promise<void> {
  const sent = await fetch(`${tv.origin}/v1/pair/s/${tv.sid}/status`, { method: 'POST', headers: { authorization: `Bearer ${tv.pollToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ status }) });
  expect(sent.status).toBe(200);
}
