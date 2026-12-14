/**
 * The matching rule against the made-up dataset: WHO it offers (F7; spec 06 M2 to M4; spec 09
 * Part C, (d) 5).
 *
 * The blockers file says, for every blocker, who the agreed topic rule would offer:
 * `topic_rule_strong` (same specific topic) and `topic_rule_partial` (another specific topic
 * under the same broad topic), each in the order solved, replied, tapped, then founder id, with
 * the asker's own company left out. These tests feed `planAsksForWeek` the dataset's founders,
 * been-there records and reference topics, and let it work through its whole list for each
 * blocker: one founder a weekly run and two a calendar month (E1, E4; Laura 20 Nov, L3), week
 * after week, with nobody ever saying "I can help" (`askAlone`). What it asked, and in which
 * order, is compared with the two columns.
 *
 * The columns follow each row's `expected_topic` on the 39 reference topics (spec 09 O13,
 * reading (a): "score against the file as it is"). Two rows are inconsistent with the file's own
 * new-topic groups under that reading; they are named below, by id, with what the other reading
 * would give.
 */

import { beforeAll, describe, expect, it, vi } from 'vitest';

import {
  askAlone,
  loadMatchingDataset,
  toBlocker,
  toFileEntry,
  type DatasetCase,
  type MatchingDataset,
} from './matching-dataset';

// The rule reads no setting. The settings feature is another builder's, so it is replaced here
// and must not be reached (CONTRACTS section 0, rule 3).
vi.mock('@/features/settings', () => ({
  listDigestPreferencesForJob: () => {
    throw new Error('The matching rule must not read the settings.');
  },
}));

/**
 * Spec 09 O13: the rows the file scores OUTSIDE their new-topic group. `new_topic_group` says B19
 * belongs with B10 and B14 (N1, "HR, payroll and benefits") and B42 with part 1 of B31 (N2,
 * "Expanding into the US"), but their `expected_topic` is "Something else", so their
 * `topic_rule_…` columns say "nobody" while their group-mates' columns name a founder.
 */
const ROWS_SCORED_OUTSIDE_THEIR_GROUP = ['B19', 'B42'];

/** The rule's two lists for one blocker, written the way the file writes them. */
interface RuleLists {
  readonly strong: string[];
  readonly partial: string[];
}

