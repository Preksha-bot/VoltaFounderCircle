/**
 * Tests for the hand-off links and the ready-written messages (spec 07 A2.3 to A2.6, D4; spec 04
 * "Copied message"; ASSUMPTIONS G11, G14), and for a hand-off that holds only what the helper
 * shared (the owner's change of 11 Dec).
 */

import { describe, expect, it } from 'vitest';

import {
  buildMailtoUrl,
  buildSlackUrl,
  noTimeWorksHandOff,
  talkMoreHandOff,
  typedTimeHandOff,
  type HandOffContext,
} from '@/features/help/hand-off';
import type { HandOff } from '@/features/help/types';

const CONTEXT: HandOffContext = {
  helper: { personId: 'helper-1', fullName: 'Mei Tanaka', companyName: 'Lumen Health' },
  contact: { emailAddress: 'mei@lumen.example', slackMemberId: 'U1H63D8SZ' },
  slackTeamId: 'T0VOLTA01',
  asker: { fullName: 'Sam Okafor', companyName: 'Brightwater AI' },
};

/** The hand-off, for a test whose helper shared something it can be built from. */
function built(handOff: HandOff | null): HandOff {
  if (handOff === null) throw new Error('Expected a hand-off.');
  return handOff;
}

/** The hand-off's email link, for a test whose helper shared their address. */
function emailLinkOf(handOff: HandOff): URL {
  if (handOff.mailtoUrl === null) throw new Error('Expected an email link.');
  return new URL(handOff.mailtoUrl);
}

describe('buildMailtoUrl', () => {
  it('fills in the address, the subject and the message', () => {
    const link = new URL(buildMailtoUrl('mei@lumen.example', 'A call', 'Hi Mei, Tue 2 pm works.'));

    expect(link.protocol).toBe('mailto:');
    expect(link.pathname).toBe('mei@lumen.example');
    expect(link.searchParams.get('subject')).toBe('A call');
    expect(link.searchParams.get('body')).toBe('Hi Mei, Tue 2 pm works.');
  });

  it('writes a space as %20, never as a plus sign', () => {
    const link = buildMailtoUrl('mei@lumen.example', 'A call', 'Tue 2 pm');

    expect(link).toBe('mailto:mei@lumen.example?subject=A%20call&body=Tue%202%20pm');
  });

  it('encodes the characters that would end the subject or start another header', () => {
    const link = buildMailtoUrl('mei@lumen.example', 'Q&A?', 'Cost = 100% & more #1');

    expect(link).toBe(
      'mailto:mei@lumen.example?subject=Q%26A%3F&body=Cost%20%3D%20100%25%20%26%20more%20%231',
    );
  });

  it('writes a line break as %0D%0A, whichever way it was typed', () => {
    const link = buildMailtoUrl('mei@lumen.example', 'S', 'one\ntwo\r\nthree\rfour');

    expect(link.endsWith('body=one%0D%0Atwo%0D%0Athree%0D%0Afour')).toBe(true);
  });

  it('keeps an address from adding a recipient or a header of its own', () => {
    const link = buildMailtoUrl('mei@lumen.example?cc=other@x.example,more@x.example', 'S', 'B');

    expect(link).toBe(
      'mailto:mei%40lumen.example%3Fcc%3Dother%40x.example%2Cmore@x.example?subject=S&body=B',
    );
    expect(new URL(link).searchParams.has('cc')).toBe(false);
  });

  it('keeps names that are not plain ASCII readable by the mail app', () => {
    const link = new URL(buildMailtoUrl('zoë@lumen.example', 'S', 'Hi Zoë, “Tue” works.'));

    expect(link.searchParams.get('body')).toBe('Hi Zoë, “Tue” works.');
  });
});

describe('buildSlackUrl', () => {
  it('builds the direct-message link from the two IDs', () => {
    expect(buildSlackUrl('T0VOLTA01', 'U1H63D8SZ')).toBe(
      'slack://user?team=T0VOLTA01&id=U1H63D8SZ',
    );
  });

  it('gives no link without a member ID', () => {
    expect(buildSlackUrl('T0VOLTA01', null)).toBeNull();
  });

  it('gives no link without a workspace ID', () => {
    expect(buildSlackUrl(null, 'U1H63D8SZ')).toBeNull();
  });
});

