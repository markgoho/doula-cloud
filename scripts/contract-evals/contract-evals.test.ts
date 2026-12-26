import { describe, expect, test } from 'bun:test';
import path from 'node:path'; // node-import:ignore: Bun has no path helpers
import { numbered, readAnnotated } from './annotated.ts';
import { isAnswer } from './answer.ts';
import type { Answer } from './answer.ts';
import { ask, ceiling, request } from './ask.ts';
import { gapCheck, report } from './report.ts';
import { readByRules } from './rules.ts';
import { askAll, readContracts } from './run.ts';
import { rightAnswer, score } from './score.ts';

const contracts = await readContracts(path.join(import.meta.dir, 'contracts'));

const small = readAnnotated(
  'small',
  `kind: birth
hard: nothing
missing: photos
---
x page Page 1
# Fees
> The fee is ⟦price:$900⟧ for ⟦client_name:Ada Quill⟧, due on ⟦due_date:May 4, 2026⟧.
> A deposit of ⟦not:$100⟧ is due when
  you sign.
# Care
> Two visits.
x sign Signed: ____________`
);
const right = rightAnswer(small);
const but = (change: Partial<Answer>) => score(small, { ...right, ...change });
const spot = (line: number, text: string, detail: 'price' | 'client_name') => ({
  line,
  text,
  detail,
  ask: '',
});

const call = { contract: 'small', answer: right, seconds: 3, usd: 0.01 };
const missed = (calls: Parameters<typeof report>[1]) =>
  report([small], calls)
    .checks.filter((check) => !check.isMet)
    .map((check) => check.name);
const reply =
  (body: object, status = 200) =>
  () =>
    Promise.resolve(Response.json(body, { status }));

describe('the marks', () => {
  test('give the pasted text without them', () => {
    expect(numbered(small)).toBe(
      [
        '1| Page 1',
        '2| Fees',
        '3| The fee is $900 for Ada Quill, due on May 4, 2026.',
        '4| A deposit of $100 is due when',
        '5| you sign.',
        '6| Care',
        '7| Two visits.',
        '8| Signed: ____________',
      ].join('\n')
    );
  });

  test.each([
    ['a line with no mark', 'kind: birth\n---\nHello'],
    ['a detail that is not one', 'kind: birth\n---\n> ⟦shoe_size:9⟧'],
    ['a mark left open', 'kind: birth\n---\n> ⟦price:$9'],
    ['a topic that is not one', 'missing: shoes\n---\n> Hello'],
    ['a header with no colon', 'birth\n---\n> Hello'],
  ])('refuse %s', (_, source) => {
    expect(() => readAnnotated('bad', source)).toThrow('bad');
  });
});

describe('the set', () => {
  test('has open and held-out contracts for birth, postpartum and both', () => {
    const kinds = (isHeldOut: boolean) =>
      new Set(
        contracts.filter((c) => c.isHeldOut === isHeldOut).map((c) => c.kind)
      );
    expect(kinds(false)).toEqual(new Set(['birth', 'postpartum', 'both']));
    expect(kinds(true)).toEqual(new Set(['birth', 'postpartum', 'both']));
  });

  test.each(contracts.map((contract) => [contract.id, contract] as const))(
    '%s says why it is hard, and its right answer is right',
    (_, contract) => {
      expect(contract.hard).not.toBe('');
      const answer = rightAnswer(contract);
      expect(isAnswer(answer)).toBe(true);
      expect(score(contract, answer)).toEqual({
        lostWords: [],
        leftOver: [],
        sections: 1,
        paragraphs: 1,
        removed: 1,
        details: 1,
        topics: 1,
        wronglyMarked: [],
        notes: [],
      });
    }
  );
});

