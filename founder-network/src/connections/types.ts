/**
 * The ports: every seam between the Founders Circle and something outside it.
 *
 * A feature depends on these interfaces and nothing else in this folder. Each has a stand-in
 * beside it (`standin-*.ts`). Swapping a stand-in for the real thing means writing one adapter
 * that implements the interface and changing one line in `src/app-context/index.ts`; no file
 * under `src/features/` changes (phase2-code-standards, section 2).
 *
 * | Port                | Connection | Stand-in                          |
 * | ------------------- | ---------- | --------------------------------- |
 * | `SessionConnection` | C1, C7     | `os/standin-session.ts`           |
 * | `EmailConnection`   | C5         | `email/standin-outbox.ts`         |
 * | `TidyProvider`      | AI service | none: `ai/claude.ts` (see below)  |
 *
 * The AI seam holds Claude Sonnet 5.5 (`ai/claude.ts`, ASSUMPTIONS C1). `AI_SERVICE=standin`
 * puts a local stand-in in its place, and `AI_STANDIN` picks it (`ai/index.ts`): the rule-based
 * `ai/standin-rules.ts` (C9), or `ai/standin-unavailable.ts`, which always fails, so the
 * fallback card (C8) can be shown in the running app.
 *
 * The OS's data (C2, C3, C7) is not a TypeScript port: it is read through the SQL views of
 * `supabase/migrations/0002_os_connections.sql`, and `os/os-data.ts` is the one file that names
 * them.
 */

// ---------------------------------------------------------------------------------------------
// C1, C7  Who is signed in
// ---------------------------------------------------------------------------------------------

/** The three roles a signed-in person can have (`docs/database.md`, section 3). */
export type PersonRole = 'founder' | 'coach' | 'staff';

/**
 * The OS's sign-in, as far as we need it: whose request is this.
 *
 * Only the id comes from here. The person's name, company and role are read from the database
 * as that person (`network.current_person`), never from the session, so a role is never taken
 * from data the browser holds (spec 08 V8, V10).
 */
export interface SessionConnection {
  /**
   * Returns the sign-in id of the person making the current request, or null when nobody is
   * signed in. The real adapter returns the `sub` of `supabase.auth.getClaims()`.
   */
  getSignedInPersonId(): Promise<string | null>;
}

// ---------------------------------------------------------------------------------------------
// C5  Send one email
// ---------------------------------------------------------------------------------------------

/**
 * The three kinds of email version 1 sends (spec 07 A3.4, A3.12): the weekly email to a founder,
 * the daily flag email to Volta staff, and since 11 Dec the weekly summary to Volta
 * (ASSUMPTIONS I7).
 */
export type EmailKind = 'weekly_digest' | 'staff_flag' | 'staff_weekly_summary';

/** One email, complete, exactly as it is handed to the sender (spec 07 D3). */
export interface EmailMessage {
  /** Which of our emails this is. */
  readonly kind: EmailKind;
  /**
   * The sign-in id of the person it is for. Null for the one email that goes to an address and
   * not to a person: the weekly summary sent to the address in the app's settings
   * (`config.staffSummaryEmail`, I7), which may belong to nobody the OS knows. A weekly email
   * and a flag email always name a person.
   */
  readonly toPersonId: string | null;
  /** Their name, for the "To" line. Null exactly when `toPersonId` is: the address stands alone. */
  readonly toName: string | null;
  /**
   * Their address. From `EmailConnection.findRecipient`, or, when `toPersonId` is null, the
   * address in the app's settings.
   */
  readonly toAddress: string;
  /** The sender's address: `config.emailFrom`. */
  readonly fromAddress: string;
  /** The subject line. Privacy rule 2: never an unnamed founder's name or company. */
  readonly subject: string;
  /** The plain-text body. Headlines and links only: never reply text (spec 07 A3.6). */
  readonly textBody: string;
  /** The same content as HTML. */
  readonly htmlBody: string;
  /**
   * Extra message headers by name. The weekly email carries the two one-click unsubscribe
   * headers here (`List-Unsubscribe`, `List-Unsubscribe-Post`: spec 07 D2, H6).
   */
  readonly headers: Readonly<Record<string, string>>;
}

