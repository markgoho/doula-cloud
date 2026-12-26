#!/usr/bin/env bun
// The trunk-red alarm (#1021, #1639): what `.github/workflows/trunk-red.yml`
// runs when a workflow it watches completes on trunk.
//
// - A red run opens an assigned `trunk-red` issue, or comments on the one
//   that is open for the same workflow.
// - A passing run closes the open issue of the same workflow only when it
//   ran on a commit that issue recorded as failing (#2504). A pass on any
//   other commit says once that the failure was never reproduced on its
//   own commit, and leaves the issue open.
// - A run that failed on infrastructure, on its first attempt, opens
//   nothing (#2819): `ci-heal.yml` is rerunning it, and the rerun's own
//   completion is what this acts on.
// - A run canceled in the queue, or replaced by a newer run, opens nothing
//   (#1207); for a push it says so on the pull request that the commit
//   came from. A run canceled for any other reason after a job started,
//   which is how GitHub concludes a job's timeout, is red (#3900); which
//   of the two it is, `ci-canceled.ts` decides.
//
// **One alarm per watched workflow.** An alarm issue belongs to the
// workflow whose file path is in the marker in its body. Every lookup
// filters by that marker, so `CI` going green cannot close the issue a
// failed site deploy opened, and the reverse. The path and not the name,
// because a change to a workflow's `name:` must not orphan an open alarm.
//
// The logic is here and not in the workflow file because `workflow_run`
// runs from the default branch only: no pull request can exercise that
// workflow. `scripts/trunk-red.test.ts` spawns this file with crafted
// payloads against a stand-in `gh` (the `GH_BIN` seam), and the `scripts`
// job is a required check.
//
// Every call is `gh api` (REST). `gh issue ...` spends the GraphQL budget
// that every session shares.
import { runOrThrow } from '../.claude/hooks/run.ts';
import {
  CANCELED,
  classifyCanceledRun,
  wasStopped,
  type CanceledVerdict,
} from './ci-canceled.ts';
import { classifyRun } from './ci-transient.ts';

const LABEL = 'trunk-red';
const ASSIGNEE = 'markgoho';
const ALARM_WORKFLOW = '.github/workflows/trunk-red.yml';

/**
The fields of a `workflow_run` object that the alarm reads.
*/
type Run = {
  id: number;
  name: string;
  path: string;
  event: string;
  conclusion: string | null;
  head_sha: string;
  run_attempt?: number;
  run_started_at?: string;
  // Absent or null on some payloads; a dispatched run's is the trunk
  // head's, which is not a commit that caused the run.
  head_commit?: { message?: string | null } | null;
  html_url: string;
};

type Job = {
  name: string;
  conclusion: string | null;
  steps?: { name: string; conclusion: string | null }[];
};

type Issue = { number: number; body: string | null; pull_request?: unknown };

/**
 * What a watched workflow means, for the text of its alarm. A workflow
 * with no entry here gets `GENERIC`, so watching one more workflow needs
 * only its name in the `workflows:` list of the alarm workflow.
 */
type Meaning = {
  /**
  What a canceled run leaves without evidence.
  */
  unproven: string;
  /**
  What a person must know while the alarm is open.
  */
  whileOpen: string;
};

const CI_PATH = '.github/workflows/ci.yml';
const APPLY_ENV =
  'USER_PROJECT_OVERRIDE=true GOOGLE_BILLING_PROJECT=doula-cloud';

