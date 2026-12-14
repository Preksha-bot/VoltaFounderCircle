/**
 * Which open blockers still need a status: at the monthly update (spec 01 B-8; CONTRACTS section
 * 7, position 7) and in part 4 of the weekly email (spec 01 E-2; position 8).
 *
 * Pure. "A month" is a business rule the matching feature owns (`matching.atlanticMonthOf`, E2),
 * so the caller hands it in as `monthOf`: this file never works a month out for itself.
 */

/** Names the calendar month an instant falls in, as `YYYY-MM`. */
export type MonthOf = (instant: Date) => string;

/** What `needsStatusTap` needs to know about an open blocker. */
export interface StatusTapFacts {
  /** The monthly update the blocker was written in, or null when it was added during the month. */
  readonly updateMonth: string | null;
  /** True when a status tap carrying the update's month is already logged. */
  readonly hasTapForUpdate: boolean;
  /** The latest status tap of any kind, or null when it never had one. */
  readonly lastTappedAt: Date | null;
}

/**
 * Spec 01 B-8: says whether an open blocker must be given a status before this month's update
 * can be submitted.
 *
 * It does NOT need one when it already has a status tap for this update's month: a tap carrying
 * that month, or one made inside that calendar month (position 7).
 *
 * Not in the drafts: a blocker that was itself written in this month's update needs none
 * either. It can only be met again when a co-founder opens the same month's form, and asking
 * "still stuck?" about a blocker posted with that very update would be asking for nothing.
 *
 * @param updateMonth the month of the update being written, `YYYY-MM`.
 */
export function needsStatusTap(
  blocker: StatusTapFacts,
  updateMonth: string,
  monthOf: MonthOf,
): boolean {
  if (blocker.updateMonth === updateMonth || blocker.hasTapForUpdate) return false;
  return blocker.lastTappedAt === null || monthOf(blocker.lastTappedAt) !== updateMonth;
}

/** What `isAwaitingStatus` needs to know about an open blocker. */
export interface AwaitingStatusFacts {
  readonly postedAt: Date;
  /** The latest status tap of any kind, or null when it never had one. */
  readonly lastTappedAt: Date | null;
}

/**
 * Spec 01 E-2, part 4: says whether an open blocker is "still waiting for a status" in this
 * week's email.
 *
 * Not in the drafts, which give only those words (position 8): it is waiting when it was posted
 * before the current month began and has had no status tap inside the current month.
 *
 * @param now the present instant, from `ctx.clock.now()`.
 */
export function isAwaitingStatus(
  blocker: AwaitingStatusFacts,
  now: Date,
  monthOf: MonthOf,
): boolean {
  const currentMonth = monthOf(now);
  // `YYYY-MM` sorts as text in calendar order.
  if (monthOf(blocker.postedAt) >= currentMonth) return false;
  return blocker.lastTappedAt === null || monthOf(blocker.lastTappedAt) !== currentMonth;
}
