/**
 * The add-a-blocker page, `/network/blockers/new` (F1; spec 01 B-1; spec 02 A1.7, A1.8;
 * CONTRACTS section 4).
 *
 * WHERE IT GOES: this feature's own page only (CONTRACTS section 0, rule 10). The page loads
 * `getAddBlockerPage(ctx)` and renders this.
 *
 * WHAT IT RENDERS: the page title with a link back to the network page, then the form: the box
 * with its hint, "Next", the cards and the last "Submit" (`./AddBlockerForm.tsx`). At the cap of
 * 4 open blockers the cap message stands in place of the box.
 *
 * A Server Component around the one Client Component that holds what is being typed.
 */

import type { ReactElement } from 'react';

import { BackLink, PageHeader } from '@/ui';

import { NETWORK_PATH } from '../addresses';
import { pagesCopy } from '../copy';
import type { AddBlockerView } from '../types';

import { AddBlockerForm } from './AddBlockerForm';

/** Props of `AddBlockerPanel`. */
export interface AddBlockerPanelProps {
  /** From `getAddBlockerPage(ctx)`. */
  readonly view: AddBlockerView;
}

/** Renders the add-a-blocker page's title and form. */
export function AddBlockerPanel({ view }: AddBlockerPanelProps): ReactElement {
  return (
    <>
      <PageHeader
        title={pagesCopy.addTitle}
        back={<BackLink href={NETWORK_PATH}>{pagesCopy.backToNetwork}</BackLink>}
      />
      <AddBlockerForm slots={view.slots} />
    </>
  );
}