const MEANING: Record<string, Meaning> = {
  [CI_PATH]: {
    unproven: 'migrate, deploy-api and deploy-ops have',
    whileOpen:
      'The migrate, deploy-api and deploy-ops jobs run ONLY on trunk, so a green pull request says nothing about them. While this issue is open, **no deploy is reaching the environment** and trunk is not a safe base to branch from. One job is different: if `schema-drift` is the only one named above, it held back no deploy. Its log says which of two things happened: the deployed schema differs from the one every test uses, with each object named (docs/testing/api.md, "When the deployed schema differs", says what to do), or the two could not be compared.',
  },
  '.github/workflows/firebase-hosting-merge.yml': {
    unproven: 'the build and the deploy of the marketing site have',
    whileOpen:
      'This workflow builds and deploys the marketing site. It runs ONLY on a push to trunk, on a `practice-page-published` dispatch, and once a day after midnight UTC, so a green pull request says nothing about it. While this issue is open, **the live marketing site can be behind trunk**: a merged change to the site, a Practice page published or changed after the last passing run, or a version of the Terms or the Privacy Policy that started since then, is possibly not live.',
  },
  '.github/workflows/practice-pages.yml': {
    unproven: 'the bundle of the published Practice pages has',
    whileOpen:
      'This workflow reads every published Practice page and request link from the database and hands them to the site. It runs after `migrate` when a push changes what it reads, on a `practice-page-published` dispatch, and once a day. While this issue is open, **a Practice page published, changed or turned off since the last passing run is possibly not live**. A query that names a missing table or grant ran before the migration that adds it: a rerun passes once that `migrate` has.',
  },
  '.github/workflows/hosting-edge-check.yml': {
    unproven:
      'the comparison of the Hosting edge ranges with the last day of traffic has',
    whileOpen:
      "This check runs once a day. It fails when the Firebase Hosting rewrite connects from an address of Google's own outside `hostingEdgeRanges` in `api/internal/clientip`, or a range in that list stops being Google's own. While this issue is open, **clientip.From can be returning Google's address for callers who come through Hosting**: they share one rate-limit bucket, and `signer_ip` and `terms_accepted` record the edge. The failed run's log names each address; see #1867 for how the ranges were chosen.",
  },
  '.github/workflows/help-alarm.yml': {
    unproven: 'the check that Help is following trunk has',
    whileOpen:
      'Once a day this checks that the scheduled task that keeps doula.cloud/help true is still running. While this issue is open, **Help can say things about the app that are no longer true**. The failed step names the reason. A marker that has not moved means that the task has stopped, and only the founder can turn it back on, in the DoulaCloud project. A missing marker is started again with `bun scripts/help-marker.ts start <commit>`, at the last commit Help is known to match. A rerun passes once the marker moves.',
  },
  '.github/workflows/nyc-zips.yml': {
    unproven:
      "the comparison of the NYC ZIP list with HUD's newest quarter has",
    whileOpen:
      'This job compares the NYC ZIP list in `rates.json` with HUD once a month. While this issue is open, **a ZIP that HUD has moved into or out of New York City can be priced at the wrong New York Medicaid rate**. An `HTTP 401` from HUD means that its token is refused: create a new one and add it as a new version of the secret, as docs/environment.md, "The NYC ZIP list", says. Anything else is possibly HUD being down, and a rerun settles it.',
  },
  '.github/workflows/claim-differences.yml': {
    unproven: 'the comparison of what payers paid with the claims rules has',
    whileOpen:
      'This job asks the API once a week which payers settle a service differently from what `rules.json` expected, and keeps one issue for each. While this issue is open, **a rate or a rule that is wrong can go on pricing Claims with nobody told**. A `401` means that the API refused the identity of the workflow, a `404` that the deploy with the endpoint has not landed, and a `5xx` is in the logs of the API. A rerun settles a cold start.',
  },
  '.github/workflows/claims-sources.yml': {
    unproven: 'the comparison of the claims rules with their sources has',
    whileOpen:
      'This job fetches every page a claims rule rests on once a week and compares it with the last copy. Red means that at least one page was not read, and the failed run names each one with the reason. While this issue is open, **a change to one of those pages is not seen**; the others were compared. A site that is down answers on a rerun. A page that has moved needs its new address in `rates.json` or `api/internal/payerrates/rules.json`. A page that refuses every run is marked `manual` there, with the reason and the day a person reads it again.',
  },
  '.github/workflows/payer-support.yml': {
    unproven: "the comparison of rates.json with Stedi's payer list has",
    whileOpen:
      "This job compares what each payer needs an enrollment for, in `rates.json`, with Stedi's public payer list once a week. While this issue is open, **a payer that Stedi has changed can have its Claims held for an enrollment it does not need, or sent without one it does**. An `HTTP` error is possibly Stedi being down, and a rerun settles it. Any other error means that the list has another shape: fix `scripts/payer-support.ts`.",
  },
  '.github/workflows/stedi-test-claims.yml': {
    unproven: "the filing of the code's own claims in Stedi's test mode has",
    whileOpen:
      "This job builds one claim of each kind once a week and files it to New York Medicaid in Stedi's test mode. While this issue is open, **a claim the code builds can be one that Stedi refuses**. The failed test names the payer and the kind of claim, and either Stedi's edits in its own words or the HTTP status. A `403` means that the key is not the test key: nothing else may run with it until docs/environment.md, \"The claims the code builds, in Stedi's test mode\", is checked. A `PERMISSION_DENIED` on the secret means that the grant in `terraform/secrets.tf` is not applied. A `5xx` is possibly Stedi being down, and a rerun settles it.",
  },
  '.github/workflows/terraform-plan.yml': {
    unproven: 'the comparison of the live project with `terraform/` has',
    whileOpen:
      'This plan runs on every push to trunk and once a day. On trunk it is red for one of two reasons: **the live project no longer matches `terraform/`** (a console change, a laptop `apply` that never landed a commit, or a merged Terraform change in the window before its laptop `apply`), or the plan could not run at all (the state lock, or Google Cloud auth). The job log says which. The drift table names each resource and the attributes that differ, never their values; it is in the job log, readable with `gh api repos/markgoho/doula-cloud/actions/jobs/<id>/logs --allow-escape-sequences`. The fix is a commit that matches the configuration to the live project, or a laptop `apply` from trunk that matches the live project to the configuration, never a dismissal: see docs/infrastructure.md, "Who may apply, and what CI may read". While this issue is open, **this required check can fail on a pull request that changes Terraform**, since it plans against the same live project. Other pull requests skip it (#4874), so this issue is the one place the drift shows.',
  },
};

