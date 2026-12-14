'use client';

/**
 * The two ways to help on someone else's blocker, side by side, and the form of the one that was
 * picked (spec 04 M1, C1; ASSUMPTIONS G1, G12).
 *
 * "Write a short reply" and "Offer a short call" are one choice group of two equal buttons, so
 * the call is as easy to pick as the reply (C1). Under it sits the picked form
 * (`./ReplyForm.tsx`, `./CallOfferForm.tsx`).
 *
 * G1: one reply and one call offer per helper per blocker. A kind that was already sent is no
 * longer offered: its place on the page is taken by what was sent (`./SentReplyCard.tsx`,
 * `./SentCallOfferCard.tsx`). The other kind stays on offer.
 *
 * What the helper typed under "How they can reach you" is held here, so switching between the
 * two forms keeps it (spec 04 M6), an emptied box included: an empty box is a detail the answer
 * does not share (the owner's change of 11 Dec), whichever of the two forms sends it. After a
 * send the server renders the page again with what was saved; this component then says so in
 * one line.
 *
 * A Client Component because it holds the choice. Its props are the helper's own details and the
 * blocker's id: nothing about who asked, and no word of anybody else's.
 */

import { useState, type ReactElement } from 'react';

import type { ContactDetails } from '@/features/settings';
import { ChoiceGroup, Notice, Stack, type ChoiceOption } from '@/ui';

import { helpCopy } from '../copy';
import { toContactFormValues, type ContactFormValues } from '../form-state';
import type { FounderIdentity, HelpTextRetention } from '../types';

import { CallOfferForm } from './CallOfferForm';
import { ReplyForm } from './ReplyForm';

/** The two kinds of help a founder can send (spec 04 M1). */
type HelpKind = 'reply' | 'call';

/** The two choices, in the order the drafts give them. */
const HELP_CHOICES: readonly ChoiceOption<HelpKind>[] = [
  { value: 'reply', label: helpCopy.choiceReply },
  { value: 'call', label: helpCopy.choiceCall },
];

/** What the page says once each kind was sent. */
const SENT_MESSAGE: Readonly<Record<HelpKind, string>> = {
  reply: helpCopy.replySent,
  call: helpCopy.offerSent,
};

/** Props of `HelpForms`. */
export interface HelpFormsProps {
  readonly blockerId: string;
  /** The helper: their own name and company, for "How they can reach you". */
  readonly me: FounderIdentity;
  /** The helper's contact details as saved in Settings. */
  readonly contact: ContactDetails;
  /** G14: whether Volta's Slack workspace ID is set. */
  readonly isSlackLinkAvailable: boolean;
  /** The two numbers of the deletion wording (G5). */
  readonly retention: HelpTextRetention;
  /** False once this helper has replied on this blocker (G1). */
  readonly canReply: boolean;
  /** False once this helper has offered a call on this blocker (G1). */
  readonly canOfferCall: boolean;
  /** Today in Atlantic time, `YYYY-MM-DD`, from the app's clock: for the call offer's times. */
  readonly today: string;
}

/** Renders the choice, the picked form, and the line that says a send went through. */
export function HelpForms({
  blockerId,
  me,
  contact,
  isSlackLinkAvailable,
  retention,
  canReply,
  canOfferCall,
  today,
}: HelpFormsProps): ReactElement | null {
  // Not in the drafts: neither choice is picked to start with, so neither is favoured (C1).
  const [choice, setChoice] = useState<HelpKind | null>(null);
  const [lastSent, setLastSent] = useState<HelpKind | null>(null);
  const [contactValues, setContactValues] = useState<ContactFormValues>(() =>
    toContactFormValues(contact),
  );

  const choices = HELP_CHOICES.filter((option) =>
    option.value === 'reply' ? canReply : canOfferCall,
  );
  // A kind that has been sent since it was picked is no longer on offer, so its form goes too.
  const openForm = choices.some((option) => option.value === choice) ? choice : null;

  function changeContact(field: keyof ContactFormValues, text: string): void {
    setContactValues((current) => ({ ...current, [field]: text }));
  }

  function pick(kind: HelpKind): void {
    setChoice(kind);
    setLastSent(null);
  }

  function markSent(kind: HelpKind): void {
    setChoice(null);
    setLastSent(kind);
  }

  if (choices.length === 0 && lastSent === null) return null;
  return (
    <Stack gap="4">
      {lastSent !== null && <Notice tone="success">{SENT_MESSAGE[lastSent]}</Notice>}
      {choices.length > 0 && (
        <ChoiceGroup<HelpKind>
          legend={helpCopy.choiceLegend}
          legendHidden
          options={choices}
          value={openForm}
          onChange={pick}
        />
      )}
      {openForm === 'reply' && (
        <ReplyForm
          blockerId={blockerId}
          me={me}
          savedContact={contact}
          contactValues={contactValues}
          onContactChange={changeContact}
          isSlackLinkAvailable={isSlackLinkAvailable}
          retention={retention}
          onSent={() => markSent('reply')}
        />
      )}
      {openForm === 'call' && (
        <CallOfferForm
          blockerId={blockerId}
          me={me}
          savedContact={contact}
          contactValues={contactValues}
          onContactChange={changeContact}
          isSlackLinkAvailable={isSlackLinkAvailable}
          retention={retention}
          today={today}
          onSent={() => markSent('call')}
        />
      )}
    </Stack>
  );
}
