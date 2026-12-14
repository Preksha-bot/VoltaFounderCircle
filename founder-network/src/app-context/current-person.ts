/**
 * Resolves who a request is made by (connections C1 and C7; spec 08 S11, V10).
 *
 * Two steps, always in this order:
 * 1. the session connection says whose request it is (an id, or nobody);
 * 2. that person is read from the database AS that person, through `network.current_person`.
 *
 * Nothing about the person is kept between requests. Pages, Server Actions and the tests' own
 * `personContext()` all come through here, so "who is asking" has one meaning.
 */

import 'server-only';

import { z } from 'zod';

import { readCurrentPerson } from '@/connections/os/os-data';
import { runAs } from '@/db/actor';

import type { AppContext, CurrentPerson, PersonContext } from './types';

const personIdSchema = z.uuid();

/**
 * Reads the person with the given sign-in id, as that person.
 *
 * @returns null when the id is not a uuid or the OS knows no such person. An id that is not a
 *   uuid is turned away here because the database would raise an error on it, not refuse it.
 */
export async function loadCurrentPerson(
  ctx: AppContext,
  personId: string,
): Promise<CurrentPerson | null> {
  if (!personIdSchema.safeParse(personId).success) return null;
  return runAs(ctx.db, { kind: 'person', personId }, (sql) => readCurrentPerson(sql));
}

/**
 * Resolves the signed-in person of the current request.
 *
 * @returns the context with the person attached, or null when nobody is signed in or the
 *   signed-in id no longer belongs to anyone.
 */
export async function resolvePersonContext(ctx: AppContext): Promise<PersonContext | null> {
  const personId = await ctx.connections.session.getSignedInPersonId();
  if (personId === null) return null;
  const person = await loadCurrentPerson(ctx, personId);
  return person === null ? null : { ...ctx, person };
}
