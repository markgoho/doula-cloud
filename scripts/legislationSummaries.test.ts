import { describe, expect, test } from 'bun:test';
import type { BillText, Snapshot, TrackedBill } from './legislation';
import {
  cleanLine,
  documentText,
  EXCERPT_LIMIT,
  excerpt,
  htmlToText,
  requiresSummary,
  oneAtATime,
  openRouterSummarizer,
  PROMPT_VERSION,
  readAnswer,
  summarizeAll,
  userMessage,
  WHOLE_TEXT_LIMIT,
  WINDOW,
  type Dependencies,
  type Outcome,
} from './legislationSummaries';

const tracked = (id: number, over: Partial<TrackedBill> = {}): TrackedBill => ({
  id,
  changeHash: `h${id}`,
  jurisdiction: 'VT',
  number: `H${id}`,
  session: {
    title: '2025-2026 Session',
    yearStart: 2025,
    yearEnd: 2026,
    adjourned: false,
    special: false,
  },
  title: 'An act relating to certification of community-based perinatal doulas',
  description: '',
  stage: 'introduced',
  stageDate: '2025-01-23',
  lastAction: null,
  history: [],
  historyCount: 0,
  sponsors: [],
  officialUrl: null,
  legiscanUrl: 'https://legiscan.com/',
  text: {
    docId: id * 10,
    hash: `t${id}`,
    mime: 'text/plain',
    type: 'Introduced',
    date: '2025-01-23',
  },
  companions: [],
  final: false,
  matchedOn: '2026-12-12',
  readOn: '2026-12-12',
  ...over,
});

const snapshotOf = (bills: TrackedBill[]): Snapshot => ({
  format: 4,
  checkedOn: '2026-12-12',
  source: { name: 'LegiScan', url: '', license: '', licenseUrl: '' },
  query: { text: 'doula', year: 3, scopes: ['ALL'] },
  searchMatches: bills.length,
  requests: 0,
  bills,
});

const encode = (text: string) => new TextEncoder().encode(text);

const filler = (n: number) => 'x'.repeat(n);

const plain = (text: string): BillText => ({
  mime: 'text/plain',
  bytes: encode(text),
});

function fakeFetch(...replies: [number, unknown][]) {
  const requests: { url: string; init: RequestInit }[] = [];
  const fetcher = async (url: string, init: RequestInit) => {
    const [status, body] = replies[requests.length] ?? replies.at(-1)!;
    requests.push({ url, init });
    return Response.json(body, { status });
  };
  return { fetcher, requests };
}

const reply = (summary: string, impact: string): [number, unknown] => [
  200,
  {
    choices: [{ message: { content: JSON.stringify({ summary, impact }) } }],
  },
];

const fakeDependencies = (
  outcomes: Record<number, Outcome | Error>,
  texts: Record<number, string> = {}
) => {
  const reads: number[] = [];
  const dependencies: Dependencies = {
    text: async (documentId) => {
      reads.push(documentId);
      return plain(texts[documentId] ?? 'about doulas');
    },
    toText: async (document) => new TextDecoder().decode(document.bytes),
    summarize: async (bill) => {
      const outcome = outcomes[bill.id];
      if (outcome instanceof Error) throw outcome;
      return outcome ?? { kind: 'failed', reason: 'no outcome' };
    },
  };
  return { dependencies, reads };
};

describe('htmlToText', () => {
  test('drops tags, scripts and styles, and decodes entities', () => {
    expect(
      htmlToText(
        '<style>p{}</style><script>x()</script><p>Doula&nbsp;care &amp; &#169; &lt;b&gt; &bogus;</p>\n\n\n<p>next</p>'
      )
    ).toBe(' Doula care & © <b> &bogus; \n next ');
  });
});

describe('documentText', () => {
  test('reads a PDF through its reader, HTML without tags, plain text as is, and nothing else', async () => {
    expect(
      await documentText(
        { mime: 'application/pdf', bytes: encode('x') },
        async () => 'from pdf'
      )
    ).toBe('from pdf');
    expect(
      await documentText({ mime: 'text/html', bytes: encode('<b>doula</b>') })
    ).toBe(' doula ');
    expect(await documentText(plain('doula'))).toBe('doula');
    expect(
      await documentText({ mime: 'application/msword', bytes: encode('doula') })
    ).toBe('');
  });
});

