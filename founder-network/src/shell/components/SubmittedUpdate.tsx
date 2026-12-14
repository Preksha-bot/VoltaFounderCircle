/**
 * STAND-IN. The stand-in monthly form once this month's update is in (ASSUMPTIONS J3: one
 * update per company per month). The form is not shown again: the page says who submitted the
 * update and when, shows the answers, and points on to the Founders Circle.
 *
 * Nothing of the blocker section is shown here. A posted blocker lives on the network page; an
 * unfinished one was never kept (privacy rule 5). The OS's own blocker box is listed only when it
 * was answered: with the Founders Circle on, the blocker section took its place.
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { Card, Inline, LinkButton, Notice, Stack, Text } from '@/ui';

import { monthlyUpdateCopy } from '../copy';
import { SHELL_PATHS } from '../menu';
import {
  UPDATE_QUESTION_NAMES,
  type MonthlyUpdateState,
  type UpdateAnswers,
  type UpdateQuestionName,
} from '../types';

/** Props of `SubmittedUpdate`. */
export interface SubmittedUpdateProps {
  /** The `submitted` state of `getMonthlyUpdateState(ctx)`. */
  readonly update: Extract<MonthlyUpdateState, { kind: 'submitted' }>;
}

/** The questions to list: all of them, but the OS's own blocker box only when it was answered. */
function listedQuestions(answers: UpdateAnswers): UpdateQuestionName[] {
  return UPDATE_QUESTION_NAMES.filter(
    (name) => name !== 'biggest_blocker' || answers.biggest_blocker.trim() !== '',
  );
}

/** An answer as the page shows it: the switch as "Yes" or "No", text as typed. */
function shownAnswer(answers: UpdateAnswers, name: UpdateQuestionName): string {
  if (name === 'coaching_interest') {
    return answers.coaching_interest === 'yes'
      ? monthlyUpdateCopy.switchOn
      : monthlyUpdateCopy.switchOff;
  }
  return answers[name];
}

function submittedLine(update: SubmittedUpdateProps['update']): string {
  const date = formatDate(update.submittedAt);
  if (update.wasSubmittedByMe) return monthlyUpdateCopy.submittedByYou(date);
  return update.submittedByName === null
    ? monthlyUpdateCopy.submittedOn(date)
    : monthlyUpdateCopy.submittedBy(update.submittedByName, date);
}

/**
 * Renders the already-submitted state for the month.
 *
 * - Who submitted it and when: "You" to the founder who did, their name to a co-founder, who
 *   sees the same update (J3).
 * - The form's own answers, as typed. A question left empty says so.
 * - "Go to the Founders Circle" only when the network is on for this founder (I3). The link is
 *   a courtesy: the network's own pages refuse by themselves.
 */
export function SubmittedUpdate({ update }: SubmittedUpdateProps): ReactElement {
  return (
    <Stack gap="5">
      <Notice tone="success" title={monthlyUpdateCopy.submittedTitle}>
        {submittedLine(update)} {monthlyUpdateCopy.oneUpdatePerCompany}
      </Notice>

      <Card as="section" heading={monthlyUpdateCopy.answersHeading}>
        <Stack gap="4">
          {listedQuestions(update.answers).map((name) => {
            const answer = shownAnswer(update.answers, name);
            return (
              <Stack key={name} gap="1">
                <Text weight="semibold">{monthlyUpdateCopy.questions[name].label}</Text>
                {answer.trim() === '' ? (
                  <Text tone="muted">{monthlyUpdateCopy.noAnswer}</Text>
                ) : (
                  <Text tone="soft" preserveLineBreaks>
                    {answer}
                  </Text>
                )}
              </Stack>
            );
          })}
        </Stack>
      </Card>

      <Inline gap="3">
        {update.canOpenNetwork && (
          <LinkButton href={SHELL_PATHS.network} variant="primary">
            {monthlyUpdateCopy.toNetwork}
          </LinkButton>
        )}
        <LinkButton href={SHELL_PATHS.dashboard}>{monthlyUpdateCopy.toDashboard}</LinkButton>
      </Inline>
    </Stack>
  );
}
