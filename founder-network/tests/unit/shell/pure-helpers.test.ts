/**
 * STAND-IN. The stand-in Founder OS's small pure helpers: grouping the sign-in list (J1, J2),
 * the sign-in addresses (spec 07 A1.5), what the monthly form's Save reads from the form (J3;
 * privacy rule 5), and the schemas of the shell's own actions.
 */

import { describe, expect, it } from 'vitest';

import type { SignInChoice } from '@/connections/os/os-data';

import { readSignInQuery, SETTINGS_RETURN_TO, signInFailedUrl } from '@/shell/addresses';
import {
  EMPTY_UPDATE_ANSWERS,
  MAX_UPDATE_ANSWER_LENGTH,
  saveUpdateDraftInputSchema,
  signInInputSchema,
  storedUpdateAnswersSchema,
} from '@/shell/schemas';
import { groupSignInChoices } from '@/shell/sign-in-groups';
import { NETWORK_FIELD_PREFIX, ownAnswersOf } from '@/shell/update-answers';

const PERSON_ID = '0b4a3f3e-2a55-4c64-9a0b-0d6d3a1f6c11';

function choice(overrides: Partial<SignInChoice> & Pick<SignInChoice, 'fullName'>): SignInChoice {
  return {
    personId: PERSON_ID,
    role: 'founder',
    companyName: 'Tidewater Labs',
    hasNetwork: true,
    ...overrides,
  };
}

describe('groupSignInChoices', () => {
  it('lists founders under their company, in the order given', () => {
    const view = groupSignInChoices([
      choice({ fullName: 'Amara Osei', companyName: 'Harbour Health' }),
      choice({ fullName: 'Ben Carver', companyName: 'Tidewater Labs' }),
      choice({ fullName: 'Chloe Dubois', companyName: 'Tidewater Labs', hasNetwork: false }),
    ]);

    expect(view.companies).toEqual([
      {
        companyName: 'Harbour Health',
        founders: [{ personId: PERSON_ID, fullName: 'Amara Osei', hasNetwork: true }],
      },
      {
        companyName: 'Tidewater Labs',
        founders: [
          { personId: PERSON_ID, fullName: 'Ben Carver', hasNetwork: true },
          { personId: PERSON_ID, fullName: 'Chloe Dubois', hasNetwork: false },
        ],
      },
    ]);
  });

  it('keeps Volta staff and coaches apart from the founders', () => {
    const view = groupSignInChoices([
      choice({ fullName: 'Dana Whitlock', role: 'staff', companyName: null }),
      choice({ fullName: 'Eli Navarro', role: 'coach', companyName: null }),
    ]);

    expect(view.companies).toEqual([]);
    expect(view.staff.map((person) => person.fullName)).toEqual(['Dana Whitlock']);
    expect(view.coaches.map((person) => person.fullName)).toEqual(['Eli Navarro']);
  });

  it('gives three empty groups when there is nobody', () => {
    expect(groupSignInChoices([])).toEqual({ companies: [], staff: [], coaches: [] });
  });
});

describe('signInFailedUrl', () => {
  it('goes back to the list with the message and the page to land on', () => {
    expect(signInFailedUrl('/network?tab=find')).toBe(
      '/sign-in?failed=1&returnTo=%2Fnetwork%3Ftab%3Dfind',
    );
  });

  it('leaves returnTo out when it is the default page', () => {
    expect(signInFailedUrl('/dashboard')).toBe('/sign-in?failed=1');
    expect(signInFailedUrl(null)).toBe('/sign-in?failed=1');
  });

  it("never carries another site's address", () => {
    expect(signInFailedUrl('https://elsewhere.example/steal')).toBe('/sign-in?failed=1');
    expect(signInFailedUrl('//elsewhere.example')).toBe('/sign-in?failed=1');
  });
});

describe('readSignInQuery', () => {
  it('reads the page to land on and whether the last pick failed', () => {
    expect(readSignInQuery({ returnTo: '/network?tab=find', failed: '1' })).toEqual({
      returnTo: '/network?tab=find',
      hasFailed: true,
    });
  });

  it('lands on the dashboard when no page was named', () => {
    expect(readSignInQuery({})).toEqual({ returnTo: '/dashboard', hasFailed: false });
  });

  it('never hands on the address of another site', () => {
    expect(readSignInQuery({ returnTo: 'https://elsewhere.example/steal' }).returnTo).toBe(
      '/dashboard',
    );
    expect(readSignInQuery({ returnTo: '//elsewhere.example' }).returnTo).toBe('/dashboard');
  });

  it('reads a returnTo written twice as no page named', () => {
    expect(readSignInQuery({ returnTo: ['/network', '/settings'] }).returnTo).toBe('/dashboard');
  });
});

