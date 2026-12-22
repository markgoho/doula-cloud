#!/usr/bin/env bun
// `bun scripts/nyc-zips-alive.ts`: exits 1 when nyc-zips.yml has stopped
// running (#3892). Run by the `nyc-zips-alive` job in ci.yml each night.
import { runOrThrow } from '../.claude/hooks/run.ts';
import { parseJson } from './parseJson.ts';

const WORKFLOW = 'nyc-zips.yml';
const MAX_DAYS = 45;
const DAY = 86_400_000;

type Workflow = { state: string; created_at: string };
type Runs = { workflow_runs: { created_at: string }[] };

export function problem(
  workflow: Workflow,
  runs: Runs,
  now: Date
): string | undefined {
  if (workflow.state !== 'active') {
    return `${WORKFLOW} is ${workflow.state}. Turn it on: gh workflow enable ${WORKFLOW}`;
  }
  const since = runs.workflow_runs[0]?.created_at ?? workflow.created_at;
  const days = Math.floor((now.getTime() - new Date(since).getTime()) / DAY);
  if (days <= MAX_DAYS) return undefined;
  return `${WORKFLOW} has not passed on trunk for ${days} days, since ${since}. Run it: gh workflow run ${WORKFLOW}`;
}

if (import.meta.main) {
  const repo = process.env['GITHUB_REPOSITORY'] ?? 'markgoho/doula-cloud';
  const read = (endpoint: string) =>
    runOrThrow([
      'gh',
      'api',
      `repos/${repo}/actions/workflows/${WORKFLOW}${endpoint}`,
    ]);
  const found = problem(
    parseJson<Workflow>(read('')),
    parseJson<Runs>(read('/runs?branch=trunk&status=success&per_page=1')),
    new Date()
  );
  if (found !== undefined) {
    console.error(`::error::${found}`);
    process.exit(1);
  }
  console.log(`${WORKFLOW} is running.`);
}
