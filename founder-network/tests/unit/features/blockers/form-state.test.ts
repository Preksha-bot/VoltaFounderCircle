/**
 * The open page's state before the cards: boxes, and the status picked on each open blocker
 * (spec 02 A1; spec 01 B-7 to B-9; spec 08 S9; F11).
 */

import { describe, expect, it } from 'vitest';

import {
  closingBlockerIds,
  draftsOfOpenBlockers,
  filledBoxes,
  hasEveryRequiredTap,
  hostAnswersOf,
  newBlockerBox,
  newStatusDraft,
  toStatusTapInput,
  toStatusTapInputs,
  withBoxText,
  type MakeId,
  type StatusDraft,
} from '@/features/blockers/form-state';

/** Ids in a known order, so a test can say which id went where. */
function countingIds(): MakeId {
  let next = 0;
  return () => {
    next += 1;
    return `id-${next}`;
  };
}

function draft(overrides: Partial<StatusDraft> = {}): StatusDraft {
  return { ...newStatusDraft('blocker-1', () => 'tap-1'), ...overrides };
}

describe('the "Anything new?" boxes', () => {
  it('gives a new box its own id and the ids its blockers would be saved under', () => {
    const box = newBlockerBox(countingIds());

    expect(box).toEqual({
      boxId: 'id-1',
      text: '',
      cardIds: { whole: 'id-2', first: 'id-3', second: 'id-4' },
    });
  });

  it('keeps a box’s ids when its text changes, so a second press makes no copy', () => {
    const makeId = countingIds();
    const boxes = [newBlockerBox(makeId), newBlockerBox(makeId)];

    const [first, second] = withBoxText(boxes, 'id-1', 'Our pilot customer went quiet.');

    expect(first).toEqual({ ...boxes[0], text: 'Our pilot customer went quiet.' });
    expect(second).toBe(boxes[1]);
  });

  it('never sends an empty box', () => {
    const makeId = countingIds();
    const boxes = withBoxText([newBlockerBox(makeId), newBlockerBox(makeId)], 'id-5', '   \n ');

    expect(filledBoxes(withBoxText(boxes, 'id-1', 'Stuck on pricing.'))).toHaveLength(1);
    expect(filledBoxes(boxes)).toEqual([]);
  });
});

