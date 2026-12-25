#!/usr/bin/env bun
// `bun scripts/help-alarm.ts`: exits 1 when the daily run that keeps Help true
// has stopped (#4679, ADR-0087): trunk has new commits and the marker has not
// moved in three days. Run each day by help-alarm.yml, which trunk-red.yml
// watches. No model is in it.
import { gitHub, readMarker, today, type GitHub } from './help-marker.ts';

export const DAYS = 3;
const DAY = 86_400_000;

/**
What is wrong, or undefined when nothing is.
*/
export function problem(github: GitHub, day: string): string | undefined {
  const marker = readMarker(github);
  if (marker === null) {
    return 'There is no marker issue, so nothing says how far it has followed trunk.';
  }
  const { status, ahead_by } = github.compare(marker.covered, 'trunk');
  if (status === 'identical') return undefined;
  if (status !== 'ahead') {
    return `The marker in #${marker.issue} is at ${marker.covered}, which is not on trunk.`;
  }
  const days = (Date.parse(day) - Date.parse(marker.movedOn)) / DAY;
  if (days >= 0 && days < DAYS) return undefined;
  return `Trunk has ${ahead_by} commits Help has not covered, and the marker in #${marker.issue} last moved on ${marker.movedOn}. The daily Help task has stopped: open it in the DoulaCloud project and turn it back on.`;
}

if (import.meta.main) {
  const found = problem(gitHub(), today());
  if (found === undefined) {
    console.log('Help is following trunk.');
  } else {
    console.error(`::error::${found}`);
    process.exitCode = 1;
  }
}
