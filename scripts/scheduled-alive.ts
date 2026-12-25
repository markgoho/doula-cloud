#!/usr/bin/env bun
// `bun scripts/scheduled-alive.ts`: exits 1 when a scheduled comparison of
// rates.json with its source, or the Help alarm, has stopped running (#3892,
// #3868, #3703, #4679). Run by the `scheduled-alive` job in ci.yml each night.
import { runOrThrow } from '../.claude/hooks/run.ts';
import { parseJson } from './parseJson.ts';

export const WATCHED = [
  { file: 'nyc-zips.yml', maxDays: 45 },
  { file: 'payer-support.yml', maxDays: 15 },
  { file: 'claims-sources.yml', maxDays: 15 },
  { file: 'claim-differences.yml', maxDays: 15 },
  { file: 'stedi-test-claims.yml', maxDays: 15 },
  { file: 'help-alarm.yml', maxDays: 15 },
];
const DAY = 86_400_000;

type Workflow = { state: string; created_at: string };
type Runs = { workflow_runs: { created_at: string }[] };

export function problem(
  { file, maxDays }: (typeof WATCHED)[number],
  workflow: Workflow,
  runs: Runs,
  now: Date
): string | undefined {
  if (workflow.state !== 'active') {
    return `${file} is ${workflow.state}. Turn it on: gh workflow enable ${file}`;
  }
  const since = runs.workflow_runs[0]?.created_at ?? workflow.created_at;
  const days = Math.floor((now.getTime() - new Date(since).getTime()) / DAY);
  if (days <= maxDays) return undefined;
  return `${file} has not passed on trunk for ${days} days, since ${since}. Run it: gh workflow run ${file}`;
}

if (import.meta.main) {
  const repo = process.env['GITHUB_REPOSITORY'] ?? 'markgoho/doula-cloud';
  for (const watched of WATCHED) {
    const read = (endpoint: string) =>
      runOrThrow([
        'gh',
        'api',
        `repos/${repo}/actions/workflows/${watched.file}${endpoint}`,
      ]);
    const found = problem(
      watched,
      parseJson<Workflow>(read('')),
      parseJson<Runs>(read('/runs?branch=trunk&status=success&per_page=1')),
      new Date()
    );
    if (found === undefined) {
      console.log(`${watched.file} is running.`);
    } else {
      console.error(`::error::${found}`);
      process.exitCode = 1;
    }
  }
}
