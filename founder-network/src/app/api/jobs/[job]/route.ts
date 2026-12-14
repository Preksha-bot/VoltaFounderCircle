/**
 * `POST /api/jobs/[job]`: the address a scheduler calls to run one job (connection C6; spec 07
 * A4.3, D7; ASSUMPTIONS A3, H8).
 *
 * `[job]` is `weekly_digest`, `reply_text_cleanup`, `flag_check`, `blocker_cleanup` or
 * `staff_weekly_summary`. The caller sends `Authorization: Bearer <JOB_SECRET>`; nobody is signed
 * in and no cookie is read. How Supabase Cron would call it is in
 * `supabase/scheduled-jobs.example.sql`.
 *
 * The handler holds no rule: it is one `route()` call (`src/app-context/route.ts`) around
 * `jobs.runJobFromScheduler`, which checks the secret before it looks at the job's name.
 *
 * | What happened                                   | Status | Body                                |
 * | ----------------------------------------------- | ------ | ----------------------------------- |
 * | The job ran and succeeded                       | 200    | `{ ok: true, kind: 'ran', run }`    |
 * | The off switch is set and the job was skipped   | 200    | `{ ok: true, kind: 'skipped', … }`  |
 * | The job ran and failed (the run is on record)   | 500    | `{ ok: false, kind: 'ran', run }`   |
 * | The secret is missing or wrong                  | 403    | `{ ok: false, error }`              |
 * | The secret is right, the job's name is not      | 404    | `{ ok: false, error }`              |
 *
 * The body carries ids, closed-set words, dates and counts only (privacy rule 6).
 */

import { route, type RouteReply } from '@/app-context/route';
import { runJobFromScheduler, type JobRunReport } from '@/features/jobs';

/**
 * What Next.js passes a route handler of this address. Written out instead of the generated
 * `RouteContext<'/api/jobs/[job]'>` helper, so the file type-checks before `next typegen` ran.
 */
interface JobRouteContext {
  readonly params: Promise<{ readonly job: string }>;
}

/** `Authorization: Bearer <token>`. The scheme's name is not case-sensitive (RFC 9110). */
const BEARER_HEADER_PATTERN = /^Bearer +(\S+)$/i;

/** Reads the bearer token of a request, or null when it carries none. */
function bearerTokenOf(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (header === null) return null;
  return BEARER_HEADER_PATTERN.exec(header.trim())?.[1] ?? null;
}

/**
 * Turns a job's report into the answer a scheduler gets: 200 for a run that succeeded or was
 * skipped, 500 for a run that failed, so the scheduler's own history shows it (spec 07 D7).
 */
function replyForJobRun(report: JobRunReport): RouteReply {
  if (report.kind === 'skipped') {
    return {
      status: 200,
      body: { ok: true, kind: report.kind, jobName: report.jobName, reason: report.reason },
    };
  }
  const { run } = report;
  const hasFailed = run.status === 'failed';
  return {
    status: hasFailed ? 500 : 200,
    body: {
      ok: !hasFailed,
      kind: report.kind,
      run: {
        runId: run.runId,
        jobName: run.jobName,
        status: run.status,
        startedAt: run.startedAt.toISOString(),
        finishedAt: run.finishedAt?.toISOString() ?? null,
        counts: run.counts,
      },
    },
  };
}

/** Runs the job named in the address for a caller who sent the job secret. */
export async function POST(request: Request, { params }: JobRouteContext): Promise<Response> {
  const { job } = await params;
  return route({ name: 'jobs.run', onSuccess: replyForJobRun }, (ctx) =>
    runJobFromScheduler(ctx, { jobName: job, bearerToken: bearerTokenOf(request) }),
  );
}
