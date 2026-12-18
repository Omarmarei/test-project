/**
 * The parts the desk's pages share (RELAY step 94b1): a table, the licences, the buyer emails and
 * how a licence reads. Server components only: the page data holds `bigint` ids and `Date`s, which
 * never cross to the browser.
 */
import type { CodeLicence, Licence } from '@lablo/protocol';
import { tvIdLabel } from '@lablo/protocol';
import type { DeskBuyer, DeskLicence, DeskPaid, DeskPaymentIssue } from '@lablo/web/admin';
import type { ReactNode } from 'react';
import { when } from './format';
import { WORDS } from './words';

/** A table of plain cells; the first column's cells are its rows' keys. */
export function DeskTable({ columns, rows, testId }: { readonly columns: readonly string[]; readonly rows: readonly (readonly ReactNode[])[]; readonly testId: string }) {
  return (
    <div className="admin-scroll">
      <table className="admin-table" data-testid={testId}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {/* The rows never reorder: a server page renders them once, so their places are their keys. */}
          {rows.map((cells, index) => (
            <tr key={index}>
              {cells.map((cell, column) => (
                <td key={column}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function yesNo(value: boolean): string {
  return value ? WORDS.desk.yes : WORDS.desk.no;
}

/** What covers a TV now. */
export function licenceText(licence: Licence | null): string {
  if (licence === null) return WORDS.desk.dash;
  if (licence.kind === 'pass') return WORDS.licence.pass(when(new Date(licence.until)));
  return licence.kind === 'one' ? WORDS.licence.one : WORDS.licence.home;
}

/** What a household's code holds now. */
export function codeText(code: CodeLicence | null): string {
  if (code === null) return WORDS.household.codeNothing;
  if (code.kind === 'home') return WORDS.household.codeHome;
  if (code.kind === 'one') return WORDS.household.codeOnes(code.ones);
  return WORDS.household.codePass(when(new Date(code.until)));
}

/** A key (a hash, an id) in a monospace cell; `whole` keeps a short one (a TV ID, an email) on one line. */
export function Mono({ children, whole = false }: { readonly children: string; readonly whole?: boolean }) {
  return <span className={whole ? 'admin-mono admin-whole' : 'admin-mono'}>{children}</span>;
}

/** A TV's ID as its label shows it (`tvIdLabel`), from its hash; a dash for none. */
export function tvIdOf(tvIdHash: string | null): string {
  return tvIdHash === null ? WORDS.desk.dash : (tvIdLabel(tvIdHash) ?? tvIdHash);
}

/** A licence's owner, linked to its page: its household, or the TV it is the own licence of. */
function ownerCell(row: DeskLicence): ReactNode {
  if (row.householdId !== null) return <a href={`/household/${row.householdId}`}>{WORDS.household.ownerHousehold}</a>;
  if (row.tvIdHash === null) return WORDS.desk.dash;
  return <a href={`/tv/${row.tvIdHash}`}>{WORDS.household.ownerTv(tvIdOf(row.tvIdHash))}</a>;
}

export function LicenceTable({ licences }: { readonly licences: readonly DeskLicence[] }) {
  if (licences.length === 0) return <p>{WORDS.household.noLicences}</p>;
  return (
    <>
      <DeskTable
        testId="licences"
        columns={WORDS.household.licenceColumns}
        rows={licences.map((row) => [
          <Mono key="id">{`#${String(row.id)}`}</Mono>,
          row.kind,
          row.store,
          ownerCell(row),
          when(row.createdAt),
          when(row.until),
          when(row.refundedAt),
          // A batch code links to its batch (step 94d2).
          row.codeBatch === null ? (
            yesNo(row.voucherHash !== null)
          ) : (
            <a key="code" href={`/batch/${row.codeBatch.batchId}`}>
              {WORDS.batch.codeOf(row.codeBatch.index)}
            </a>
          ),
          row.coversTvIdHash === null ? (
            WORDS.desk.dash
          ) : (
            <Mono key="covers" whole>
              {tvIdOf(row.coversTvIdHash)}
            </Mono>
          ),
          ...paidCells(row.paid),
        ])}
      />
      <p data-testid="licences-paid-note">{WORDS.household.paidNote}</p>
    </>
  );
}

/** A purchase's two cells (step 94e4): the price and dollars paid, and the country; a dash for each unknown. */
export function paidCells(paid: DeskPaid): [string, string] {
  return [WORDS.household.paid(paid.amount, paid.currency, paid.usd) ?? WORDS.desk.dash, paid.country ?? WORDS.desk.dash];
}

/** Payments refused (step 94c3a: paid at the store, no licence written), or cancelled at Samsung (step 98c3: their licence ended). */
export function PaymentIssueTable({ issues }: { readonly issues: readonly DeskPaymentIssue[] }) {
  const words = WORDS.household;
  if (issues.length === 0) return <p data-testid="payment-issues">{words.noIssues}</p>;
  return (
    <DeskTable
      testId="payment-issues"
      columns={words.issueColumns}
      rows={issues.map((row) => [
        <Mono key="id">{`#${String(row.id)}`}</Mono>,
        row.kind,
        row.store,
        row.householdId === null ? WORDS.desk.dash : <a href={`/household/${row.householdId}`}>{words.ownerHousehold}</a>,
        row.tvIdHash === null ? WORDS.desk.dash : <a href={`/tv/${row.tvIdHash}`}>{tvIdOf(row.tvIdHash)}</a>,
        when(row.at),
        row.amount === null || row.currency === null ? WORDS.desk.dash : `${row.amount} ${row.currency}`,
      ])}
    />
  );
}

export function BuyerTable({ buyers }: { readonly buyers: readonly DeskBuyer[] }) {
  if (buyers.length === 0) return <p>{WORDS.household.noBuyers}</p>;
  return (
    <DeskTable
      testId="buyers"
      columns={WORDS.household.buyerColumns}
      rows={buyers.map((buyer) => [
        <Mono key="email" whole>
          {buyer.email}
        </Mono>,
        buyer.lang,
        buyer.orderId === null ? (
          WORDS.desk.dash
        ) : (
          <a key="order" className="admin-mono" href={`/order/${buyer.orderId}`}>
            {buyer.orderId}
          </a>
        ),
        yesNo(buyer.gift),
        when(buyer.createdAt),
        when(buyer.confirmedAt),
        when(buyer.mailedAt),
        String(buyer.mailTries),
        when(buyer.lostLinkAt),
        yesNo(buyer.codeWaiting),
      ])}
    />
  );
}
