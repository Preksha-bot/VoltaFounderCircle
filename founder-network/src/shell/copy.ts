/**
 * STAND-IN. Every on-screen string of the stand-in Founder OS: the shell and menu, the sign-in
 * page, the dashboard, the monthly form's own questions, the settings page, and the not-found
 * and error messages (ASSUMPTIONS J1, J3; spec 09 Part B).
 *
 * None of this goes to the real Founder OS, which has its own pages and wording. The Founder
 * network's own wording lives in each feature's `copy.ts`, never here.
 *
 * The first block is taken from the look of the earlier stand-in OS (spec 09 Part B, "Page
 * shell"). The monthly form's wording is the Founder OS's own, as on Preksha's screenshot of the
 * form (27 Nov). Everything under "Wording not in the drafts" is plain wording of ours: no spec
 * gives a string for a stand-in page.
 *
 * Rule since 27 Nov (Preksha): nothing on screen says the app is a prototype or a stand-in. The
 * pages look as they would in production; the two tool pages under `/prototype/` are reached by
 * their address only.
 */

/** Wording given by spec 09 Part B ("Page shell"): the menu, the page names, the browser title. */
export const shellCopy = {
  /** The browser title. */
  productName: 'Founder OS',
  /** The text at the top of the sidebar. */
  sidebarHead: 'OS',
  /** The accessible name of the top bar's menu button. */
  menuToggle: 'Show or hide the menu',
  signOut: 'Sign out',
  /** The founder menu's own rows, as the Founder OS has them today. */
  menu: {
    dashboard: 'Dashboard',
    salesFunnels: 'Sales Funnels',
    assumptions: 'Assumptions',
    transcripts: 'Transcripts',
    yourUpdates: 'Your updates',
    officeHours: 'Office Hours',
    company: 'Company',
    settings: 'Settings',
  },
  /** The page name shown in the top bar. */
  pageNames: {
    dashboard: 'Dashboard',
    monthlyUpdate: 'Monthly update',
    network: 'Founders Circle',
    settings: 'Settings',
  },
  /** How the top bar names a staff member or coach: "{name} · Volta". */
  voltaAccount: (fullName: string): string => `${fullName} · Volta`,

  // Wording not in the drafts
  /** The browser tab's description. */
  productDescription: "Volta's Founder OS.",
  /** The menu row and page name for staff and coaches (spec 09 O3 leaves the label open). */
  staffDashboard: 'Staff dashboard',
  menuLabel: 'Founder OS menu',
  /** The first link on every page, shown only when it has the keyboard's focus. */
  skipToContent: 'Skip to the page',
  /** Read out after an inert menu row, so a screen reader says why it does nothing. */
  inertMenuItem: 'not available',
  accountLabel: 'Signed in as',
  /** Read out after the account name in the top bar: the name is a link to the sign-in page. */
  switchPerson: 'switch person',
  voltaStaff: 'Volta staff',
  voltaCoach: 'Coach',
} as const;

// Wording not in the drafts: everything below.

/**
 * How a page's own name and the product's name share the browser tab: "Dashboard · Founder OS".
 * `%s` is Next.js's placeholder for the page's own title.
 */
export const BROWSER_TITLE_TEMPLATE = `%s · ${shellCopy.productName}`;

/** The stand-in sign-in page (J1). */
export const signInCopy = {
  metadataTitle: 'Sign in',
  title: 'Choose who to sign in as',
  founders: 'Founders',
  staff: 'Volta staff',
  coaches: 'Coaches',
  noNetwork: 'Not on the pilot list',
  signInAs: (fullName: string): string => `Sign in as ${fullName}`,
  signedInAs: (fullName: string): string => `You are signed in as ${fullName}.`,
  continueLink: 'Continue',
  failed: 'That person could not be signed in. Please pick someone from the list.',
  personNotFound: 'There is no such person.',
  noPeople: 'There are no people yet',
  noPeopleHint: 'Run "npm run db:reset" to load the starting data.',
} as const;

/** The stand-in dashboard. */
export const dashboardCopy = {
  metadataTitle: 'Dashboard',
  title: 'Dashboard',
  updateHeading: 'Monthly update',
  updateDue: (month: string): string => `Your update for ${month} is not in yet.`,
  updateIn: (month: string, date: string): string =>
    `Your update for ${month} was submitted on ${date}.`,
  updateLink: 'Write the update',
  updateViewLink: 'See the update',
  voltaLine:
    'You are signed in for Volta. Founders see their monthly update and the Founders Circle card here.',
} as const;

