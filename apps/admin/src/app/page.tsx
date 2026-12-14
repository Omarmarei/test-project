import type { DayTotals, HomeFacts, RedItem } from '@lablo/web/admin';
import { JOB_STALE_HOURS, RED_KINDS, RED_READ } from '@lablo/web/admin';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { panelMainDb } from '../server/desk';
import { requirePageSession } from '../server/guarded';
import type { HomeView } from '../server/home';
import { homeView } from '../server/home';
import { panelDeps } from '../server/live';
import { DeskSearch } from '../ui/DeskSearch';
import { DeskTable } from '../ui/DeskParts';
import { when } from '../ui/format';
import { RedClose } from '../ui/RedClose';
import { WORDS } from '../ui/words';

const words = WORDS.home;
const at = (ms: number): string => when(new Date(ms));
const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** A line that is red when `red` (the alert colour, `admin-warning`). */
function Fact({ red, testId, children }: { readonly red: boolean; readonly testId: string; readonly children: ReactNode }) {
  return (
    <p className={red ? 'admin-warning' : undefined} data-testid={testId} data-red={red ? 'yes' : 'no'}>
      {children}
    </p>
  );
}

/** The daily job's last run and what it noted. */
function Health({ facts }: { readonly facts: HomeFacts }) {
  const { job } = facts;
  if (job === null) return <Fact red testId="home-job">{words.jobNever}</Fact>;
  const line = job.ok === true ? words.jobOk(at(job.startedAt)) : job.ok === false ? words.jobFailed(at(job.startedAt), job.error ?? '?') : words.jobRunning(at(job.startedAt));
  return (
    <>
      <Fact red={job.red} testId="home-job">
        {line}
        {job.stale ? ` ${words.jobStale(JOB_STALE_HOURS)}` : ''}
      </Fact>
      {job.services === null ? (
        <p data-testid="home-services">{words.servicesUnknown}</p>
      ) : (
        <Fact red={job.services.blobs !== 'up' || job.services.limiter !== 'up'} testId="home-services">
          {words.services(job.services.blobs, job.services.limiter)}
        </Fact>
      )}
      {job.mail === null ? null : (
        <Fact red={job.mail.today !== null && job.mail.today >= job.mail.dayCap} testId="home-mail">
          {words.mail(job.mail.today, job.mail.day, job.mail.dayCap, job.mail.monthCap)}
        </Fact>
      )}
    </>
  );
}

function Countdown({ facts }: { readonly facts: HomeFacts }) {
  const { countdown } = facts;
  if (countdown === null) return <Fact red testId="home-countdown">{words.countdownNone}</Fact>;
  return (
    <>
      <Fact red={countdown.red} testId="home-countdown">
        {words.countdown(countdown.daysLeft, day(countdown.expiresAt))}
      </Fact>
      <p data-testid="home-config">{words.configSource(countdown.source, day(countdown.issuedAt), countdown.tokenKeys === null ? words.noKeys : String(countdown.tokenKeys))}</p>
    </>
  );
}

const totalsRow = (label: string, totals: DayTotals): string[] => [label, String(totals.trials), String(totals.sales), String(totals.refunds), String(totals.crashes)];

function RedList({ view }: { readonly view: HomeView }) {
  return (
    <>
      {RED_KINDS.map((kind) => {
        const { open, closed } = view.red[kind];
        const testId = `home-red-${kind.slice(4)}`;
        return (
          <section key={kind} data-testid={testId}>
            <Fact red={open.length > 0} testId={`${testId}-count`}>
              {words.redKinds[kind]}: {open.length}
            </Fact>
            {closed === 0 ? null : <p data-testid={`${testId}-closed`}>{words.redClosed(closed)}</p>}
            {view.facts.red[kind].length >= RED_READ ? <p>{words.redMore(RED_READ)}</p> : null}
            {open.length === 0 ? null : (
              <DeskTable
                testId={`${testId}-rows`}
                columns={words.redColumns}
                rows={open.map((item: RedItem, i) => [
                  at(item.at),
                  item.note,
                  item.link === null ? '—' : (
                    <a key="look" href={item.link}>
                      {words.open}
                    </a>
                  ),
                  <RedClose key="close" kind={item.kind} subject={item.subject} testId={`${testId}-${i}-close`} />,
                ])}
              />
            )}
          </section>
        );
      })}
      <Fact red={view.watchOpen > 0} testId="home-watch">
        <a href="/watch">{words.watch(view.watchOpen)}</a>
      </Fact>
    </>
  );
}

