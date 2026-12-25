// What help-alarm.yml runs each day (#4679), against a stand-in for GitHub.
import { describe, expect, test } from 'bun:test';
import { DAY, fakeGitHub, sha, type FakeIssue } from './help.fixtures.ts';
import { problem } from './help-alarm.ts';
import { render } from './help-marker.ts';

const [A, B, C] = [sha('a'), sha('b'), sha('c')];
const marker = (movedOn: string, covered = A): FakeIssue => ({
  number: 12,
  body: render({
    covered,
    movedOn,
    readUpTo: covered,
    spentUsd: 0,
    spentOn: movedOn,
  }),
  user: { login: 'markgoho' },
});
const check = (issues: FakeIssue[], isOpen = true) =>
  problem(isOpen, fakeGitHub(issues, [A, B, C]).github, DAY);

describe('the alarm', () => {
  test('passes while Help is closed, marker or not', () => {
    expect(check([], false)).toBeUndefined();
  });

  test('fails on an open Help with no marker', () => {
    expect(check([])).toContain('there is no marker issue');
    const strangers = { ...marker(DAY), user: { login: 'stranger' } };
    expect(check([strangers])).toContain('there is no marker issue');
  });

  test('with new commits, passes on day two and fails on day three', () => {
    expect(check([marker('2027-01-04')])).toBeUndefined();
    const found = check([marker('2027-01-03')]);
    expect(found).toContain('2 commits Help has not covered');
    expect(found).toContain('#12 last moved on 2027-01-03');
  });

  test('with no new commit, passes however old the marker is', () => {
    expect(check([marker('2026-12-01', C)])).toBeUndefined();
  });

  test('a date that is no date, or is still to come, does not hide a stop', () => {
    expect(check([marker('2027-13-45')])).toContain('last moved on');
    expect(check([marker('2028-01-06')])).toContain('last moved on');
  });

  test('fails on a marker that is not on trunk', () => {
    const elsewhere = marker(DAY, sha('e'));
    expect(check([elsewhere])).toContain('not on trunk');
  });
});
