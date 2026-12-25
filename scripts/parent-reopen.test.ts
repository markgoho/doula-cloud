// What parent-reopen.yml runs when an issue closes (#1760), against a
// stand-in for `gh api`.
import { describe, expect, test } from 'bun:test';
import { reopenParent, type SubIssue } from './parent-reopen.ts';

const REPO = 'o/r';

function child(number: number, state = 'closed'): SubIssue {
  return { number, title: `Child ${number}`, state };
}

function close(
  children: SubIssue[],
  stateReason: string | null = 'completed'
): { open: number[]; writes: string[][] } {
  const writes: string[][] = [];
  const open = reopenParent(
    REPO,
    { number: 7, stateReason },
    (...arguments_) => {
      if (arguments_[0] === '--method') {
        writes.push(arguments_);
        return '{}';
      }
      const page = Number(/&page=(\d+)/.exec(arguments_[0] ?? '')?.[1]);
      return JSON.stringify(children.slice((page - 1) * 100, page * 100));
    }
  );
  return { open, writes };
}

describe('a closed issue', () => {
  test('with an open sub-issue is reopened, with a comment that lists it', () => {
    const { open, writes } = close([child(8), child(9, 'open')]);
    expect(open).toEqual([9]);
    expect(writes[0]).toEqual([
      '--method',
      'PATCH',
      'repos/o/r/issues/7',
      '-f',
      'state=open',
    ]);
    expect(writes[1]?.[2]).toBe('repos/o/r/issues/7/comments');
    expect(writes[1]?.[4]).toContain('- #9');
    expect(writes[1]?.[4]).not.toContain('- #8');
    expect(writes).toHaveLength(2);
  });

  test('finds an open sub-issue past the first page', () => {
    const many = Array.from({ length: 100 }, (_, index) => child(100 + index));
    expect(close([...many, child(300, 'open')]).open).toEqual([300]);
  });

  test('with every sub-issue closed, or none, stays closed', () => {
    expect(close([child(8)]).writes).toEqual([]);
    expect(close([]).writes).toEqual([]);
  });

  test('closed as not planned or as a duplicate stays closed', () => {
    for (const reason of ['not_planned', 'duplicate', null])
      expect(close([child(9, 'open')], reason).writes).toEqual([]);
  });
});