const GENERIC: Meaning = {
  unproven: 'the jobs of this workflow have',
  whileOpen:
    'This workflow runs on trunk, so a green pull request says nothing about this failure. While this issue is open, what this workflow builds or deploys is possibly not reaching the environment.',
};

/**
A conclusion that opens the alarm.
*/
const RED = new Set(['failure', 'timed_out', 'startup_failure']);

const repo = process.env.REPO ?? process.env.GITHUB_REPOSITORY ?? '';
const replayId = process.env.REPLAY_RUN_ID ?? '';
// A replay never writes: it prints each write it would make.
const isDryRun = replayId !== '';

function fail(message: string): never {
  console.error(`::error::trunk-red: ${message}`);
  process.exit(1);
}

/**
 * `gh api`, with the JSON answer parsed. A failed call ends the run.
 */
function api(endpoint: string, method = 'GET', input?: object): unknown {
  if (method !== 'GET' && isDryRun) {
    console.log(`dry run: ${method} ${endpoint}`);
    console.log(JSON.stringify(input, null, 2));
    return {};
  }
  const arguments_ = ['api'];
  if (method !== 'GET') arguments_.push('--method', method);
  arguments_.push(endpoint);
  if (input) arguments_.push('--input', '-');
  const stdout = runOrThrow([process.env.GH_BIN || 'gh', ...arguments_], {
    input: input ? JSON.stringify(input) : undefined,
  });
  return JSON.parse(stdout || 'null');
}

/**
 * Says what was written. A replay writes nothing, so it says nothing.
 */
function wrote(message: string): void {
  if (!isDryRun) console.log(message);
}

async function readRun(): Promise<Run> {
  if (replayId) {
    if (!/^\d+$/.test(replayId)) {
      fail(`REPLAY_RUN_ID must be a run id (digits only), got "${replayId}"`);
    }
    return api(`repos/${repo}/actions/runs/${replayId}`) as Run;
  }
  const event = JSON.parse(
    await Bun.file(process.env.GITHUB_EVENT_PATH ?? '').text()
  ) as { workflow_run?: Run };
  if (!event.workflow_run) fail('the event holds no workflow_run');
  return event.workflow_run;
}

