'use server';

/**
 * PROTOTYPE ONLY. The outbox page's one Server Action: "Clear".
 *
 * One `action()` call (`src/app-context/action.ts`), `allow: 'signed_in'`: the prototype's own
 * pages need a signed-in person and no role, and exist whether or not the Founders Circle is
 * switched on. It is used as a plain `<form action>` target, so it works with no script: a small
 * exported function around an action that is not exported, as that file's header describes.
 *
 * Only actions are exported from this file: everything exported here is a public endpoint.
 */

import { redirect } from 'next/navigation';

import { getPrototypeStandins } from '@/app-context';
import { action } from '@/app-context/action';

import { PROTOTYPE_EMAILS_PATH } from '../frame/addresses';

import { clearOutboxInputSchema } from './schemas';
import { clearOutbox } from './service';

const clearOutboxAction = action(
  { allow: 'signed_in', input: clearOutboxInputSchema, name: 'prototype.clear_outbox' },
  async (ctx) => clearOutbox(ctx, (await getPrototypeStandins()).outbox),
);

/**
 * The "Clear" button's form: empties the outbox and shows the page again with no email open.
 * A refusal (the session ended) lands on the same address, whose guard asks for sign-in; an
 * unexpected failure was already logged by `action()`.
 */
export async function clearOutboxFromForm(): Promise<void> {
  await clearOutboxAction({});
  redirect(PROTOTYPE_EMAILS_PATH);
}
