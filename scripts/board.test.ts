// The complete board read (#1341), against a stand-in for `gh`.
import { expect, test } from 'bun:test';
import { readBoard } from './board.ts';

/**
A board of `total` items whose `gh` never returns more than `cap` of them.
*/
function board(total: number, cap = Infinity) {
  return (limit: number) =>
    JSON.stringify({
      items: Array.from({ length: Math.min(total, limit, cap) }, () => ({})),
      totalCount: total,
    });
}

test('reads every item, whatever the size of the board', () => {
  const notes: string[] = [];
  const raw = readBoard(board(4700), (line) => {
    notes.push(line);
  });
  expect((JSON.parse(raw) as { items: unknown[] }).items).toHaveLength(4700);
  expect(notes[0]).toContain('holds 4700 items');
});

test('fails when fewer items come back than the board holds', () => {
  expect(() => readBoard(board(513, 400), () => {})).toThrow(
    'The board holds 513 items and only 400 came back.'
  );
});
