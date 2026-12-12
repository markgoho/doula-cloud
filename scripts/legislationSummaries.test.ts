import { describe, expect, test } from 'bun:test';
import type Anthropic from '@anthropic-ai/sdk';
import type { BillText, Snapshot, TrackedBill } from './legislation';
import {
  claudeSummarizer,
  cleanSummary,
  documentText,
  EXCERPT_LIMIT,
  excerpt,
  htmlToText,
  MAX_SUMMARY_LENGTH,
  needsSummary,
  oneAtATime,
  summarizeAll,
  userMessage,
  WHOLE_TEXT_LIMIT,
  WINDOW,
  type Deps,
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

const plain = (text: string): BillText => ({
  mime: 'text/plain',
  bytes: new TextEncoder().encode(text),
});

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
    const encode = (text: string) => new TextEncoder().encode(text);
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
    const filler = (n: number) => 'x'.repeat(n);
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

describe('cleanSummary', () => {
  test('keeps one plain sentence and refuses markup, links, pronouns and length', () => {
    expect(cleanSummary('  Would create\n a doula certificate.  ')).toBe(
      'Would create a doula certificate.'
    );
    expect(cleanSummary(' ')).toBeNull();
    expect(cleanSummary('See https://example.com.')).toBeNull();
    expect(cleanSummary('Would <b>pay</b> doulas.')).toBeNull();
    expect(
      cleanSummary('Would let a doula bring their own records.')
    ).toBeNull();
    expect(cleanSummary('x'.repeat(MAX_SUMMARY_LENGTH + 1))).toBeNull();
  });
});

describe('userMessage', () => {
  test('names Congress, the stage and the version, and says when the text is only passages', () => {
    const whole = userMessage(
      tracked(1, { jurisdiction: 'US', stage: 'law' }),
      'doula text'
    );
    expect(whole).toContain('Jurisdiction: Congress');
    expect(whole).toContain('Stage: Became law');
    expect(whole).toContain('Text version: Introduced');
    expect(whole).toContain('is complete');
    expect(whole).toContain('<bill_text>\ndoula text\n</bill_text>');
    const passages = userMessage(tracked(1, { text: null }), 'a\n[…]\nb');
    expect(passages).toContain('Jurisdiction: VT');
    expect(passages).toContain('Text version: unknown');
    expect(passages).toContain('only the passages');
  });
});

function fakeClient(reply: Partial<Anthropic.Message> | Error) {
  const requests: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const client = {
    messages: {
      create: async (request: Anthropic.MessageCreateParamsNonStreaming) => {
        requests.push(request);
        if (reply instanceof Error) throw reply;
        return reply;
      },
    },
  } as unknown as Pick<Anthropic, 'messages'>;
  return { client, requests };
}

const answer = (
  text: string,
  stop_reason: Anthropic.Message['stop_reason'] = 'end_turn'
) => ({
  stop_reason,
  content: [
    { type: 'text', text, citations: null },
  ] as Anthropic.ContentBlock[],
});

describe('claudeSummarizer', () => {
  test('asks Sonnet at low effort for a JSON summary, and returns the sentence', async () => {
    const { client, requests } = fakeClient(
      answer(
        JSON.stringify({
          summary: 'Would create a voluntary doula certificate.',
        })
      )
    );
    const outcome = await claudeSummarizer(client)(tracked(1), 'doula');
    expect(outcome).toEqual({
      kind: 'summary',
      text: 'Would create a voluntary doula certificate.',
    });
    expect(requests[0]).toMatchObject({
      model: 'claude-sonnet-5-5',
      output_config: { effort: 'low', format: { type: 'json_schema' } },
    });
  });

  test('an empty summary means there is nothing to say', async () => {
    const { client } = fakeClient(answer(JSON.stringify({ summary: ' ' })));
    expect(await claudeSummarizer(client)(tracked(1), 'doula')).toEqual({
      kind: 'none',
    });
  });

  test('a refusal, a cut-off, a non-JSON answer, a missing field and a broken rule all fail', async () => {
    const cases: [Partial<Anthropic.Message>, string][] = [
      [answer('', 'refusal'), 'stop_reason refusal'],
      [answer('{"summary":"Would', 'max_tokens'), 'stop_reason max_tokens'],
      [answer('not json'), 'not JSON'],
      [{ stop_reason: 'end_turn', content: [] }, 'not JSON'],
      [answer('{"other":1}'), 'no summary'],
      [
        answer(JSON.stringify({ summary: 'Would pay them.' })),
        'broke the rules',
      ],
    ];
    for (const [reply, reason] of cases) {
      const { client } = fakeClient(reply);
      const outcome = await claudeSummarizer(client)(tracked(1), 'doula');
      expect(outcome.kind).toBe('failed');
      expect(outcome.kind === 'failed' && outcome.reason).toContain(reason);
    }
  });
});

describe('needsSummary', () => {
  test('a bill with a text and no summary of that text', () => {
    expect(needsSummary(tracked(1))).toBe(true);
    expect(needsSummary(tracked(1, { text: null }))).toBe(false);
    const summary = { textHash: 't1', text: null, model: 'm', writtenOn: 'd' };
    expect(needsSummary(tracked(1, { summary }))).toBe(false);
    expect(
      needsSummary(tracked(1, { summary: { ...summary, textHash: 'old' } }))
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
  const fakeDeps = (
    outcomes: Record<number, Outcome | Error>,
    texts: Record<number, string> = {}
  ) => {
    const reads: number[] = [];
    const deps: Deps = {
      text: async (docId) => {
        reads.push(docId);
        return plain(texts[docId] ?? 'about doulas');
      },
      toText: async (document) => new TextDecoder().decode(document.bytes),
      summarize: async (bill) => {
        const outcome = outcomes[bill.id];
        if (outcome instanceof Error) throw outcome;
        return outcome ?? { kind: 'failed', reason: 'no outcome' };
      },
    };
    return { deps, reads };
  };

  test('records a sentence, records nothing to say, and leaves a failure to the next run', async () => {
    const done = {
      textHash: 't5',
      text: 'Old.',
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
    const { deps, reads } = fakeDeps(
      {
        1: { kind: 'summary', text: 'Would certify doulas.' },
        2: { kind: 'none' },
        3: { kind: 'failed', reason: 'refused' },
        4: new Error('network down'),
        7: { kind: 'summary', text: 'unused' },
      },
      { 70: 'no mention here' }
    );
    const { snapshot, tally } = await summarizeAll(
      snapshotOf(bills),
      deps,
      '2026-12-12',
      {
        model: 'test-model',
        log: (line) => lines.push(line),
        workers: 2,
      }
    );
    expect(reads.toSorted((a, b) => a - b)).toEqual([10, 20, 30, 40, 70]);
    expect(tally).toEqual({ written: 1, empty: 2, failed: 2, waiting: 0 });
    const byId = new Map(snapshot.bills.map((bill) => [bill.id, bill]));
    expect(byId.get(1)?.summary).toEqual({
      textHash: 't1',
      text: 'Would certify doulas.',
      model: 'test-model',
      writtenOn: '2026-12-12',
    });
    expect(byId.get(2)?.summary?.text).toBeNull();
    expect(byId.get(3)?.summary).toBeUndefined();
    expect(byId.get(4)?.summary).toBeUndefined();
    expect(byId.get(5)?.summary).toBe(done);
    expect(byId.get(7)?.summary?.text).toBeNull();
    expect(lines.toSorted()).toEqual([
      'VT H3: refused',
      'VT H4: Error: network down',
    ]);
  });

  test('stops at the limit and counts what waits', async () => {
    const { deps, reads } = fakeDeps({ 1: { kind: 'summary', text: 'One.' } });
    const { tally } = await summarizeAll(
      snapshotOf([tracked(1), tracked(2), tracked(3)]),
      deps,
      'd',
      {
        limit: 1,
      }
    );
    expect(reads).toEqual([10]);
    expect(tally).toEqual({ written: 1, empty: 0, failed: 0, waiting: 2 });
  });

  test('does nothing when every bill is done', async () => {
    const { deps, reads } = fakeDeps({});
    const { tally } = await summarizeAll(
      snapshotOf([tracked(1, { text: null })]),
      deps,
      'd'
    );
    expect(reads).toEqual([]);
    expect(tally).toEqual({ written: 0, empty: 0, failed: 0, waiting: 0 });
  });
});
