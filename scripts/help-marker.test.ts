// The marker of the daily Help run (#4679), against a stand-in for GitHub.
import { describe, expect, test } from 'bun:test';
import { DAY, fakeGitHub, sha, type FakeIssue } from './help.fixtures.ts';
import {
  main,
  parse,
  readMarker,
  recordRead,
  render,
  requireMarker,
  spentToday,
  today,
  type State,
} from './help-marker.ts';

const [A, B, C, D] = [sha('a'), sha('b'), sha('c'), sha('d')];
const TRUNK = [A, B, C, D];
const state: State = {
  covered: A,
  movedOn: '2027-01-05',
  readUpTo: C,
  spentUsd: 0.25,
  spentOn: '2027-01-05',
};
const issue = (over: Partial<FakeIssue> = {}): FakeIssue => ({
  number: 12,
  body: render(state),
  user: { login: 'markgoho' },
  ...over,
});
const written = (writes: ReturnType<typeof fakeGitHub>['writes']) =>
  writes.map(({ endpoint, method, input }) => ({
    endpoint,
    method,
    ...parse(input.body),
  }));

const read = (...issues: FakeIssue[]) =>
  readMarker(fakeGitHub(issues, TRUNK).github);

describe('reading the marker', () => {
  test('reads the body of the one open issue', () => {
    const { github, reads } = fakeGitHub([issue()], TRUNK);
    expect(readMarker(github)).toEqual({ issue: 12, ...state });
    expect(reads).toEqual([
      '?labels=help-marker&creator=markgoho&state=open&per_page=100',
    ]);
    expect(JSON.parse(main(['read'], github, DAY))).toMatchObject({
      covered: A,
    });
  });

  test('a body saved on github.com has CRLF and still reads', () => {
    expect(parse(render(state).replaceAll('\n', '\r\n'))).toEqual(state);
  });

  test('ignores an issue the founder did not open, and a pull request', () => {
    const others = [
      issue({ user: { login: 'stranger' } }),
      issue({ user: null }),
      issue({ pull_request: {} }),
    ];
    const { github } = fakeGitHub(others, TRUNK);
    expect(readMarker(github)).toBeNull();
    expect(() => requireMarker(github)).toThrow('no open help-marker issue');
  });

  // A comment is behind another address, and only the issues list is read.
  test('never reads a comment, so a marker in one is not seen', () => {
    const { github, reads } = fakeGitHub([issue({ body: 'Nothing.' })], TRUNK);
    expect(() => readMarker(github)).toThrow('four lines once');
    expect(reads.filter((each) => each.includes('comments'))).toEqual([]);
  });

  test('refuses two issues, an empty body, and a body that holds two markers', () => {
    expect(() => read(issue(), issue({ number: 13 }))).toThrow('#12, #13');
    expect(() => read(issue({ body: null }))).toThrow('four lines once');
    expect(() => parse(`${render(state)}\n\n${render(state)}`)).toThrow(
      'four lines once'
    );
  });
});

describe('moving the marker', () => {
  test('moves on as far as the first read got, and keeps the rest', () => {
    const { github, writes } = fakeGitHub([issue()], TRUNK);
    expect(main(['move', C], github, DAY)).toContain(C);
    expect(written(writes)).toEqual([
      { endpoint: '/12', method: 'PATCH', ...state, covered: C, movedOn: DAY },
    ]);
  });

  test('on a day with no commit it takes the new date where it is', () => {
    const { github, writes } = fakeGitHub([issue()], TRUNK);
    main(['move', A], github, DAY);
    expect(written(writes)).toMatchObject([{ covered: A, movedOn: DAY }]);
  });

  test('never passes a commit the first read has not reached', () => {
    const { github, writes } = fakeGitHub([issue()], TRUNK);
    expect(() => main(['move', D], github, DAY)).toThrow(`only got to ${C}`);
    expect(writes).toEqual([]);
  });

  test('never goes back, or to a commit that is not on trunk', () => {
    const at = issue({ body: render({ ...state, covered: B }) });
    const { github, writes } = fakeGitHub([at], TRUNK);
    expect(() => main(['move', A], github, DAY)).toThrow('never goes back');
    expect(() => main(['move', sha('e')], github, DAY)).toThrow(
      'never goes back'
    );
    expect(() => main(['move', 'trunk'], github, DAY)).toThrow(
      'not a whole commit id'
    );
    expect(writes).toEqual([]);
  });
});

describe('starting the marker', () => {
  test('opens the labeled issue at a commit on trunk', () => {
    const { github, writes } = fakeGitHub([], TRUNK);
    expect(main(['start', B], github, DAY)).toBe('opened #77');
    expect(writes[0]?.input.labels).toEqual(['help-marker']);
    expect(written(writes)).toMatchObject([
      { method: 'POST', covered: B, readUpTo: B, movedOn: DAY, spentUsd: 0 },
    ]);
  });

  test('refuses a second one, and a commit that is not on trunk', () => {
    const one = fakeGitHub([issue()], TRUNK).github;
    expect(() => main(['start', B], one, DAY)).toThrow('already exists: #12');
    const none = fakeGitHub([], TRUNK).github;
    expect(() => main(['start', sha('e')], none, DAY)).toThrow('not on trunk');
  });
});

test('keeps what a first read spent, for that day only', () => {
  const { github, writes } = fakeGitHub([issue()], TRUNK);
  recordRead(github, { readUpTo: D, spentUsd: 0.5 }, DAY);
  const [saved] = written(writes);
  expect(saved).toMatchObject({ covered: A, readUpTo: D, spentUsd: 0.5 });
  expect(spentToday({ ...state, spentUsd: 0.5, spentOn: DAY }, DAY)).toBe(0.5);
  expect(spentToday(state, DAY)).toBe(0);
});

test('an unknown command says how to use it', () => {
  const { github } = fakeGitHub([], TRUNK);
  expect(() => main([], github, DAY)).toThrow('Usage');
  expect(today(new Date('2027-01-06T23:59:00Z'))).toBe(DAY);
});