const marker = (path: string) => `<!-- ${LABEL}: ${path} -->`;
const ANY_MARKER = `<!-- ${LABEL}: `;
const shaMarker = (sha: string) => `<!-- ${LABEL}-sha: ${sha} -->`;
const SHA_MARKER = new RegExp(`<!-- ${LABEL}-sha: ([0-9a-f]{40}) -->`, 'g');
const ELSEWHERE_MARKER = `<!-- ${LABEL}-green-elsewhere -->`;

/**
 * The open alarm issues of one workflow, newest first. An open issue
 * with the label and no marker is from before #1639, when `CI` was the
 * only workflow watched, so it is `CI`'s.
 */
function openAlarms(path: string): Issue[] {
  const issues = api(
    `repos/${repo}/issues?labels=${LABEL}&state=open&per_page=100`
  ) as Issue[];
  return issues.filter((issue) => {
    // The issues endpoint lists pull requests too.
    if (issue.pull_request !== undefined) return false;
    const body = issue.body ?? '';
    if (body.includes(marker(path))) return true;
    return path === CI_PATH && !body.includes(ANY_MARKER);
  });
}

/**
 * One line per failed or stopped job, with the step it ended at. The jobs
 * of the attempt that failed: by the time this runs, a rerun can have
 * started, and the run's own jobs are then the rerun's.
 */
function readJobs(run: Run): Job[] | null {
  try {
    const answer = api(
      `repos/${repo}/actions/runs/${run.id}/attempts/${run.run_attempt ?? 1}/jobs?per_page=100`
    ) as { jobs?: Job[] };
    return answer.jobs ?? [];
  } catch (error) {
    // The alarm matters more than its detail: open it with the run link.
    console.log(`::warning::${(error as Error).message}`);
    return null;
  }
}

const isRed = (job: Job) => job.conclusion !== null && RED.has(job.conclusion);

// The order `Array#sort` gives with no compare function: UTF-16 code units, not the locale's.
function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

function failedJobs(jobs: Job[] | null): string {
  if (jobs === null) {
    return '- (the jobs of this run could not be read; see the run)';
  }
  const stopped = jobs
    .filter((job) => wasStopped(job))
    .map((job) => {
      const step = job.steps?.find((s) => s.conclusion === CANCELED);
      return `- **${job.name}** - stopped${step ? ` at step _${step.name}_` : ''}`;
    });
  const failed = jobs
    .filter((job) => isRed(job))
    .flatMap((job) => {
      const steps = (job.steps ?? []).filter(
        (step) => step.conclusion !== null && RED.has(step.conclusion)
      );
      return steps.length > 0
        ? steps.map(
            (step) => `- **${job.name}** - failed at step _${step.name}_`
          )
        : [`- **${job.name}** - \`${job.conclusion}\`, with no failed step`];
    });
  const lines = [...failed, ...stopped];
  return lines.length > 0
    ? new Set(lines).values().toArray().toSorted(byCodeUnit).join('\n')
    : '- (no job reported a failure conclusion; see the run)';
}

const run = await readRun();
// `path` can carry an `@ref` suffix for a workflow that another calls.
const path = run.path.split('@', 1)[0] ?? '';
const short = run.head_sha.slice(0, 8);
const subject = (run.head_commit?.message ?? '').split('\n', 1)[0] ?? '';
const meaning = MEANING[path] ?? GENERIC;
// Only a push run is the run of a commit. A dispatched run takes the
// trunk head as its `head_sha` and `head_commit`, so the subject there
// names a pull request that has nothing to do with the run.
const isPush = run.event === 'push';

console.log(
  `trunk-red: workflow=${JSON.stringify(run.name)} path=${path} event=${run.event} conclusion=${run.conclusion} head=${short} run=${run.html_url}${isDryRun ? ' (replay: no write is made)' : ''}`
);

if (!repo) fail('REPO is not set');
if (!path) fail('the run has no workflow path, so its alarm has no identity');

