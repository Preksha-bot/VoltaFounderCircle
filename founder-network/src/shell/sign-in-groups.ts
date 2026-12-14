/**
 * STAND-IN. Groups the made-up people for the sign-in page: founders by company, then Volta
 * staff, then coaches (ASSUMPTIONS J1, J2). Pure.
 */

import type { SignInChoice } from '@/connections/os/os-data';

import type { SignInCompany, SignInPageView, SignInPerson } from './types';

function toSignInPerson(choice: SignInChoice): SignInPerson {
  return { personId: choice.personId, fullName: choice.fullName, hasNetwork: choice.hasNetwork };
}

/**
 * Groups the people of the stand-in OS for the sign-in page.
 *
 * The order inside each group is the order given (`listPeopleForSignIn` sorts by company, then
 * name), so co-founders sit together under their company.
 */
export function groupSignInChoices(choices: readonly SignInChoice[]): SignInPageView {
  const foundersByCompany = new Map<string, SignInPerson[]>();
  const staff: SignInPerson[] = [];
  const coaches: SignInPerson[] = [];

  for (const choice of choices) {
    if (choice.role === 'staff') staff.push(toSignInPerson(choice));
    else if (choice.role === 'coach') coaches.push(toSignInPerson(choice));
    else {
      // The stand-in OS's own check gives every founder a company; the name is the group's key.
      const companyName = choice.companyName ?? '';
      const founders = foundersByCompany.get(companyName) ?? [];
      founders.push(toSignInPerson(choice));
      foundersByCompany.set(companyName, founders);
    }
  }

  const companies: SignInCompany[] = Array.from(foundersByCompany, ([companyName, founders]) => ({
    companyName,
    founders,
  }));
  return { companies, staff, coaches };
}