describe('excerpt', () => {
  test('is null with no doula, and the whole text when short', () => {
    expect(excerpt('nothing here')).toBeNull();
    expect(excerpt('  a bill about Doulas  ')).toBe('a bill about Doulas');
  });

  test('keeps a window around each mention of a long text, merging the ones that overlap', () => {
    const text = `${filler(WHOLE_TEXT_LIMIT)}doula one ${filler(100)}doula two${filler(WINDOW * 3)}doula three${filler(WINDOW * 2)}`;
    const parts = excerpt(text)?.split('\n[…]\n') ?? [];
    expect(parts).toHaveLength(2);
    expect(parts[0]).toContain('doula one');
    expect(parts[0]).toContain('doula two');
    expect(parts[1]).toContain('doula three');
  });

  test('stops at the excerpt limit', () => {
    const text = Array.from(
      { length: 40 },
      () => `doula${'x'.repeat(WINDOW * 3)}`
    ).join('');
    expect(excerpt(text)?.length).toBe(EXCERPT_LIMIT);
  });
});

describe('cleanLine', () => {
  test('keeps one plain sentence and refuses markup, links, pronouns and length', () => {
    expect(cleanLine('  Would create\n a doula certificate.  ', 5)).toEqual({
      text: 'Would create a doula certificate.',
    });
    expect(cleanLine('one two three', 2)).toEqual({ problem: 'too long' });
    expect(cleanLine('See https://example.com.', 9)).toEqual({
      problem: 'a link or markup',
    });
    expect(cleanLine('Would <b>pay</b> doulas.', 9)).toEqual({
      problem: 'a link or markup',
    });
    expect(cleanLine('Would let a doula bring their records.', 9)).toEqual({
      problem: 'a third-person pronoun',
    });
  });
});

describe('readAnswer', () => {
  test('a summary with an impact, a summary alone, and nothing to say', () => {
    expect(
      readAnswer(
        JSON.stringify({
          summary: 'Would create a doula certificate.',
          impact: 'Doulas in Vermont could apply for a certificate.',
        })
      )
    ).toEqual({
      kind: 'summary',
      summary: 'Would create a doula certificate.',
      impact: 'Doulas in Vermont could apply for a certificate.',
    });
    expect(
      readAnswer(JSON.stringify({ summary: 'Funds a program.', impact: ' ' }))
    ).toEqual({ kind: 'summary', summary: 'Funds a program.', impact: null });
    expect(readAnswer(JSON.stringify({ summary: '', impact: '' }))).toEqual({
      kind: 'none',
    });
  });

  test('a non-JSON answer, a missing field, and a line that breaks a rule all fail', () => {
    const cases: [string, string][] = [
      ['not json', 'not JSON'],
      ['{"summary":"x"}', 'missing a field'],
      [
        JSON.stringify({ summary: 'Would pay them.', impact: '' }),
        'summary, a third-person pronoun',
      ],
      [
        JSON.stringify({ summary: 'Pays doulas.', impact: 'x '.repeat(40) }),
        'impact, too long',
      ],
    ];
    for (const [content, reason] of cases) {
      const outcome = readAnswer(content);
      expect(outcome.kind).toBe('failed');
      expect(outcome.kind === 'failed' && outcome.reason).toContain(reason);
    }
  });
});

describe('userMessage', () => {
  test('names the place, the stage and the version, and says when the text is only passages', () => {
    const whole = userMessage(
      tracked(1, { jurisdiction: 'US', stage: 'law' }),
      'doula text'
    );
    expect(whole).toContain('Place: the whole country (a bill in Congress)');
    expect(whole).toContain('Stage: Became law');
    expect(whole).toContain('Text version: Introduced');
    expect(whole).toContain('is complete');
    expect(whole).toContain('<bill_text>\ndoula text\n</bill_text>');
    const passages = userMessage(tracked(1, { text: null }), 'a\n[…]\nb');
    expect(passages).toContain('Place: Vermont');
    expect(passages).toContain('Text version: unknown');
    expect(passages).toContain('only the passages');
    expect(userMessage(tracked(1, { jurisdiction: 'ZZ' }), 'x')).toContain(
      'Place: ZZ'
    );
  });
});

