/**
 * PROTOTYPE ONLY. The controls page's public surface: what
 * `src/app/prototype/controls/page.tsx` imports (ASSUMPTIONS J5, H8, J2; connection C6). This
 * folder goes when the stand-ins go.
 *
 * The page gets its wording and its Server Actions through `ControlsPage`.
 */

import 'server-only';

export type { ControlsPageView, ControlsQuery } from './types';
export { getControlsPage } from './service';
export { readControlsQuery } from './controls-query';
export { PROTOTYPE_CONTROLS_PATH } from '../frame/addresses';
export { controlsPageMetadata } from './page-metadata';
export { ControlsPage } from './components/ControlsPage';
export type { ControlsPageProps } from './components/ControlsPage';
