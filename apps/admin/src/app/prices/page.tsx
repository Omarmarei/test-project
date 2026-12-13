import { LICENCE_PRODUCTS } from '@lablo/protocol';
import type { PriceListed } from '@lablo/web/admin';
import { cairoText, portalTasks, PRICE_CHANNELS, priceList } from '@lablo/web/admin';
import { panelMainDb } from '../../server/desk';
import { PRICE_NOTE_MAX } from '../../server/desk-writes';
import { requirePageSession } from '../../server/guarded';
import { DeskTable } from '../../ui/DeskParts';
import { DeskWrite } from '../../ui/DeskWrite';
import { CountrySet, FloorSet, PriceChange, PriceCopy } from '../../ui/PriceForms';
import { WORDS } from '../../ui/words';

const words = WORDS.prices;

/** One price in its channel's cell: the amount, its dollars, its period in Cairo time, and its End button. */
function PriceCell({ row, now }: { readonly row: PriceListed; readonly now: number }) {
  const scheduled = row.validFrom.getTime() > now;
  return (
    <div data-testid={`price-${row.id}`}>
      <p>
        <strong>
          {row.amount} {row.currency}
        </strong>{' '}
        {words.inUsd(row.usd)}
        {scheduled ? ` · ${words.scheduled}` : ''}
      </p>
      <p>
        {cairoText(row.validFrom)} → {row.validTo === null ? words.open : cairoText(row.validTo)}
      </p>
      {row.note === null ? null : <p>{row.note}</p>}
      <DeskWrite write="priceEnd" target={{ id: row.id }} label={words.end} testId={`price-end-${row.id}`} />
    </div>
  );
}

/**
 * The price book (RELAY step 94e2; docs/design/admin-panel.md "### 6. One price book"): for each
 * country and product, the website, LG and Samsung prices side by side (live and scheduled), the
 * countries' rules, the Paymentwall floors, and the forms. A page only reads: each change is a desk
 * write with a step-up.
 */
export default async function PricesPage() {
  await requirePageSession();
  const now = Date.now();
  const book = await priceList(panelMainDb(), now);
  const tasks = await portalTasks(panelMainDb(), now, 0);
  const groups = new Map<string, PriceListed[]>();
  for (const row of book.rows) {
    const key = `${row.country} ${row.product}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const keys = [...groups.keys()].sort((a, b) => {
    const [ca = '', pa = ''] = a.split(' ');
    const [cb = '', pb = ''] = b.split(' ');
    const order = LICENCE_PRODUCTS as readonly string[];
    return ca === cb ? order.indexOf(pa) - order.indexOf(pb) : ca < cb ? -1 : 1;
  });
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a> ·{' '}
        <a href="/portal" data-testid="prices-to-portal">
          {words.toPortal(tasks.open.length)}
        </a>
      </p>
      <p>{words.help}</p>
      <p data-testid="price-switch">{book.inCharge ? words.inCharge : words.notInCharge}</p>
      <h2>{words.tableHeading}</h2>
      {keys.length === 0 ? (
        <p>{words.none}</p>
      ) : (
        <DeskTable
          testId="prices"
          columns={[words.columns[0]!, words.columns[1]!, ...PRICE_CHANNELS.map((channel) => words.channels[channel] ?? channel)]}
          rows={keys.map((key) => {
            const rows = groups.get(key) ?? [];
            const [country = '', product = ''] = key.split(' ');
            return [
              country,
              words.products[product] ?? product,
              ...PRICE_CHANNELS.map((channel) => (
                <div key={channel}>
                  {rows
                    .filter((row) => row.channel === channel)
                    .map((row) => (
                      <PriceCell key={row.id} row={row} now={now} />
                    ))}
                </div>
              )),
            ];
          })}
        />
      )}
      <h2>{words.changeHeading}</h2>
      <PriceChange noteMax={PRICE_NOTE_MAX} />
      <h2>{words.countriesHeading}</h2>
      <p>{words.countriesHelp}</p>
      <DeskTable testId="price-countries" columns={words.countryColumns} rows={book.countries.map((flags) => [flags.country, flags.lock ? words.yes : words.no, flags.qrOnly ? words.yes : words.no])} />
      <CountrySet />
      <h2>{words.floorsHeading}</h2>
      <p>{words.floorsHelp}</p>
      <DeskTable testId="price-floors" columns={words.floorColumns} rows={book.floors.map((floor) => [words.products[floor.product] ?? floor.product, floor.usd, floor.set ? words.yes : words.floorDefault])} />
      <FloorSet />
      {book.inCharge ? null : (
        <>
          <h2>{words.copyHeading}</h2>
          <p>{words.copyHelp}</p>
          <PriceCopy />
        </>
      )}
    </main>
  );
}
