import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises'; // node-import:ignore: mkdtemp, rm
import { tmpdir } from 'node:os'; // node-import:ignore: tmpdir
import {
  readInventory,
  type Exception,
  type Index,
  type Inventory,
  type Rule,
} from './claims-rules.ts';
import {
  changeText,
  compare,
  LABEL,
  linksIn,
  pageText,
  readIndexes,
  readSnapshot,
  staleExceptions,
  syncIssues,
  textFileOf,
  watchList,
  writeSnapshot,
  type Outcome,
  type Rates,
  type Reader,
  type Snapshot,
  type Unlisted,
  type Watched,
} from './claims-sources.ts';
import { parseJson } from './parseJson.ts';
import { WATCHED } from './scheduled-alive.ts';

const RATES = `${import.meta.dir}/../api/internal/payerrates/rates.json`;
const MANUAL = 'https://www.state.gov/manual.htm';
const FEES = 'https://www.state.gov/fees.pdf';
const TODAY = '2027-01-04';
const LAST_WEEK = '2026-12-28';
const RUN = { repo: 'owner/repo', url: 'https://github.com/run/1' };

const rule = (id: string, over: Partial<Rule> = {}): Rule => ({
  id,
  group: 'ny-codes',
  rule: `Rule ${id}`,
  tag: 'quoted',
  scope: 'data',
  ...over,
});

const inventory = (over: Partial<Inventory> = {}): Inventory => ({
  groups: [],
  rules: [
    rule('N1', {
      source: '[MAN] §2',
      quote: '"One visit is thirty minutes or more."',
    }),
    rule('S1', { facts: ['medicaid-a|medicaid-b.services'] }),
  ],
  choices: [],
  sources: [{ key: 'MAN', by: 'State', title: 'Manual', url: MANUAL }],
  answers: [],
  offices: [],
  questions: [],
  watch: [],
  indexes: [],
  ...over,
});

const rates: Rates = {
  payers: [
    {
      id: 'medicaid-a',
      name: 'A Medicaid',
      sources: [{ url: FEES, title: 'Fees' }],
      claimSources: [{ url: `${MANUAL}#part`, title: 'Manual again' }],
    },
  ],
};

const filler = 'The program pays a doula who is enrolled. '.repeat(10);
const manual = (extra = '') =>
  `<html><nav>${Math.random()}</nav><p>One visit is thirty minutes or more.</p><p>${filler}${extra}</p></html>`;

type Answer = Response | Error;
const stamp = (time: string) => () => html(manual(`033-${time} PM`));
const news = (day: string) => () =>
  html(
    `<p>Codes</p><p>${day}</p><p>Codes</p><p>${filler}</p><p>Contact</p><p>${day}</p>`
  );
const csv = (rows: string) => () => new Response(rows);
const html = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'content-type': 'text/html' } });
const file = (text: string) =>
  new Response(text, { headers: { 'content-type': 'application/pdf' } });

function reader(
  answers: Record<string, () => Answer>,
  pdfToText: Reader['pdfToText'] = async (bytes) =>
    new TextDecoder().decode(bytes).replace(/^%PDF-\d /, '')
): Reader & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    fetcher: async (url) => {
      asked.push(url);
      const answer = answers[url]?.() ?? new Error('no such page');
      if (answer instanceof Error) throw answer;
      return answer;
    },
    pdfToText,
    sleep: async () => {},
  };
}

const page = (over: Partial<Watched> = {}): Watched => ({
  url: MANUAL,
  title: 'State, Manual',
  rules: ['N1'],
  payers: [],
  quotes: ['One visit is thirty minutes or more.'],
  ...over,
});

const run = (
  answer: () => Answer,
  last?: Snapshot,
  over: Partial<Watched> = {}
): Promise<Outcome> => {
  const watched = page(over);
  const url = watched.exception?.fetchUrl ?? watched.url;
  return compare([watched], last, TODAY, reader({ [url]: answer }));
};

const lastWeek = async (answer: () => Answer, over: Partial<Watched> = {}) => {
  const { snapshot } = await run(answer, undefined, over);
  for (const copy of Object.values(snapshot.sources)) {
    copy.changedOn = LAST_WEEK;
  }
  return snapshot;
};