const TERRAFORM_PLAN_PATH = '.github/workflows/terraform-plan.yml';

/**
 * What each failed job of Terraform Plan plans, as terraform-plan.yml's
 * own touch rule has it (#2509): the root job takes `terraform/` less
 * every `terraform/stripe*` folder; each Stripe job takes
 * its own root and `terraform/stripe/`.
 */
const PLANNED: Record<
  string,
  { folder: string; plans: (file: string) => boolean }
> = {
  plan: {
    folder: 'terraform',
    plans: (file) =>
      file.startsWith('terraform/') && !file.startsWith('terraform/stripe'),
  },
  'plan-stripe-sandbox': {
    folder: 'terraform/stripe-sandbox',
    plans: (file) =>
      file.startsWith('terraform/stripe-sandbox/') ||
      file.startsWith('terraform/stripe/'),
  },
  'plan-stripe-live': {
    folder: 'terraform/stripe-live',
    plans: (file) =>
      file.startsWith('terraform/stripe-live/') ||
      file.startsWith('terraform/stripe/'),
  },
};

/**
 * The paragraph that leads the alarm of a Terraform Plan failure whose
 * own commit changed what a failed job plans: the plan is red until the
 * laptop `apply`, and that wait is not drift. Empty for anything else.
 */
function awaitingApply(jobs: Job[] | null): string {
  if (path !== TERRAFORM_PLAN_PATH || !isPush || jobs === null) return '';
  const planned = jobs
    .filter((job) => isRed(job))
    .flatMap((job) => PLANNED[job.name] ?? []);
  if (planned.length === 0) return '';
  let files: string[];
  try {
    const commit = api(`repos/${repo}/commits/${run.head_sha}`) as {
      files?: { filename: string }[];
    };
    files = (commit.files ?? []).map((file) => file.filename);
  } catch (error) {
    console.log(`::warning::${(error as Error).message}`);
    return '';
  }
  const waiting = planned.filter((job) =>
    files.some((file) => job.plans(file))
  );
  if (waiting.length === 0) return '';
  const changed = [
    ...new Set(files.filter((f) => waiting.some((index) => index.plans(f)))),
  ];
  return [
    `**This commit changed Terraform and is waiting for its apply.** ${run.name} is red until the \`apply\` from trunk lands.`,
    `Changed files:\n\n${changed.map((file) => `- \`${file}\``).join('\n')}`,
    `To clear it, read the plan before applying it:\n\n\`\`\`sh\ngit pull\n${waiting.map((job) => `${APPLY_ENV} terraform -chdir=${job.folder} plan${job.folder === 'terraform' ? ` -var applied_sha=$(git log -1 --format=%H -- terraform ':(exclude)terraform/stripe*')` : ''} -out=tfplan\n${APPLY_ENV} terraform -chdir=${job.folder} apply -lock-timeout=5m tfplan`).join('\n')}\ngh run rerun ${run.id} --failed\n\`\`\``,
  ].join('\n\n');
}

/**
 * The newest closed alarm of one workflow that recorded this commit as
 * failing, in its body or in a comment. A rerun of a run whose alarm a
 * later green run closed fails on the same commit, and it belongs on that
 * issue and not on a second one (#2681).
 */
function closedAlarmFor(workflowPath: string, sha: string): Issue | undefined {
  const issues = api(
    `repos/${repo}/issues?labels=${LABEL}&state=closed&per_page=30`
  ) as Issue[];
  return issues
    .filter(
      (issue) =>
        issue.pull_request === undefined &&
        (issue.body ?? '').includes(marker(workflowPath))
    )
    .find((issue) => {
      if ((issue.body ?? '').includes(shaMarker(sha))) return true;
      const comments = api(
        `repos/${repo}/issues/${issue.number}/comments?per_page=100`
      ) as { body: string | null }[];
      return comments.some((c) => (c.body ?? '').includes(shaMarker(sha)));
    });
}

