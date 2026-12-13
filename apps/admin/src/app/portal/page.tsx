import type { PortalTaskListed } from '@lablo/web/admin';
import { cairoText, portalTasks } from '@lablo/web/admin';
import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { DeskTable } from '../../ui/DeskParts';
import { DeskWrite } from '../../ui/DeskWrite';
import { dayText, WORDS } from '../../ui/words';

const words = WORDS.portal;

const priceText = (task: PortalTaskListed): string => `${task.price.amount} ${task.price.currency} (US$${task.price.usd})`;
const periodText = (task: PortalTaskListed): string => `${cairoText(task.price.validFrom)} → ${task.price.validTo === null ? WORDS.prices.open : cairoText(task.price.validTo)}`;
const productText = (product: string): string => WORDS.prices.products[product] ?? product;

/** What to do for one task: the steps in words and the portal's link. */
function Steps({ task }: { readonly task: PortalTaskListed }) {
  return (
    <>
      <p>{words.steps(task.channel, productText(task.product), words.country(task.country), priceText(task), cairoText(task.price.validFrom), task.price.validTo === null ? null : cairoText(task.price.validTo))}</p>
      {task.price.note === null ? null : <p>{task.price.note}</p>}
      <p>
        <a href={words.links[task.channel]} target="_blank" rel="noreferrer noopener">
          {words.linkText[task.channel]}
        </a>
      </p>
    </>
  );
}

/**
 * The store portals' checklist (RELAY step 94e3; docs/design/admin-panel.md "### 6. One price
 * book"): each LG or Samsung price added on the Prices page is set by hand in its store's portal;
 * the open tasks, each ticked done by a desk write with a step-up, and the last ones ticked (a
 * Samsung price's three months count from its tick).
 */
export default async function PortalPage() {
  await requirePageSession();
  const list = await portalTasks(panelMainDb(), Date.now());
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a> · <a href="/prices">{words.toPrices}</a>
      </p>
      <p>{words.help}</p>
      <h2>{words.openHeading}</h2>
      {list.open.length === 0 ? (
        <p data-testid="portal-none">{words.none}</p>
      ) : (
        <DeskTable
          testId="portal-open"
          columns={words.openColumns}
          rows={list.open.map((task) => [
            words.stores[task.channel] ?? task.channel,
            task.country,
            productText(task.product),
            priceText(task),
            periodText(task),
            <Steps key="steps" task={task} />,
            <DeskWrite key="done" write="portalDone" target={{ id: task.id }} label={words.done} testId={`portal-done-${task.id}`} />,
          ])}
        />
      )}
      <h2>{words.doneHeading}</h2>
      {list.done.length === 0 ? (
        <p>{words.noneDone}</p>
      ) : (
        <DeskTable
          testId="portal-done"
          columns={words.doneColumns}
          rows={list.done.map((task) => [
            words.stores[task.channel] ?? task.channel,
            task.country,
            productText(task.product),
            priceText(task),
            task.doneAt === null ? words.never : cairoText(task.doneAt),
            task.nextChange === null ? words.never : dayText(task.nextChange),
          ])}
        />
      )}
    </main>
  );
}
