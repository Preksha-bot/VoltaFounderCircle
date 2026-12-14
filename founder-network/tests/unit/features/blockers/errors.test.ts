/**
 * How a refusal by the database becomes the error a founder is shown (CONTRACTS section 5,
 * "blockers": the database tokens; `docs/database.md`, section 9; privacy rule 6).
 *
 * The database tests in `tests/integration/blockers/` meet the tokens a real save can raise. This
 * file goes through the whole list the contract gives, token by token, including the ones a
 * schema stops before the database is reached, and the ones that are bugs and must not be
 * turned into a message.
 */

import { describe, expect, it } from 'vitest';

import { refusalFromDatabase } from '@/features/blockers/errors';

/** An error as the database driver throws it for `raise exception '<token>'`. */
function raised(token: string): unknown {
  return Object.assign(new Error(token), { code: 'P0001' });
}

/** An error as the database driver throws it for a broken check or unique constraint. */
function constraintBroken(constraint: string, code: '23514' | '23505' = '23514'): unknown {
  return Object.assign(
    new Error(`new row for relation "blockers" violates check constraint "${constraint}"`),
    {
      code,
      constraint,
      detail: 'Failing row contains (Acme Robotics has had our bid for five months, Priya Raman).',
    },
  );
}

describe('a refusal by the database', () => {
  it('turns the cap into a conflict that says to close one first', () => {
    expect(refusalFromDatabase(raised('blocker_cap_reached'))).toEqual({
      code: 'conflict',
      reason: 'blocker_cap_reached',
      message: 'You have 4 open blockers. Close one to add another.',
    });
  });

  it('turns a topic that is not on the list into a conflict: the founder picks another', () => {
    expect(refusalFromDatabase(raised('topic_not_found'))).toMatchObject({
      code: 'conflict',
      reason: 'topic_not_found',
    });
  });

  it('turns a blocker that is not the company’s into "not found"', () => {
    expect(refusalFromDatabase(raised('blocker_not_found'))).toMatchObject({
      code: 'not_found',
      reason: 'blocker_not_found',
    });
  });

  it('turns a status for a blocker that already ended into a conflict', () => {
    expect(refusalFromDatabase(raised('blocker_already_closed'))).toMatchObject({
      code: 'conflict',
      reason: 'blocker_already_closed',
    });
  });

  it('turns a final status dated before the blocker was posted into a conflict, not a crash', () => {
    // Reached when the clock was moved back after the blocker was posted (the prototype's "Back
    // to real time"): the close date would be earlier than the post.
    expect(
      refusalFromDatabase(constraintBroken('blockers_closed_at_not_before_posted_at')),
    ).toEqual({
      code: 'conflict',
      reason: 'blockers_closed_at_not_before_posted_at',
      message: 'This blocker was posted at a later date than today, so it cannot be closed yet.',
    });
  });

  it('turns "who helped" naming someone who did not help into invalid input', () => {
    expect(refusalFromDatabase(raised('helped_by_not_a_helper'))).toMatchObject({
      code: 'invalid_input',
      reason: 'helped_by_not_a_helper',
    });
  });

  it.each(['founders_only', 'network_not_enabled', 'update_needs_a_founder'])(
    'turns %s into "not allowed"',
    (token) => {
      expect(refusalFromDatabase(raised(token))).toMatchObject({
        code: 'not_allowed',
        reason: token,
      });
    },
  );

  it('turns a refused row rule or a missing privilege into "not allowed"', () => {
    const refusedRowRule = Object.assign(
      new Error('new row violates row-level security policy for table "blockers"'),
      { code: '42501' },
    );

    expect(refusalFromDatabase(refusedRowRule)).toMatchObject({
      code: 'not_allowed',
      reason: 'not_allowed',
    });
  });

  it.each(['invalid_payload', 'blocker_id_taken'])('turns %s into invalid input', (token) => {
    expect(refusalFromDatabase(raised(token))).toMatchObject({
      code: 'invalid_input',
      reason: token,
    });
  });

  it.each([
    'blockers_id_is_not_time_ordered',
    'blockers_original_text_length',
    'blockers_headline_length',
    'blockers_wording_length',
    'blockers_would_help_length',
    'blockers_sharing_choice_is_known',
    'blockers_topic_set_by_is_known',
    'blockers_topic_certainty_is_known',
    'blockers_anonymity_is_known',
    'outcomes_what_helped_length',
    'outcomes_shared_needs_a_line',
    'outcomes_what_helped_needs_solved',
    'outcomes_helped_by_needs_solved_with_help',
  ])('turns the broken constraint %s into invalid input', (constraint) => {
    expect(refusalFromDatabase(constraintBroken(constraint))).toMatchObject({
      code: 'invalid_input',
      reason: constraint,
    });
  });

  it.each([
    'blocker_is_locked',
    'shared_blocker_is_locked',
    'blocker_must_start_open',
    'topic_added_without_a_blocker',
    'founder_not_found',
  ])('gives no message for %s: it is a bug, and the caller lets it rise', (token) => {
    expect(refusalFromDatabase(raised(token))).toBeNull();
  });

  it('gives no message for a second topic of the same name: the save takes a lock first, so it is a bug', () => {
    expect(
      refusalFromDatabase(constraintBroken('topics_specific_name_is_unique', '23505')),
    ).toBeNull();
  });

  it('gives no message for anything that is not a rule of the database', () => {
    expect(refusalFromDatabase(new Error('connection lost'))).toBeNull();
    expect(refusalFromDatabase(Object.assign(new Error('syntax'), { code: '42601' }))).toBeNull();
    expect(refusalFromDatabase('a string')).toBeNull();
    expect(refusalFromDatabase(null)).toBeNull();
  });

  it('never passes on the database’s own words: they can hold the row that failed', () => {
    const refusals = [
      refusalFromDatabase(constraintBroken('blockers_headline_length')),
      refusalFromDatabase(constraintBroken('outcomes_what_helped_length')),
    ];

    for (const refusal of refusals) {
      expect(refusal).not.toBeNull();
      const shown = JSON.stringify(refusal);
      expect(shown).not.toContain('Acme Robotics');
      expect(shown).not.toContain('Priya Raman');
      expect(shown).not.toContain('Failing row');
    }
  });
});
