/**
 * PROTOTYPE ONLY. The outbox page's public surface: what `src/app/prototype/emails/page.tsx`
 * imports (connection C5; ASSUMPTIONS H1). This folder goes with the stand-in email sender.
 *
 * The page gets its wording and its one Server Action ("Clear") through `OutboxPage`.
 */

import 'server-only';

export type { OutboxPageInput, OutboxPageView } from './types';
export { getOutboxPage } from './service';
export { outboxReturnTo, readOutboxQuery } from './outbox-query';
export { OutboxPage } from './components/OutboxPage';
export type { OutboxPageProps } from './components/OutboxPage';
export { outboxPageMetadata } from './page-metadata';
