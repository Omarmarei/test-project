/**
 * The price book in the admin panel (RELAY step 94e2; docs/design/admin-panel.md "### 6. One price
 * book"): its list, and each write's scope (the preview's counts, or why it is refused) and its
 * transaction (`…In`, which throws `CountChanged` when a count differs from the preview's).
 *
 * - **Rows are never edited:** a new price closes the row live at its start (`validTo`) and adds
 *   its own; a price for a period inside a longer one (a price test) also adds the longer row's
 *   copy from the period's end ("then back"). A scheduled row is cancelled with `validTo =
 *   validFrom`, a live one ended now. The EXCLUDE `PriceBook_no_overlap` holds against two writes
 *   at once.
 * - **The floors** (review line 3; Paymentwall's channels, `web` and `lg`): a floor is never under
 *   US$0.30, nor above two-thirds of the lowest live or scheduled `usd` of its product's `web` and
 *   `lg` rows (90b1's room for a one-third currency fall: `usd` is typed once); a new `web` or `lg`
 *   price is held to the same rule from its side; raising a floor needs a live `lg` row of its
 *   product (the LG prices are otherwise unknown to the book). Money is compared in cents.
 * - **Sets** (review line 2): one currency per channel and country at a time; a `web` Upgrade only
 *   beside a live One or Home of its country, and a One or Home never ended out from under one.
 * - **Times** (review line 11): the panel takes and shows them in Cairo time (`cairoTime`,
 *   `cairoText`); they are stored as instants.
 */
import type { LicenceProduct } from '@lablo/protocol';
import { LICENCE_PRODUCTS } from '@lablo/protocol';
import type { PrismaClient } from '../src/generated/prisma/client';
import type { CountryFlags, PriceRowDraft } from '../src/server/price-book';
import { priceRowsFromEnv } from '../src/server/price-book';
import { LicenceSetupError } from '../src/server/licence-setup';
import { PAYMENTWALL_FLOOR_USD } from '../src/server/stores/paymentwall';
import type { MainTx } from './licence-admin';
import { CountChanged } from './licence-admin';

export type { CountryFlags } from '../src/server/price-book';

/** The book's channels: the website, LG through Paymentwall, Samsung's own billing. */
export const PRICE_CHANNELS = ['web', 'lg', 'samsung'] as const;
export type PriceChannel = (typeof PRICE_CHANNELS)[number];

/** Paymentwall's least transaction (its docs): no floor goes under it (also the CHECK `PriceFloor_usd`). */
export const FLOOR_MIN_CENTS = 30;

/** The zone the panel takes and shows a price's times in (its report zone). */
export const PRICE_ZONE = 'Africa/Cairo';

/** A new row's id: 16 random bytes, base64url (22 characters), as a batch's. */
export const newPriceId = (random: (n: number) => Uint8Array): string => Buffer.from(random(16)).toString('base64url');

/** An amount as the book keeps it: 1 to 6 digits, a point, 2 decimals. */
export const PRICE_AMOUNT = /^[0-9]{1,6}\.[0-9]{2}$/;

/** `text`'s value in cents, for an amount in the book's format; null otherwise. */
export function centsOf(text: string): number | null {
  return PRICE_AMOUNT.test(text) ? Number(text.replace('.', '')) : null;
}

/** A `numeric(8,2)` (a Decimal, or its text) in cents. */
const decimalCents = (value: unknown): number => Math.round(Number(String(value)) * 100);

/** Cents as the book writes them. */
export const centsText = (cents: number): string => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

/** Whether a floor of `floorCents` leaves a third of room under a price of `usdCents` (floor ≤ two-thirds of it). */
export const floorFits = (floorCents: number, usdCents: number): boolean => floorCents * 3 <= usdCents * 2;

// --- Cairo time ----------------------------------------------------------------------------------

