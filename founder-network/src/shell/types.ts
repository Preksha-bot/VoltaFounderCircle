/**
 * STAND-IN. The types of the stand-in Founder OS: its menu, its sign-in page and its monthly
 * form (ASSUMPTIONS J1, J3; spec 09 Part B). They go when the stand-in goes.
 */

import type { NetworkMenuItemView } from '@/features/board';

// ---------------------------------------------------------------------------------------------
// The shell and its menu
// ---------------------------------------------------------------------------------------------

/**
 * One row of the stand-in OS's own menu.
 *
 * - `link`: a page that exists in the prototype.
 * - `inert`: a page the real Founder OS has and the prototype does not (spec 09 Part B: "Sales
 *   Funnels, Assumptions, Transcripts and Office Hours were placeholders"). Shown so the menu
 *   looks like the OS's, and does nothing.
 * - `network`: the place of the Founders Circle's own item (C4). Its label and count are the
 *   board feature's `NetworkMenuItem`; the shell only wraps it in a link.
 */
export type ShellMenuRow =
  | { readonly kind: 'link'; readonly id: string; readonly label: string; readonly href: string }
  | { readonly kind: 'inert'; readonly id: string; readonly label: string }
  | { readonly kind: 'network'; readonly id: 'network'; readonly item: NetworkMenuItemView };

/** Everything the shell shows around a page, for the signed-in person. */
export interface ShellView {
  /** The signed-in person's name, for the foot of the menu. */
  readonly fullName: string;
  /** Their company's name, or what they are at Volta ("Volta staff", "Coach"). */
  readonly accountLine: string;
  /** What the top bar shows at the right: the company for a founder, "{name} · Volta" otherwise. */
  readonly topBarAccount: string;
  /** The menu, top to bottom. */
  readonly menu: readonly ShellMenuRow[];
}

// ---------------------------------------------------------------------------------------------
// Sign-in (J1)
// ---------------------------------------------------------------------------------------------

/** One made-up person who can be picked on the sign-in page. */
export interface SignInPerson {
  readonly personId: string;
  readonly fullName: string;
  /** I3: whether the Founders Circle is switched on for them. */
  readonly hasNetwork: boolean;
}

/** One company and its founders, as the sign-in page lists them. */
export interface SignInCompany {
  readonly companyName: string;
  readonly founders: readonly SignInPerson[];
}

/** The sign-in page's list: founders by company, then Volta staff, then coaches (J1, J2). */
export interface SignInPageView {
  readonly companies: readonly SignInCompany[];
  readonly staff: readonly SignInPerson[];
  readonly coaches: readonly SignInPerson[];
}

/** Input of `signInAsMadeUpPerson`. */
export interface SignInInput {
  /** The sign-in id of the made-up person picked. */
  readonly personId: string;
  /**
   * The raw `returnTo` of the sign-in address, as the form sent it. Anyone can write anything
   * there, so it is typed `unknown` and only ever used through `safeReturnTo`.
   */
  readonly returnTo: unknown;
}

/** Where a stand-in session action sends the browser next. */
export interface ShellRedirect {
  /** A path on this site. */
  readonly redirectTo: string;
}

// ---------------------------------------------------------------------------------------------
// The monthly form (C3 host; J3)
// ---------------------------------------------------------------------------------------------

/**
 * The names of the stand-in form's own questions, in the order the form shows them. They are the
 * `name` of each form control and the keys of the update's `answers`. None may start with
 * `network-`: that prefix belongs to the blocker section (CONTRACTS, section 4).
 *
 * They follow the Founder OS's monthly update as it is today (Preksha's screenshot, 27 Nov): the
 * "Residency Check-In" questions. `biggest_blocker` is the OS's own plain blocker box: shown only
 * when the Founders Circle is not on for the founder, because the network's blocker section
 * takes its place. `coaching_interest` is a switch: `yes` when on, empty when off.
 */
export const UPDATE_QUESTION_NAMES = [
  'mrr_cad',
  'paying_customers',
  'traction',
  'biggest_blocker',
  'volta_help',
  'coaching_interest',
] as const;

/** The name of one of the stand-in form's own questions. */
export type UpdateQuestionName = (typeof UPDATE_QUESTION_NAMES)[number];

/** The stand-in form's own answers, by question. An unanswered question is an empty string. */
export type UpdateAnswers = Readonly<Record<UpdateQuestionName, string>>;

/**
 * This month's update for the signed-in person's company (J3: one update per company per
 * month).
 */
export type MonthlyUpdateState =
  /** Staff and coaches have no company, so no update to write. */
  | { readonly kind: 'not_a_founder' }
  /** Not submitted yet. `draft` is what the form's Save button last kept, or empty answers. */
  | {
      readonly kind: 'open';
      /** `YYYY-MM`, the current month in Atlantic time (CONTRACTS, position 10). */
      readonly month: string;
      /** The founder's company, for the form's title ("Monthly Update — {company}"). */
      readonly companyName: string;
      readonly draft: UpdateAnswers;
      /** When Save was last pressed, or null when it never was. */
      readonly draftSavedAt: Date | null;
    }
  /** Submitted, by this founder or a co-founder. The form is not shown again this month. */
  | {
      readonly kind: 'submitted';
      readonly month: string;
      readonly answers: UpdateAnswers;
      readonly submittedAt: Date;
      /** The founder of the company who submitted it. */
      readonly submittedByName: string | null;
      readonly wasSubmittedByMe: boolean;
      /**
       * I3: whether the Founders Circle is on for this founder, so the page may link to it. A
       * courtesy only: the network's own pages refuse by themselves.
       */
      readonly canOpenNetwork: boolean;
    };

/** Input of `saveUpdateDraft`. */
export interface SaveUpdateDraftInput {
  /** The stand-in form's own answers. Nothing of the blocker section (privacy rule 5). */
  readonly answers: UpdateAnswers;
}

/** Input of `submitUpdateWithoutNetwork`: the form's own answers, as for Save. */
export interface SubmitOwnUpdateInput {
  readonly answers: UpdateAnswers;
}

/** What `submitUpdateWithoutNetwork` reports back. */
export interface OwnUpdateSubmitted {
  readonly month: string;
  /** False when a co-founder's update for the month was already in: these answers were dropped. */
  readonly wasMine: boolean;
}

/** What `saveUpdateDraft` reports back. */
export interface UpdateDraftSaved {
  readonly month: string;
  readonly savedAt: Date;
}