/** The home's facts (step 94f3), or the main database's silence. */
async function Facts() {
  let view: HomeView;
  try {
    view = await homeView(panelDeps().db, panelMainDb(), Date.now());
  } catch {
    return (
      <>
        <h2>{words.healthHeading}</h2>
        <Fact red testId="home-db">
          {words.dbDown}
        </Fact>
      </>
    );
  }
  const { facts } = view;
  return (
    <>
      <h2>{words.healthHeading}</h2>
      <Fact red={false} testId="home-db">
        {words.dbUp}
      </Fact>
      <Health facts={facts} />
      <h2>{words.countdownHeading}</h2>
      <Countdown facts={facts} />
      <h2>{words.daysHeading(view.zone)}</h2>
      <DeskTable testId="home-days" columns={words.dayColumns} rows={[totalsRow(words.todayRow(facts.today), facts.totals.today), totalsRow(words.yesterdayRow(facts.yesterday), facts.totals.yesterday)]} />
      <h2>{words.redHeading}</h2>
      <p>{words.redHelp}</p>
      <RedList view={view} />
    </>
  );
}

/** The panel's home (RELAY steps 94a1, 94a3, 94a4, 94b1, 94c5, 94d2, 94f3, 94f4): signed in, who Access let in and how, the health, countdowns, today and yesterday and the red list, the desk's search and the pages' links; without a session, /login. */
export default async function Home() {
  const session = await requirePageSession();
  const email = (await headers()).get('x-admin-email') ?? '';
  return (
    <main className="admin-main">
      <h1>{WORDS.heading}</h1>
      <p data-testid="access-email">{WORDS.accessAs(email)}</p>
      <p data-testid="signed-in">{WORDS.signedInBy(session.factor)}</p>
      <Facts />
      <p>
        <a href="/security" data-testid="to-security">
          {WORDS.toSecurity}
        </a>
      </p>
      <p>
        <a href="/email" data-testid="to-email">
          {WORDS.toEmail}
        </a>
      </p>
      <p>
        <a href="/watch" data-testid="to-watch">
          {WORDS.toWatch}
        </a>
      </p>
      <p>
        <a href="/batches" data-testid="to-batches">
          {WORDS.toBatches}
        </a>
      </p>
      <p>
        <a href="/prices" data-testid="to-prices">
          {WORDS.toPrices}
        </a>
      </p>
      <p>
        <a href="/portal" data-testid="to-portal">
          {WORDS.toPortal}
        </a>
      </p>
      <p>
        <a href="/sales" data-testid="to-sales">
          {WORDS.toSales}
        </a>
      </p>
      <p>
        <a href="/licences" data-testid="to-licences">
          {WORDS.toLicences}
        </a>
      </p>
      <p>
        <a href="/app-health" data-testid="to-app-health">
          {WORDS.toAppHealth}
        </a>
      </p>
      <p>
        <a href="/retention" data-testid="to-retention">
          {WORDS.toRetention}
        </a>
      </p>
      <p>
        <a href="/vat" data-testid="to-vat">
          {WORDS.toVat}
        </a>
      </p>
      <p>
        <a href="/control" data-testid="to-control">
          {WORDS.toControl}
        </a>
      </p>
      <p>
        <a href="/releases" data-testid="to-releases">
          {WORDS.toReleases}
        </a>
      </p>
      <p>
        <a href="/notice" data-testid="to-notice">
          {WORDS.toNotice}
        </a>
      </p>
      <p>
        <a href="/links" data-testid="to-links">
          {WORDS.toLinks}
        </a>
      </p>
      <p>
        <a href="/settings" data-testid="to-settings">
          {WORDS.toSettings}
        </a>
      </p>
      <DeskSearch />
    </main>
  );
}