function openOrUpdate(canceled?: CanceledVerdict): void {
  const jobs = readJobs(run);
  const how =
    run.conclusion === 'failure'
      ? 'failed'
      : `ended with \`${run.conclusion}\``;
  const trigger = isPush
    ? `**Commit:** ${subject || '(no commit message in the event)'} (${run.head_sha})`
    : `**Trigger:** a \`${run.event}\` event, not a push. This run has no commit and no pull request of its own. It built trunk at **${short}**, and that commit did not cause the run.`;
  const body = [
    awaitingApply(jobs),
    `**${run.name}** ${how} on trunk at **${short}**.`,
    failedJobs(jobs),
    canceled ? `**Why it stopped:** ${canceled.reason}` : '',
    trigger,
    `**Run:** ${run.html_url}`,
    meaning.whileOpen,
    `This issue is opened automatically by ${ALARM_WORKFLOW}. It closes itself only when ${run.name} passes on this same commit, which a rerun of the failed jobs does: \`gh run rerun ${run.id} --failed\`. A pass on a later commit comments here and leaves it open, because it does not prove this failure gone; close it by hand once you know why it failed.`,
    shaMarker(run.head_sha),
    marker(path),
  ]
    .filter((part) => part !== '')
    .join('\n\n');

  const existing = openAlarms(path)[0];
  if (existing) {
    api(`repos/${repo}/issues/${existing.number}/comments`, 'POST', { body });
    wrote(`commented on existing #${existing.number}`);
    return;
  }
  const closed = closedAlarmFor(path, run.head_sha);
  if (closed) {
    api(`repos/${repo}/issues/${closed.number}`, 'PATCH', { state: 'open' });
    api(`repos/${repo}/issues/${closed.number}/comments`, 'POST', { body });
    wrote(`reopened #${closed.number}`);
    return;
  }
  let where = short;
  if (!isPush) {
    where =
      run.event === 'repository_dispatch'
        ? 'a dispatched rebuild'
        : `a ${run.event} run`;
  }
  const created = api(`repos/${repo}/issues`, 'POST', {
    title: `Trunk is red: ${run.name} failed on ${where}`,
    body,
    labels: [LABEL],
    assignees: [ASSIGNEE],
  }) as { number?: number };
  wrote(`opened #${created.number}`);
}

/**
 * Closes an open alarm only when this pass is on a commit the alarm
 * recorded as failing, in its body or in a comment a later failure added
 * (#2504). A pass on another commit does not prove that failure gone: it
 * says so once and leaves the issue open.
 */
function close(): void {
  for (const issue of openAlarms(path)) {
    const comments = api(
      `repos/${repo}/issues/${issue.number}/comments?per_page=100`
    ) as { body: string | null }[];
    const texts = [issue.body ?? '', ...comments.map((c) => c.body ?? '')];
    const failing = texts.flatMap((text) =>
      text
        .matchAll(SHA_MARKER)
        .map((match) => match[1] as string)
        .toArray()
    );
    if (failing.includes(run.head_sha)) {
      api(`repos/${repo}/issues/${issue.number}/comments`, 'POST', {
        body: `${run.name} passed on trunk at ${short}, the commit that failed - ${run.html_url}. Closed automatically by ${ALARM_WORKFLOW}.`,
      });
      api(`repos/${repo}/issues/${issue.number}`, 'PATCH', {
        state: 'closed',
        state_reason: 'completed',
      });
      wrote(`closed #${issue.number}`);
      continue;
    }
    if (texts.some((text) => text.includes(ELSEWHERE_MARKER))) {
      console.log(
        `#${issue.number} already says a later commit passed; ${short} is not a commit it recorded as failing`
      );
      continue;
    }
    const failed =
      failing.length > 0
        ? [...new Set(failing)]
            .map((sha) => `**${sha.slice(0, 8)}**`)
            .join(', ')
        : 'the commit this issue names';
    api(`repos/${repo}/issues/${issue.number}/comments`, 'POST', {
      body: [
        `${run.name} passed on trunk at **${short}** (${run.head_sha}) - ${run.html_url}. That is not the commit that failed (${failed}), so the failure was never reproduced on its own commit, and this issue stays open.`,
        `To close it automatically, rerun the failed run's failed jobs (\`gh run rerun <run id> --failed\`); a pass there closes it. Otherwise close it by hand once you know why it failed. This is said once; a later pass on another commit adds nothing here.`,
        ELSEWHERE_MARKER,
      ].join('\n\n'),
    });
    wrote(`commented on #${issue.number}: passed on another commit`);
  }
}

