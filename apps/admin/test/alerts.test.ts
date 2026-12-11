import { describe, expect, it } from 'vitest';
import { adminAlert } from '../src/server/alerts';

const TOPIC = 'https://ntfy.sh/lablo-admin-secret-topic';

describe('adminAlert (RELAY step 94a3)', () => {
  it('pushes the line to the ntfy topic through apps/web’s push', async () => {
    const sent: { url: string; body: unknown }[] = [];
    const send = (url: string | URL | Request, init?: RequestInit) => {
      sent.push({ url: String(url), body: init?.body });
      return Promise.resolve(new Response('', { status: 200 }));
    };
    const lines: string[] = [];
    await adminAlert({ LABLO_ALERT_NTFY_URL: TOPIC }, (line) => lines.push(line), send as typeof fetch)('codes locked');
    expect(sent).toStrictEqual([{ url: TOPIC, body: 'codes locked' }]);
    expect(lines).toStrictEqual([]);
  });

  it('logs the line instead when there is no topic, or the push fails, never naming the topic and never throwing', async () => {
    const lines: string[] = [];
    await adminAlert({}, (line) => lines.push(line))('one');
    const failing = () => Promise.resolve(new Response('', { status: 429 }));
    await adminAlert({ LABLO_ALERT_NTFY_URL: TOPIC }, (line) => lines.push(line), failing as typeof fetch)('two');
    const throwing = () => Promise.reject(new Error('offline'));
    await adminAlert({ LABLO_ALERT_NTFY_URL: TOPIC }, (line) => lines.push(line), throwing as typeof fetch)('three');
    expect(lines[0]).toBe('admin alert not sent (LABLO_ALERT_NTFY_URL is not set): one');
    expect(lines[1]).toBe('admin alert failed (NTFY_HTTP_429): two');
    expect(lines[2]).toMatch(/^admin alert failed \(NTFY_[A-Z_]+\): three$/);
    for (const line of lines) expect(line).not.toContain('secret-topic');
  });
});