const CAIRO = new Intl.DateTimeFormat('en-GB', { timeZone: PRICE_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Cairo's wall clock at `at`, read as if it were UTC (so its difference from `at` is Cairo's offset). */
function cairoWall(at: number): number {
  const part = (type: string): number => Number(CAIRO.formatToParts(new Date(at)).find((one) => one.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
}

/**
 * The instant of a Cairo wall-clock time typed as `YYYY-MM-DDTHH:MM` (a `datetime-local` field);
 * null for any other text or a day that doesn't exist. A time the clocks skip in spring is read
 * with the offset before the change.
 */
export function cairoTime(text: string): number | null {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})$/.exec(text);
  if (match === null) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const back = new Date(wall);
  if (back.getUTCMonth() !== month - 1 || back.getUTCDate() !== day || hour > 23 || minute > 59) return null;
  const first = wall - (cairoWall(wall) - wall);
  return wall - (cairoWall(first) - first);
}

/** `at` as Cairo's wall clock, `YYYY-MM-DD HH:MM Cairo`. */
export function cairoText(at: Date | number): string {
  return `${new Date(cairoWall(typeof at === 'number' ? at : at.getTime())).toISOString().slice(0, 16).replace('T', ' ')} Cairo`;
}

/**
 * The Cairo day `months` calendar months after `at`'s Cairo day (the month's last day when it is
 * shorter: 30 November → 28 February), as `YYYYMMDD`, and the instant it starts in Cairo.
 */
export function cairoDayAfterMonths(at: number, months: number): { readonly day: number; readonly from: number } {
  const wall = new Date(cairoWall(at));
  const month = wall.getUTCMonth() + months;
  const year = wall.getUTCFullYear() + Math.floor(month / 12);
  const inYear = month % 12;
  const date = Math.min(wall.getUTCDate(), new Date(Date.UTC(year, inYear + 1, 0)).getUTCDate());
  const text = `${year}-${String(inYear + 1).padStart(2, '0')}-${String(date).padStart(2, '0')}T00:00`;
  return { day: year * 10_000 + (inYear + 1) * 100 + date, from: cairoTime(text) ?? Date.UTC(year, inYear, date) };
}

// --- The store portals (step 94e3) -------------------------------------------------------------------

/** The channels whose prices are set by hand in a portal: LG's in Paymentwall's merchant area, Samsung's in its DPI portal. */
export const PORTAL_CHANNELS = ['lg', 'samsung'] as const;
export const isPortalChannel = (channel: string): boolean => (PORTAL_CHANNELS as readonly string[]).includes(channel);

/** Samsung holds a price for three months after a change (Lablo-docs research 06-pricing §4.13). */
export const SAMSUNG_HOLD_MONTHS = 3;

/** The first day a Samsung price of (`country`, `product`) may change: three months after its last ticked portal task; null with none ticked. */
async function samsungWait(client: PrismaClient | MainTx, country: string, product: string): Promise<{ readonly day: number; readonly from: number } | null> {
  const last = await client.portalTask.findFirst({ where: { channel: 'samsung', country, product, doneAt: { not: null } }, orderBy: { doneAt: 'desc' }, select: { doneAt: true } });
  return last === null || last.doneAt === null ? null : cairoDayAfterMonths(last.doneAt.getTime(), SAMSUNG_HOLD_MONTHS);
}

// --- The list ------------------------------------------------------------------------------------

/** A row of the book as the page shows it. */
export interface PriceListed {
  readonly id: string;
  readonly product: string;
  readonly channel: string;
  readonly country: string;
  readonly currency: string;
  readonly amount: string;
  /** Its US dollars, `d.dd`. */
  readonly usd: string;
  readonly validFrom: Date;
  readonly validTo: Date | null;
  readonly note: string | null;
}

/** A product's floor: `PriceFloor`'s row, or Paymentwall's default while it has none (`set: false`). */
export interface FloorListed {
  readonly product: LicenceProduct;
  readonly usd: string;
  readonly set: boolean;
}

/** The prices page: the rows live or scheduled at `now`, the countries' rules, the floors, and whether the book is in charge of the website (any `web` row). */
export interface PriceBookList {
  readonly rows: readonly PriceListed[];
  readonly countries: readonly CountryFlags[];
  readonly floors: readonly FloorListed[];
  readonly inCharge: boolean;
}

const ROW_FIELDS = { id: true, product: true, channel: true, country: true, currency: true, amount: true, usd: true, validFrom: true, validTo: true, note: true } as const;

/** The book's floor for `product` in cents: its row, else Paymentwall's default. */
async function floorCents(client: PrismaClient | MainTx, product: LicenceProduct): Promise<{ readonly cents: number; readonly set: boolean }> {
  const row = await client.priceFloor.findUnique({ where: { product }, select: { usd: true } });
  return row === null ? { cents: Math.round(PAYMENTWALL_FLOOR_USD[product] * 100), set: false } : { cents: decimalCents(row.usd), set: true };
}

/** The rows live or scheduled at `now` (country, product, channel, start), the countries' rules and the floors. */
export async function priceList(client: PrismaClient, now: number): Promise<PriceBookList> {
  const rows = await client.priceBook.findMany({
    where: { OR: [{ validTo: null }, { validTo: { gt: new Date(now) } }] },
    orderBy: [{ country: 'asc' }, { product: 'asc' }, { channel: 'asc' }, { validFrom: 'asc' }],
    select: ROW_FIELDS,
  });
  const countries = await client.priceCountry.findMany({ orderBy: { country: 'asc' }, select: { country: true, lock: true, qrOnly: true } });
  const floors: FloorListed[] = [];
  for (const product of LICENCE_PRODUCTS) {
    const floor = await floorCents(client, product);
    floors.push({ product, usd: centsText(floor.cents), set: floor.set });
  }
  const inCharge = (await client.priceBook.findFirst({ where: { channel: 'web' }, select: { id: true } })) !== null;
  return { rows: rows.map((row) => ({ ...row, usd: centsText(decimalCents(row.usd)) })), countries, floors, inCharge };
}

// --- A new price -----------------------------------------------------------------------------------

/** A new price as the panel's form gives it. */
export interface PricePlan {
  readonly product: LicenceProduct;
  readonly channel: PriceChannel;
  /** `*` or ISO-2. */
  readonly country: string;
  readonly currency: string;
  readonly amount: string;
  /** Its US dollars, `d.dd` (the amount itself on a USD row). */
  readonly usd: string;
  /** Its start; null: now. */
  readonly from: number | null;
  /** Its end; null: open. */
  readonly to: number | null;
  readonly note: string | null;
}

/** Why the book refuses a write, with nothing written. */
export type PriceRefusal = 'past-date' | 'overlap' | 'under-floor' | 'two-currencies' | 'no-base' | 'floor-low' | 'floor-high' | 'no-lg' | 'already' | 'no-rate';

/**
 * What a new price changes: the row it closes (0 or 1), the rows it adds (its own, and the closed
 * row's copy after a period), and the portal tasks it makes (one per `lg` or `samsung` row added,
 * step 94e3).
 */
export type PriceChangeCounts = { readonly closed: number; readonly added: number; readonly tasks: number };

/** A new price's scope: the rows it writes, what it counts, and what the preview warns of. */
export interface PriceChangeFound {
  readonly plan: PricePlan;
  readonly id: string;
  readonly from: number;
  /** The row live at `from`, closed there (its `validTo` as read, to close it only if unchanged). */
  readonly close: { readonly id: string; readonly validTo: Date | null } | null;
  /** The closed row's copy from the period's end to its own end ("then back"). */
  readonly back: { readonly id: string; readonly currency: string; readonly amount: string; readonly usd: string; readonly validTo: Date | null; readonly note: string | null } | null;
  /** The portal tasks' ids, one per row added on a store channel (its own, then the copy's). */
  readonly taskIds: readonly string[];
  readonly counts: PriceChangeCounts;
  /**
   * `firstWeb`: the book's first `web` row (the website stops reading `LABLO_WEB_PRICES`);
   * `opensSale`: no `web` row is live at its start, so it opens the sale; `samsungWait`: a Samsung
   * price starting before Samsung's three months from its key's last ticked task are up, the first
   * allowed day as `YYYYMMDD`; `samsungUs`: a Samsung price for the US, which needs Samsung's OK.
   */
  readonly notes: Readonly<Record<string, number>>;
}

/** Rows that overlap `[from, to)` (`to` null: open). */
const overlapping = (from: number, to: number | null) => ({
  ...(to === null ? {} : { validFrom: { lt: new Date(to) } }),
  OR: [{ validTo: null }, { validTo: { gt: new Date(from) } }],
});

/** Rows live at `at`. */
const liveAt = (at: number) => ({ validFrom: { lte: new Date(at) }, OR: [{ validTo: null }, { validTo: { gt: new Date(at) } }] });

/** Whether a `web`/`lg` price of `usd` cents leaves its product's floor room. */
async function underFloor(client: PrismaClient | MainTx, product: LicenceProduct, usd: number): Promise<boolean> {
  return !floorFits((await floorCents(client, product)).cents, usd);
}

/**
 * What `plan` would write at `now` (the preview, and the do before its transaction), or why it is
 * refused: a start that has passed, a scheduled row of its key inside its period (`overlap`: cancel
 * it first), a `web`/`lg` price its floor doesn't fit (`under-floor`), another currency on its
 * channel and country in its period, a `web` Upgrade with no live One or Home of its country at
 * its start (`no-base`). `newId` names the rows it adds.
 */
export async function priceChangeScope(client: PrismaClient, plan: PricePlan, now: number, newId: () => string): Promise<PriceChangeFound | PriceRefusal> {
  const from = plan.from ?? now;
  if ((plan.from !== null && plan.from <= now) || (plan.to !== null && plan.to <= from)) return 'past-date';
  const key = { product: plan.product, channel: plan.channel, country: plan.country };
  const rows = await client.priceBook.findMany({ where: { ...key, ...overlapping(from, plan.to) }, orderBy: { validFrom: 'asc' }, select: ROW_FIELDS });
  const live = rows.find((row) => row.validFrom.getTime() <= from);
  if (rows.some((row) => row !== live)) return 'overlap';
  if (plan.channel !== 'samsung' && (await underFloor(client, plan.product, centsOf(plan.usd) ?? 0))) return 'under-floor';
  const others = await client.priceBook.findMany({ where: { channel: plan.channel, country: plan.country, product: { not: plan.product }, ...overlapping(from, plan.to) }, select: { product: true, currency: true, validFrom: true, validTo: true } });
  if (others.some((row) => row.currency !== plan.currency)) return 'two-currencies';
  if (plan.channel === 'web' && plan.product === 'upgrade') {
    const base = others.some((row) => row.product !== 'upgrade' && row.validFrom.getTime() <= from && (row.validTo === null || row.validTo.getTime() > from));
    if (!base) return 'no-base';
  }
  const back =
    live !== undefined && plan.to !== null && (live.validTo === null || live.validTo.getTime() > plan.to)
      ? { id: newId(), currency: live.currency, amount: live.amount, usd: centsText(decimalCents(live.usd)), validTo: live.validTo, note: live.note }
      : null;
  const notes: Record<string, number> = {};
  if (plan.channel === 'web') {
    if ((await client.priceBook.findFirst({ where: { channel: 'web' }, select: { id: true } })) === null) notes.firstWeb = 1;
    if ((await client.priceBook.findFirst({ where: { channel: 'web', ...liveAt(from) }, select: { id: true } })) === null) notes.opensSale = 1;
  }
  if (plan.channel === 'samsung') {
    const wait = await samsungWait(client, plan.country, plan.product);
    if (wait !== null && from < wait.from) notes.samsungWait = wait.day;
    if (plan.country === 'US') notes.samsungUs = 1;
  }
  const id = newId();
  const added = back === null ? 1 : 2;
  const taskIds = isPortalChannel(plan.channel) ? Array.from({ length: added }, newId) : [];
  return {
    plan,
    id,
    from,
    close: live === undefined ? null : { id: live.id, validTo: live.validTo },
    back,
    taskIds,
    counts: { closed: live === undefined ? 0 : 1, added, tasks: taskIds.length },
    notes,
  };
}

/**
 * Writes `found` in the caller's transaction at `now`: closes the row live at its start (only if
 * its end is still the one read), adds the new row and the closed row's copy after a period, and a
 * portal task for each row added on a store channel (step 94e3). Throws `CountChanged` when a count
 * differs from `expected`'s; the EXCLUDE refuses an overlap that a write at the same moment made.
 */
export async function priceChangeIn(tx: MainTx, found: PriceChangeFound, expected: PriceChangeCounts | null, now: number): Promise<PriceChangeCounts> {
  const { plan, from } = found;
  const closed = found.close === null ? 0 : (await tx.priceBook.updateMany({ where: { id: found.close.id, validTo: found.close.validTo }, data: { validTo: new Date(from) } })).count;
  if (expected !== null && expected.closed !== closed) throw new CountChanged('closed', expected.closed, closed);
  const key = { product: plan.product, channel: plan.channel, country: plan.country };
  await tx.priceBook.create({ data: { id: found.id, ...key, currency: plan.currency, amount: plan.amount, usd: plan.usd, validFrom: new Date(from), validTo: plan.to === null ? null : new Date(plan.to), note: plan.note } });
  const rows = [found.id];
  if (found.back !== null && plan.to !== null) {
    const { id, ...copy } = found.back;
    await tx.priceBook.create({ data: { id, ...key, ...copy, validFrom: new Date(plan.to) } });
    rows.push(id);
  }
  if (expected !== null && expected.added !== rows.length) throw new CountChanged('added', expected.added, rows.length);
  const tasks = (await tx.portalTask.createMany({ data: found.taskIds.map((id, at) => ({ id, ...key, priceId: rows[at]!, createdAt: new Date(now) })) })).count;
  if (expected !== null && expected.tasks !== tasks) throw new CountChanged('tasks', expected.tasks, tasks);
  return { closed, added: rows.length, tasks };
}

// --- End or cancel a price -------------------------------------------------------------------------

/** A row to end: live (ended now) or scheduled (cancelled, `validTo = validFrom`). */
export interface PriceEndFound {
  readonly id: string;
  readonly product: string;
  readonly channel: string;
  readonly country: string;
  /** The `validTo` it gets. */
  readonly endAt: Date;
  /** Its `validTo` as read. */
  readonly validTo: Date | null;
  /** `endsSale`: the last live `web` row, so the website's sale goes off; `portalBack`: a store row whose portal task is ticked, so the portal holds it until changed there (step 94e3). */
  readonly notes: Readonly<Record<string, number>>;
}

/**
 * Ending row `id` at `now`: null when no row has the id; `already` when it has ended (or was
 * cancelled); `no-base` when it is a live `web` One or Home whose country would keep a live
 * Upgrade with neither.
 */
export async function priceEndScope(client: PrismaClient, id: string, now: number): Promise<PriceEndFound | 'already' | 'no-base' | null> {
  const row = await client.priceBook.findUnique({ where: { id }, select: { product: true, channel: true, country: true, validFrom: true, validTo: true } });
  if (row === null) return null;
  const scheduled = row.validFrom.getTime() > now;
  if (row.validTo !== null && (row.validTo.getTime() <= now || row.validTo.getTime() === row.validFrom.getTime())) return 'already';
  const notes: Record<string, number> = {};
  if (!scheduled && row.channel === 'web') {
    const set = await client.priceBook.findMany({ where: { channel: 'web', country: row.country, id: { not: id }, ...liveAt(now) }, select: { product: true } });
    if (row.product !== 'upgrade' && set.length > 0 && set.every((one) => one.product === 'upgrade')) return 'no-base';
    if ((await client.priceBook.count({ where: { channel: 'web', id: { not: id }, ...liveAt(now) } })) === 0) notes.endsSale = 1;
  }
  if (isPortalChannel(row.channel) && (await client.portalTask.count({ where: { priceId: id, doneAt: { not: null } } })) > 0) notes.portalBack = 1;
  return { id, product: row.product, channel: row.channel, country: row.country, endAt: scheduled ? row.validFrom : new Date(now), validTo: row.validTo, notes };
}

/** Ends `found`'s row in the caller's transaction, only if its end is still the one read. Throws `CountChanged` when the count differs from `expected`. */
export async function priceEndIn(tx: MainTx, found: PriceEndFound, expected: number | null): Promise<number> {
  const prices = (await tx.priceBook.updateMany({ where: { id: found.id, validTo: found.validTo }, data: { validTo: found.endAt } })).count;
  if (expected !== null && expected !== prices) throw new CountChanged('prices', expected, prices);
  return prices;
}

// --- A country's rules -------------------------------------------------------------------------------

/** Setting a country's rules: `already` when they are those now (a country without a row has neither). */
export async function priceCountryScope(client: PrismaClient, flags: CountryFlags): Promise<'already' | null> {
  const row = await client.priceCountry.findUnique({ where: { country: flags.country }, select: { lock: true, qrOnly: true } });
  return (row?.lock ?? false) === flags.lock && (row?.qrOnly ?? false) === flags.qrOnly ? 'already' : null;
}

/** Sets a country's rules in the caller's transaction (a row made or changed). */
export async function priceCountryIn(tx: MainTx, flags: CountryFlags, now: number): Promise<number> {
  const at = new Date(now);
  return tx.$executeRaw`
    INSERT INTO "PriceCountry" ("country", "lock", "qrOnly", "updatedAt") VALUES (${flags.country}, ${flags.lock}, ${flags.qrOnly}, ${at})
    ON CONFLICT ("country") DO UPDATE SET "lock" = EXCLUDED."lock", "qrOnly" = EXCLUDED."qrOnly", "updatedAt" = EXCLUDED."updatedAt"`;
}

// --- A floor -------------------------------------------------------------------------------------------

/** A floor's scope: its product's floor now and the lowest live or scheduled `usd` of its `web` and `lg` rows (cents). */
export interface FloorFound {
  readonly product: LicenceProduct;
  readonly cents: number;
  readonly was: number;
}

/**
 * Setting `product`'s floor to `cents` at `now`, or why it is refused: under US$0.30
 * (`floor-low`), above two-thirds of the lowest live or scheduled `usd` of its `web` and `lg` rows
 * (`floor-high`), raised with no live `lg` row of its product (`no-lg`), or the floor it is now
 * (`already`).
 */
export async function priceFloorScope(client: PrismaClient, product: LicenceProduct, cents: number, now: number): Promise<FloorFound | PriceRefusal> {
  if (cents < FLOOR_MIN_CENTS) return 'floor-low';
  const was = (await floorCents(client, product)).cents;
  const lowest = await client.priceBook.findFirst({ where: { product, channel: { in: ['web', 'lg'] }, OR: [{ validTo: null }, { validTo: { gt: new Date(now) } }] }, orderBy: { usd: 'asc' }, select: { usd: true } });
  if (lowest !== null && !floorFits(cents, decimalCents(lowest.usd))) return 'floor-high';
  if (cents > was && (await client.priceBook.count({ where: { product, channel: 'lg', ...liveAt(now) } })) === 0) return 'no-lg';
  if (cents === was) return 'already';
  return { product, cents, was };
}

/** Sets `found`'s floor in the caller's transaction (a row made or changed). */
export async function priceFloorIn(tx: MainTx, found: FloorFound, now: number): Promise<number> {
  const usd = centsText(found.cents);
  const at = new Date(now);
  return tx.$executeRaw`
    INSERT INTO "PriceFloor" ("product", "usd", "updatedAt") VALUES (${found.product}, ${usd}::numeric, ${at})
    ON CONFLICT ("product") DO UPDATE SET "usd" = EXCLUDED."usd", "updatedAt" = EXCLUDED."updatedAt"`;
}

// --- Copy from the env ---------------------------------------------------------------------------------

/** `LABLO_WEB_PRICES`'s rows with their dollars, and its countries' rules. */
export interface PriceCopyFound {
  readonly rows: readonly (PriceRowDraft & { readonly usd: string })[];
  readonly countries: readonly CountryFlags[];
}

/** `LABLO_WEB_PRICES`'s value as book rows and country rules (`priceRowsFromEnv`); null for a malformed or empty value. */
export type EnvPriceDrafts = { readonly rows: readonly PriceRowDraft[]; readonly countries: readonly CountryFlags[] };
export function envPriceDrafts(value: string): EnvPriceDrafts | null {
  try {
    const drafts = priceRowsFromEnv(value);
    return drafts.rows.length === 0 ? null : drafts;
  } catch (error) {
    if (error instanceof LicenceSetupError) return null;
    throw error;
  }
}

/**
 * Copying `LABLO_WEB_PRICES`'s rows into the book (the switch-over: once, while the book has no
 * `web` row), each non-USD row's dollars from `rates` (US dollars per unit of its currency):
 * `already` once the book has a `web` row; `no-rate` for a currency with no rate; `under-floor`
 * for a row its floor doesn't fit.
 */
export async function priceCopyScope(client: PrismaClient, drafts: EnvPriceDrafts, rates: ReadonlyMap<string, number>): Promise<PriceCopyFound | PriceRefusal> {
  if ((await client.priceBook.findFirst({ where: { channel: 'web' }, select: { id: true } })) !== null) return 'already';
  const rows: (PriceRowDraft & { usd: string })[] = [];
  for (const row of drafts.rows) {
    const rate = rates.get(row.currency);
    const usd = row.usd ?? (rate === undefined ? null : centsText(Math.round(Number(row.amount) * rate * 100)));
    if (usd === null) return 'no-rate';
    if (await underFloor(client, row.product, centsOf(usd) ?? 0)) return 'under-floor';
    rows.push({ ...row, usd });
  }
  return { rows, countries: drafts.countries };
}

/** Writes `found`'s rows from `now`, open, and its countries' rules, in the caller's transaction. Throws `CountChanged` when a count differs from `expected`. */
export async function priceCopyIn(tx: MainTx, found: PriceCopyFound, now: number, newId: () => string, expected: { readonly prices: number; readonly countries: number } | null): Promise<{ readonly prices: number; readonly countries: number }> {
  if ((await tx.priceBook.findFirst({ where: { channel: 'web' }, select: { id: true } })) !== null) throw new CountChanged('prices', expected?.prices ?? 0, 0);
  const created = await tx.priceBook.createMany({ data: found.rows.map((row) => ({ id: newId(), ...row, validFrom: new Date(now), note: 'LABLO_WEB_PRICES' })) });
  if (expected !== null && expected.prices !== created.count) throw new CountChanged('prices', expected.prices, created.count);
  let countries = 0;
  for (const flags of found.countries) countries += await priceCountryIn(tx, flags, now);
  if (expected !== null && expected.countries !== countries) throw new CountChanged('countries', expected.countries, countries);
  return { prices: created.count, countries };
}

// --- The portal checklist (step 94e3) ------------------------------------------------------------------

/** A portal task as the checklist shows it, with its price. */
export interface PortalTaskListed {
  readonly id: string;
  readonly channel: string;
  readonly country: string;
  readonly product: string;
  readonly createdAt: Date;
  readonly doneAt: Date | null;
  readonly price: { readonly id: string; readonly currency: string; readonly amount: string; readonly usd: string; readonly validFrom: Date; readonly validTo: Date | null; readonly note: string | null };
  /** A ticked Samsung task: the first day its country and product's Samsung price may change again (`YYYYMMDD`). */
  readonly nextChange: number | null;
}

/** The checklist: the open tasks of prices still live or scheduled (oldest start first), and the last `doneMax` ticked (latest first). */
export interface PortalChecklist {
  readonly open: readonly PortalTaskListed[];
  readonly done: readonly PortalTaskListed[];
}

const TASK_FIELDS = { id: true, channel: true, country: true, product: true, createdAt: true, doneAt: true, price: { select: { id: true, currency: true, amount: true, usd: true, validFrom: true, validTo: true, note: true } } } as const;

/**
 * The portal checklist at `now`. A task whose price ended or was cancelled before it was ticked is
 * left out of the open list: there is nothing left to set.
 */
export async function portalTasks(client: PrismaClient, now: number, doneMax = 20): Promise<PortalChecklist> {
  const listed = (task: Omit<PortalTaskListed, 'price' | 'nextChange'> & { readonly price: Omit<PortalTaskListed['price'], 'usd'> & { readonly usd: unknown } }): PortalTaskListed => ({
    ...task,
    price: { ...task.price, usd: centsText(decimalCents(task.price.usd)) },
    nextChange: task.channel === 'samsung' && task.doneAt !== null ? cairoDayAfterMonths(task.doneAt.getTime(), SAMSUNG_HOLD_MONTHS).day : null,
  });
  const open = await client.portalTask.findMany({ where: { doneAt: null }, select: TASK_FIELDS });
  const done = await client.portalTask.findMany({ where: { doneAt: { not: null } }, orderBy: { doneAt: 'desc' }, take: doneMax, select: TASK_FIELDS });
  const pending = (validFrom: Date, validTo: Date | null): boolean => validTo === null || (validTo.getTime() > now && validTo.getTime() !== validFrom.getTime());
  return {
    open: open
      .filter((task) => pending(task.price.validFrom, task.price.validTo))
      .sort((a, b) => a.price.validFrom.getTime() - b.price.validFrom.getTime() || a.createdAt.getTime() - b.createdAt.getTime())
      .map(listed),
    done: done.map(listed),
  };
}

/** A task to tick: what the audit names. */
export interface PortalTaskFound {
  readonly id: string;
  readonly channel: string;
  readonly country: string;
  readonly product: string;
  readonly priceId: string;
}

/** Ticking task `id`: null when no task has the id; `already` when it is ticked. */
export async function portalDoneScope(client: PrismaClient, id: string): Promise<PortalTaskFound | 'already' | null> {
  const task = await client.portalTask.findUnique({ where: { id }, select: { channel: true, country: true, product: true, priceId: true, doneAt: true } });
  if (task === null) return null;
  if (task.doneAt !== null) return 'already';
  return { id, channel: task.channel, country: task.country, product: task.product, priceId: task.priceId };
}

/** Ticks `found` at `now` in the caller's transaction, only if it is still open. Throws `CountChanged` when the count differs from `expected`. */
export async function portalDoneIn(tx: MainTx, found: PortalTaskFound, now: number, expected: number | null): Promise<number> {
  const tasks = (await tx.portalTask.updateMany({ where: { id: found.id, doneAt: null }, data: { doneAt: new Date(now) } })).count;
  if (expected !== null && expected !== tasks) throw new CountChanged('tasks', expected, tasks);
  return tasks;
}
