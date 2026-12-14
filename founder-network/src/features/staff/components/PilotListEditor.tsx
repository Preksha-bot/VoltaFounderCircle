'use client';

/**
 * The two lists of the dashboard's pilot section, their buttons and the search above them:
 * "Remove" beside a founder who is on the pilot list, "Put on the list" beside one who is not
 * (F14; spec 08 H5; ASSUMPTIONS I3, I6).
 *
 * A Client Component because it shows that a change is being saved and, when it fails, why,
 * because it remembers who was removed during this visit, so a removal made by mistake can be
 * undone at once, and because it holds what is typed in the search box. It is the smallest part
 * of the pilot section that needs state. Its props are plain strings.
 *
 * The search (I6; Preksha, 11 Dec): one box narrows both lists as it is typed in, by a founder's
 * name or company (`../pilot-search.ts`). Nothing is sent and the page does not reload. A line
 * under the box, announced as it changes, says how many founders are shown. The buttons work on
 * the narrowed rows, and a change keeps what was typed: the typed words live here, and a save
 * only hands this component new lists.
 *
 * One tap, no confirm (standards, section 5): the opposite button undoes either change, and
 * nothing a founder posted is deleted.
 */

import { useRef, useState, useTransition, type ReactElement } from 'react';

import { Button, EmptyState, InlineMessage, SectionHeading, Stack, Text, TextInput } from '@/ui';

import { setPilotMembershipAction } from '../actions';
import { staffCopy } from '../copy';
import { foundersToOffer } from '../pilot-offers';
import { filterPilotFounders, isPilotSearchNarrowed } from '../pilot-search';

import { PilotFounderList, type PilotListButtonWording } from './PilotFounderList';

/** One founder as the editor is handed them. */
export interface PilotEditorFounder {
  /** The founder's sign-in id. */
  readonly personId: string;
  readonly fullName: string;
  /** The founder's company: with the name, what the search box reads. */
  readonly companyName: string;
  /** The small line under the name: the company, and for a member since when they are on. */
  readonly detail: string;
}

/** Props of `PilotListEditor`. */
export interface PilotListEditorProps {
  /** The founders on the pilot list, in the order the page lists them. */
  readonly members: readonly PilotEditorFounder[];
  /** The founders the page names who are not on the list. */
  readonly offTheList: readonly PilotEditorFounder[];
}

const copy = staffCopy.pilot;

const REMOVE_BUTTON: PilotListButtonWording = {
  label: copy.remove,
  pendingLabel: copy.removing,
  accessibleLabel: copy.removeLabel,
};

const ADD_BUTTON: PilotListButtonWording = {
  label: copy.add,
  pendingLabel: copy.adding,
  accessibleLabel: copy.addLabel,
};

/**
 * Renders the search box, the pilot list with "Remove" on each row and, under it, the founders
 * who can be put on the list. A change that fails keeps both lists as they were and shows the
 * message.
 */
export function PilotListEditor({ members, offTheList }: PilotListEditorProps): ReactElement {
  const [isSaving, startSaving] = useTransition();
  const [savingPersonId, setSavingPersonId] = useState<string | null>(null);
  const [removedThisVisit, setRemovedThisVisit] = useState<readonly PilotEditorFounder[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const searchBox = useRef<HTMLInputElement>(null);

  function save(founder: PilotEditorFounder, isOnPilot: boolean): void {
    setErrorMessage(null);
    setSavingPersonId(founder.personId);
    startSaving(async () => {
      try {
        const result = await setPilotMembershipAction({ personId: founder.personId, isOnPilot });
        if (!result.ok) setErrorMessage(result.error.message);
        else if (!isOnPilot) setRemovedThisVisit((removed) => [...removed, founder]);
      } catch {
        // The request itself did not get through (offline, the server restarting).
        setErrorMessage(copy.failed);
      }
    });
  }

  function clearSearch(): void {
    setTyped('');
    // The button that was pressed leaves the page with its message: focus goes to the box.
    searchBox.current?.focus();
  }

  const offered = foundersToOffer(offTheList, removedThisVisit, members);
  const founderCount = members.length + offered.length;
  const shownMembers = filterPilotFounders(members, typed);
  const shownOffered = filterPilotFounders(offered, typed);
  const shownCount = shownMembers.length + shownOffered.length;
  const isNarrowed = isPilotSearchNarrowed(typed);

  return (
    <Stack gap="4">
      {founderCount > 0 && (
        <Stack gap="2">
          <div role="search" aria-label={copy.heading}>
            <TextInput
              ref={searchBox}
              label={copy.searchLabel}
              type="search"
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.currentTarget.value)}
            />
          </div>
          <div role="status">
            <Text size="sm" tone="muted">
              {isNarrowed
                ? copy.foundersShown(shownCount, founderCount)
                : copy.founderCount(founderCount)}
            </Text>
          </div>
        </Stack>
      )}
      {founderCount > 0 && shownCount === 0 && (
        <EmptyState
          title={copy.noneFoundTitle}
          action={<Button onClick={clearSearch}>{copy.clearSearch}</Button>}
        >
          {copy.noneFoundText}
        </EmptyState>
      )}
      {members.length === 0 && <EmptyState title={copy.empty} />}
      <PilotFounderList
        founders={shownMembers}
        wording={REMOVE_BUTTON}
        savingPersonId={isSaving ? savingPersonId : null}
        onPress={(founder) => save(founder, false)}
      />
      {members.length > 0 && shownMembers.length === 0 && shownOffered.length > 0 && (
        <Text size="sm" tone="muted">
          {copy.noMemberFound}
        </Text>
      )}
      {errorMessage !== null && <InlineMessage tone="error">{errorMessage}</InlineMessage>}
      <Stack gap="2">
        <SectionHeading level={3} variant="label">
          {copy.offListHeading}
        </SectionHeading>
        <Text size="sm" tone="muted">
          {copy.offListNote}
        </Text>
        <PilotFounderList
          founders={shownOffered}
          wording={ADD_BUTTON}
          savingPersonId={isSaving ? savingPersonId : null}
          onPress={(founder) => save(founder, true)}
        />
        <Text size="xs" tone="muted">
          {copy.offListLimit}
        </Text>
      </Stack>
    </Stack>
  );
}
