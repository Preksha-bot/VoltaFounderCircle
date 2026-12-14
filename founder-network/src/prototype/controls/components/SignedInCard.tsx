/**
 * PROTOTYPE ONLY. Who is signed in (ASSUMPTIONS J1, I3): the made-up person's name, role and
 * company, whether the Founders Circle is on for them, and a link to the stand-in sign-in page
 * to become someone else.
 *
 * It shows a person their own details only. A Server Component.
 */

import type { ReactElement } from 'react';

import { signInUrl } from '@/app-context/return-to';
import { Card, DefinitionList, LinkButton } from '@/ui';

import { PROTOTYPE_CONTROLS_PATH } from '../../frame/addresses';
import { controlsCopy } from '../copy';
import type { SignedInView } from '../types';

/** Props of `SignedInCard`. */
export interface SignedInCardProps {
  readonly signedIn: SignedInView;
  /** I3: false while the off switch is set. */
  readonly isNetworkEnabled: boolean;
}

/** The line that says whether this person has the Founders Circle, and why not if not. */
function networkLine(signedIn: SignedInView, isNetworkEnabled: boolean): string {
  const copy = controlsCopy.signedIn;
  if (!isNetworkEnabled) return copy.networkOff;
  return signedIn.hasNetworkAccess ? copy.networkOn : copy.networkNotOnPilot;
}

/** Renders the signed-in person and the link to sign in as someone else. */
export function SignedInCard({ signedIn, isNetworkEnabled }: SignedInCardProps): ReactElement {
  const copy = controlsCopy.signedIn;
  return (
    <Card
      as="section"
      heading={copy.heading}
      headingActions={
        <LinkButton href={signInUrl(PROTOTYPE_CONTROLS_PATH)} size="sm">
          {copy.switchPerson}
        </LinkButton>
      }
    >
      <DefinitionList
        items={[
          { term: copy.name, description: signedIn.fullName },
          { term: copy.role, description: copy.roleValue(signedIn.role) },
          { term: copy.company, description: signedIn.companyName ?? copy.noCompany },
          { term: copy.network, description: networkLine(signedIn, isNetworkEnabled) },
        ]}
      />
    </Card>
  );
}
