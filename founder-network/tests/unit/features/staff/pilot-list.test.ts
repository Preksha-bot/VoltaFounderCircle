/**
 * The pilot list as the dashboard shows it: its order, and which founders the page can offer to
 * add (F14; ASSUMPTIONS I3). Made-up data only.
 */

import { describe, expect, it } from 'vitest';

import {
  daysAgo,
  MEI,
  PRIYA,
  SAM,
  staffRow,
  staffView,
} from '../../../integration/staff/staff-rows';

import { staffCopy } from '@/features/staff/copy';
import { createNameBook } from '@/features/staff/dashboard-view';
import { foundersOffPilotList, toPilotMembers } from '@/features/staff/pilot-list';
import type { PilotMember } from '@/features/staff/types';

const BOOK = createNameBook({
  founders: [
    { personId: 'p-zoe', companyId: 'c-zebra', fullName: 'Zoe Arsenault' },
    { personId: 'p-ben', companyId: 'c-alewife', fullName: 'Ben Comeau' },
    { personId: 'p-ada', companyId: 'c-alewife', fullName: 'Ada LeBlanc' },
  ],
  companies: [
    { companyId: 'c-zebra', name: 'Zebra Mussel Labs' },
    { companyId: 'c-alewife', name: 'Alewife Analytics' },
  ],
  unknownFounder: 'A founder no longer here',
  unknownCompany: 'Unknown company',
});

describe('toPilotMembers', () => {
  it('names each founder and lists them by company name, then by name', () => {
    const members = toPilotMembers(
      [
        { personId: 'p-zoe', addedAt: daysAgo(9) },
        { personId: 'p-ben', addedAt: daysAgo(8) },
        { personId: 'p-ada', addedAt: daysAgo(7) },
      ],
      BOOK,
    );

    expect(members.map((member) => member.founder.fullName)).toEqual([
      'Ada LeBlanc',
      'Ben Comeau',
      'Zoe Arsenault',
    ]);
    expect(members[0]).toEqual({
      founder: { personId: 'p-ada', fullName: 'Ada LeBlanc', companyName: 'Alewife Analytics' },
      addedAt: daysAgo(7),
    });
  });

  it('keeps a row for a founder the Founder OS no longer knows, under the fallback names', () => {
    const [member] = toPilotMembers([{ personId: 'p-gone', addedAt: daysAgo(1) }], BOOK);

    expect(member?.founder).toEqual({
      personId: 'p-gone',
      fullName: 'A founder no longer here',
      companyName: 'Unknown company',
    });
  });
});

describe('foundersOffPilotList', () => {
  const onTheList: PilotMember[] = [{ founder: MEI, addedAt: daysAgo(30) }];
  const view = staffView([
    staffRow({
      asker: MEI,
      help: [
        { kind: 'reply', helper: SAM, sentAt: daysAgo(2), helpedAt: null, talkMoreAt: null },
        {
          kind: 'call_offer',
          helper: PRIYA,
          sentAt: daysAgo(1),
          bookingTappedAt: null,
          didTalkAnswer: null,
        },
      ],
    }),
    staffRow({ asker: SAM }),
  ]);

  it('lists the founders the dashboard names who are not on the list, each once, by company', () => {
    expect(foundersOffPilotList(view, onTheList)).toEqual([PRIYA, SAM]);
  });

  it('does not offer a founder the Founder OS no longer knows: putting them on the list always fails', () => {
    // As the services build it: the fallback names come from the feature's copy.
    const book = createNameBook({
      founders: [],
      companies: [{ companyId: 'c-brightwater', name: 'Brightwater AI' }],
      unknownFounder: staffCopy.unknownFounder,
      unknownCompany: staffCopy.unknownCompany,
    });
    const goneAsker = book.askerOf({ founderId: 'p-gone-asker', companyId: 'c-brightwater' });
    const goneHelper = book.identityOf('p-gone-helper');
    const withGoneFounders = staffView([
      staffRow({
        asker: goneAsker,
        help: [
          {
            kind: 'reply',
            helper: goneHelper,
            sentAt: daysAgo(2),
            helpedAt: null,
            talkMoreAt: null,
          },
        ],
      }),
      staffRow({ asker: SAM }),
    ]);

    expect(foundersOffPilotList(withGoneFounders, onTheList)).toEqual([SAM]);
  });

  it('lists nobody when everyone the dashboard names is on the list', () => {
    const everyone = [MEI, SAM, PRIYA].map((founder) => ({ founder, addedAt: daysAgo(30) }));

    expect(foundersOffPilotList(view, everyone)).toEqual([]);
  });
});