describe('a wrong answer', () => {
  test('that leaves a line out loses its words', () => {
    const [fees, care] = right.sections;
    const got = but({ sections: [{ ...fees!, last: 4 }, care!] });
    expect(got.lostWords).toEqual(['line 5, in no section: you sign.']);
  });

  test('that removes a line of the terms loses its words', () => {
    const got = but({ remove: [{ first: 7, last: 8, why: 'signature' }] });
    expect(got.lostWords).toEqual(['line 7, removed: Two visits.']);
  });

  test('that puts a line in two sections doubles it', () => {
    const [fees, care] = right.sections;
    const got = but({ sections: [{ ...fees!, last: 6 }, care!] });
    expect(got.lostWords).toEqual(['line 6, in two sections: Care']);
  });

  test('that takes a sentence as a heading loses its words', () => {
    const [fees, care] = right.sections;
    const got = but({ sections: [fees!, { ...care!, heading_lines: 2 }] });
    expect(got.lostWords).toEqual(['line 7, taken as a heading: Two visits.']);
  });

  test('that marks more than the detail writes over the rest', () => {
    const [, ...others] = right.spots;
    const got = but({
      spots: [spot(3, 'The fee is $900', 'price'), ...others],
    });
    expect(got.lostWords).toEqual(['written over with price: The fee is ']);
    expect(got.details).toBe(1);
  });

  test('that misses a real name leaves it in the next contract', () => {
    const got = but({
      spots: right.spots.map((each) =>
        each.detail === 'client_name' ? { ...each, text: 'Ada' } : each
      ),
    });
    expect(got.leftOver).toEqual(['line 3, client_name: Ada Quill']);
    expect(got.details).toBeCloseTo(2 / 3);
  });

  test('that names the wrong detail misses it, and leaves nothing behind', () => {
    const got = but({
      spots: right.spots.map((each) => ({ ...each, detail: 'price' })),
    });
    expect(got.details).toBeCloseTo(1 / 3);
    expect(got.leftOver).toEqual([]);
  });

  test('that marks what is the same for every client says so', () => {
    const got = but({ spots: [...right.spots, spot(4, '$100', 'price')] });
    expect(got.wronglyMarked).toEqual([
      '$100 as price (the same for every client)',
    ]);
    expect(got.lostWords).toEqual([]);
  });

  test('that quotes words the line does not have finds nothing', () => {
    const got = but({ spots: [spot(3, '$950', 'price')] });
    expect(got.details).toBe(0);
    expect(got.notes).toContain('"$950" isn\'t at line 3');
  });

  test('loses its share for cuts, paragraphs, signatures and topics', () => {
    const got = but({
      sections: [{ title: 'All', first: 1, last: 8, heading_lines: 0 }],
      starts: [2, 3, 4, 5, 6, 7],
      remove: [],
      covers: { ...right.covers, photos: true },
    });
    expect(got.sections).toBeCloseTo(2 / 3);
    expect(got.paragraphs).toBe(0.75);
    expect(got.removed).toBe(0);
    expect(got.topics).toBeCloseTo(8 / 9);
    expect(got.lostWords).toEqual([]);
  });
});

describe('the bar', () => {
  test('is met by the right answer', () => {
    expect(missed([call])).toEqual([]);
  });

  test('is missed by one answer with words lost, however good the rest', () => {
    const bad = { ...right, remove: [{ first: 7, last: 8, why: 'page' }] };
    const calls = [call, call, call, { ...call, answer: bad }];
    expect(missed(calls)).toEqual([
      'Places where words are lost, doubled or written over',
    ]);
  });

  test('is missed by a slow, dear or unusable answer', () => {
    expect(missed([{ ...call, seconds: 20, usd: 1 }])).toEqual([
      'Time that 19 of 20 answers come in under',
      'Cost of one contract',
    ]);
    expect(missed([call, { ...call, answer: { starts: 'all' } }])).toEqual([
      'Answers that could not be used',
    ]);
  });

  test('is missed when held-out contracts fall behind', () => {
    const open = report([small], [call]);
    const worse = report([small], [{ ...call, answer: readByRules(small) }]);
    expect(gapCheck(open, open).isMet).toBe(true);
    expect(gapCheck(open, worse).isMet).toBe(false);
  });

  test('is missed by the patterns, so it asks for more than they can do', () => {
    const calls = contracts.map((contract) => ({
      contract: contract.id,
      answer: readByRules(contract),
      seconds: 0,
      usd: 0,
    }));
    const { checks } = report(contracts, calls);
    expect(checks.filter((check) => !check.isMet).length).toBeGreaterThan(5);
  });
});

describe('asking a model', () => {
  const model = { name: 'a/model', host: 'somewhere' };

  test('sends the numbered contract to a host that keeps nothing', () => {
    const body = request(model, 'Sort it.', small);
    expect(body.messages[1]?.content).toBe(`CONTRACT\n${numbered(small)}`);
    expect(body.provider).toMatchObject({
      only: ['somewhere'],
      zdr: true,
      data_collection: 'deny',
    });
    expect(request({ name: 'a/model' }, '', small).provider).not.toHaveProperty(
      'only'
    );
  });

  test('keeps the answer and what it cost', async () => {
    const content = JSON.stringify(right);
    const send = reply({
      choices: [{ finish_reason: 'stop', message: { content } }],
      usage: { cost: 0.002 },
    });
    const got = await ask(model, '', small, 'key', send);
    expect(got).toMatchObject({ contract: 'small', answer: right, usd: 0.002 });
  });

  test.each([
    ['a refusal', reply({ error: { message: 'no' } }, 402), 'HTTP 402: no'],
    [
      'an answer cut off',
      reply({ choices: [{ finish_reason: 'length' }] }),
      'cut off at 9000 tokens',
    ],
    ['no connection', () => Promise.reject(new Error('down')), 'Error: down'],
  ])('counts %s at the most it could cost', async (_, send, error) => {
    const got = await ask(model, '', small, 'key', send);
    expect(got).toMatchObject({ error, usd: ceiling('', small) });
  });

  test('stops before a call that could pass the limit', async () => {
    const most = ceiling('', small);
    const { calls, stopped } = await askAll(
      [small],
      { runs: 5, spend: most * 2.5 },
      '',
      (contract) =>
        Promise.resolve({ contract: contract.id, seconds: 1, usd: most })
    );
    expect(calls).toHaveLength(2);
    expect(stopped).toBe(true);
  });
});