describe('SETTINGS_RETURN_TO', () => {
  it("survives the sign-in page's own check, section and all", () => {
    expect(SETTINGS_RETURN_TO).toBe('/settings#founder-network');
    expect(readSignInQuery({ returnTo: SETTINGS_RETURN_TO }).returnTo).toBe(SETTINGS_RETURN_TO);
  });
});

describe('ownAnswersOf', () => {
  it("reads the form's own text answers by name", () => {
    const formData = new FormData();
    formData.set('went_well', 'We signed a pilot.');
    formData.set('working_on_next', 'Turning it into a contract.');

    expect(ownAnswersOf(formData)).toEqual({
      went_well: 'We signed a pilot.',
      working_on_next: 'Turning it into a contract.',
    });
  });

  it('leaves out every control of the blocker section (privacy rule 5)', () => {
    const formData = new FormData();
    formData.set('went_well', 'We signed a pilot.');
    formData.set(`${NETWORK_FIELD_PREFIX}new-blocker-1`, 'An unfinished blocker');
    formData.set(`${NETWORK_FIELD_PREFIX}status-abc`, 'still_stuck');

    expect(ownAnswersOf(formData)).toEqual({ went_well: 'We signed a pilot.' });
  });

  it('leaves out anything that is not text', () => {
    const formData = new FormData();
    formData.set('attachment', new Blob(['x']), 'notes.txt');

    expect(ownAnswersOf(formData)).toEqual({});
  });
});

describe('saveUpdateDraftInputSchema', () => {
  it("keeps only the form's own questions, whatever was sent", () => {
    const parsed = saveUpdateDraftInputSchema.parse({
      answers: {
        mrr_cad: '5000',
        traction: 'We signed a pilot.',
        coaching_interest: 'yes',
        'network-new-blocker-1': 'An unfinished blocker',
        something_else: 'x',
      },
    });

    expect(parsed).toEqual({
      answers: {
        ...EMPTY_UPDATE_ANSWERS,
        mrr_cad: '5000',
        traction: 'We signed a pilot.',
        coaching_interest: 'yes',
      },
    });
  });

  it('reads a question left out as an empty answer, and an unticked switch as off', () => {
    expect(saveUpdateDraftInputSchema.parse({ answers: {} })).toEqual({
      answers: EMPTY_UPDATE_ANSWERS,
    });
  });

  it('refuses an answer longer than the limit', () => {
    const tooLong = 'a'.repeat(MAX_UPDATE_ANSWER_LENGTH + 1);

    expect(saveUpdateDraftInputSchema.safeParse({ answers: { traction: tooLong } }).success).toBe(
      false,
    );
  });

  it('refuses an answer that is not text', () => {
    expect(saveUpdateDraftInputSchema.safeParse({ answers: { traction: 12 } }).success).toBe(false);
  });

  it('refuses a coaching switch that is neither on nor off', () => {
    expect(
      saveUpdateDraftInputSchema.safeParse({ answers: { coaching_interest: 'maybe' } }).success,
    ).toBe(false);
  });
});

describe('signInInputSchema', () => {
  it('takes a person id and passes returnTo on as it came', () => {
    expect(signInInputSchema.parse({ personId: PERSON_ID, returnTo: '/network' })).toEqual({
      personId: PERSON_ID,
      returnTo: '/network',
    });
  });

  it('refuses a person id that is not an id', () => {
    expect(signInInputSchema.safeParse({ personId: 'somebody', returnTo: null }).success).toBe(
      false,
    );
    expect(signInInputSchema.safeParse({ personId: null, returnTo: null }).success).toBe(false);
  });
});

describe('storedUpdateAnswersSchema', () => {
  it('reads stored answers by question', () => {
    expect(
      storedUpdateAnswersSchema.parse({
        traction: 'A',
        volta_help: 'B',
        went_well: 'A question from before 27 Nov',
      }),
    ).toEqual({ ...EMPTY_UPDATE_ANSWERS, traction: 'A', volta_help: 'B' });
  });

  it('reads anything odd as no answer, so an older row never breaks the page', () => {
    expect(storedUpdateAnswersSchema.parse({ traction: 4, coaching_interest: 'maybe' })).toEqual(
      EMPTY_UPDATE_ANSWERS,
    );
    expect(storedUpdateAnswersSchema.parse(null)).toEqual(EMPTY_UPDATE_ANSWERS);
  });
});
