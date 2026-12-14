/**
 * STAND-IN. The public surface of the stand-in Founder OS: what the shell's own pages under
 * `src/app` import (ASSUMPTIONS J1, J3; spec 09 Part B; connections C1, C3, C4, C9 as their
 * host).
 *
 * Everything here stands in for something the real Founder OS already has: its layout and
 * menu, its sign-in, its dashboard, its monthly form and its settings page. None of it goes to
 * the OS. What does go is placed INSIDE these pages and belongs to a feature:
 * `NetworkMenuItem` (board), `NetworkDashboardCard` and `BlockersFormSection` (blockers),
 * `NetworkSettingsSection` (settings). `docs/connections.md` says how each is placed.
 *
 * The shell's pages import from here only, the way a page imports a feature from its
 * `index.ts`: they get their wording and their Server Actions through the components. The one
 * exception is `src/app/(os)/error.tsx`, which Next.js requires to be a Client Component and
 * which therefore imports `components/ErrorMessage` by path: this module is server-only.
 * Nothing under `src/features` imports the shell.
 */

import 'server-only';

export type {
  MonthlyUpdateState,
  ShellView,
  SignInPageView,
  UpdateAnswers,
  UpdateQuestionName,
} from './types';
export { getMonthlyUpdateState, getShellView, getSignInPage } from './service';
export { readSignInQuery, SETTINGS_RETURN_TO } from './addresses';
export type { SignInQuery } from './addresses';
export { SHELL_PATHS } from './menu';
export { pageMetadata } from './page-metadata';

export { AccountCard } from './components/AccountCard';
export type { AccountCardProps } from './components/AccountCard';
export { DashboardUpdateCard } from './components/DashboardUpdateCard';
export type { DashboardUpdateCardProps } from './components/DashboardUpdateCard';
export { MonthlyUpdateForm } from './components/MonthlyUpdateForm';
export type { MonthlyUpdateFormProps, NetworkFormParts } from './components/MonthlyUpdateForm';
export { NotFoundMessage } from './components/NotFoundMessage';
export { NoUpdateToWrite } from './components/NoUpdateToWrite';
export { OsShell } from './components/OsShell';
export type { OsShellProps } from './components/OsShell';
export { SignInPanel } from './components/SignInPanel';
export type { SignInPanelProps } from './components/SignInPanel';
export { StandinPage } from './components/StandinPage';
export type { StandinPageName, StandinPageProps } from './components/StandinPage';
export { SubmittedUpdate } from './components/SubmittedUpdate';
export type { SubmittedUpdateProps } from './components/SubmittedUpdate';
export { OwnQuestionsForm } from './components/OwnQuestionsForm';
export type { OwnQuestionsFormProps } from './components/OwnQuestionsForm';
