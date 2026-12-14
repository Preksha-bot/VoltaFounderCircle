/**
 * STAND-IN. The column and heading of each of the stand-in Founder OS's own pages: the
 * dashboard, the monthly form and the settings page (ASSUMPTIONS J3; spec 09 Part B).
 *
 * The pages look as they would in production (Preksha, 27 Nov): no line says they are stand-ins.
 * The open monthly form carries its own title inside its card, as the OS's form does, so that
 * page is framed without a heading.
 */

import type { ReactElement, ReactNode } from 'react';

import { PageContainer, PageHeader, Stack } from '@/ui';

import { dashboardCopy, monthlyUpdateCopy, settingsCopy } from '../copy';

/** Which stand-in page is being framed. `monthly_form` is the open form, titled in its card. */
export type StandinPageName = 'dashboard' | 'monthly_update' | 'monthly_form' | 'settings';

/** Props of `StandinPage`. */
export interface StandinPageProps {
  /** Which page this is. Picks the title. */
  readonly page: StandinPageName;
  /** The page's content, set in one column with an even gap. */
  readonly children: ReactNode;
}

const TITLES: Readonly<Record<Exclude<StandinPageName, 'monthly_form'>, string>> = {
  dashboard: dashboardCopy.title,
  monthly_update: monthlyUpdateCopy.pageTitle,
  settings: settingsCopy.title,
};

/** Renders a stand-in page's title above its content. The monthly update is narrower. */
export function StandinPage({ page, children }: StandinPageProps): ReactElement {
  const isMonthlyUpdate = page === 'monthly_update' || page === 'monthly_form';
  return (
    <PageContainer width={isMonthlyUpdate ? 'narrow' : 'default'}>
      <Stack gap="5">
        {page !== 'monthly_form' && <PageHeader title={TITLES[page]} />}
        {children}
      </Stack>
    </PageContainer>
  );
}