describe('a status picked on an open blocker', () => {
  it('sends no tap for a blocker that was given no status', () => {
    expect(toStatusTapInput(draft())).toBeNull();
    expect(toStatusTapInputs([draft(), draft({ blockerId: 'blocker-2' })])).toEqual([]);
  });

  it('sends "Still stuck" with no outcome, whatever was typed before', () => {
    const tap = toStatusTapInput(
      draft({ status: 'still_stuck', whatHelped: 'A call with a founder', share: 'share' }),
    );

    expect(tap).toEqual({
      blockerId: 'blocker-1',
      status: 'still_stuck',
      tapId: 'tap-1',
      outcome: null,
    });
  });

  it('shares the "What helped?" line only when it was written and the founder said so', () => {
    const shared = toStatusTapInput(
      draft({
        status: 'solved',
        whatHelped: '  Booked 15 minutes with procurement. ',
        share: 'share',
      }),
    );
    const kept = toStatusTapInput(
      draft({ status: 'solved', whatHelped: 'Booked 15 minutes.', share: 'keep' }),
    );
    const unanswered = toStatusTapInput(draft({ status: 'solved', whatHelped: 'Booked.' }));
    const blank = toStatusTapInput(draft({ status: 'solved', whatHelped: '   ', share: 'share' }));

    expect(shared?.outcome).toEqual({
      helpedByPersonId: null,
      whatHelped: 'Booked 15 minutes with procurement.',
      shareWhatHelped: true,
    });
    expect(kept?.outcome?.shareWhatHelped).toBe(false);
    expect(unanswered?.outcome?.shareWhatHelped).toBe(false);
    expect(blank?.outcome).toEqual({
      helpedByPersonId: null,
      whatHelped: null,
      shareWhatHelped: false,
    });
  });

  it('names who helped only with "Solved with a founder’s help"', () => {
    const helped = toStatusTapInput(
      draft({ status: 'solved_with_help', helpedByPersonId: 'helper-1' }),
    );
    const alone = toStatusTapInput(draft({ status: 'solved', helpedByPersonId: 'helper-1' }));

    expect(helped?.outcome?.helpedByPersonId).toBe('helper-1');
    expect(alone?.outcome?.helpedByPersonId).toBeNull();
  });

  it('drops the "What helped?" line with "No longer a priority"', () => {
    const tap = toStatusTapInput(
      draft({
        status: 'no_longer_priority',
        whatHelped: 'We changed direction.',
        share: 'share',
        helpedByPersonId: 'helper-1',
      }),
    );

    expect(tap?.outcome).toEqual({
      helpedByPersonId: null,
      whatHelped: null,
      shareWhatHelped: false,
    });
  });

  it('counts only a final status as closing a blocker', () => {
    const drafts = [
      draft({ blockerId: 'a', status: 'still_stuck' }),
      draft({ blockerId: 'b', status: 'solved' }),
      draft({ blockerId: 'c' }),
      draft({ blockerId: 'd', status: 'no_longer_priority' }),
    ];

    expect(closingBlockerIds(drafts)).toEqual(['b', 'd']);
  });

  it('asks for a status on every open blocker that needs one, and on no other', () => {
    const openBlockers = [
      { blockerId: 'a', needsStatusTap: true },
      { blockerId: 'b', needsStatusTap: false },
    ];

    expect(hasEveryRequiredTap(openBlockers, [draft({ blockerId: 'a' })])).toBe(false);
    expect(
      hasEveryRequiredTap(openBlockers, [draft({ blockerId: 'a', status: 'still_stuck' })]),
    ).toBe(true);
    expect(hasEveryRequiredTap([], [])).toBe(true);
  });

  it('builds no status tap, and frees no slot, for a blocker a co-founder closed or took down while the form was open', () => {
    // Made when the form opened: "Still stuck" on a, a final status on b, nothing on c.
    const drafts = [
      draft({ blockerId: 'a', tapId: 'tap-a', status: 'still_stuck' }),
      draft({ blockerId: 'b', tapId: 'tap-b', status: 'solved' }),
      draft({ blockerId: 'c', tapId: 'tap-c' }),
    ];
    // The form's view after it was rendered again: a and b have left it.
    const stillOpen = draftsOfOpenBlockers(drafts, [{ blockerId: 'c' }]);

    expect(stillOpen).toEqual([drafts[2]]);
    expect(toStatusTapInputs(stillOpen)).toEqual([]);
    expect(closingBlockerIds(stillOpen)).toEqual([]);
  });

  it('keeps every draft, as it is, while each blocker is still open', () => {
    const drafts = [
      draft({ blockerId: 'a', tapId: 'tap-a', status: 'still_stuck' }),
      draft({ blockerId: 'b', tapId: 'tap-b', status: 'solved', whatHelped: 'A warm intro.' }),
    ];

    const stillOpen = draftsOfOpenBlockers(drafts, [{ blockerId: 'b' }, { blockerId: 'a' }]);

    expect(stillOpen).toEqual(drafts);
    expect(toStatusTapInputs(stillOpen).map((tap) => [tap.blockerId, tap.tapId])).toEqual([
      ['a', 'tap-a'],
      ['b', 'tap-b'],
    ]);
  });
});

describe("the host form's own answers", () => {
  it('passes on every named text answer of the host form, by name', () => {
    const formData = new FormData();
    formData.set('went_well', 'Two pilots signed.');
    formData.set('working_on_next', '');

    expect(hostAnswersOf(formData)).toEqual({
      went_well: 'Two pilots signed.',
      working_on_next: '',
    });
  });

  it('never passes on a field of the blocker section as an answer', () => {
    // Privacy rule 5: nothing of an unfinished blocker may travel as an "answer".
    const formData = new FormData();
    formData.set('went_well', 'Two pilots signed.');
    formData.set('network-blocker-1', 'An unfinished blocker.');

    expect(hostAnswersOf(formData)).toEqual({ went_well: 'Two pilots signed.' });
  });

  it('leaves out anything that is not text', () => {
    const formData = new FormData();
    formData.set('attachment', new Blob(['made up']), 'made-up.txt');

    expect(hostAnswersOf(formData)).toEqual({});
  });
});
