/**
 * The outcome line of the "Help you've given" list (ASSUMPTIONS G19). The database side, which
 * finds the facts, is tested in `tests/integration/help/help-given.test.ts`.
 */

import { describe, expect, it } from 'vitest';

import { helpGivenOutcomeOf } from '@/features/help/help-given-outcome';

describe('helpGivenOutcomeOf', () => {
  it('says it helped when the founder who asked thanked it, open or closed', () => {
    expect(
      helpGivenOutcomeOf({ wasThanked: true, isNamedAsHelper: false, isBlockerOpen: true }),
    ).toBe('helped');
    expect(
      helpGivenOutcomeOf({ wasThanked: true, isNamedAsHelper: false, isBlockerOpen: false }),
    ).toBe('helped');
  });

  it('says it helped when the final status names the helper, with no thank-you', () => {
    expect(
      helpGivenOutcomeOf({ wasThanked: false, isNamedAsHelper: true, isBlockerOpen: false }),
    ).toBe('helped');
  });

  it('says still open while the blocker is open and nobody said it helped', () => {
    expect(
      helpGivenOutcomeOf({ wasThanked: false, isNamedAsHelper: false, isBlockerOpen: true }),
    ).toBe('still_open');
  });

  it('says closed once the blocker has ended and nobody said it helped', () => {
    expect(
      helpGivenOutcomeOf({ wasThanked: false, isNamedAsHelper: false, isBlockerOpen: false }),
    ).toBe('closed');
  });
});