describe('openRouterSummarizer', () => {
  test('asks once more, told what was wrong, when an answer breaks a rule', async () => {
    const { fetcher, requests } = fakeFetch(
      reply('Pays doulas.', 'Doulas in Ohio could bill for their care.'),
      reply('Pays doulas.', 'Doulas in Ohio could bill for doula care.')
    );
    const outcome = await openRouterSummarizer('KEY', fetcher)(
      tracked(1),
      'doula'
    );
    expect(outcome).toEqual({
      kind: 'summary',
      summary: 'Pays doulas.',
      impact: 'Doulas in Ohio could bill for doula care.',
    });
    const { messages } = JSON.parse(requests[1]!.init.body as string) as {
      messages: { role: string; content: string }[];
    };
    expect(messages.map((message) => message.role)).toEqual([
      'system',
      'user',
      'assistant',
      'user',
    ]);
    expect(messages[3]?.content).toContain(
      'broke a rule (impact, a third-person pronoun)'
    );
  });

  test('a second broken answer, or an error on the retry, fails', async () => {
    const broken = reply('Pays them.', '');
    const twice = await openRouterSummarizer(
      'KEY',
      fakeFetch(broken, broken).fetcher
    )(tracked(1), 'doula');
    expect(twice.kind === 'failed' && twice.reason).toContain(
      '(after a retry)'
    );
    const errored = await openRouterSummarizer(
      'KEY',
      fakeFetch(broken, [500, { error: { message: 'down' } }]).fetcher
    )(tracked(1), 'doula');
    expect(errored.kind === 'failed' && errored.reason).toBe(
      'OpenRouter HTTP 500: down'
    );
  });

  test('asks DeepSeek through OpenRouter for the JSON answer, from a provider that honors the schema', async () => {
    const { fetcher, requests } = fakeFetch(
      reply(
        'Would create a doula certificate.',
        'Doulas in Vermont could apply for one.'
      )
    );
    const outcome = await openRouterSummarizer('KEY', fetcher)(
      tracked(1),
      'doula'
    );
    expect(outcome).toEqual({
      kind: 'summary',
      summary: 'Would create a doula certificate.',
      impact: 'Doulas in Vermont could apply for one.',
    });
    expect(requests[0]?.url).toBe(
      'https://openrouter.ai/api/v1/chat/completions'
    );
    const headers = requests[0]?.init.headers as
      Record<string, string> | undefined;
    expect(headers?.['authorization']).toBe('Bearer KEY');
    expect(JSON.parse(requests[0]!.init.body as string)).toMatchObject({
      model: 'deepseek/deepseek-v4.1-flash-1017',
      provider: { require_parameters: true },
      response_format: { type: 'json_schema' },
    });
  });

  test('an HTTP error, an error body and an empty answer fail', async () => {
    const cases: [number, unknown, string][] = [
      [402, { error: { message: 'no credits' } }, 'HTTP 402: no credits'],
      [200, { error: {} }, 'HTTP 200: no message'],
      [200, { choices: [] }, 'not JSON'],
    ];
    for (const [status, body, reason] of cases) {
      const { fetcher } = fakeFetch([status, body]);
      const outcome = await openRouterSummarizer('KEY', fetcher)(
        tracked(1),
        'doula'
      );
      expect(outcome.kind === 'failed' && outcome.reason).toContain(reason);
    }
  });
});

describe('requiresSummary', () => {
  test('a bill with a text and no summary of that text under this prompt', () => {
    expect(requiresSummary(tracked(1))).toBe(true);
    expect(requiresSummary(tracked(1, { text: null }))).toBe(false);
    const summary = {
      textHash: 't1',
      promptVersion: PROMPT_VERSION,
      text: null,
      impact: null,
      model: 'm',
      writtenOn: 'd',
    };
    expect(requiresSummary(tracked(1, { summary }))).toBe(false);
    expect(
      requiresSummary(tracked(1, { summary: { ...summary, textHash: 'old' } }))
    ).toBe(true);
    expect(
      requiresSummary(
        tracked(1, {
          summary: { ...summary, promptVersion: PROMPT_VERSION - 1 },
        })
      )
    ).toBe(true);
  });
});