/** What handing an email over gave. A failure is a value: the job decides what to do next. */
export type EmailSendResult =
  | { readonly status: 'sent' }
  /** `reason` is a short token or sentence for a log line. It never contains an address. */
  | { readonly status: 'failed'; readonly reason: string };

/** Who an email goes to, as the sender knows them. */
export interface EmailRecipient {
  readonly personId: string;
  readonly name: string;
  readonly address: string;
}

/**
 * The OS's email sender: "send this email to this person" (spec 07 A3.14).
 *
 * It also resolves a person's address. Our jobs run for nobody (`service_role`) and no
 * connection view carries another person's email address (`docs/database.md`, section 4: "the
 * email connection resolves it from the id"), so the sender's side is the only place an address
 * can come from.
 */
export interface EmailConnection {
  /**
   * Returns the name and address the sender holds for a person, or null when it knows no such
   * person. Privacy rule 6: use the address to build the message and nowhere else; never log it.
   */
  findRecipient(personId: string): Promise<EmailRecipient | null>;
  /**
   * Hands one email to the sender. Resolves to `failed` for a refusal the sender reports;
   * rejects only when the sender cannot be reached at all.
   *
   * A message whose `toPersonId` is null is sent to `toAddress` as it stands (I7): the real
   * adapter must be able to send to a bare address as well as to a person of the OS.
   */
  send(message: EmailMessage): Promise<EmailSendResult>;
}

// ---------------------------------------------------------------------------------------------
// The AI service behind the tidy step (A1, C1)
// ---------------------------------------------------------------------------------------------

/** One topic the AI may place a blocker under, as it is listed in the request (spec 06 C17). */
export interface TidyTopicOption {
  /** The topic's short id. It is what the answer must give back (spec 06 C8). */
  readonly id: string;
  readonly broadName: string;
  readonly specificName: string;
  /** The one-line example of what belongs under the topic, if it has one. */
  readonly example: string | null;
}

/** Everything one request to the AI service carries (C2: one request returns everything). */
export interface TidyProviderRequest {
  /** What the AI is asked to do: written by the tidy feature, the same for every provider. */
  readonly instructions: string;
  /**
   * The founder's blocker, already scrubbed of known names and contact details and marked off
   * as data by our code (privacy rule 7). A provider sends it as it is.
   */
  readonly blockerText: string;
  /** The current topic list, in its fixed order. */
  readonly topicOptions: readonly TidyTopicOption[];
  /** The JSON Schema the answer must follow, for providers that can enforce one (C3). */
  readonly answerJsonSchema: Readonly<Record<string, unknown>>;
  /** Aborted when the tidy step stops waiting (C8: `config.aiTimeoutMs`). */
  readonly signal: AbortSignal;
}

/**
 * The AI service: Claude Sonnet 5.5 (C1, `ai/claude.ts`), or a local stand-in. The app only ever
 * talks to this interface.
 *
 * A real adapter has one job: turn a `TidyProviderRequest` into a single request to its
 * provider (instructions, the text, the topic list and the answer shape), honour `signal`, and
 * return the provider's answer parsed as JSON. It does not check, repair or interpret the
 * answer: every check (the answer's shape, the topic id, names coming back) stays in
 * `src/features/tidy`, so it is the same whichever provider is behind the port.
 *
 * It must not log the request or the answer (privacy rules 5 and 6), and it must not retry.
 */
export interface TidyProvider {
  /** A short label for log lines and the prototype's controls, for example `standin-rules`. */
  readonly name: string;
  /**
   * Sends one request and resolves to the provider's raw JSON answer.
   *
   * Rejects when the provider is slow (the signal aborts), down, or answers with something that
   * is not JSON. The tidy step treats every rejection the same way (C8).
   */
  complete(request: TidyProviderRequest): Promise<unknown>;
}

// ---------------------------------------------------------------------------------------------
// All of them
// ---------------------------------------------------------------------------------------------

/** Every outside seam, as the context carries them (`ctx.connections`). */
export interface Connections {
  readonly session: SessionConnection;
  readonly email: EmailConnection;
  readonly ai: TidyProvider;
}
