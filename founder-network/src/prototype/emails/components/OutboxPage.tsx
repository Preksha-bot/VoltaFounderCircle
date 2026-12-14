/**
 * PROTOTYPE ONLY. The outbox page, `/prototype/emails`: the "Clear" button, the opened email if
 * the address names one, and every kept email, newest first (connection C5; ASSUMPTIONS H1).
 *
 * A Server Component. "Clear" is one plain `<form>` on this folder's Server Action, so it works
 * with no script; one tap, no confirm (standards, section 5).
 */

import type { ReactElement } from 'react';

import { Button, Notice } from '@/ui';

import { PrototypeFrame } from '../../frame/PrototypeFrame';
import { clearOutboxFromForm } from '../actions';
import { outboxCopy } from '../copy';
import type { OutboxPageView } from '../types';

import { OpenedEmail } from './OpenedEmail';
import { OutboxEmailList } from './OutboxEmailList';

/** Props of `OutboxPage`. */
export interface OutboxPageProps {
  /** From `getOutboxPage(outbox, { openEmailId })`. */
  readonly view: OutboxPageView;
}

function ClearOutboxForm(): ReactElement {
  return (
    <form action={clearOutboxFromForm}>
      <Button type="submit">{outboxCopy.clear}</Button>
    </form>
  );
}

/** Renders the page inside the prototype tools' frame, which is its `<main>`. */
export function OutboxPage({ view }: OutboxPageProps): ReactElement {
  return (
    <PrototypeFrame
      currentPage="emails"
      title={outboxCopy.title}
      lead={outboxCopy.lead}
      actions={view.emails.length > 0 ? <ClearOutboxForm /> : undefined}
    >
      {view.opened.kind === 'not_found' && <Notice tone="warning">{outboxCopy.notFound}</Notice>}
      {view.opened.kind === 'open' && <OpenedEmail email={view.opened.email} />}
      <OutboxEmailList emails={view.emails} />
    </PrototypeFrame>
  );
}
