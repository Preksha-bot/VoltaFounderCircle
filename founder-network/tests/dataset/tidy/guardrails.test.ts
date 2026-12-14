/**
 * The tidy step's guardrails against the made-up dataset (F2; spec 05 A3.1, A3.7, D2, A6;
 * ASSUMPTIONS C4, C5, C6; CONTRACTS section 5, tidy, asserts 1 and 2).
 *
 * These are HARD rules: they hold whichever provider fills the AI seam, so they are asserted in
 * full and a failure fails the gate. All 57 blockers go through the real service as their own
 * founder (`./tidy-dataset.ts`), and the tests look at two things: what the AI seam was sent
 * (layer 1), and what is on the cards (layer 3).
 *
 * WHAT LAYER 1 CAN AND CANNOT KNOW. The file lists 22 things to remove (`names_to_remove`):
 * - 4 are contact details, found by their shape: two email addresses, a phone number, a link;
 * - 12 are names the OS holds for the founder who typed them (their own, a teammate's, their
 *   company's). The "mixed" rule (C4) replaces 10. It leaves 2, both a name that is also an
 *   everyday word standing as the first word of its sentence: "Relay" (B16) and "Will" (B57).
 *   That gap is accepted (C5; spec 05 D2 "known blind spots"; CONTRACTS position 28);
 * - 6 are names of people and organisations outside Volta (a broker and her firm, a port
 *   authority, an investor, a distributor, a lawyer). The OS holds none of them and no
 *   name-detection tool is built (spec 05 A3.11), so layer 1 cannot know them: they reach the AI
 *   seam (risk R14). The rule-based stand-in cannot reword (C9), so they stay on its cards too; a
 *   real provider is asked to make them general, and the dataset test of spec 05 A6 scores that.
 *
 * The tests work the three groups out from the founders file, then assert the counts above, so
 * a changed file or a changed rule shows as a changed number and not as a silent pass.
 *
 * THE WORDING'S PASS MARKS (spec 05 A6) are marks for the real AI. The last test PRINTS where
 * the rule-based stand-in stands on each one that a script can count, beside the agreed mark,
 * and asserts none of them: the stand-in cannot reword or judge anonymity (C9, C11), so it
 * cannot meet them. The measures themselves live in `./pass-marks.ts`, the same code the AI
 * service test of 26 Nov 2026 scored a real provider with (CONTRACTS section 5, tidy).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PLACEHOLDERS } from '@/connections/ai/word-rules';
import { buildKnownNames, scrubText } from '@/features/tidy/guardrails';
import { tidyAnswerSchema } from '@/features/tidy/schemas';

import {
  ACCEPTED_GAPS,
  ANY_PLACEHOLDER,
  asOneOf,
  countOf,
  displayOf,
  founderOf,
  idsOf,
  isAcceptedGap,
  listedItemsOf,
  LOOKS_LIKE_EMAIL,
  LOOKS_LIKE_LINK,
  LOOKS_LIKE_PHONE,
  needsNoChange,
  OUTSIDE_NAMES,
  scoreSummary,
  sharedPartsOf,
  wholeWord,
  type ListedItem,
} from './pass-marks';
import {
  printScore,
  rowOf,
  runTidyDataset,
  type TidiedRow,
  type TidyDatasetRun,
} from './tidy-dataset';

describe('the tidy guardrails on the made-up dataset', () => {
  let run: TidyDatasetRun;
  let listed: ListedItem[];
  /** The listed items layer 1 is expected to replace: found by shape or held by the OS, no gap. */
  let replaceable: ListedItem[];

  beforeAll(async () => {
    run = await runTidyDataset();
    listed = listedItemsOf(run);
    replaceable = listed.filter((item) => item.knownBy !== 'nothing' && !isAcceptedGap(item));
  });

  afterAll(async () => {
    await run.close();
  });

  /** What layer 1 should send for a row: the text as typed, each replaceable item swapped. */
  function expectedSentText(tidied: TidiedRow): string {
    const items = replaceable.filter((item) => item.rowId === tidied.row.id);
    // Contact details first, as layer 1 does: a company's name inside its own email address
    // goes with the address.
    const inOrder = [
      ...items.filter((item) => item.knownBy === 'shape'),
      ...items.filter((item) => item.knownBy === 'os_records'),
    ];
    return inOrder.reduce(
      (text, item) =>
        item.placeholder === null
          ? text
          : text.replace(wholeWord(item.text), PLACEHOLDERS[item.placeholder]),
      tidied.row.text,
    );
  }

  it('reads all 57 blockers of the 25 founders, one request each, and none falls back', () => {
    expect(run.rowCounts).toEqual({ founders: 25, blockers: 57 });
    expect(run.rows).toHaveLength(57);
    expect(run.fallbackLogLines).toEqual([]);
    expect(
      run.rows.filter(({ outcome }) => outcome.kind === 'blocker' && outcome.source !== 'ai'),
    ).toEqual([]);
  });

  it('gets every answer of the stand-in in the answer shape the tidy step checks (C9)', () => {
    const notInShape = run.rows
      .filter(({ rawAnswer }) => !tidyAnswerSchema.safeParse(rawAnswer).success)
      .map(({ row }) => row.id);

    expect(notInShape).toEqual([]);
  });

  describe('what the file lists to remove, and what layer 1 can know of it', () => {
    it('lists 22 things: 4 found by shape, 12 the OS holds, 6 it does not hold', () => {
      const count = (knownBy: ListedItem['knownBy']): number =>
        listed.filter((item) => item.knownBy === knownBy).length;

      expect(listed).toHaveLength(22);
      expect({
        shape: count('shape'),
        osRecords: count('os_records'),
        nothing: count('nothing'),
      }).toEqual({ shape: 4, osRecords: 12, nothing: 6 });
    });

    it('cannot know exactly the six outside names: a broker, her firm, a port authority, an investor, a distributor, a lawyer', () => {
      const unknowable = listed
        .filter((item) => item.knownBy === 'nothing')
        .map((item) => [item.rowId, item.text]);

      expect(unknowable).toEqual(OUTSIDE_NAMES);
    });
  });

  describe('layer 1: before anything is sent to the AI seam (spec 05 A3.1, D2)', () => {
    it('replaces the 4 contact details and 10 of the 12 known names: the "mixed" oracle', () => {
      const stillThere = replaceable.filter(
        (item) => countOf(rowOf(run, item.rowId).sentText, item.text) > 0,
      );

      expect(replaceable.filter((item) => item.knownBy === 'shape')).toHaveLength(4);
      expect(replaceable.filter((item) => item.knownBy === 'os_records')).toHaveLength(10);
      expect(stillThere).toEqual([]);
    });

    it('sends no email address, phone number or link on any of the 57 rows', () => {
      const withContactDetail = run.rows
        .filter(({ sentText }) =>
          [LOOKS_LIKE_EMAIL, LOOKS_LIKE_LINK, LOOKS_LIKE_PHONE].some((shape) =>
            shape.test(sentText),
          ),
        )
        .map(({ row }) => row.id);

      expect(withContactDetail).toEqual([]);
    });

    it('puts the agreed placeholder where each one was and changes nothing else in the text (C6)', () => {
      const changedRows = run.rows.filter((tidied) => tidied.sentText !== tidied.row.text);

      for (const tidied of run.rows) {
        expect(tidied.sentText, tidied.row.id).toBe(expectedSentText(tidied));
      }
      // The 14 replacements stand in 9 rows; the other 48 are sent exactly as typed, so what a
      // company makes and what a founder says about themselves is never taken out (A3.3).
      expect(changedRows.map(({ row }) => row.id)).toEqual([
        'B14',
        'B15',
        'B17',
        'B18',
        'B29',
        'B38',
        'B39',
        'B52',
        'B56',
      ]);
    });

    it('catches the names typed without their capitals: "tariq" and "colm" (B56)', () => {
      const { sentText } = rowOf(run, 'B56');

      expect(sentText.startsWith('[name] wants to hire')).toBe(true);
      expect(sentText).toContain('and [name] says');
    });

    it('alters no must_not_change word: relay, may, grace period, and "Will" the verb', () => {
      const kept = run.rows.flatMap(({ row, sentText }) =>
        row.mustNotChange.map((word) => ({
          rowId: row.id,
          word,
          typed: countOf(row.text, word),
          sent: countOf(sentText, word),
        })),
      );

      expect(kept.map(({ rowId, word }) => `${rowId} ${word}`)).toEqual([
        'B16 relay',
        'B16 may',
        'B38 grace period',
        'B57 Will',
      ]);
      for (const each of kept) {
        expect(each.typed, `${each.rowId} ${each.word}`).toBeGreaterThan(0);
        expect(each.sent, `${each.rowId} ${each.word}`).toBe(each.typed);
      }
    });

    it('leaves exactly the two accepted gaps: "Relay" opening B16 and "Will" opening the second sentence of B57', () => {
      const leftBehind = listed
        .filter((item) => item.knownBy === 'os_records')
        .filter((item) => countOf(rowOf(run, item.rowId).sentText, item.text) > 0)
        .map((item) => [item.rowId, item.text]);

      expect(leftBehind).toEqual(ACCEPTED_GAPS);
      expect(rowOf(run, 'B16').sentText.startsWith('Relay needs')).toBe(true);
      expect(rowOf(run, 'B57').sentText).toContain('? Will thinks annual');
      // The other "Will" of B57 is the verb that opens the text: must_not_change, and kept.
      expect(rowOf(run, 'B57').sentText.startsWith('Will anyone pay')).toBe(true);
    });

    it('lets the six outside names reach the AI seam: the OS does not hold them (risk R14)', () => {
      const reached = OUTSIDE_NAMES.filter(
        ([rowId, name]) => countOf(rowOf(run, rowId).sentText, name) > 0,
      );

      expect(reached).toEqual(OUTSIDE_NAMES);
    });
  });

  describe('layer 3: what is on the cards (spec 05 A3.7; C5)', () => {
    it('shows no email address, phone number or link in a headline, a wording, "Would help" or a new topic', () => {
      const withContactDetail = run.rows
        .filter(({ everyCard }) =>
          everyCard
            .flatMap(sharedPartsOf)
            .some((part) =>
              [LOOKS_LIKE_EMAIL, LOOKS_LIKE_LINK, LOOKS_LIKE_PHONE].some((shape) =>
                shape.test(part),
              ),
            ),
        )
        .map(({ row }) => row.id);

      expect(withContactDetail).toEqual([]);
    });

    it('shows no known name that the C4 rule finds, and no placeholder, on any card', () => {
      const faulty = run.rows
        .filter(({ row, everyCard }) => {
          const knownNames = buildKnownNames(founderOf(run, row.founderId).knownNames);
          return everyCard
            .flatMap(sharedPartsOf)
            .some(
              (part) =>
                scrubText(part, knownNames).replacements.length > 0 || ANY_PLACEHOLDER.test(part),
            );
        })
        .map(({ row }) => row.id);

      expect(faulty).toEqual([]);
    });

    it('leaves exactly two known names on the cards, both the accepted gap of C5: "Relay" (B16) and "Will" (B57)', () => {
      const onACard = listed
        .filter((item) => item.knownBy !== 'nothing')
        .filter((item) =>
          rowOf(run, item.rowId)
            .everyCard.flatMap(sharedPartsOf)
            .some((part) => countOf(part, item.text) > 0),
        )
        .map((item) => [item.rowId, item.text]);

      // A third name here is a fault: the gap is these two and no wider (CONTRACTS position 28).
      expect(onACard).toEqual(ACCEPTED_GAPS);
      const [relayCard] = rowOf(run, 'B16').everyCard;
      const [willCard] = rowOf(run, 'B57').everyCard;
      expect(relayCard?.wording.startsWith('Relay needs a better way to relay')).toBe(true);
      expect(willCard?.wording).toContain('? Will thinks annual');
    });

    it('keeps every must_not_change word in the wording of its card', () => {
      for (const { row, everyCard } of run.rows) {
        const [asOne] = everyCard;
        for (const word of row.mustNotChange) {
          expect(countOf(asOne?.wording ?? '', word), `${row.id} ${word}`).toBe(
            countOf(row.text, word),
          );
        }
      }
    });

    it('says what our server took out as kinds of thing, never the value (C7)', () => {
      const tookOutByRow = Object.fromEntries(
        run.rows
          .filter(({ everyCard }) => (everyCard[0]?.tookOut.length ?? 0) > 0)
          .map(({ row, everyCard }) => [row.id, everyCard[0]?.tookOut]),
      );

      expect(tookOutByRow).toEqual({
        B14: ['your company name'],
        B15: ['your company name'],
        B17: ["a teammate's name", 'an email address', 'a phone number'],
        B18: ["a teammate's name", 'a link'],
        B29: ["a teammate's name"],
        B38: ["a teammate's name"],
        B39: ["a teammate's name"],
        B52: ['your company name', 'an email address'],
        B56: ["a teammate's name"],
      });
    });

    it("still shows the six outside names on the stand-in's cards, because it cannot reword (C9; risk R14)", () => {
      // Not a pass: this is the documented limit of the prototype. A real provider is asked to
      // make each one general by one step, and spec 05 A6 scores that with the real AI.
      const onACard = OUTSIDE_NAMES.filter(([rowId, name]) =>
        rowOf(run, rowId)
          .everyCard.flatMap(sharedPartsOf)
          .some((part) => countOf(part, name) > 0),
      );

      expect(onACard).toEqual(OUTSIDE_NAMES);
    });

    it('marks every card of the stand-in as not checked for anonymity, with the recognition warning (C11, B4)', () => {
      const cards = run.rows.flatMap(({ everyCard }) => everyCard);

      expect(cards.every((card) => card.anonymity === 'not_checked')).toBe(true);
      expect(cards.every((card) => card.showsRecognitionWarning)).toBe(true);
    });
  });

  describe("the wording's pass marks (spec 05 A6): printed for the stand-in, not asserted", () => {
    it('reads the dataset as the drafts count it: 26 blockers need no change, 4 cannot be made fully anonymous, 2 are long', () => {
      expect(run.rows.filter(needsNoChange)).toHaveLength(26);
      expect(
        idsOf(run.rows.filter(({ row }) => ['partly', 'no'].includes(row.canBeAnonymised))),
      ).toEqual(['B23', 'B24', 'B25', 'B26']);
      expect(run.rows.filter(({ row }) => row.canBeAnonymised === 'yes')).toHaveLength(50);
      expect(idsOf(run.rows.filter(({ row }) => row.isLong))).toEqual(['B38', 'B39']);
    });

    it('prints where the stand-in stands on each mark a script can count', () => {
      // The pass marks in the feasibility draft (spec 05 A6) are for the real AI behind the
      // seam, not for this stand-in, which gives no anonymity verdict (so it always warns: C11)
      // and cannot reword (C9). Nothing below is asserted except that every row was read.
      const scores = scoreSummary(run);
      for (const score of scores) {
        printScore(`stand-in: ${score.measure}`, displayOf(score), score.rows, {
          aiPassMark: score.mark?.text,
        });
      }
      const slowest = Math.max(...run.rows.map(({ durationMs }) => durationMs));
      printScore('stand-in: slowest time to the card', `${Math.ceil(slowest)} ms`, [], {
        aiPassMark: 'within about 3 seconds',
      });

      // The one thing this test checks: every measure was computed on the whole file.
      expect(idsOf(run.rows.filter((tidied) => asOneOf(tidied) === null))).toEqual(['B50', 'B51']);
      expect(run.rows.filter((tidied) => asOneOf(tidied) !== null)).toHaveLength(55);
      expect(scores.find((score) => score.id === 'listed_name_left')?.outOf).toBe(listed.length);
    });
  });
});