describe('oneAtATime', () => {
  test('runs calls in order, one after another, even when one fails', async () => {
    const order: string[] = [];
    const run = oneAtATime(async (name: string) => {
      order.push(`start ${name}`);
      await Bun.sleep(name === 'a' ? 20 : 1);
      order.push(`end ${name}`);
      if (name === 'b') throw new Error('b failed');
      return name;
    });
    const results = await Promise.allSettled([run('a'), run('b'), run('c')]);
    expect(order).toEqual([
      'start a',
      'end a',
      'start b',
      'end b',
      'start c',
      'end c',
    ]);
    expect(results.map((result) => result.status)).toEqual([
      'fulfilled',
      'rejected',
      'fulfilled',
    ]);
  });
});

describe('summarizeAll', () => {
  test('records a sentence, records nothing to say, and leaves a failure to the next run', async () => {
    const done = {
      textHash: 't5',
      promptVersion: PROMPT_VERSION,
      text: 'Old.',
      impact: null,
      model: 'm',
      writtenOn: '2026-12-05',
    };
    const bills = [
      tracked(1),
      tracked(2),
      tracked(3),
      tracked(4),
      tracked(5, { summary: done }),
      tracked(6, { text: null }),
      tracked(7),
    ];
    const lines: string[] = [];
    const { dependencies, reads } = fakeDependencies(
      {
        1: {
          kind: 'summary',
          summary: 'Would certify doulas.',
          impact: 'Doulas in Vermont could be certified.',
        },
        2: { kind: 'none' },
        3: { kind: 'failed', reason: 'refused' },
        4: new Error('network down'),
        7: { kind: 'summary', summary: 'unused', impact: null },
      },
      { 70: 'no mention here' }
    );
    const { snapshot, tally } = await summarizeAll(
      snapshotOf(bills),
      dependencies,
      '2026-12-12',
      {
        model: 'test-model',
        log: (line) => {
          lines.push(line);
        },
        workers: 2,
      }
    );
    expect(reads.toSorted((a, b) => a - b)).toEqual([10, 20, 30, 40, 70]);
    expect(tally).toEqual({ written: 1, empty: 2, failed: 2, waiting: 0 });
    const byId = new Map(snapshot.bills.map((bill) => [bill.id, bill]));
    expect(byId.get(1)?.summary).toEqual({
      textHash: 't1',
      promptVersion: PROMPT_VERSION,
      text: 'Would certify doulas.',
      impact: 'Doulas in Vermont could be certified.',
      model: 'test-model',
      writtenOn: '2026-12-12',
    });
    expect(byId.get(2)?.summary).toMatchObject({ text: null, impact: null });
    expect(byId.get(3)?.summary).toBeUndefined();
    expect(byId.get(4)?.summary).toBeUndefined();
    expect(byId.get(5)?.summary).toBe(done);
    expect(byId.get(7)?.summary?.text).toBeNull();
    expect(lines.toSorted((a, b) => a.localeCompare(b))).toEqual([
      'VT H3: refused',
      'VT H4: Error: network down',
    ]);
  });

  test('stops at the limit and counts what waits', async () => {
    const { dependencies, reads } = fakeDependencies({
      1: { kind: 'summary', summary: 'One.', impact: null },
    });
    const { tally } = await summarizeAll(
      snapshotOf([tracked(1), tracked(2), tracked(3)]),
      dependencies,
      'd',
      {
        limit: 1,
      }
    );
    expect(reads).toEqual([10]);
    expect(tally).toEqual({ written: 1, empty: 0, failed: 0, waiting: 2 });
  });

  test('does nothing when every bill is done', async () => {
    const { dependencies, reads } = fakeDependencies({});
    const { tally } = await summarizeAll(
      snapshotOf([tracked(1, { text: null })]),
      dependencies,
      'd'
    );
    expect(reads).toEqual([]);
    expect(tally).toEqual({ written: 0, empty: 0, failed: 0, waiting: 0 });
  });
});
