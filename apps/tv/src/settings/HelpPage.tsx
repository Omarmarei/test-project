import type { Ref, VNode } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, pseudoLocalize, useZone } from '@lablo/ui';
import type { AppI18n, MessageKey } from '../i18n';
import type { ReportState } from './diag-report';
import type { HelpPage } from './help-page';
import { helpParts } from './help-page';
import type { HelpAction, HelpBlock, HelpNames, HelpTopic, HelpTopicText } from './help-text';
import { HELP_TOPICS, SUPPORT_EMAIL, helpNamesBy, helpTopic } from './help-text';
import { reportText } from './report-text';
import { settingsWindow } from './settings-window';

/**
 * Settings › "Help" as drawn (RELAY step 40c): the topics as rows (the name, the line under it),
 * and a topic's page: its title, its blocks in order, the button that does its step when it has
 * one (step 96r2), "Close". The words are the app's language's
 * (`helpTopic`: they came with its catalog's file, step 84e1; en-XA through `pseudoLocalize`, as
 * the catalogs are); the names of the app's own rows and buttons they quote come from the
 * catalogs. Error codes, the address and the support code are left to right in every language and
 * never translated (`translate={false}`). A page too long for its body shows one part of whole
 * blocks at a time (`helpParts`, step 96r1), with a line beside "Close" that says Down or Up turns it.
 */

/** The catalog names the help quotes. */
export function helpNames(i18n: AppI18n): HelpNames {
  return helpNamesBy((key) => i18n.t(key));
}

/** A topic's words in the app's language. */
export function topicText(i18n: AppI18n, topic: HelpTopic): HelpTopicText {
  // Each language's help came with its catalog (step 84e1), so the page's language has its own.
  const text = helpTopic(i18n.locale.language, helpNames(i18n), topic);
  if (!i18n.locale.pseudo) return text;
  const blocks: HelpBlock[] = [];
  for (let i = 0; i < text.blocks.length; i++) {
    const b = text.blocks[i]!;
    if (b.kind === 'p') blocks.push({ kind: 'p', text: pseudoLocalize(b.text) });
    else if (b.kind === 'item') blocks.push({ kind: 'item', term: b.ltr ? b.term : pseudoLocalize(b.term), text: pseudoLocalize(b.text), ltr: b.ltr });
    else if (b.kind === 'mail') blocks.push({ kind: 'mail', text: pseudoLocalize(b.text) });
    else blocks.push({ kind: 'code', text: pseudoLocalize(b.text), none: pseudoLocalize(b.none) });
  }
  return { title: pseudoLocalize(text.title), hint: pseudoLocalize(text.hint), blocks };
}

/** A topic's own button in words (step 96r2). */
const ACTION_TEXT: Readonly<Record<HelpAction, MessageKey>> = {
  sources: 'help.openSources',
  connection: 'settings.connection',
  report: 'help.sendReport',
};

function rowClass(item: ItemBinding): string {
  return item.state === 'focused' ? 'settings__row is-focused' : item.state === 'memory' ? 'settings__row is-memory' : 'settings__row';
}

/** One block, a plain function (not a component: the view's tests read its markup whole). */
function blockView(i18n: AppI18n, block: HelpBlock, n: number, report: ReportState | null): VNode {
  if (block.kind === 'item') {
    return (
      <div key={n} class="help__item" data-testid={`help-item-${n}`}>
        {block.ltr ? (
          <span class="help__term help__term--code" dir="ltr" translate={false}>
            {block.term}
          </span>
        ) : (
          <span class="help__term">{block.term}</span>
        )}
        <span class="help__meaning">{block.text}</span>
      </div>
    );
  }
  if (block.kind === 'mail') {
    return (
      <p key={n} class="help__p help__mail" data-testid="help-mail">
        <span>{block.text} </span>
        <span class="help__address" dir="ltr" translate={false}>
          {SUPPORT_EMAIL}
        </span>
      </p>
    );
  }
  if (block.kind === 'code') {
    // The report as it goes (step 96r2: this page sends it too): none yet, sending, its code, or why it failed.
    const said = report === null || report.state === 'idle' ? null : reportText(i18n.t, report);
    const code = said === null ? null : said.code;
    return code === null ? (
      <p key={n} class={said !== null && said.warn ? 'help__p help__warn' : 'help__p help__none'} data-testid="help-code">
        {said === null ? block.none : said.hint}
      </p>
    ) : (
      <p key={n} class="help__p help__mail" data-testid="help-code">
        <span>{block.text} </span>
        <span class="help__address" dir="ltr" translate={false} data-testid="help-code-value">
          {code}
        </span>
      </p>
    );
  }
  return (
    <p key={n} class="help__p">
      {block.text}
    </p>
  );
}

