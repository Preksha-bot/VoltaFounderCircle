/**
 * One labelled group of board cards: "You've been there", or "Newest first" (spec 03 R19, R20,
 * B2).
 *
 * The cards arrive already ordered (newest day first, then by id: F1, G16) and are rendered in
 * that order. A Server Component.
 */

import type { ReactElement } from 'react';

import { SectionHeading, Stack } from '@/ui';

import type { SharedBlockerCard } from '../types';

import { BoardCardItem } from './BoardCardItem';

/** Props of `BoardCardGroup`. */
export interface BoardCardGroupProps {
  /** The small label over the group. */
  readonly label: string;
  /** The group's cards, in the order to show them. Not empty. */
  readonly cards: readonly SharedBlockerCard[];
  /** True for the "You've been there" group: its cards have no second button (spec 03 R26). */
  readonly isBeenThere: boolean;
  /** The present instant, from `ctx.clock.now()`. */
  readonly now: Date;
}

/** Renders the group's label and its cards as a list. */
export function BoardCardGroup({
  label,
  cards,
  isBeenThere,
  now,
}: BoardCardGroupProps): ReactElement {
  return (
    <Stack gap="2">
      <SectionHeading level={2} variant="label">
        {label}
      </SectionHeading>
      <Stack as="ul" gap="2h">
        {cards.map((card) => (
          <BoardCardItem key={card.blockerId} card={card} isBeenThere={isBeenThere} now={now} />
        ))}
      </Stack>
    </Stack>
  );
}
