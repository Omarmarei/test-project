import { createSocket, type Socket } from 'node:dgram';
import { afterEach, describe, expect, it } from 'vitest';
import { isProductionName, nxdomainFor, productionNames, readPing, readQuestion, startDnsGuard, type DnsGuard } from './dns-guard';

/** A standard query for `name` (type A, class IN), with RD set and an EDNS record when asked. */
function query(name: string, options: { id?: number; edns?: boolean } = {}): Buffer {
  const id = options.id ?? 0x1234;
  const labels = name.split('.').filter((label) => label !== '');
  const qname = Buffer.concat([...labels.map((label) => Buffer.concat([Buffer.from([label.length]), Buffer.from(label, 'latin1')])), Buffer.from([0])]);
  const header = Buffer.from([id >> 8, id & 0xff, 0x01, 0x00, 0, 1, 0, 0, 0, 0, 0, options.edns === true ? 1 : 0]);
  // The OPT pseudo-record: root name, type 41, UDP size 1232, no flags, no data.
  const opt = options.edns === true ? Buffer.from([0, 0, 41, 0x04, 0xd0, 0, 0, 0, 0, 0, 0]) : Buffer.alloc(0);
  return Buffer.concat([header, qname, Buffer.from([0, 1, 0, 1]), opt]);
}

describe('isProductionName', () => {
  it('takes lablo.net and every name under it, in any case, with or without the final dot', () => {
    for (const name of ['lablo.net', 'LABLO.NET', 'lablo.net.', 'relay.lablo.net', 'a.b.Lablo.Net.']) {
      expect(isProductionName(name), name).toBe(true);
    }
  });

  it('leaves names that only look like it', () => {
    for (const name of ['notlablo.net', 'lablo.network', 'lablo.net.example.org', 'lablo', 'net', 'example.org']) {
      expect(isProductionName(name), name).toBe(false);
    }
  });
});

describe('productionNames', () => {
  it('asks for the domain, the API and relay hosts, and a made-up name under it, all blocked', () => {
    const names = productionNames();
    expect(names).toEqual(expect.arrayContaining(['lablo.net', 'relay.lablo.net']));
    expect(names.some((name) => name !== 'lablo.net' && name !== 'relay.lablo.net')).toBe(true);
    for (const name of names) expect(isProductionName(name), name).toBe(true);
  });
});

describe('readPing', () => {
  it('reads the three answers an Android ping gives', () => {
    expect(readPing('ping: unknown host lablo.net\n')).toEqual({ kind: 'unknown' });
    expect(readPing('PING lablo.net (203.0.113.7) 56(84) bytes of data.\n\n--- lablo.net ping statistics ---\n1 packets transmitted, 0 received')).toEqual({
      kind: 'resolved',
      address: '203.0.113.7',
    });
    expect(readPing('/system/bin/sh: ping: inaccessible or not found').kind).toBe('unclear');
  });

  it('counts a name as resolved when the output has both, so a stray line cannot hide it', () => {
    expect(readPing('PING lablo.net (203.0.113.7) 56(84) bytes\nunknown host elsewhere').kind).toBe('resolved');
  });
});

describe('readQuestion', () => {
  it('reads the name and where the question ends', () => {
    const packet = query('Relay.Lablo.net', { edns: true });
    const question = readQuestion(packet);
    expect(question?.name).toBe('Relay.Lablo.net');
    // Header 12, labels 1+5 + 1+5 + 1+3, root 1, type and class 4: the OPT record is after it.
    expect(question?.end).toBe(12 + 17 + 4);
  });

  it('refuses what it cannot read for sure', () => {
    const good = query('lablo.net');
    const answer = Buffer.from(good);
    answer[2] = 0x81;
    const notify = Buffer.from(good);
    notify[2] = 0x20;
    const twoQuestions = Buffer.from(good);
    twoQuestions[5] = 2;
    // A pointer (0xC0) with room behind it, so only the pointer rule can refuse it.
    const compressed = Buffer.concat([good.subarray(0, 12), Buffer.from([0xc0, 0x0c, 0, 1, 0, 1]), Buffer.alloc(250)]);
    const rootOnly = Buffer.concat([good.subarray(0, 12), Buffer.from([0, 0, 1, 0, 1])]);
    const cases: Record<string, Buffer> = {
      short: good.subarray(0, 11),
      'cut in a label': good.subarray(0, 16),
      'no type and class': good.subarray(0, good.length - 2),
      answer,
      notify,
      twoQuestions,
      compressed,
      rootOnly,
    };
    for (const [label, packet] of Object.entries(cases)) {
      expect(readQuestion(packet), label).toBeNull();
    }
  });
});