describe('the topic rule on the made-up dataset: who it offers', () => {
  let dataset: MatchingDataset;

  beforeAll(async () => {
    dataset = await loadMatchingDataset();
  });

  /** Who the rule asks about one case, on the 39 reference topics, as the file's two lists. */
  function ruleListsFor(datasetCase: DatasetCase, topicId?: string): RuleLists {
    const blocker = toBlocker(dataset, datasetCase, topicId === undefined ? {} : { topicId });
    const { everyRun } = askAlone(dataset, blocker, dataset.referenceTopics);
    const entriesOf = (matchKind: 'strong' | 'partial'): string[] =>
      everyRun
        .filter((ask) => ask.reason.matchKind === matchKind)
        .map((ask) => toFileEntry(dataset, ask));
    return { strong: entriesOf('strong'), partial: entriesOf('partial') };
  }

  function caseOfRow(rowId: string): DatasetCase {
    const found = dataset.cases.find((each) => each.rowId === rowId && !each.isSplitHalf);
    if (found === undefined) throw new Error(`The dataset has no one-problem row ${rowId}.`);
    return found;
  }

  it('reads the files the topic_rule columns were worked out from (they need regenerating if these change)', () => {
    expect(dataset.rowCounts).toEqual({ founders: 25, topics: 39, beenThere: 40, blockers: 57 });
    expect(dataset.notABlockerRowIds).toEqual(['B50', 'B51', 'B53']);
    // 54 real blockers; the 4 two-problem rows are two cards each.
    expect(dataset.cases).toHaveLength(58);
    expect(dataset.cases.filter((each) => each.isSplitHalf)).toHaveLength(8);
  });

  it("gives the file's strong list for every blocker and half: same founders, same order", () => {
    const differences = dataset.cases.flatMap((datasetCase) => {
      const { strong } = ruleListsFor(datasetCase);
      return differenceBetween(datasetCase.label, strong, datasetCase.fileStrong);
    });

    expect(differences).toEqual([]);
  });

  it("gives the file's partial list for every blocker and half: same founders, same order", () => {
    const differences = dataset.cases.flatMap((datasetCase) => {
      const { partial } = ruleListsFor(datasetCase);
      return differenceBetween(datasetCase.label, partial, datasetCase.filePartial);
    });

    expect(differences).toEqual([]);
  });

  it('asks strong matches before partial ones, and never the same founder twice (E4)', () => {
    for (const datasetCase of dataset.cases) {
      const { everyRun } = askAlone(
        dataset,
        toBlocker(dataset, datasetCase),
        dataset.referenceTopics,
      );
      const kinds = everyRun.map((ask) => ask.reason.matchKind);
      const helperIds = everyRun.map((ask) => ask.helperId);

      const strongCount = kinds.filter((kind) => kind === 'strong').length;

      expect(kinds.slice(strongCount), datasetCase.label).not.toContain('strong');
      expect(new Set(helperIds).size, datasetCase.label).toBe(helperIds.length);
    }
  });

  describe('the rows the file scores outside their new-topic group (spec 09 O13)', () => {
    it('are B19 and B42, and no other row of a group', () => {
      const catchAllIds = new Set(
        dataset.referenceTopics.filter((topic) => topic.isCatchAll).map((topic) => topic.id),
      );
      const groupedUnderCatchAll = dataset.cases
        .filter((each) => each.newTopicGroup !== '' && catchAllIds.has(each.topicId ?? ''))
        .map((each) => each.label);

      expect(groupedUnderCatchAll).toEqual(ROWS_SCORED_OUTSIDE_THEIR_GROUP);
    });

    it('B19 gets nobody as the file has it, but five partial matches under the topic of its group (N1)', () => {
      const b19 = caseOfRow('B19');

      expect(ruleListsFor(b19)).toEqual({ strong: [], partial: [] });
      // B10 and B14, the rest of N1, are filed under "choosing-tools". B19's own co-founder is the
      // one strong match there and is left out (spec 06 M3), so only the partial list changes.
      expect(caseOfRow('B10').topicId).toBe('choosing-tools');
      expect(caseOfRow('B14').topicId).toBe('choosing-tools');
      expect(ruleListsFor(b19, 'choosing-tools')).toEqual({
        strong: [],
        partial: [
          'F02 Theo Marchand (solved)',
          'F13 Arjun Sethi (solved)',
          'F19 Kiran Desai (replied)',
          'F15 Leah Morin (tapped)',
          'F17 Felix Arsenault (tapped)',
        ],
      });
    });

    it('B42 gets nobody as the file has it, but the founder a person would accept under the topic of its group (N2)', () => {
      const b42 = caseOfRow('B42');
      const restOfGroup = dataset.cases.find((each) => each.label === 'B31 part 1');

      expect(ruleListsFor(b42)).toEqual({ strong: [], partial: [] });
      expect(restOfGroup).toMatchObject({ newTopicGroup: 'N2', topicId: 'incorporation-equity' });
      expect(b42.wouldAccept).toEqual(['F22']);
      expect(ruleListsFor(b42, 'incorporation-equity')).toEqual({
        strong: ['F22 Sofia Martel (solved)'],
        partial: ['F14 Tomasz Nowak (tapped)'],
      });
    });
  });
});

/**
 * Compares one list of the rule with the file's.
 *
 * @returns nothing when they are the same, or one line naming the blocker and both lists, so a
 *   failure shows every blocker that differs at once.
 */
function differenceBetween(
  label: string,
  fromRule: readonly string[],
  inFile: readonly string[],
): string[] {
  const isSame =
    fromRule.length === inFile.length && fromRule.every((entry, index) => entry === inFile[index]);
  if (isSame) return [];
  return [`${label}: the rule gives [${fromRule.join('; ')}], the file [${inFile.join('; ')}]`];
}
