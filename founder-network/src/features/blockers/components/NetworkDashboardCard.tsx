/**
 * The Founders Circle's one card on the OS dashboard (connection C4; spec 01 E-5; spec 03 R29,
 * B3; spec 04 M11, C8, C22; ASSUMPTIONS F2, G10).
 *
 * WHERE IT GOES: the dashboard, `src/app/(os)/dashboard/page.tsx` (the shell's stand-in). The
 * page loads `getNetworkDashboardCard(ctx)` and renders this only when the result is not null.
 *
 * WHAT IT RENDERS, top to bottom:
 * 1. "N founders are stuck on something you've been through." with a link to `/network?tab=help`,
 *    only when `card.beenThereCount` is above 0 (F2).
 * 2. The company's open blockers: the headline, where it stands (a reply or a call offer shows
 *    here at once: spec 01 E-5), and a link to `/network/blockers/<blockerId>`. Never a reply's
 *    words: the card says that there is one.
 * 3. One `DidYouTalkPrompt` (the help feature's public component) for each entry of
 *    `card.didYouTalkQuestions` (spec 04 C22).
 * With nothing in any of the three, one plain line and a link to `/network`.
 *
 * A Server Component: it holds no state. The taps inside `DidYouTalkPrompt` are the help
 * feature's own.
 */

import Link from 'next/link';
import type { ReactNode } from 'react';

import { DidYouTalkPrompt } from '@/features/help';
import { Card, Inline, LinkButton, SectionHeading, Stack, Text } from '@/ui';

import { HELP_TAB_ADDRESS, myBlockerAddress, NETWORK_PATH } from '../addresses';
import { beenThereLine, dashboardCopy } from '../copy';
import { standingLine } from '../own-blocker-lines';
import type { NetworkDashboardCardView } from '../types';

/** Props of `NetworkDashboardCard`. */
export interface NetworkDashboardCardProps {
  /** From `getNetworkDashboardCard(ctx)`. Never null here: the host does not render the card then. */
  readonly card: NetworkDashboardCardView;
}

/** Renders the Founders Circle's dashboard card for the signed-in founder. */
export function NetworkDashboardCard({ card }: NetworkDashboardCardProps): ReactNode {
  const { beenThereCount, openBlockers, didYouTalkQuestions } = card;
  const isEmpty =
    beenThereCount === 0 && openBlockers.length === 0 && didYouTalkQuestions.length === 0;

  return (
    <Card as="section" heading={dashboardCopy.heading}>
      {isEmpty ? (
        <Inline justify="between">
          <Text tone="muted">{dashboardCopy.nothingWaiting}</Text>
          <LinkButton href={NETWORK_PATH} size="sm">
            {dashboardCopy.openNetwork}
          </LinkButton>
        </Inline>
      ) : (
        <Stack gap="4">
          {beenThereCount > 0 && (
            <Inline justify="between">
              <Text weight="medium">{beenThereLine(beenThereCount)}</Text>
              <LinkButton href={HELP_TAB_ADDRESS} size="sm">
                {dashboardCopy.seeBoard}
              </LinkButton>
            </Inline>
          )}
          {openBlockers.length > 0 && (
            <Stack gap="2">
              <SectionHeading level={3} variant="label">
                {dashboardCopy.yourBlockers}
              </SectionHeading>
              <Stack as="ul" gap="2">
                {openBlockers.map((blocker) => (
                  <li key={blocker.blockerId}>
                    <Stack gap="0">
                      <Text weight="medium">
                        <Link href={myBlockerAddress(blocker.blockerId)}>{blocker.headline}</Link>
                      </Text>
                      <Text size="sm" tone="muted">
                        {standingLine(blocker.standing)}
                      </Text>
                    </Stack>
                  </li>
                ))}
              </Stack>
            </Stack>
          )}
          {didYouTalkQuestions.map((question) => (
            <DidYouTalkPrompt key={question.offerId} question={question} />
          ))}
        </Stack>
      )}
    </Card>
  );
}
