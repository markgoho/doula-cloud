#!/usr/bin/env bun
// Announce a red trunk at the top of every session (#1021).
//
// CI on trunk runs `migrate` against the real doula-cloud-pg and then
// `deploy-api`/`deploy-ops`. None of those runs on a pull request, so a
// green PR says nothing about them and a session that only ever watches
// PR checks will never learn trunk is broken. #967 broke `migrate` and
// trunk stayed red across seven merges for two and a half hours, because
// every PR in that window was green.
//
// `.github/workflows/trunk-red.yml` is the durable half of the alarm: it
// files an assigned issue. This is the half that reaches an agent, which
// does not read GitHub notifications -- it puts the failure in front of a
// session before it branches from a trunk that does not build or deploy.
//
// It reads CI's own runs on every start, and those of any other workflow
// that has an open alarm issue (#1672). The issue only says where to look:
// it stays open after a later commit passes (#2504), so the runs decide.
// A canceled run is judged by `scripts/ci-canceled.ts` (#4112); one that a
// newer run replaced says nothing about trunk, and the run before it does.
//
// Deliberately advisory, never blocking: red trunk is often exactly what
// the session has been opened to fix, and a hook that refused to let work
// start would be the wrong tool. It also fails open on any error -- no
// network, no gh, rate-limited -- because a hook that breaks a session
// over its own diagnostics is worse than one that stays quiet.
//
// It prints to stdout: Claude Code gives a session the stdout of a
// SessionStart hook that exits 0, and never its stderr.
import { CANCELED, classifyCanceledRun } from '../../scripts/ci-canceled.ts';

const REPO = 'markgoho/doula-cloud';
const CI_PATH = '.github/workflows/ci.yml';
const RED = new Set(['failure', 'timed_out', 'startup_failure']);
const MARKER = /<!-- trunk-red: (\.github\/workflows\/[\w.-]+) -->/;

const RUNS_READ = 20;
// Each canceled run costs one call, and one more for each job it stopped.
const MAX_CANCELED_READ = 5;
// Under the 30 seconds the hook is registered with, after which Claude Code
// discards what it printed.
const STOP_READING_AFTER_MS = 12_000;

type Run = {
  id: number;
  name: string;
  event: string;
  status: string;
  conclusion: string | null;
  head_sha: string;
  html_url: string;
  run_attempt?: number;
  run_started_at?: string;
};
type Issue = { number: number; body: string | null; pull_request?: unknown };
type RedTrunk = {
  latest: Run;
  timedOut?: string;
  streak: number;
  sawGreen: boolean;
};

async function gh<T>(endpoint: string): Promise<T | null> {
  try {
    const child = Bun.spawn([process.env.GH_BIN || 'gh', 'api', endpoint], {
      stdout: 'pipe',
      stderr: 'ignore',
    });
    const out = await new Response(child.stdout).text();
    return (await child.exited) === 0 ? (JSON.parse(out) as T) : null;
  } catch {
    return null;
  }
}

async function readRuns(path: string): Promise<Run[]> {
  const file = path.slice(path.lastIndexOf('/') + 1);
  const answer = await gh<{ workflow_runs?: Run[] }>(
    `repos/${REPO}/actions/workflows/${file}/runs?branch=trunk&per_page=${RUNS_READ}`
  );
  return answer?.workflow_runs ?? [];
}

/**
The open alarm of each workflow, by the workflow's path, newest issue first.
*/
async function readAlarms(): Promise<Map<string, number>> {
  const issues =
    (await gh<Issue[]>(
      `repos/${REPO}/issues?labels=trunk-red&state=open&per_page=100`
    )) ?? [];
  const alarms = new Map<string, number>();
  for (const issue of issues) {
    const path = MARKER.exec(issue.body ?? '')?.[1];
    if (path && issue.pull_request === undefined && !alarms.has(path)) {
      alarms.set(path, issue.number);
    }
  }
  return alarms;
}

