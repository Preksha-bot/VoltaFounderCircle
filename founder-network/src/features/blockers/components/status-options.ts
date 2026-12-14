/**
 * The four status buttons as a `ChoiceGroup` takes them (F11; spec 01 B-6; spec 02 B1).
 *
 * One list for the two places that show the buttons: an open blocker on the monthly form
 * (`OpenBlockerStatusItem`) and the founder's own blocker page (`BlockerStatusButtons`). Pure:
 * safe in a Server Component and a Client Component alike.
 */

import { STATUS_LABELS } from '../copy';
import { STATUS_TAPS } from '../words';

/** The four status buttons, in the order spec 01 B-6 gives them. */
export const STATUS_OPTIONS = STATUS_TAPS.map((status) => ({
  value: status,
  label: STATUS_LABELS[status],
}));
