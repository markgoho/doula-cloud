// The parts of Help's picture command (app/scripts/help-pictures.ts, #4662) that
// decide something without a browser. They are tested here because no suite in
// app/ reads app/scripts/.
import { describe, expect, test } from 'bun:test';
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import {
  outputProblem,
  PUBLISHED_DIRECTORY,
} from '../app/scripts/helpPictures/directories.ts';
import { forbiddenLines } from '../app/scripts/helpPictures/forbidden.ts';
import { frameAround } from '../app/scripts/helpPictures/frame.ts';
import {
  helpMenuOf,
  menuDifference,
} from '../app/scripts/helpPictures/menuDifference.ts';
import { picturesOf, signInOf } from '../app/scripts/helpPictures/pictures.ts';
import {
  fateOf,
  goneFrom,
  type Taken,
} from '../app/scripts/helpPictures/publish.ts';

const picture = (bytes: string, facts = '{}'): Taken => [
  Buffer.from(bytes),
  Buffer.from(facts),
];
const none: Taken = [Buffer.alloc(0), Buffer.alloc(0)];

describe('what becomes of a picture', () => {
  test('both runs agree, and it differs from the published one', () => {
    expect(fateOf(picture('new'), picture('new'), picture('old'))).toBe(
      'replaced'
    );
    expect(fateOf(picture('new'), picture('new'), none)).toBe('added');
  });

  test('its markers moved and nothing else', () => {
    const moved = picture('same', '{"x":1}');
    expect(fateOf(moved, moved, picture('same'))).toBe('replaced');
  });

  test('either run took the published one', () => {
    expect(fateOf(picture('old'), picture('new'), picture('old'))).toBe(
      'as it was'
    );
    expect(fateOf(picture('new'), picture('old'), picture('old'))).toBe(
      'as it was'
    );
  });

  test('the runs took two others', () => {
    expect(fateOf(picture('a'), picture('b'), picture('old'))).toBe('unsteady');
    expect(fateOf(picture('a'), picture('b'), none)).toBe('unsteady');
  });

  test('one goes only when its shot is gone from a page that was taken', () => {
    const run = { pages: ['clients'], pictures: ['clients/kept'] };
    expect(
      goneFrom(run, [
        'clients/kept',
        'clients/gone',
        'clients-two/x',
        'staff/x',
      ])
    ).toEqual(['clients/gone']);
  });
});

describe('the output directory, which is emptied', () => {
  const root = path.join(import.meta.dir, '..');
  test('is never in the repository, and never holds it', () => {
    for (const each of [
      root,
      path.join(root, 'app'),
      PUBLISHED_DIRECTORY,
      path.dirname(root),
      '',
    ])
      expect(outputProblem(each)).toBeString();
  });

  test('is fine beside it', () => {
    expect(outputProblem(`${root}-pictures`)).toBeUndefined();
    expect(outputProblem('/tmp/help-a')).toBeUndefined();
  });
});

describe('the menus', () => {
  test('are the same, or say what is missing on each side and whether the order moved', () => {
    expect(menuDifference(['A', 'B'], ['A', 'B'])).toBeUndefined();
    expect(menuDifference(['A', 'B', 'C'], ['B', 'A', 'D'])).toEqual({
      missingFromHelp: ['C'],
      missingFromApp: ['D'],
      isOrderDifferent: true,
    });
    expect(menuDifference(['A', 'New', 'B'], ['A', 'B'])).toMatchObject({
      isOrderDifferent: false,
    });
  });

  test("leave out Help's own sections, which the app has no screen for", () => {
    const menu = helpMenuOf('contractor');
    expect(menu).toContain('Offers');
    expect(menu).not.toContain('Getting started');
  });
});

describe('the pictures of a list', () => {
  const [one, first, second] = picturesOf({
    page: 'clients',
    shots: [
      { name: 'add', reader: 'run-a-team', path: 'clients/new' },
      {
        name: 'phone',
        eachReader: ['work-alone', 'contractor'],
        path: 'clients',
        signIn: 'nobody',
      },
    ],
  });
  test('are one for a shot, or one for each reader it names', () => {
    expect(one).toMatchObject({ name: 'add', reader: 'run-a-team' });
    expect(first).toMatchObject({ name: 'phone-work-alone' });
    expect(second).toMatchObject({ name: 'phone-contractor' });
  });

  test("have the reader's own person signed in, unless the shot says who", () => {
    expect(signInOf(one!)).toHaveProperty('practice');
    expect(signInOf(first!)).toBe('nobody');
  });
});

describe('the crop', () => {
  const window = { width: 480, height: 800 };
  const boxes = [
    { x: 20.4, y: 100, width: 100, height: 20 },
    { x: 40, y: 200.2, width: 300, height: 50 },
  ];
  test('holds everything it goes around, with room, on whole pixels', () => {
    expect(frameAround(boxes, window, {})).toEqual({
      x: 4,
      y: 84,
      width: 352,
      height: 183,
    });
  });

  test('stays in the window, and is no taller than it is told', () => {
    expect(frameAround(boxes, window, { padding: 200, height: 90 })).toEqual({
      x: 0,
      y: 0,
      width: 480,
      height: 90,
    });
  });

  test('outside the window is refused', () => {
    const below = [{ x: 0, y: 900, width: 10, height: 10 }];
    expect(() => frameAround(below, window, {})).toThrow('outside the window');
  });
});

test('a line no public picture may hold is named, and the others pass', () => {
  const found = forbiddenLines(
    'Clients\nRooted Birth Collective\nmaya@example.com\nProgram enrollments'
  );
  expect(found).toHaveLength(3);
  expect(found.join('\n')).not.toContain('Clients');
  expect(
    forbiddenLines('Lantern Street Doulas\nMedicaid billing, Off')
  ).toEqual([]);
});
