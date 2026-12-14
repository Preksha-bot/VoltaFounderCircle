/**
 * The top of the network page: the founder's company's open blockers, the add link and the "Past
 * blockers" button (spec 01 P-1 parts 1 to 3, P-2, P-4, b.1; spec 03 A5, B4, B5; ASSUMPTIONS
 * E11, F4).
 *
 * WHERE IT GOES: the network page, `src/app/(os)/network/page.tsx`, which the board builder
 * writes. That page loads `getMyOpenBlockersSection(ctx)` and renders this above its three tabs,
 * whichever tab is open (spec 03 R41).
 *
 * WHAT IT RENDERS, top to bottom:
 * 1. One card for each entry of `view.cards` (at most 4): "Your blocker · Broad › Specific", who
 *    sees it, the headline, where it stands (spec 03 B4), when it was shared, and "Open", a link
 *    to `/network/blockers/<blockerId>`. When `bestAnswers` is not empty: the label, the one or
 *    two "What helped?" lines, and "See all answers on this topic", a link to
 *    `/network?tab=find&topic=<topic id>` (spec 03 R36, R37). When it is empty: nothing extra,
 *    no label and no link (R38). With three or four cards the answers fold to one line on all
 *    but the newest (spec 03 R44).
 * 2. "+ Add blocker (N)", a link to `/network/blockers/new`, only while
 *    `view.slots.remaining` is above 0 (spec 01 P-1), and "Past blockers", a link to
 *    `/network/past`. Beside it, the same look, "Help you've given", a link to the help
 *    feature's `/network/help-given`: the replies and call offers the founder sent (Preksha,
 *    30 Nov; ASSUMPTIONS G19).
 * There is no edit control and no way to change who sees a blocker (B12).
 *
 * The wireframe shows no label above the cards (spec 01 b.1), so the section is named for
 * screen readers only, with the source's own words: "Your blockers".
 *
 * A Server Component, with one small Client Component for folding the answers
 * (`./FoldedAnswers.tsx`).
 */

import type { ReactNode } from 'react';

import { Inline, LinkButton, Stack } from '@/ui';

import { ADD_BLOCKER_PATH, HELP_GIVEN_PATH, PAST_BLOCKERS_PATH } from '../addresses';
import { ownBlockersCopy, ownBlockersExtraCopy } from '../copy';
import { isAnswersFolded } from '../own-blocker-lines';
import type { MyOpenBlockersSectionView } from '../types';

import { OwnBlockerCard } from './OwnBlockerCard';

/** Props of `MyOpenBlockersSection`. */
export interface MyOpenBlockersSectionProps {
  /** From `getMyOpenBlockersSection(ctx)`. */
  readonly view: MyOpenBlockersSectionView;
}

/** Renders the founder's own open blockers at the top of the network page. */
export function MyOpenBlockersSection({ view }: MyOpenBlockersSectionProps): ReactNode {
  const { cards, slots, now } = view;
  return (
    <section aria-label={ownBlockersCopy.heading}>
      <Stack gap="3">
        {cards.length > 0 && (
          <Stack as="ul" gap="2h">
            {cards.map((card, index) => (
              <OwnBlockerCard
                key={card.blockerId}
                card={card}
                isAnswersFolded={isAnswersFolded(index, cards.length)}
                now={now}
              />
            ))}
          </Stack>
        )}
        <Inline justify={slots.remaining > 0 ? 'between' : 'end'}>
          {slots.remaining > 0 && (
            <LinkButton href={ADD_BLOCKER_PATH} variant="link">
              {ownBlockersCopy.addBlocker(slots.remaining)}
            </LinkButton>
          )}
          <Inline gap="2">
            <LinkButton href={PAST_BLOCKERS_PATH} size="sm">
              {ownBlockersCopy.pastBlockers}
            </LinkButton>
            <LinkButton href={HELP_GIVEN_PATH} size="sm">
              {ownBlockersExtraCopy.helpGiven}
            </LinkButton>
          </Inline>
        </Inline>
      </Stack>
    </section>
  );
}
