/**
 * The warning staff see before a blocker is closed or taken down, rendered on the server (F14;
 * ASSUMPTIONS I5, B18): what it says, which button holds the focus, how a running request and a
 * failure are said.
 *
 * The card is rendered once, as the server would send it: no button is pressed here. That each
 * press reaches its Server Action, and what the action then does, is tested against the database
 * in `tests/integration/staff/blocker-controls.test.ts`.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { staffCopy } from '@/features/staff/copy';

import {
  StaffWarningCard,
  type StaffWarningCardProps,
} from '@/features/staff/components/StaffWarningCard';

const copy = staffCopy.blockerControls;

const TAKE_DOWN: StaffWarningCardProps = {
  heading: copy.takeDownWarningHeading,
  body: copy.takeDownWarningBody,
  confirmLabel: copy.takeDownConfirm,
  workingLabel: copy.takingDown,
  confirmVariant: 'danger',
  keepLabel: copy.takeDownKeep,
  isWorking: false,
  failure: null,
  onConfirm: () => undefined,
  onKeep: () => undefined,
};

function render(props: StaffWarningCardProps): string {
  return renderToStaticMarkup(createElement(StaffWarningCard, props)).replaceAll('&#x27;', "'");
}

describe('the warning before a blocker is closed or taken down', () => {
  it('says what a take-down removes and that it cannot be undone, with its two buttons', () => {
    const markup = render(TAKE_DOWN);

    expect(markup).toMatch(/<h2[^>]*>Take this blocker down\?<\/h2>/);
    expect(markup).toContain(
      "It is removed everywhere: the help board, the founder's own pages and this dashboard. Every reply and call offer on it is removed too. This cannot be undone.",
    );
    expect(markup).toMatch(/<button[^>]*>Take down<\/button>/);
    expect(markup).toMatch(/<button[^>]*>Keep it<\/button>/);
  });

  it('says what a close does, naming the status staff picked', () => {
    const markup = render({
      ...TAKE_DOWN,
      heading: copy.closeWarningHeading(staffCopy.statusLabels.no_longer_priority),
      body: copy.closeWarningBody,
      confirmLabel: copy.closeConfirm,
      keepLabel: copy.closeKeep,
      confirmVariant: 'primary',
    }).replaceAll('&quot;', '"');

    expect(markup).toMatch(/<h2[^>]*>Close this blocker as "No longer a priority"\?<\/h2>/);
    expect(markup).toContain(
      "It leaves the help board, and the founder will see it under Past blockers as closed by Volta's team. This cannot be undone.",
    );
    expect(markup).toMatch(/<button[^>]*>Close blocker<\/button>/);
    expect(markup).toMatch(/<button[^>]*>Keep it open<\/button>/);
  });

  it('puts the keyboard’s focus on the button that changes nothing', () => {
    const markup = render(TAKE_DOWN);

    expect(markup).toMatch(/<button[^>]*autofocus=""[^>]*>Keep it<\/button>/);
    expect(markup).not.toMatch(/<button[^>]*autofocus=""[^>]*>Take down<\/button>/);
  });

  it('shows that the request is running and switches both buttons off meanwhile', () => {
    const markup = render({ ...TAKE_DOWN, isWorking: true });

    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*aria-busy="true"[^>]*>Taking it down…</);
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Keep it<\/button>/);
  });

  it('says a failure in the card, as an alert, and keeps both buttons', () => {
    const markup = render({ ...TAKE_DOWN, failure: copy.takeDownFailed });

    expect(markup).toMatch(
      /role="alert".*Something went wrong and the blocker was not taken down\. Please try again\./s,
    );
    expect(markup).toMatch(/<button[^>]*>Take down<\/button>/);
  });
});
