/**
 * The whole of a no-login Confirm page, `/email/[action]/[token]`: stopping the weekly email,
 * "Not this time" on an ask, and "Did you and … talk?" (F8; spec 01 E-8, E-9; spec 07 A1.3 to
 * A1.10, table (b); ASSUMPTIONS H4; CONTRACTS, position 16).
 *
 * WHERE IT GOES: `src/app/email/[action]/[token]/page.tsx`, the digest builder's own page, and
 * nowhere else. It renders the kit's bare `ConfirmLayout`, which is the page's `<main>`: no
 * shell, no menu, nobody signed in.
 *
 * WHAT IT RENDERS: a title, one line, and for a link that can still be answered ONE "Confirm"
 * button. The button is the submit button of a plain `<form>` on this feature's Server Action,
 * so it works with no script, and nothing on the page submits by itself: opening the page never
 * counts as an answer (spec 07 A1.7, A1.8). Under the panel sits a link to sign in.
 *
 * It shows only what the email already showed (spec 07 A1.10): the view has no name of a founder
 * who shared without one, no reply and nothing else about the person.
 *
 * A Server Component: it holds no state.
 */

import Link from 'next/link';
import type { ReactElement } from 'react';

import { signInUrl } from '@/app-context/return-to';
import { Button, ConfirmLayout, InlineMessage, Stack, Text } from '@/ui';

import { confirmEmailLinkFromForm } from '../actions';
import { confirmPageDisplayOf } from '../confirm-display';
import { CONFIRM_FORM_FIELDS } from '../confirm-form';
import { confirmPageCopy } from '../copy';
import { wasNotSaved } from '../link-addresses';
import type { EmailConfirmPageView } from '../types';

/** Props of `EmailConfirmPanel`. */
export interface EmailConfirmPanelProps {
  /** From `getEmailConfirmPage(ctx, { action, token })`. */
  readonly view: EmailConfirmPageView;
  /** The `[action]` segment of the page's own address, exactly as it arrived. */
  readonly action: string;
  /** The `[token]` segment of the page's own address, exactly as it arrived. */
  readonly token: string;
  /** The page's own query. It may carry the mark of a Confirm that did not save. */
  readonly query: Readonly<Record<string, string | readonly string[] | undefined>>;
}

/** Props of the one form of a Confirm page. */
interface ConfirmFormProps {
  readonly action: string;
  readonly token: string;
}

/**
 * The one `<form>`: two hidden fields carrying the page's own address back, and "Confirm". The
 * Server Action checks the signed code again before anything is recorded.
 */
function ConfirmForm({ action, token }: ConfirmFormProps): ReactElement {
  return (
    <form action={confirmEmailLinkFromForm}>
      <input type="hidden" name={CONFIRM_FORM_FIELDS.action} value={action} />
      <input type="hidden" name={CONFIRM_FORM_FIELDS.token} value={token} />
      <Button variant="primary" type="submit" fullWidth>
        {confirmPageCopy.confirm}
      </Button>
    </form>
  );
}

/**
 * Renders a Confirm page in one of its three states: the choice with "Confirm", what is already
 * on record, or why the link can no longer be used.
 */
export function EmailConfirmPanel({
  view,
  action,
  token,
  query,
}: EmailConfirmPanelProps): ReactElement {
  const display = confirmPageDisplayOf(view, action);
  // The line about a Confirm that did not save belongs above the button it asks to be pressed
  // again. Without a button the page already says why nothing can be saved.
  const showsNotSaved = display.hasConfirmButton && wasNotSaved(query);
  return (
    <ConfirmLayout
      title={display.title}
      action={display.hasConfirmButton ? <ConfirmForm action={action} token={token} /> : undefined}
      footer={<Link href={signInUrl(display.signInReturnTo)}>{confirmPageCopy.signIn}</Link>}
    >
      <Stack gap="2" align="center">
        <Text tone="soft">{display.line}</Text>
        {showsNotSaved && <InlineMessage tone="error">{confirmPageCopy.didNotSave}</InlineMessage>}
      </Stack>
    </ConfirmLayout>
  );
}
