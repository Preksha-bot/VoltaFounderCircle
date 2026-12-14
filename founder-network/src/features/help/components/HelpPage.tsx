/**
 * The helper's page for someone else's shared blocker, `/network/board/[blockerId]` (F9; spec 04
 * screens U3-H and U4-H, M1; ASSUMPTIONS B13, G1, G2, G5, G13).
 *
 * WHERE IT GOES: the help feature's own page, `src/app/(os)/network/board/[blockerId]/page.tsx`,
 * which loads `getHelpPage(ctx, { blockerId })` and passes the view when the result is ok. No
 * other owner's page renders it (CONTRACTS section 0, rule 10).
 *
 * WHAT IT RENDERS, top to bottom:
 * - the title "You said you can help", with the way back to the network page;
 * - the blocker as it was shared, and who asked once the helper may know (G13);
 * - for a blocker that has closed, one line saying so: a founder who helped on it can still open
 *   the page (B13), and nothing more can be sent;
 * - what this helper already sent, in place of its form: their own reply, their own call offer
 *   (G1, G2), with the thank-yous and the two deletion dates (G5);
 * - while the blocker is open, the two choices "Write a short reply" and "Offer a short call"
 *   for whatever was not sent yet, and the picked form.
 *
 * A Server Component. The one part with state is `./HelpForms.tsx`.
 */

import type { ReactElement } from 'react';

import { BackLink, PageHeader, Notice, Stack, Text } from '@/ui';

import { NETWORK_PATH } from '../addresses';
import { helpCopy } from '../copy';
import type { HelpPageView } from '../types';

import { HelpForms } from './HelpForms';
import { SentCallOfferCard } from './SentCallOfferCard';
import { SentReplyCard } from './SentReplyCard';
import { SharedBlockerCard } from './SharedBlockerCard';

/** Props of `HelpPage`. */
export interface HelpPageProps {
  /** From `getHelpPage(ctx, { blockerId })`. */
  readonly view: HelpPageView;
}

/** Renders the helper's page for one shared blocker. */
export function HelpPage({ view }: HelpPageProps): ReactElement {
  const { blocker, myReply, myCallOffer, retention } = view;
  const hasSentHelp = myReply !== null || myCallOffer !== null;
  return (
    <>
      <PageHeader
        title={helpCopy.pageTitle}
        back={<BackLink href={NETWORK_PATH}>{helpCopy.backToNetwork}</BackLink>}
      />
      <Stack gap="5">
        <SharedBlockerCard blocker={blocker} revealedAsker={view.revealedAsker} />
        {!blocker.isOpen && <Notice>{helpCopy.blockerClosed}</Notice>}
        {hasSentHelp && (
          <Stack gap="2h">
            {myReply !== null && <SentReplyCard reply={myReply} />}
            {myCallOffer !== null && <SentCallOfferCard offer={myCallOffer} />}
            {/* Not in the drafts: where the two deletion dates are shown (spec 04 G11). */}
            <Text size="xs" tone="muted">
              {helpCopy.deletion(retention.keptDaysAfterClose, retention.backupRetentionDays)}
            </Text>
          </Stack>
        )}
        {blocker.isOpen && (
          <HelpForms
            blockerId={blocker.blockerId}
            me={view.me}
            contact={view.contact}
            isSlackLinkAvailable={view.isSlackLinkAvailable}
            retention={retention}
            canReply={myReply === null}
            canOfferCall={myCallOffer === null}
            today={view.today}
          />
        )}
      </Stack>
    </>
  );
}
