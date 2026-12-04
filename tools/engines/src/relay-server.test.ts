import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RELAY_ORIGIN, RELAY_PORT, RELAY_TTL_MS, relayHost, wranglerArgs, wranglerPath } from './relay-server';

describe('the relay for the engines (step 77c2b)', () => {
  it("is the TV build's dev relay address inside each container, with rooms short enough to end in a run", () => {
    expect(RELAY_PORT).toBe(8790);
    expect(RELAY_ORIGIN).toBe('http://127.0.0.1:8790');
    // Room A's session (about 10 s on CI) must end before it; room B's end is waited for.
    expect(RELAY_TTL_MS).toBe(25000);
  });

  it('listens where the container reaches the host: every interface on Linux (the bridge), the loopback elsewhere (Docker Desktop)', () => {
    expect(relayHost('linux')).toBe('0.0.0.0');
    expect(relayHost('win32')).toBe('127.0.0.1');
    expect(relayHost('darwin')).toBe('127.0.0.1');
  });

  it("runs apps/relay's own wrangler by path (tools import no app)", () => {
    expect(wranglerPath('/repo')).toBe(path.join('/repo', 'apps', 'relay', 'node_modules', 'wrangler', 'bin', 'wrangler.js'));
  });

  it('starts wrangler dev on the given ports and folder, with the shortened time-to-live, a local address key (step 78y3) and nothing else changed', () => {
    expect(wranglerArgs({ wrangler: '/w.js', host: '0.0.0.0', port: 41000, inspector: 41001, state: '/tmp/s' })).toEqual([
      '/w.js',
      'dev',
      '--ip',
      '0.0.0.0',
      '--port',
      '41000',
      '--inspector-port',
      '41001',
      '--persist-to',
      '/tmp/s',
      '--var',
      'LABLO_RELAY_TTL_MS:25000',
      '--var',
      'LABLO_RELAY_ADDRESS_KEY:lablo-local-relay-address-key-not-secret',
    ]);
  });
});
