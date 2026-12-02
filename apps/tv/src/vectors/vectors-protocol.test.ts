import { describe, expect, it } from 'vitest';
import { relayBase } from './vectors-protocol';

describe('relayBase (step 77c2b)', () => {
  it("reads the relay from the page's address, URI-decoded", () => {
    expect(relayBase('?relay=http%3A%2F%2F127.0.0.1%3A8790')).toBe('http://127.0.0.1:8790');
    expect(relayBase('?x=1&relay=a%20b#h')).toBe('a b');
    expect(relayBase('?relay=http://h:1&x=2')).toBe('http://h:1');
  });

  it('gives null without one: no relay run', () => {
    for (const search of ['', '?', '?relay=', '?norelay=http%3A%2F%2Fh', '?x=relay=1', '?relay=%E0%A4%A']) expect(relayBase(search), search).toBeNull();
  });
});