describe('nxdomainFor', () => {
  it('keeps the id, the opcode and RD, echoes the question and drops every record', () => {
    const packet = query('lablo.net', { id: 0xbeef, edns: true });
    const question = readQuestion(packet);
    if (question === null) throw new Error('query not read');
    const answer = Buffer.from(nxdomainFor(packet, question));
    expect(answer.readUInt16BE(0)).toBe(0xbeef);
    // QR, RD, RA set; RCODE 3.
    expect(answer[2]).toBe(0x81);
    expect(answer[3]).toBe(0x83);
    expect([answer.readUInt16BE(4), answer.readUInt16BE(6), answer.readUInt16BE(8), answer.readUInt16BE(10)]).toEqual([1, 0, 0, 0]);
    expect(answer.subarray(12).equals(packet.subarray(12, question.end))).toBe(true);
  });
});

describe('startDnsGuard', () => {
  const open: Array<{ close(): unknown }> = [];
  afterEach(async () => {
    for (const thing of open.splice(0)) await thing.close();
  });

  /** A stand-in upstream: records every question and answers with a fixed packet. */
  async function upstream(): Promise<{ port: number; asked: string[]; close(): Promise<void> }> {
    const socket = createSocket('udp4');
    const asked: string[] = [];
    socket.on('message', (packet, from) => {
      asked.push(readQuestion(packet)?.name ?? '?');
      socket.send(Buffer.concat([Buffer.from('upstream:'), packet.subarray(0, 2)]), from.port, from.address);
    });
    await new Promise<void>((resolve) => socket.bind(0, '127.0.0.1', resolve));
    const handle = { port: socket.address().port, asked, close: () => new Promise<void>((resolve) => socket.close(() => resolve())) };
    open.push(handle);
    return handle;
  }

  async function guard(upstreamPort: number): Promise<DnsGuard> {
    const started = await startDnsGuard({ listen: { host: '127.0.0.1', port: 0 }, upstream: { host: '127.0.0.1', port: upstreamPort } });
    open.push(started);
    return started;
  }

  /** Sends `packet` to the guard; the first answer, or null after `waitMs`. */
  async function ask(port: number, packet: Buffer, waitMs = 1_000): Promise<Buffer | null> {
    const client: Socket = createSocket('udp4');
    try {
      return await new Promise<Buffer | null>((resolve) => {
        const timer = setTimeout(() => resolve(null), waitMs);
        client.on('message', (answer) => {
          clearTimeout(timer);
          resolve(answer);
        });
        client.send(packet, port, '127.0.0.1');
      });
    } finally {
      client.close();
    }
  }

  it('answers NXDOMAIN for production names and never asks the upstream', async () => {
    const up = await upstream();
    const dns = await guard(up.port);
    for (const name of ['lablo.net', 'relay.lablo.net', 'ADMIN.LABLO.NET.']) {
      const answer = await ask(dns.port, query(name, { id: 7 }));
      expect(answer?.[3], name).toBe(0x83);
      expect(answer?.readUInt16BE(0)).toBe(7);
    }
    expect(up.asked).toEqual([]);
    expect(dns.counts).toEqual({ blocked: 3, forwarded: 0, dropped: 0 });
  });

  it('passes every other name to the upstream and brings its answer back unchanged', async () => {
    const up = await upstream();
    const dns = await guard(up.port);
    const answer = await ask(dns.port, query('notlablo.net', { id: 0x4142 }));
    expect(answer?.toString('latin1')).toBe('upstream:AB');
    expect(up.asked).toEqual(['notlablo.net']);
    expect(dns.counts.forwarded).toBe(1);
  });

  it('drops a packet it cannot read, without passing it on', async () => {
    const up = await upstream();
    const dns = await guard(up.port);
    const compressed = Buffer.concat([query('lablo.net').subarray(0, 12), Buffer.from([0xc0, 0x0c, 0, 1, 0, 1])]);
    expect(await ask(dns.port, compressed, 300)).toBeNull();
    expect(up.asked).toEqual([]);
    expect(dns.counts.dropped).toBe(1);
  });
});