/** One question of the monthly form: its label, and the placeholder and hint where it has them. */
interface UpdateQuestionCopy {
  readonly label: string;
  readonly placeholder?: string;
  /** Shown under the box. */
  readonly hint?: string;
}

/**
 * The stand-in monthly form: its questions, its Save and Submit, and its states (J3).
 *
 * From the title down to "Submit", the wording is the Founder OS's own monthly update as it is
 * today (Preksha's screenshot, 27 Nov), kept exactly, "..." and all. Laura may change it later;
 * matching it is the point for now.
 */
export const monthlyUpdateCopy = {
  metadataTitle: 'Monthly update',
  /** "Monthly Update — MadeStick AI". */
  title: (companyName: string): string => `Monthly Update — ${companyName}`,
  /** The page title when there is no form to show: the update is in, or there is none to write. */
  pageTitle: 'Monthly update',
  /** "Changes to your team or funding? Add them to your company profile." */
  profileNotice: {
    before: 'Changes to your team or funding? Add them to your ',
    link: 'company profile',
    after: '.',
  },
  checkInHeading: 'Residency Check-In',
  questions: {
    mrr_cad: {
      label: 'Monthly Recurring Revenue (MRR) - CAD',
      placeholder: 'e.g., 5000 for $5,000.00',
      hint: 'Enter MRR in dollars. Enter 0 if you have no revenue yet.',
    },
    paying_customers: {
      label: 'Number of Paying Customers',
      placeholder: 'e.g., 12',
      hint: 'Enter 0 if you have no paying customers yet.',
    },
    traction: {
      label: 'Where are you seeing traction?',
      placeholder:
        'Customer conversations, early users, first paying customers, revenue, or any other progress...',
    },
    biggest_blocker: {
      label: 'What is the biggest thing standing in your way?',
      placeholder: 'Tell us about the blocker that matters most right now...',
    },
    volta_help: {
      label: 'Where could Volta help this month?',
      placeholder: 'Tell us what support from Volta would make the biggest difference...',
    },
    coaching_interest: {
      label: 'Interested in receiving coaching toward $1M in 18 months or less?',
    },
  } satisfies Readonly<Record<string, UpdateQuestionCopy>>,
  save: 'Save',
  submit: 'Submit',
  saving: 'Saving…',
  /** Under the form that has the blocker section: only the form's own answers were kept. */
  saved: 'Saved. Your blockers are not kept until you submit.',
  /** Under the form without the blocker section: there are no blockers and no Submit to speak of. */
  savedWithoutBlockers: 'Saved.',
  saveFailed: 'The update could not be saved. Please try again.',

  /** Shown by the browser when a number box holds something else (the form's `pattern`). */
  mrrFormat: 'Enter a number of dollars, such as 5000 or 5000.50.',
  customersFormat: 'Enter a whole number, such as 12.',
  /** How a submitted update shows the coaching switch. */
  switchOn: 'Yes',
  switchOff: 'No',
  submitting: 'Submitting…',
  submitFailed: 'The update could not be submitted. Please try again.',
  alreadySubmitted: 'This month’s update has already been submitted.',
  foundersOnly: 'Only a founder can save a monthly update.',
  draftSavedOn: (date: string): string => `Last saved on ${date}.`,
  submittedTitle: 'This month’s update is in',
  submittedByYou: (date: string): string => `You submitted it on ${date}.`,
  submittedBy: (name: string, date: string): string => `Submitted by ${name} on ${date}.`,
  submittedOn: (date: string): string => `Submitted on ${date}.`,
  oneUpdatePerCompany: 'There is one update for each company each month.',
  answersHeading: 'What was submitted',
  noAnswer: 'No answer',
  toNetwork: 'Go to the Founders Circle',
  toDashboard: 'Back to the dashboard',
  notAFounderTitle: 'The monthly update is for founders',
  notAFounder: 'You are signed in for Volta, so there is no update to write.',
} as const;

/** The stand-in settings page. */
export const settingsCopy = {
  metadataTitle: 'Settings',
  title: 'Settings',
  accountHeading: 'Your account',
  name: 'Name',
  email: 'Email',
  company: 'Company',
  role: 'Role',
  roles: { founder: 'Founder', coach: 'Coach', staff: 'Volta staff' },
  accountHint: 'These come from the Founder OS and cannot be changed here.',
} as const;

/** The not-found and error messages. */
export const problemCopy = {
  notFoundMetadataTitle: 'Page not found',
  notFoundTitle: 'This page could not be found',
  notFound: 'It may have been closed or taken down, or the address may be wrong.',
  toDashboard: 'Go to the dashboard',
  errorTitle: 'Something went wrong',
  error: 'This page could not be shown. Please try again.',
  retry: 'Try again',
} as const;
