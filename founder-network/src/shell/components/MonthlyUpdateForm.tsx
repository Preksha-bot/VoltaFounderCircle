/**
 * STAND-IN. The monthly update form, laid out as the Founder OS has it today (Preksha's
 * screenshot, 27 Nov; ASSUMPTIONS J3; connection C3 as its host).
 *
 * Top to bottom, in one card: "Monthly Update — {company}"; the yellow "Changes to your team or
 * funding?" line; the "Residency Check-In" panel with MRR, paying customers, traction, the
 * blocker question, where Volta could help, and the coaching switch; the yellow line again; then
 * "Save" and the button that moves the update on.
 *
 * The ONE change from the OS's form is the blocker question and that button (Preksha, 27 Nov):
 * - With the Founders Circle on, `networkParts` holds the blocker section's `BlockerQuestion`,
 *   placed where the OS's own blocker box was, and its `BlockersNextButton`, placed where
 *   "Submit" was. The page renders this whole layout inside `BlockersFormSection`, which is the
 *   one `<form>` (CONTRACTS, section 4).
 * - Without it (`networkParts` null: the off switch, a founder off the pilot list, I3) the OS's
 *   own plain blocker box and its own "Submit" are shown, inside `OwnQuestionsForm`.
 *
 * Every question here is a named control filled from the saved draft; the blocker section's
 * controls have no name, so they are never in the answers (privacy rule 5). A Server Component;
 * the buttons are the only part that runs in the browser.
 */

import type { ReactElement, ReactNode } from 'react';

import { formatDate } from '@/lib/format';
import { Switch } from '@/ui';

import { monthlyUpdateCopy } from '../copy';
import { MAX_UPDATE_ANSWER_LENGTH } from '../schemas';
import type { UpdateAnswers } from '../types';

import { CheckInTextArea } from './CheckInTextArea';
import { CheckInTextInput } from './CheckInTextInput';
import styles from './MonthlyUpdateForm.module.css';
import { ProfileNotice } from './ProfileNotice';
import { UpdateFormActions } from './UpdateFormActions';

/** The longest number the two number boxes take. */
const MAX_NUMBER_LENGTH = 15;

/** A number of dollars, with up to two decimals: "5000" or "5000.50". */
const DOLLARS_PATTERN = String.raw`\d+(\.\d{1,2})?`;

/** A whole number: "12". */
const WHOLE_NUMBER_PATTERN = String.raw`\d+`;

/** The blocker section's two parts, placed by this form where the OS's own were. */
export interface NetworkFormParts {
  /** `BlockerQuestion`, in place of the OS's blocker box. */
  readonly question: ReactNode;
  /** `BlockersNextButton`, in place of the OS's "Submit". */
  readonly nextButton: ReactNode;
}

/** Props of `MonthlyUpdateForm`. */
export interface MonthlyUpdateFormProps {
  /** The founder's company, for the title. */
  readonly companyName: string;
  /** What "Save" last kept for this month, or empty answers. */
  readonly draft: UpdateAnswers;
  /** When "Save" was last pressed, or null when it never was. */
  readonly draftSavedAt: Date | null;
  /** The blocker section's parts when the Founders Circle is on for the founder; else null. */
  readonly networkParts: NetworkFormParts | null;
}

/** Renders the whole form, in the OS's order, with the blocker section's parts in place. */
export function MonthlyUpdateForm({
  companyName,
  draft,
  draftSavedAt,
  networkParts,
}: MonthlyUpdateFormProps): ReactElement {
  const { questions } = monthlyUpdateCopy;
  return (
    <section className={styles.form} aria-labelledby="monthly-update-title">
      <h1 id="monthly-update-title" className={styles.title}>
        {monthlyUpdateCopy.title(companyName)}
      </h1>
      <ProfileNotice />
      <section className={styles.checkIn} aria-labelledby="monthly-update-check-in">
        <h2 id="monthly-update-check-in" className={styles.checkInHeading}>
          {monthlyUpdateCopy.checkInHeading}
        </h2>
        <CheckInTextInput
          name="mrr_cad"
          label={questions.mrr_cad.label}
          placeholder={questions.mrr_cad.placeholder}
          hint={questions.mrr_cad.hint}
          inputMode="decimal"
          pattern={DOLLARS_PATTERN}
          title={monthlyUpdateCopy.mrrFormat}
          maxLength={MAX_NUMBER_LENGTH}
          required
          defaultValue={draft.mrr_cad}
        />
        <CheckInTextInput
          name="paying_customers"
          label={questions.paying_customers.label}
          placeholder={questions.paying_customers.placeholder}
          hint={questions.paying_customers.hint}
          inputMode="numeric"
          pattern={WHOLE_NUMBER_PATTERN}
          title={monthlyUpdateCopy.customersFormat}
          maxLength={MAX_NUMBER_LENGTH}
          required
          defaultValue={draft.paying_customers}
        />
        <CheckInTextArea
          name="traction"
          label={questions.traction.label}
          placeholder={questions.traction.placeholder}
          maxLength={MAX_UPDATE_ANSWER_LENGTH}
          defaultValue={draft.traction}
        />
        {networkParts === null ? (
          <CheckInTextArea
            name="biggest_blocker"
            label={questions.biggest_blocker.label}
            placeholder={questions.biggest_blocker.placeholder}
            maxLength={MAX_UPDATE_ANSWER_LENGTH}
            defaultValue={draft.biggest_blocker}
          />
        ) : (
          networkParts.question
        )}
        <CheckInTextArea
          name="volta_help"
          label={questions.volta_help.label}
          placeholder={questions.volta_help.placeholder}
          maxLength={MAX_UPDATE_ANSWER_LENGTH}
          defaultValue={draft.volta_help}
        />
        <div className={styles.switchBox}>
          <Switch
            name="coaching_interest"
            value="yes"
            label={questions.coaching_interest.label}
            defaultChecked={draft.coaching_interest === 'yes'}
          />
        </div>
      </section>
      <ProfileNotice />
      <UpdateFormActions
        nextButton={networkParts?.nextButton ?? null}
        lastSavedLine={
          draftSavedAt === null ? null : monthlyUpdateCopy.draftSavedOn(formatDate(draftSavedAt))
        }
        savedLine={
          networkParts === null ? monthlyUpdateCopy.savedWithoutBlockers : monthlyUpdateCopy.saved
        }
      />
    </section>
  );
}
