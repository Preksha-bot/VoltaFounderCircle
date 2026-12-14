/**
 * The founder's own blocker, `/network/blockers/[blockerId]` (spec 01 P-3, b.2; spec 03 B4;
 * ASSUMPTIONS B12, B13, B14, E11; CONTRACTS section 4).
 *
 * WHERE IT GOES: this feature's own page only (CONTRACTS section 0, rule 10). The page loads
 * `getMyBlocker(ctx, { blockerId })` and renders this. For an OPEN blocker it passes the help
 * feature's `RepliesAndOffersPanel` as `children`; for a closed one it passes nothing.
 *
 * WHAT IT RENDERS, top to bottom:
 * 1. The blocker as posted: its topic and who sees it, at body size, bold and italic (B20); the
 *    headline; the wording, without the sentence the headline already says (B20:
 *    `descriptionAfterHeadline`); the "Would help" line if it has one. For an open blocker also
 *    where it stands (E11) and when it was shared. There is no edit control and no way to change
 *    who sees it (B12).
 * 2. Open: `children` (the replies and call offers), then the status buttons and "Take down"
 *    (`./BlockerStatusPanel.tsx`).
 *    Closed: how it ended (`./OutcomeSummary.tsx`) and nothing else. `children` is not rendered,
 *    whatever was passed: a closed blocker never shows a conversation (B13).
 *
 * A Server Component around the one Client Component that holds the status being given.
 */

import type { ReactElement, ReactNode } from 'react';

import { descriptionAfterHeadline } from '@/lib/headline';
import { BackLink, Card, PageHeader, Stack, Text, TopicLabel } from '@/ui';

import { NETWORK_PATH, PAST_BLOCKERS_PATH } from '../addresses';
import { cardCopy, ownBlockersCopy, pagesCopy, SHARING_STATE_LABELS } from '../copy';
import { postedAgoLine, standingLine } from '../own-blocker-lines';
import type { MyBlockerView } from '../types';

import { BlockerStatusPanel } from './BlockerStatusPanel';
import { OutcomeSummary } from './OutcomeSummary';
import styles from './OwnBlocker.module.css';

/** Props of `MyBlockerPanel`. */
export interface MyBlockerPanelProps {
  /** From `getMyBlocker(ctx, { blockerId })`. */
  readonly view: MyBlockerView;
  /** The present instant, from `ctx.clock.now()`: what "Shared today" is counted from. */
  readonly now: Date;
  /** The replies and call offers on an open blocker. Left out for a closed one (B13). */
  readonly children?: ReactNode;
}

/** Renders one of the founder's company's blockers: open with its controls, or how it ended. */
export function MyBlockerPanel({ view, now, children }: MyBlockerPanelProps): ReactElement {
  const isOpen = view.outcome === null;
  // B20: the headline is the wording's first sentence, so only what it does not say is shown.
  const restOfWording = descriptionAfterHeadline(view.headline, view.wording);
  return (
    <>
      <PageHeader
        title={pagesCopy.blockerTitle}
        back={
          isOpen ? (
            <BackLink href={NETWORK_PATH}>{pagesCopy.backToNetwork}</BackLink>
          ) : (
            <BackLink href={PAST_BLOCKERS_PATH}>{ownBlockersCopy.pastBlockers}</BackLink>
          )
        }
      />
      <Stack gap="5">
        <Card as="section" variant="quiet">
          <Stack gap="2">
            <p className={styles.topLine}>
              <TopicLabel broad={view.topic.broadName} specific={view.topic.specificName} />{' '}
              {ownBlockersCopy.cardLabelSeparator} {SHARING_STATE_LABELS[view.sharingChoice]}
            </p>
            <Text size="xl" weight="semibold">
              {view.headline}
            </Text>
            {restOfWording !== null && (
              <Text size="lg" preserveLineBreaks>
                {restOfWording}
              </Text>
            )}
            {view.wouldHelp !== null && (
              <Text tone="soft" preserveLineBreaks>
                {cardCopy.wouldHelpPrefix} {view.wouldHelp}
              </Text>
            )}
            {view.standing !== null && (
              <Text size="sm" tone="soft">
                {standingLine(view.standing)}
              </Text>
            )}
            {isOpen && (
              <Text size="xs" tone="faint">
                {postedAgoLine(view, now)}
              </Text>
            )}
          </Stack>
        </Card>
        {view.outcome === null ? (
          <>
            {children}
            <BlockerStatusPanel blockerId={view.blockerId} helpers={view.helpers} />
          </>
        ) : (
          <Card as="section" heading={pagesCopy.endedHeading}>
            <OutcomeSummary outcome={view.outcome} />
          </Card>
        )}
      </Stack>
    </>
  );
}
