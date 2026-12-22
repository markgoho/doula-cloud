// Whether a canceled trunk run is a failure (#3900). GitHub concludes a run
// as canceled both when a newer push replaces it in the queue, which is
// routine, and when a job hits its `timeout-minutes`, which is not.
//
// The jobs of the two read the same: a canceled job at a canceled step. Only
// the annotations on the job say who stopped it. The one that says a newer
// run did makes the run routine; anything else is a failure, so a message
// that GitHub rewords opens an alarm instead of hiding a timeout.
import { runOrThrow } from '../.claude/hooks/run.ts';

export const CANCELED = 'cancelled'; // spelling:ignore: the value GitHub's API sends

const SUPERSEDED = /higher priority waiting request/i;
/**
What GitHub writes on every canceled job, whatever stopped it.
*/
const SAYS_NOTHING = 'The operation was canceled.';

type Job = {
  id: number;
  name: string;
  conclusion: string | null;
  completed_at?: string | null;
  steps?: { name: string; conclusion: string | null }[];
};
export type CanceledVerdict = { red: boolean; reason: string };

/**
A job that a runner worked on. One canceled while it waited has no steps.
*/
const hasStarted = (job: Job) => (job.steps ?? []).length > 0;

export const wasStopped = (job: Omit<Job, 'id'>) =>
  job.conclusion === CANCELED && (job.steps ?? []).length > 0;

/**
 * The verdict for a canceled run's jobs, each with the messages of its
 * annotations. `attemptStart` leaves out the jobs that a rerun carries over
 * from the attempt before it.
 */
export function classifyCanceled(
  jobs: (Job & { annotations: string[] })[],
  attemptStart?: string
): CanceledVerdict {
  const started = jobs.filter(
    (job) =>
      hasStarted(job) &&
      !(
        attemptStart &&
        job.completed_at &&
        Date.parse(job.completed_at) < Date.parse(attemptStart)
      )
  );
  if (started.length === 0) {
    return { red: false, reason: 'no job started: canceled in the queue' };
  }
  const reasons = started
    .filter((job) => wasStopped(job))
    .map((job) => {
      const why = job.annotations.filter((message) => message !== SAYS_NOTHING);
      return {
        isSuperseded: why.some((message) => SUPERSEDED.test(message)),
        text: `${job.name}: ${why.join('; ') || 'no reason given'}`,
      };
    });
  const superseded = reasons.find((reason) => reason.isSuperseded);
  if (superseded && reasons.every((reason) => reason.isSuperseded)) {
    return {
      red: false,
      reason: `a newer run replaced it: ${superseded.text}`,
    };
  }
  return {
    red: true,
    reason:
      reasons
        .filter((reason) => !reason.isSuperseded)
        .map((reason) => reason.text)
        .join('; ') || 'canceled after a job started, with no job stopped',
  };
}

function gh(endpoint: string): unknown {
  return JSON.parse(runOrThrow([process.env.GH_BIN || 'gh', 'api', endpoint]));
}

/**
 * Reads the canceled attempt's jobs, and the annotations of each job that
 * was stopped, and classifies them. It throws when a read fails.
 */
export function classifyCanceledRun(
  repo: string,
  run: { id: number; run_attempt?: number; run_started_at?: string }
): CanceledVerdict {
  const answer = gh(
    `repos/${repo}/actions/runs/${run.id}/attempts/${run.run_attempt ?? 1}/jobs?per_page=100`
  ) as { jobs?: Job[] };
  const jobs = (answer.jobs ?? []).map((job) => ({
    ...job,
    annotations: wasStopped(job)
      ? (
          gh(`repos/${repo}/check-runs/${job.id}/annotations`) as {
            message: string;
          }[]
        ).map((annotation) => annotation.message)
      : [],
  }));
  return classifyCanceled(jobs, run.run_started_at);
}
