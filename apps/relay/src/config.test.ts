import { describe, expect, it } from 'vitest';
import e2eConfig from '../wrangler.e2e.json';
import config from '../wrangler.json';
import worker, { Address, Door, Room } from './worker';

describe("the relay's Wrangler config (ADR-017)", () => {
  it("names three Durable Object classes on SQLite (the rooms, step 78y3's addresses and step 79b1's doors), two rate limits, its domain, and nothing else", () => {
    expect(Object.keys(config).sort()).toEqual([
      '$schema',
      'compatibility_date',
      'durable_objects',
      'main',
      'migrations',
      'name',
      'observability',
      'ratelimits',
      'routes',
      'send_metrics',
      'workers_dev',
    ]);
    expect(config.name).toBe('lablo-relay');
    expect(config.main).toBe('src/worker.ts');
    expect(config.durable_objects).toEqual({
      bindings: [
        { name: 'ROOMS', class_name: 'Room' },
        { name: 'ADDRESSES', class_name: 'Address' },
        { name: 'DOORS', class_name: 'Door' },
      ],
    });
    // v1 is deployed history once step 34 deploys: a new class takes a new tag after it.
    expect(config.migrations).toEqual([
      { tag: 'v1', new_sqlite_classes: ['Room'] },
      { tag: 'v2', new_sqlite_classes: ['Address'] },
      { tag: 'v3', new_sqlite_classes: ['Door'] },
    ]);
  });

  it('pins the rate limits by value: opens 10 a minute, connections 60 a minute, per address', () => {
    expect(config.ratelimits).toEqual([
      { name: 'OPEN_LIMIT', namespace_id: '7701', simple: { limit: 10, period: 60 } },
      { name: 'JOIN_LIMIT', namespace_id: '7702', simple: { limit: 60, period: 60 } },
    ]);
  });

  it("serves only on its custom domain in lablo.net's zone, never on workers.dev (step 34: the zone's WAF rules can block an address only there)", () => {
    expect(config.routes).toEqual([{ pattern: 'relay.lablo.net', custom_domain: true }]);
    expect(config.workers_dev).toBe(false);
  });

  it('keeps no logs and sends Wrangler no metrics', () => {
    expect(config.observability).toEqual({ enabled: false });
    expect(config.send_metrics).toBe(false);
  });

  it('sets no vars: the times and the cap can only be lowered, and the address key is a secret (`wrangler dev --var` locally)', () => {
    expect('vars' in config).toBe(false);
  });

  it('runs on a fixed compatibility date', () => {
    expect(config.compatibility_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('exports the Durable Object classes the config names, and a fetch handler', () => {
    expect([Room, Address, Door].map((made) => made.name)).toEqual(config.durable_objects.bindings.map((binding) => binding.class_name));
    expect(typeof worker.fetch).toBe('function');
  });
});

describe("e2e:web's relay config (RELAY step 79e1)", () => {
  it("is the relay's config with only its name and the connections' limit changed, and no domain", () => {
    const { name, ratelimits, ...rest } = e2eConfig;
    const { name: _name, ratelimits: _ratelimits, routes: _routes, workers_dev: _workersDev, ...same } = config;
    expect(rest).toEqual(same);
    // Another name: a deploy from this file by mistake makes a worker of its own, never the relay with a looser limit.
    expect(name).toBe('lablo-relay-e2e');
    // And no route: such a deploy could never take relay.lablo.net from the relay.
    expect('routes' in e2eConfig).toBe(false);
    expect('workers_dev' in e2eConfig).toBe(false);
    // Every browser in the run joins from 127.0.0.1 (none can send `cf-connecting-ip`), which in production is one
    // household's address: 4 times the limit, measured at 57 in the run's busiest minute (leg 314).
    expect(ratelimits).toEqual([
      { name: 'OPEN_LIMIT', namespace_id: '7701', simple: { limit: 10, period: 60 } },
      { name: 'JOIN_LIMIT', namespace_id: '7702', simple: { limit: 240, period: 60 } },
    ]);
  });
});