/**
 * Walks back from the newest completed run to the newest that passed, over
 * the runs that say nothing about trunk. Null when no red run is ahead of it.
 */
function findRed(runs: Run[]): RedTrunk | null {
  let red: RedTrunk | null = null;
  let canceledRead = 0;
  for (const run of runs) {
    if (run.status !== 'completed') continue;
    if (run.conclusion === 'success') {
      if (red) red.sawGreen = true;
      break;
    }
    let timedOut: string | undefined;
    if (run.conclusion === CANCELED) {
      if (
        canceledRead >= MAX_CANCELED_READ ||
        performance.now() > STOP_READING_AFTER_MS
      ) {
        continue;
      }
      canceledRead++;
      try {
        const verdict = classifyCanceledRun(REPO, run);
        if (!verdict.red) continue;
        timedOut = verdict.reason;
      } catch {
        continue;
      }
    } else if (!RED.has(run.conclusion ?? '')) {
      continue;
    }
    red ??= { latest: run, timedOut, streak: 0, sawGreen: false };
    red.streak++;
  }
  return red;
}

async function failedJobs(run: Run): Promise<string> {
  const answer = await gh<{
    jobs?: { name: string; conclusion: string | null }[];
  }>(
    `repos/${REPO}/actions/runs/${run.id}/attempts/${run.run_attempt ?? 1}/jobs?per_page=100`
  );
  return (answer?.jobs ?? [])
    .filter((job) => RED.has(job.conclusion ?? ''))
    .map((job) => job.name)
    .join(', ');
}

async function describe(red: RedTrunk, alarm?: number): Promise<string[]> {
  const { latest, timedOut, streak, sawGreen } = red;
  const sha = latest.head_sha.slice(0, 8);
  const where =
    latest.event === 'push'
      ? `on ${sha}`
      : `on a ${latest.event} run (it built ${sha}, which did not cause it)`;
  const jobs = timedOut ? '' : await failedJobs(latest);
  const lines = [
    timedOut
      ? `  Latest trunk ${latest.name} was stopped before it finished ${where} — ${timedOut}.`
      : `  Latest trunk ${latest.name} failed ${where}${jobs ? ` — failing job(s): ${jobs}` : ''}.`,
  ];
  if (streak > 1) {
    lines.push(
      `  It has failed ${sawGreen ? '' : 'at least '}${streak} runs in a row, not counting runs a newer one replaced.`
    );
  } else if (sawGreen) {
    lines.push('  This is the first failing run.');
  }
  lines.push(`  ${latest.html_url}`);
  if (alarm !== undefined) lines.push(`  Alarm issue: #${alarm}`);
  return lines;
}

const [ciRuns, alarms] = await Promise.all([readRuns(CI_PATH), readAlarms()]);
// Started before CI is judged, because judging it blocks on its own reads.
const others = alarms
  .keys()
  .filter((path) => path !== CI_PATH)
  .map((path) => ({ path, runs: readRuns(path) }))
  .toArray();

const reds: { path: string; red: RedTrunk }[] = [];
const ciRed = findRed(ciRuns);
if (ciRed) reds.push({ path: CI_PATH, red: ciRed });
for (const { path, runs } of others) {
  const red = findRed(await runs);
  if (red) reds.push({ path, red });
}

if (reds.length > 0) {
  const found = await Promise.all(
    reds.map(({ path, red }) => describe(red, alarms.get(path)))
  );
  const lines = ['TRUNK IS RED.', ...found.flatMap((part) => [...part, ''])];
  if (ciRed) {
    lines.push(
      '  `migrate`, `deploy-api` and `deploy-ops` run ONLY on trunk, so a green PR',
      '  proves nothing about them. While CI is red nothing is deploying, and a',
      '  branch cut from it inherits the breakage.',
      ''
    );
  }
  lines.push(
    '  Fix or triage this before landing unrelated work. See the open `trunk-red`',
    '  issue, filed automatically by .github/workflows/trunk-red.yml.'
  );
  console.log(lines.join('\n'));
}
