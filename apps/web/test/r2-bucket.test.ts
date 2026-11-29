import { describe, expect, it } from 'vitest';
import { EXPIRE_AFTER_S, pageOriginOf, pairCors, pairLifecycle, planR2Config, publicCors } from '../deploy/r2-bucket';

/**
 * The R2 buckets' settings as code (RELAY step 65b; docs/runbooks/web.md "Deploying"): wrangler's
 * JSON for the pairing bucket's lifecycle and CORS rules and the public bucket's CORS rule. The
 * formats are Cloudflare's (the runbook quotes its docs): the lifecycle file is "the request body
 * of the put object lifecycle configuration API", the CORS file the CORS API's `rules`.
 */
const ORIGIN = 'https://lablo.example';

describe('the pairing bucket', () => {
  it('deletes pairing files and the contract run’s leftovers a day after upload, and nothing else', () => {
    expect(pairLifecycle()).toStrictEqual({
      rules: [
        { id: 'pair-files-after-a-day', enabled: true, conditions: { prefix: 'pair/' }, deleteObjectsTransition: { condition: { type: 'Age', maxAge: 86_400 } } },
        { id: 'contract-runs-after-a-day', enabled: true, conditions: { prefix: 'contract/' }, deleteObjectsTransition: { condition: { type: 'Age', maxAge: 86_400 } } },
      ],
    });
    expect(EXPIRE_AFTER_S).toBe(86_400);
    // The backup's envelopes (`backup/`) never expire.
    expect(JSON.stringify(pairLifecycle())).not.toContain('backup');
  });

  it('takes a PUT from the phone page’s origin only, and a GET from anywhere (the TV is file:// or its own app)', () => {
    expect(pairCors(ORIGIN)).toStrictEqual({
      rules: [
        { id: 'phone-upload', allowed: { origins: [ORIGIN], methods: ['PUT'] }, maxAgeSeconds: 3600 },
        { id: 'tv-download', allowed: { origins: ['*'], methods: ['GET'] }, exposeHeaders: ['content-length'], maxAgeSeconds: 3600 },
      ],
    });
  });

  it('refuses a page origin CORS would never match, called on its own too', () => {
    for (const origin of ['http://lablo.example', 'https://lablo.example/', '*']) expect(() => pairCors(origin)).toThrow('--origin is the phone page’s https origin');
  });
});

describe('the public bucket (the speed test file and the test stream)', () => {
  it('serves GET and HEAD to anyone, and takes nothing', () => {
    expect(publicCors()).toStrictEqual({ rules: [{ id: 'tv-test-files', allowed: { origins: ['*'], methods: ['GET', 'HEAD'] }, maxAgeSeconds: 86_400 }] });
  });
});

describe('pageOriginOf', () => {
  it('takes an https origin as the browser sends it', () => {
    expect(pageOriginOf(ORIGIN)).toBe(ORIGIN);
    expect(pageOriginOf('https://api.lablo.example:8443')).toBe('https://api.lablo.example:8443');
  });

  it.each([
    'http://lablo.example',
    'https://lablo.example/',
    'https://lablo.example/p',
    'https://lablo.example?x=1',
    'https://lablo.example#p',
    'https://user@lablo.example',
    'https://Lablo.example',
    'https://lablo.example:443',
    '*',
    'lablo.example',
    '',
  ])('refuses %j: CORS compares the exact origin', (value) => {
    expect(() => pageOriginOf(value)).toThrow(new Error('--origin is the phone page’s https origin, as the browser sends it (https://<host>, lower case, no path)'));
  });
});

describe('planR2Config', () => {
  it('names the three files and the wrangler commands that apply them', () => {
    const plan = planR2Config(['--origin', ORIGIN, '--out', 'artifacts/r2', '--bucket', 'lablo-pair', '--public-bucket', 'lablo-public']);
    expect(plan.files.map((file) => file.path)).toStrictEqual(['artifacts/r2/pair-lifecycle.json', 'artifacts/r2/pair-cors.json', 'artifacts/r2/public-cors.json']);
    expect(plan.files.map((file) => JSON.parse(file.text) as unknown)).toStrictEqual([pairLifecycle(), pairCors(ORIGIN), publicCors()]);
    // Readable, with a final newline.
    expect(plan.files[0]!.text).toBe(`${JSON.stringify(pairLifecycle(), null, 2)}\n`);
    expect(plan.commands).toStrictEqual([
      'npx wrangler r2 bucket lifecycle set lablo-pair --file artifacts/r2/pair-lifecycle.json',
      'npx wrangler r2 bucket cors set lablo-pair --file artifacts/r2/pair-cors.json',
      'npx wrangler r2 bucket cors set lablo-public --file artifacts/r2/public-cors.json',
      'npx wrangler r2 bucket lifecycle list lablo-pair',
      'npx wrangler r2 bucket cors list lablo-pair',
      'npx wrangler r2 bucket cors list lablo-public',
    ]);
  });

  it('leaves the buckets’ names as placeholders when not given, in any order of flags', () => {
    const plan = planR2Config(['--out', 'out', '--origin', ORIGIN]);
    expect(plan.files.map((file) => file.path)).toStrictEqual(['out/pair-lifecycle.json', 'out/pair-cors.json', 'out/public-cors.json']);
    expect(plan.commands[0]).toBe('npx wrangler r2 bucket lifecycle set <R2_BUCKET> --file out/pair-lifecycle.json');
    expect(plan.commands[2]).toBe('npx wrangler r2 bucket cors set <public bucket> --file out/public-cors.json');
  });

  it.each([
    [[], 'needs --origin and --out'],
    [['--origin', ORIGIN], 'needs --out'],
    [['--out', 'out'], 'needs --origin'],
    [['--origin', ORIGIN, '--out'], 'needs a value after --out'],
    [['--origin', ORIGIN, '--out', 'out', '--colour', 'red'], 'does not know --colour'],
    [['--origin', ORIGIN, '--out', 'out', 'extra'], 'does not know extra'],
    [['--origin', ORIGIN, '--origin', ORIGIN, '--out', 'out'], 'takes --origin once'],
    [['--origin', ORIGIN, '--out', 'out', '--bucket', 'Bad_Bucket'], '--bucket is not a bucket name'],
    [['--origin', ORIGIN, '--out', 'out', '--public-bucket', 'ab'], '--public-bucket is not a bucket name'],
    [['--origin', 'http://lablo.example', '--out', 'out'], '--origin is the phone page’s https origin'],
  ])('refuses %j', (args, message) => {
    expect(() => planR2Config(args)).toThrow(message);
  });

  it('puts a usage line in every refusal', () => {
    expect(() => planR2Config([])).toThrow('usage: pnpm web:r2-config --origin https://<the phone page’s host> --out <dir> [--bucket <R2_BUCKET>] [--public-bucket <name>]');
  });
});
