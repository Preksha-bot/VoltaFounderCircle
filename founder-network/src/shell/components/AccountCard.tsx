/**
 * STAND-IN. The stand-in settings page's own section: who is signed in, as the Founder OS
 * knows them (connection C1). Read-only. It stands for whatever the real settings page already
 * holds; the Founders Circle's section (`NetworkSettingsSection`, connection C9) sits under it.
 *
 * It shows the signed-in person their OWN name and email address, and nobody else's.
 */

import type { ReactElement } from 'react';

import type { PersonRole } from '@/connections/types';
import { Card, DefinitionList, Stack, Text, type DefinitionItem } from '@/ui';

import { settingsCopy } from '../copy';

/** Props of `AccountCard`: the signed-in person's own details. */
export interface AccountCardProps {
  readonly fullName: string;
  readonly email: string;
  /** Null for Volta staff and coaches, who have no company. */
  readonly companyName: string | null;
  readonly role: PersonRole;
}

/** Renders the person's name, email, company (a founder only) and role. */
export function AccountCard({
  fullName,
  email,
  companyName,
  role,
}: AccountCardProps): ReactElement {
  const items: DefinitionItem[] = [
    { term: settingsCopy.name, description: fullName },
    { term: settingsCopy.email, description: email },
    ...(companyName === null ? [] : [{ term: settingsCopy.company, description: companyName }]),
    { term: settingsCopy.role, description: settingsCopy.roles[role] },
  ];
  return (
    <Card as="section" heading={settingsCopy.accountHeading}>
      <Stack gap="3">
        <DefinitionList items={items} />
        <Text size="xs" tone="muted">
          {settingsCopy.accountHint}
        </Text>
      </Stack>
    </Card>
  );
}
