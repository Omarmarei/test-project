import { cairoText } from '@lablo/web/admin';
import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { panelDeps } from '../../server/live';
import { noticeDir } from '../../server/notice-input';
import { noticeLangs, noticeView } from '../../server/site-notice';
import { DeskTable } from '../../ui/DeskParts';
import { NoticeEnd, NoticeForm } from '../../ui/NoticeForm';
import { WORDS } from '../../ui/words';

const words = WORDS.notice;

/**
 * The website notice (RELAY step 94h3; docs/design/admin-panel.md §12): the notices, newest start
 * first, each with its texts, window and state (an End button on one showing or scheduled), and
 * the form that sets one.
 */
export default async function NoticePage() {
  await requirePageSession();
  const deps = panelDeps();
  const { rows, total } = await noticeView(panelMainDb(), deps.now());
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      <p>{words.help}</p>
      {rows.length === 0 ? (
        <p data-testid="notice-none">{words.none}</p>
      ) : (
        <>
          <p data-testid="notice-count">{words.count(rows.length, total)}</p>
          <DeskTable
            testId="notices"
            columns={words.columns}
            rows={rows.map((row) => [
              <div key="text">
                {noticeLangs(row.texts).map((lang) => (
                  <div key={lang} lang={lang} dir={noticeDir(lang)} data-testid={`notice-text-${lang}`}>
                    {row.texts[lang]}
                  </div>
                ))}
              </div>,
              noticeLangs(row.texts).join(', '),
              cairoText(row.startsAt),
              row.endsAt === null ? words.untilEnded : cairoText(row.endsAt),
              words.states[row.state] ?? row.state,
              row.state === 'live' || row.state === 'scheduled' ? <NoticeEnd key="end" id={row.id} /> : '',
            ])}
          />
        </>
      )}
      <NoticeForm />
    </main>
  );
}