describe('typedTimeHandOff', () => {
  it('words the message exactly as the drafts give it', () => {
    const handOff = built(typedTimeHandOff(CONTEXT, 'Tuesday at 2 pm'));

    expect(handOff.message).toBe('Hi Mei, Tuesday at 2 pm works for me. Sam, Brightwater AI.');
  });

  it('carries the same message in the email link, and the details as text', () => {
    const handOff = built(typedTimeHandOff(CONTEXT, 'Tue 2 pm'));

    expect(emailLinkOf(handOff).searchParams.get('body')).toBe(handOff.message);
    expect(handOff).toMatchObject({
      helper: CONTEXT.helper,
      helperFirstName: 'Mei',
      emailAddress: 'mei@lumen.example',
      slackUrl: 'slack://user?team=T0VOLTA01&id=U1H63D8SZ',
    });
  });
});

describe('noTimeWorksHandOff', () => {
  it('is the same message without a time', () => {
    const handOff = built(noTimeWorksHandOff(CONTEXT));

    expect(handOff.message.startsWith('Hi Mei, ')).toBe(true);
    expect(handOff.message.endsWith('Sam, Brightwater AI.')).toBe(true);
    expect(handOff.message).not.toContain('works for me');
  });
});

describe('talkMoreHandOff', () => {
  it('opens with the helper’s first name and signs off as the asker', () => {
    const handOff = built(talkMoreHandOff(CONTEXT));
    const link = emailLinkOf(handOff);

    expect(handOff.message.startsWith('Hi Mei, ')).toBe(true);
    expect(handOff.message.endsWith('Sam, Brightwater AI.')).toBe(true);
    expect(link.searchParams.get('subject')).not.toBe('');
    expect(link.searchParams.get('body')).toBe(handOff.message);
  });

  it('carries no Slack link when no member ID is held', () => {
    const handOff = built(
      talkMoreHandOff({
        ...CONTEXT,
        contact: { emailAddress: 'mei@lumen.example', slackMemberId: null },
      }),
    );

    expect(handOff.slackUrl).toBeNull();
  });
});

describe('a hand-off holds only what the helper shared (11 Dec)', () => {
  const ONLY_SLACK = { emailAddress: null, slackMemberId: 'U1H63D8SZ' };
  const NOTHING = { emailAddress: null, slackMemberId: null };

  it('builds no email link and gives no address when the helper shared only Slack', () => {
    const handOff = built(talkMoreHandOff({ ...CONTEXT, contact: ONLY_SLACK }));

    expect(handOff.emailAddress).toBeNull();
    expect(handOff.mailtoUrl).toBeNull();
    expect(handOff.slackUrl).toBe('slack://user?team=T0VOLTA01&id=U1H63D8SZ');
    expect(JSON.stringify(handOff)).not.toContain('mailto:');
  });

  it('still carries the ready-written message when there is no address', () => {
    const handOff = built(typedTimeHandOff({ ...CONTEXT, contact: ONLY_SLACK }, 'Tue 2 pm'));

    expect(handOff.message).toBe('Hi Mei, Tue 2 pm works for me. Sam, Brightwater AI.');
  });

  it('builds no hand-off at all when the helper shared nothing', () => {
    const context = { ...CONTEXT, contact: NOTHING };

    expect(talkMoreHandOff(context)).toBeNull();
    expect(typedTimeHandOff(context, 'Tue 2 pm')).toBeNull();
    expect(noTimeWorksHandOff(context)).toBeNull();
  });

  it('builds no hand-off when only Slack was shared and no workspace ID is set', () => {
    const context = { ...CONTEXT, contact: ONLY_SLACK, slackTeamId: null };

    expect(talkMoreHandOff(context)).toBeNull();
    expect(noTimeWorksHandOff(context)).toBeNull();
  });
});