describe('the list of pages', () => {
  test('is what the inventory cites and what rates.json lists, once each', () => {
    const list = watchList(inventory(), rates);
    expect(list.map(({ url, rules }) => [url, rules])).toEqual([
      [MANUAL, ['N1']],
      [FEES, ['S1']],
    ]);
    expect(list[0]?.payers).toEqual(['A Medicaid']);
    expect(list[0]?.quotes).toEqual(['One visit is thirty minutes or more.']);
  });

  test('has every source in rates.json and rules.json, and no exception is for a page that is gone', async () => {
    const real = await readInventory();
    const written = await Bun.file(RATES).text();
    const list = watchList(real, parseJson<Rates>(written));
    const urls = new Set(list.map(({ url }) => url.toLowerCase()));
    expect(
      written
        .matchAll(/"(?:url|source)": "(https:[^"#]+)/g)
        .map(([, url = '']) => url)
        .filter((url) => !urls.has(url.toLowerCase()))
        .toArray()
    ).toEqual([]);
    expect(staleExceptions(real, list)).toEqual([]);
    expect(
      staleExceptions(
        inventory({
          watch: [
            { url: 'https://gone.gov/', how: 'manual', because: 'refused' },
          ],
        }),
        list
      )
    ).toEqual(['https://gone.gov/']);
  });

  test('eMedNY writes one folder in two cases, and it is one page', () => {
    const emedny = 'https://www.emedny.org/ProviderManuals';
    const list = watchList(
      inventory({
        sources: [
          { key: 'A', by: 'b', title: 'A', url: `${emedny}/DOULA/a.pdf` },
          { key: 'B', by: 'b', title: 'B', url: `${emedny}/Doula/a.pdf` },
        ],
      }),
      { payers: [] }
    );
    expect(list).toHaveLength(1);
  });

  test('an exception with a star covers an address that changes', () => {
    const watch: Exception[] = [
      { url: 'https://hud.gov/usps?*', how: 'workflow', because: 'a token' },
    ];
    const url = 'https://hud.gov/usps?year=2027&quarter=1';
    const [first] = watchList(
      inventory({
        watch,
        sources: [{ key: 'HUD', by: 'HUD', title: 'ZIPs', url }],
      }),
      { payers: [] }
    );
    expect(first?.exception?.how).toBe('workflow');
  });
});

describe('comparing a page', () => {
  test('a first run records a copy and reports no change', async () => {
    const outcome = await run(() => html(manual()));
    expect(outcome.changes).toEqual([]);
    expect(outcome.failures).toEqual([]);
    expect(outcome.snapshot.sources[MANUAL]).toMatchObject({
      changedOn: TODAY,
      quotes: ['One visit is thirty minutes or more.'],
    });
    expect(outcome.texts[textFileOf(MANUAL)]).toContain('thirty minutes');
  });

  test('new menus and a new time stamp are not a change', async () => {
    const last = await lastWeek(stamp('9:38:28'));
    const outcome = await run(stamp('9:39:09'), last);
    expect(outcome.changes).toEqual([]);
    expect(outcome.snapshot.sources[MANUAL]?.changedOn).toBe(LAST_WEEK);
  });

  test('new words are a change, and a quote that left is named', async () => {
    const last = await lastWeek(() => html(manual()));
    const outcome = await run(
      () => html(manual().replace('thirty', 'sixty')),
      last
    );
    expect(outcome.changes).toHaveLength(1);
    expect(outcome.changes[0]?.gone).toEqual([
      'One visit is thirty minutes or more.',
    ]);
    expect(outcome.snapshot.sources[MANUAL]?.changedOn).toBe(TODAY);
  });

  test('a PDF is compared by its bytes, and one saved again with the same words is not a change', async () => {
    const pdf = { url: FEES };
    const last = await lastWeek(() => file(`%PDF-1 ${filler}`), pdf);
    const again = await run(() => file(`%PDF-2 ${filler}`), last, pdf);
    expect(again.changes).toEqual([]);
    const other = await run(() => file(`%PDF-1 ${filler} More.`), last, pdf);
    expect(other.changes).toHaveLength(1);
  });

  test('a PDF or a spreadsheet with no text to read is compared by its bytes alone', async () => {
    const pdf = { url: FEES };
    const unreadable = (body: string, last?: Snapshot) =>
      compare(
        [page(pdf)],
        last,
        TODAY,
        reader({ [FEES]: () => file(body) }, () =>
          Promise.reject(new Error('damaged'))
        )
      );
    const { snapshot } = await unreadable('%PDF-1 one');
    const same = await unreadable('%PDF-1 one', snapshot);
    expect(same.changes).toEqual([]);
    const other = await unreadable('%PDF-1 two', snapshot);
    expect(other.changes).toHaveLength(1);

    const sheet = { url: 'https://www.state.gov/fees.xlsx' };
    const last = await lastWeek(() => file('PK one'), sheet);
    const changed = await run(() => file('PK two'), last, sheet);
    expect(changed.changes).toHaveLength(1);
  });

  test('only the lines an exception keeps are compared', async () => {
    const exception: Exception = {
      url: MANUAL,
      how: 'fetch',
      because: 'only the doula rows are ours',
      fetchUrl: 'https://www.state.gov/all.csv',
      keep: 'doula',
    };
    const last = await lastWeek(csv('dentist,1\ndoula,2'), { exception });
    const dentist = await run(csv('dentist,9\ndoula,2'), last, { exception });
    expect(dentist.changes).toEqual([]);
    const doula = await run(csv('dentist,1\ndoula,3'), last, { exception });
    expect(doula.changes).toHaveLength(1);
    const none = await run(csv('dentist,1'), last, { exception });
    expect(none.failures[0]?.reason).toBe('answered with 0 characters');
  });

  test('only the part between two lines is compared, and a page without them is a failure', async () => {
    const exception: Exception = {
      url: MANUAL,
      how: 'fetch',
      because: 'the news is not ours',
      from: '^Codes$',
      to: '^Contact$',
    };
    const last = await lastWeek(news('Monday'), { exception });
    const other = await run(news('Tuesday'), last, { exception });
    expect(other.changes).toEqual([]);
    const from = await run(() => html(manual()), last, { exception });
    expect(from.failures[0]?.reason).toBe('has no line that matches ^Codes$');
    const to = await run(() => html(`<p>Codes</p><p>${filler}</p>`), last, {
      exception,
    });
    expect(to.failures[0]?.reason).toBe('has no line that matches ^Contact$');
  });

  test('the text of a page that is not a government’s own is not kept', async () => {
    const kept: Record<string, boolean> = {
      'https://www.vendor.com/docs': false,
      'https://news.us/doulas': false,
      'https://www.dhs.state.mn.us/doulas': true,
      'https://www.emedny.org/doulas': true,
    };
    for (const [url, isKept] of Object.entries(kept)) {
      const outcome = await run(() => html(manual()), undefined, { url });
      expect(Object.keys(outcome.texts)).toHaveLength(isKept ? 1 : 0);
      expect(outcome.snapshot.sources[url]?.textHash).toBeDefined();
    }
  });

  test('a page a person or another job reads is not fetched', async () => {
    const asked = reader({});
    const exception: Exception = { url: MANUAL, how: 'manual', because: '403' };
    const outcome = await compare(
      [page({ exception })],
      undefined,
      TODAY,
      asked
    );
    expect(asked.asked).toEqual([]);
    expect(outcome.failures).toEqual([]);
  });

  test.each<[string, () => Answer, string]>([
    ['an error', () => html('no', 403), 'HTTP 403'],
    ['no answer', () => new Error('timed out'), 'timed out'],
    ['an empty page', () => html('<p>Hi</p>'), 'answered with 2 characters'],
    [
      'a captcha',
      () => html(`<p>Solve the captcha to go on. ${filler}</p>`),
      'answered with a page that refuses a job',
    ],
    [
      'another site',
      () =>
        Object.defineProperty(html(manual()), 'url', {
          value: 'https://login.example.com/',
        }),
      'sent on to login.example.com',
    ],
  ])('%s is a failure, and the last copy stays', async (_, answer, reason) => {
    const last = await lastWeek(() => html(manual()));
    const outcome = await run(answer, last);
    expect(outcome.failures.map((one) => one.reason)).toEqual([reason]);
    expect(outcome.changes).toEqual([]);
    expect(outcome.snapshot.sources).toEqual(last.sources);
  });

  test('a page where a file should be is a failure', async () => {
    const outcome = await run(() => html(manual()), undefined, { url: FEES });
    expect(outcome.failures[0]?.reason).toBe(
      'answered with a page and not the file'
    );
  });

  test('one bad answer is asked for again', async () => {
    let tries = 0;
    const outcome = await run(() => {
      tries += 1;
      return tries === 1 ? html('busy', 503) : html(manual());
    });
    expect(tries).toBe(2);
    expect(outcome.failures).toEqual([]);
  });
});

describe('pageText', () => {
  test('is the main part where a page marks one, and all of it where that part is empty', () => {
    const menu = '<div>News of the week</div>';
    expect(pageText(`${menu}<main><p>${filler}</p></main>`)).toBe(
      filler.trim()
    );
    expect(pageText(`${menu}<main></main>`)).toBe('News of the week');
  });

  test('keeps what a reader reads, a line for each block', () => {
    expect(
      pageText(
        '<!-- x --><header>Menu</header><h1>Fees</h1><script>1</script><p>One &#xA7;\n 2</p>'
      )
    ).toBe('Fees\nOne § 2');
  });
});

const index = (over: Partial<Index> = {}): Index => ({
  url: 'https://www.state.gov/doula/',
  title: 'State, doula manuals',
  links: String.raw`\.pdf$`,
  read: [{ url: 'https://www.state.gov/flyers/*', because: 'flyers' }],
  ...over,
});
const unlisted = (documents: string[]): Unlisted => ({
  index: index(),
  documents,
});
const indexPage =
  '<a href="/fees.pdf">1</a><a href="new.pdf">2</a><a href=\'/flyers/a.pdf\'>3</a><a href="/about">4</a><a href="http://[">5</a>';

describe('an index page', () => {
  test('gives the links that are documents', () => {
    expect(linksIn(indexPage, index())).toEqual([
      FEES,
      'https://www.state.gov/doula/new.pdf',
      'https://www.state.gov/flyers/a.pdf',
    ]);
  });

  test('reports the ones no rule lists and nobody has set aside', async () => {
    const { found, failures } = await readIndexes(
      [index()],
      [page({ url: FEES })],
      reader({ [index().url]: () => html(indexPage) })
    );
    expect(failures).toEqual([]);
    expect(found[0]?.documents).toEqual([
      'https://www.state.gov/doula/new.pdf',
    ]);
  });

  test('is a failure with no documents at all, or when it is not read', async () => {
    const { failures } = await readIndexes(
      [index(), index({ url: 'https://www.other.gov/' })],
      [],
      reader({ [index().url]: () => html('<p>Moved</p>') })
    );
    expect(new Set(failures.map(({ reason }) => reason))).toEqual(
      new Set(['has none of the links it had', 'no such page'])
    );
  });
});

type Call = { endpoint: string; method: string; input?: object };
type Written = { title: string; body: string; labels: string[] };

function writtenBy([call]: Call[]): Written {
  if (call?.input === undefined) throw new Error('nothing was written');
  return call.input as Written;
}

function github(open: { number: number; body: string }[] = []) {
  const calls: Call[] = [];
  const api = (endpoint: string, method: string, input?: object) => {
    calls.push({ endpoint, method, ...(input !== undefined && { input }) });
    if (method === 'GET') {
      return endpoint.endsWith('&page=1')
        ? open.map((issue) => ({ ...issue, state: 'open' }))
        : [];
    }
    return { number: 7 };
  };
  const writes = () => calls.filter(({ method }) => method !== 'GET');
  return { api, calls, writes };
}

describe('the issues', () => {
  const change = { source: page({ payers: ['A Medicaid'] }), gone: ['Gone.'] };
  const { rules } = inventory();

  test('a changed page opens one that names the rules and the quotes that left', () => {
    const { api, writes } = github();
    syncIssues([change], [], rules, api, RUN);
    expect(writes()).toHaveLength(1);
    const { title, body, labels } = writtenBy(writes());
    expect(title).toBe("A claims rule's source changed: State, Manual");
    expect(labels).toEqual([LABEL]);
    expect(body).toContain('**N1** Rule N1');
    expect(body).toContain('A Medicaid');
    expect(body).toContain('"Gone."');
    expect(body).toContain(
      `https://github.com/owner/repo/commits/data/claims-sources/${textFileOf(MANUAL)}`
    );
  });

  test('a page no rule cites still opens one, with no link to a text that is not kept', () => {
    const source = page({ url: 'https://vendor.com/', rules: [] });
    const { body } = changeText({ source, gone: [] }, rules, RUN);
    expect(body).toContain('No rule cites it by name');
    expect(body).not.toContain('/commits/');
    expect(body).not.toContain('no longer on it');
  });

  test('a page that changes again updates the open one', () => {
    const { body } = changeText(change, rules, RUN);
    const { api, writes } = github([{ number: 3, body }]);
    syncIssues([change], [], rules, api, RUN);
    expect(writes().map(({ endpoint, method }) => [endpoint, method])).toEqual([
      ['/3', 'PATCH'],
      ['/3/comments', 'POST'],
    ]);
  });

  test('an index page has one, which follows its list and closes when the list is empty', () => {
    const first = github();
    syncIssues([], [unlisted(['https://a.gov/b.pdf'])], rules, first.api, RUN);
    const { body } = writtenBy(first.writes());
    expect(body).toContain('<https://a.gov/b.pdf>');

    const second = github([{ number: 4, body }]);
    syncIssues([], [unlisted(['https://a.gov/c.pdf'])], rules, second.api, RUN);
    expect(second.writes().map(({ endpoint }) => endpoint)).toEqual(['/4']);

    const third = github([{ number: 4, body }]);
    syncIssues([], [unlisted([])], rules, third.api, RUN);
    expect(third.writes()[1]?.input).toMatchObject({ state: 'closed' });

    const none = github();
    syncIssues([], [unlisted([])], rules, none.api, RUN);
    expect(none.writes()).toEqual([]);
  });

  test('every open issue is read, past the first hundred', () => {
    const many = Array.from({ length: 100 }, (_, at) => ({
      number: at + 1,
      body: '',
    }));
    const { api, calls } = github(many);
    syncIssues([], [], rules, api, RUN);
    expect(calls).toHaveLength(2);
  });
});

describe('the copies', () => {
  const folders: string[] = [];
  const folder = async () => {
    const made = await mkdtemp(`${tmpdir()}/claims-sources-`);
    folders.push(made);
    return made;
  };
  afterAll(async () => {
    for (const made of folders) await rm(made, { recursive: true });
  });

  test('are read back as written, and a page not read keeps its text', async () => {
    const [none, last, next] = [await folder(), await folder(), await folder()];
    expect(await readSnapshot(none)).toBeUndefined();
    const first = await run(() => html(manual()));
    await writeSnapshot(none, last, first);
    expect(await readSnapshot(last)).toEqual(first.snapshot);

    const failed = await run(() => html('no', 500), first.snapshot);
    await writeSnapshot(last, next, failed);
    expect(await Bun.file(`${next}/${textFileOf(MANUAL)}`).text()).toContain(
      'thirty minutes'
    );
  });
});

describe('claims-sources.yml', () => {
  const workflows = `${import.meta.dir}/../.github/workflows`;

  test('each workflow rules.json leaves a rule or a page to is one that is watched for stopping', async () => {
    const { rules, watch } = await readInventory();
    const named = new Set([
      ...rules.flatMap(({ keptBy }) => keptBy ?? []),
      ...watch.flatMap(({ by }) => by ?? []),
    ]);
    const alive = new Set(WATCHED.map((one) => one.file));
    expect([...named].filter((name) => !alive.has(name))).toEqual([]);
  });

  test('runs each week and on demand, on trunk only, and trunk-red and ci-heal watch it', async () => {
    const workflow = Bun.YAML.parse(
      await Bun.file(`${workflows}/claims-sources.yml`).text()
    ) as { name: string; on: object };
    expect(new Set(Object.keys(workflow.on))).toEqual(
      new Set(['schedule', 'workflow_dispatch'])
    );
    for (const alarm of ['trunk-red.yml', 'ci-heal.yml']) {
      expect(await Bun.file(`${workflows}/${alarm}`).text()).toContain(
        workflow.name
      );
    }
  });
});
