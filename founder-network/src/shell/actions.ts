'use server';

/**
 * STAND-IN. The Server Actions of the stand-in Founder OS: pick a person on `/sign-in`, sign
 * out, and the monthly form's Save and its own Submit (ASSUMPTIONS J1, J3). The real Founder OS has its own
 * sign-in and its own form; these go with the stand-in.
 *
 * Each is one `action()` call (`src/app-context/action.ts`). The two session actions are used
 * as plain `<form action>` targets, so they work with no script: each is a small exported
 * function around an action that is not exported, as that file's header describes.
 */

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { getPrototypeStandins } from '@/app-context';
import { action } from '@/app-context/action';
import { SIGN_IN_PATH } from '@/app-context/return-to';

import { signInFailedUrl } from './addresses';
import { SHELL_PATHS } from './menu';
import {
  saveUpdateDraftInputSchema,
  signInInputSchema,
  signOutInputSchema,
  submitOwnUpdateInputSchema,
} from './schemas';
import {
  saveUpdateDraft,
  signInAsMadeUpPerson,
  signOutOfStandin,
  submitUpdateWithoutNetwork,
} from './service';

// `anyone_always`: nobody is signed in yet, and the stand-in OS works with the off switch set
// (J1; spec 08 H7; CONTRACTS, position 32).
const signIn = action(
  { allow: 'anyone_always', input: signInInputSchema, name: 'shell.sign_in' },
  async (ctx, input) => signInAsMadeUpPerson(ctx, (await getPrototypeStandins()).session, input),
);

const signOut = action(
  { allow: 'signed_in', input: signOutInputSchema, name: 'shell.sign_out' },
  async () => signOutOfStandin((await getPrototypeStandins()).session),
);

/**
 * The sign-in page's form: signs in as the person whose button was pressed (`personId`) and
 * goes to the page `returnTo` named, or back to the list with a message when that person
 * cannot be signed in.
 */
export async function signInFromForm(formData: FormData): Promise<void> {
  const returnTo = formData.get('returnTo');
  const result = await signIn({ personId: formData.get('personId'), returnTo });
  redirect(result.ok ? result.value.redirectTo : signInFailedUrl(returnTo));
}

/**
 * The menu's "Sign out": ends the stand-in session and goes to the sign-in page. Somebody whose
 * session had already ended lands there too.
 */
export async function signOutFromForm(): Promise<void> {
  const result = await signOut({});
  redirect(result.ok ? result.value.redirectTo : SIGN_IN_PATH);
}

/**
 * The monthly form's "Save" (J3): keeps the form's own answers for this month. `signed_in`: the
 * stand-in form exists whether or not the Founders Circle is on (CONTRACTS, section 4).
 *
 * After a save the form's page is rendered again (CONTRACTS, section 0, rule 6). The open page
 * keeps everything typed into it; what the call clears is the browser's kept copy of the page,
 * which Back and Forward would otherwise show with the answers as they were BEFORE the save. A
 * refused save changed nothing, so nothing is rendered again.
 */
export const saveUpdateDraftAction = action(
  { allow: 'signed_in', input: saveUpdateDraftInputSchema, name: 'shell.save_update_draft' },
  async (ctx, input) => {
    const result = await saveUpdateDraft(ctx, input);
    if (result.ok) revalidatePath(SHELL_PATHS.monthlyUpdate);
    return result;
  },
);

/**
 * The monthly form's own "Submit", shown only when the Founders Circle is not on for the founder
 * (I3). With the network on, the blocker section's "Next" and last "Submit" take its place
 * (CONTRACTS, section 4). On success the update's page and the dashboard are rendered again and
 * the browser goes back to the update's page, which now shows it as submitted. A refusal comes
 * back to the open page, which keeps everything typed.
 */
export const submitOwnUpdateAction = action(
  { allow: 'signed_in', input: submitOwnUpdateInputSchema, name: 'shell.submit_update' },
  async (ctx, input) => {
    const result = await submitUpdateWithoutNetwork(ctx, input);
    if (result.ok) {
      revalidatePath(SHELL_PATHS.monthlyUpdate);
      revalidatePath(SHELL_PATHS.dashboard);
      redirect(SHELL_PATHS.monthlyUpdate);
    }
    return result;
  },
);
