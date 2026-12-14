/**
 * The helper's own list: every reply and call offer the signed-in founder sent to other
 * founders, newest first, with where each stands (Preksha, 30 Nov; ASSUMPTIONS G19, G2, G7).
 * The page is `/network/help-given`, reached by the "Help you've given" button beside "Past
 * blockers" on the network page.
 *
 * Rules that hold here (privacy rules 2 and 4; G15):
 * - It is personal: only the signed-in founder's own replies and offers, never a co-founder's.
 * - Everything is read as the person, in one statement, so the row rules decide what comes back.
 *   The blocker is read from `network.shared_blockers`, never the base table: an unnamed
 *   blocker's founder is never named, and its original text is never read.
 * - The words are the helper's own (G2), shown until the clean-up deletes them 30 days after the
 *   blocker closed; then the deletion date is shown instead (spec 08 P2).
 * - Every business time is `ctx.clock.now()`.
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';

import { helpGivenOutcomeOf } from '../help-given-outcome';
import { selectHelpGiven, type StoredHelpGiven } from '../repository';
import type { HelpGivenEntry, HelpGivenView } from '../types';

import { helpRefusal, readHelpText, toCallOfferContent } from './shared';

/** Turns one stored reply or call offer into the list's entry, with its outcome (G19). */
function toHelpGivenEntry(ctx: PersonContext, stored: StoredHelpGiven): HelpGivenEntry {
  const { blocker, isNamedAsHelper } = stored;
  if (stored.kind === 'reply') {
    const { reply } = stored;
    return {
      kind: 'reply',
      id: reply.replyId,
      blocker,
      sentAt: reply.sentAt,
      text: readHelpText(ctx, reply.text, reply.replyId, reply.textDeletedAt),
      outcome: helpGivenOutcomeOf({
        wasThanked: reply.helpedAt !== null,
        isNamedAsHelper,
        isBlockerOpen: blocker.isOpen,
      }),
    };
  }
  const { offer } = stored;
  return {
    kind: 'call_offer',
    id: offer.offerId,
    blocker,
    sentAt: offer.sentAt,
    content: toCallOfferContent(ctx, offer),
    outcome: helpGivenOutcomeOf({
      wasThanked: offer.didTalkAnswer === 'yes_it_helped',
      isNamedAsHelper,
      isBlockerOpen: blocker.isOpen,
    }),
  };
}

/**
 * Lists the replies and call offers the signed-in founder sent, newest first: the "Help you've
 * given" page (G19).
 *
 * WHO: a founder who has the network. Anyone else gets an empty list; the page shows them the
 * not-available notice before it asks (I3).
 *
 * Rules:
 * - Only rows whose helper is the signed-in person. A co-founder's help is not listed, and nobody
 *   else's reply on the same blocker is read.
 * - Each entry carries the blocker's headline and topic as shared, and its founder's name and
 *   company only for a blocker shared with a name (privacy rule 2).
 * - The outcome: `helped` when the founder who asked tapped "This helped", answered "Yes, it
 *   helped" about the call, or named this helper under "Who helped?" at the final status (read
 *   through `network.blockers_naming_me_as_helper()`, migration 0018); otherwise `still_open` or
 *   `closed`, from the shared part's `is_open`.
 * - A text deleted by the clean-up is `{ kind: 'deleted' }` with its date (spec 08 P2; G7).
 *
 * Uses: `network.replies`, `network.reply_texts`, `network.call_offers`,
 * `network.call_offer_details`, `network.shared_blockers`, `network.topics`,
 * `network.blockers_naming_me_as_helper()`. Writes nothing.
 */
export async function listHelpGiven(ctx: PersonContext): Promise<HelpGivenView> {
  const now = ctx.clock.now();
  if (helpRefusal(ctx) !== null) return { entries: [], now };
  const stored = await asPerson(ctx, (sql) => selectHelpGiven(sql, ctx.person.personId));
  return { entries: stored.map((entry) => toHelpGivenEntry(ctx, entry)), now };
}