/**
 * A canceled run is red unless it never started or a newer run replaced
 * it. A verdict that cannot be read is red, as in `isBeingRerun`.
 */
function judgeCanceled(): CanceledVerdict {
  try {
    return classifyCanceledRun(repo, run);
  } catch (error) {
    console.log(`::warning::${(error as Error).message}`);
    return { red: true, reason: 'the reason could not be read; see the run' };
  }
}

/**
 * A run canceled in the queue is not a failure (#1207): a run queued
 * behind two others in the same concurrency group is canceled before any
 * job starts, which is routine under a burst of trunk merges. It opens no
 * alarm. The next run of the same workflow that completes is evidence
 * for this commit too, so this only names the gap, on the pull request
 * the commit came from.
 */
function flagCanceled(): void {
  if (!isPush) {
    console.log(
      `::notice::Canceled ${run.event} run ${run.html_url} of ${run.name}: it has no pull request of its own to comment on. The next run of this workflow builds the same trunk.`
    );
    return;
  }
  const pr = subject
    .matchAll(/\(#(\d+)\)/g)
    .toArray()
    .at(-1)?.[1];
  if (!pr) {
    console.log(
      `::warning::Canceled trunk run ${run.html_url} for ${short} has no (#NNNN) in its commit subject to comment on: ${subject}`
    );
    return;
  }
  const body = [
    `The trunk run of **${run.name}** on **${short}** was canceled, so **${meaning.unproven} no evidence for this commit.**`,
    'This is expected under a burst of trunk merges (see the concurrency comment in ci.yml), not a failure -- it does not open a trunk-red issue.',
    `What to check instead: the next trunk run of ${run.name} whose head has this commit as an ancestor (git merge-base --is-ancestor ${run.head_sha} <later-sha>), read by its conclusion field. "gh run watch --exit-status" exits 0 on a canceled run, so it cannot tell a canceled run from a passing one -- only conclusion can.`,
    `**Commit:** ${subject}`,
    `**Canceled run:** ${run.html_url}`,
  ].join('\n\n');
  api(`repos/${repo}/issues/${pr}/comments`, 'POST', { body });
  wrote(`commented on #${pr}`);
}

/**
 * True when `ci-heal.yml` is rerunning this run: the same verdict, on the
 * same attempt rule. A verdict that cannot be read opens the alarm, since
 * a silent red trunk is worse than an alarm for a run that heals.
 */
function isBeingRerun(): boolean {
  // ci-heal sets this when its rerun was refused (#2822): no rerun is coming.
  if (process.env.TRUNK_RED_FORCE === '1') return false;
  if (run.conclusion !== 'failure' || (run.run_attempt ?? 1) !== 1) {
    return false;
  }
  try {
    const verdict = classifyRun(repo, run);
    console.log(
      `ci-heal verdict: ${verdict.transient ? 'transient' : 'not transient'} - ${verdict.reason}`
    );
    return verdict.transient;
  } catch (error) {
    console.log(`::warning::${(error as Error).message}`);
    return false;
  }
}

try {
  if (run.conclusion !== null && RED.has(run.conclusion)) {
    if (isBeingRerun()) {
      console.log(
        'no alarm: this failure is transient and is being rerun once; its rerun decides'
      );
    } else openOrUpdate();
  } else if (run.conclusion === 'success') close();
  else if (run.conclusion === CANCELED) {
    const verdict = judgeCanceled();
    console.log(
      `canceled: ${verdict.red ? 'red' : 'routine'} - ${verdict.reason}`
    );
    if (verdict.red) openOrUpdate(verdict);
    else flagCanceled();
  } else console.log(`nothing to do for the conclusion ${run.conclusion}`);
} catch (error) {
  fail((error as Error).message);
}