/** The topics' list as drawn, hook-free: the rows in its window from `top`, as the settings list's. */
export function HelpListView({ i18n, item, topics = HELP_TOPICS, top = 0, at }: { i18n: AppI18n; item: (index: number) => ItemBinding; topics?: readonly HelpTopic[]; top?: number; at?: number }) {
  const { t } = i18n;
  const { from, to, height } = settingsWindow(top, topics.length, at);
  return (
    <div class="settings__page" data-testid="help">
      <header class="settings__header">
        <h1 class="settings__title">{t('settings.help')}</h1>
      </header>
      <div class="settings__items" role="menu" data-top={from} data-count={topics.length} style={{ '--settings-row': `${height}px` }}>
        {topics.slice(from, to).map((topic, n) => {
          const binding = item(from + n);
          const text = topicText(i18n, topic);
          return (
            <div key={topic} class={rowClass(binding)} role="menuitem" data-testid={`help-topic-${topic}`} data-state={binding.state} onMouseMove={binding.onHover} onClick={binding.onPress}>
              <div class="settings__top">
                <span class="settings__name">{text.title}</span>
              </div>
              <span class="settings__hint">{text.hint}</span>
            </div>
          );
        })}
        {from > 0 && <span class="settings__more settings__more--up" data-testid="help-more-up" />}
        {to < topics.length && <span class="settings__more settings__more--down" data-testid="help-more-down" />}
      </div>
    </div>
  );
}

interface TopicViewProps {
  i18n: AppI18n;
  topic: HelpTopic;
  report: ReportState | null;
  /** The page's own button, before "Close" (`null`: none). */
  action?: HelpAction | null;
  button: (index: number) => ItemBinding;
  /** The page's part in view, of `parts`; `turn` is the pointer's way to turn it. */
  part?: number;
  parts?: number;
  turn?: (by: 1 | -1) => void;
  body?: Ref<HTMLDivElement>;
}

/** A topic's page as drawn, hook-free. */
export function HelpTopicView({ i18n, topic, report, action = null, button, part = 0, parts = 1, turn, body }: TopicViewProps) {
  const { t } = i18n;
  const text = topicText(i18n, topic);
  const last = part === parts - 1;
  return (
    <div class="settings__page help" data-testid="help-page" data-topic={topic} data-part={part} data-parts={parts}>
      <header class="settings__header">
        <h1 class="settings__title" data-testid="help-title">
          {text.title}
        </h1>
      </header>
      <div class="help__body" ref={body}>
        {text.blocks.map((block, n) => blockView(i18n, block, n, report))}
      </div>
      <div class="help__buttons">
        {action !== null && <Button label={t(ACTION_TEXT[action])} variant="primary" {...button(0)} testId="help-action" />}
        <Button label={t('action.close')} {...(action === null ? { variant: 'primary' as const } : {})} {...button(action === null ? 0 : 1)} testId="help-close" />
        {parts > 1 && (
          <span class="help__turn" data-testid="help-turn" onClick={turn === undefined ? undefined : () => turn(last ? -1 : 1)}>
            {t(last ? 'help.up' : 'help.down')}
          </span>
        )}
      </div>
    </div>
  );
}

export function HelpListPage({ i18n, binding, page }: { i18n: AppI18n; binding: FocusBinding; page: HelpPage }) {
  const zone = useZone(binding, binding.nav.top, 'topics');
  return <HelpListView i18n={i18n} topics={page.topics} item={(i) => zone.item(i)} top={zone.position.top} at={zone.position.index} />;
}

export function HelpTopicPage({ i18n, binding, page }: { i18n: AppI18n; binding: FocusBinding; page: HelpPage }) {
  const buttons = useZone(binding, binding.nav.top, 'actions');
  const body = useRef<HTMLDivElement>(null);
  const topic = page.topic.value;
  const report = page.report === null ? null : page.report.value;
  const part = page.part.value;
  // Drawn whole, then measured: the part's blocks stay, the others hide (a half-cut line never shows).
  useLayoutEffect(() => {
    const el = body.current;
    if (el === null) return;
    const blocks = el.children as HTMLCollectionOf<HTMLElement>;
    const boxes: { top: number; bottom: number }[] = [];
    for (let i = 0; i < blocks.length; i++) boxes.push({ top: blocks[i]!.offsetTop, bottom: blocks[i]!.offsetTop + blocks[i]!.offsetHeight });
    const parts = helpParts(boxes, el.clientHeight);
    const shown = parts[part < parts.length ? part : parts.length - 1]!;
    for (let i = 0; i < blocks.length; i++) blocks[i]!.style.visibility = i >= shown.from && i < shown.to ? '' : 'hidden';
    el.scrollTop = shown.top;
    page.measured(parts.length);
  }, [page, i18n, topic, report, part]);
  return <HelpTopicView i18n={i18n} topic={topic} report={report} action={page.action.value} part={part} parts={page.parts.value} turn={page.turn} body={body} button={(i) => buttons.item(i)} />;
}
