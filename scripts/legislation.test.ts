import { describe, expect, test } from 'bun:test';
import fs from 'node:fs'; // node-import:ignore: mkdtempSync/rmSync; Bun has no temp-dir or recursive-remove API
import os from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import {
  legiscanApi,
  MAX_BILL_REQUESTS,
  MAX_HISTORY,
  MAX_FIRST_RUN_REQUESTS,
  billNumber,
  daysBetween,
  latestText,
  parseBill,
  parseBillText,
  parseSearch,
  readSnapshot,
  searchAll,
  SNAPSHOT_FORMAT,
  sync,
  toTracked,
  writeSnapshot,
  type Api,
  type LegiscanBill,
  type SearchHit,
  type Snapshot,
} from './legislation';

const bill = (id: number, over: Partial<LegiscanBill> = {}): LegiscanBill => ({
  bill_id: id,
  change_hash: `h${id}`,
  session: {
    year_start: 2025,
    year_end: 2026,
    sine_die: 0,
    prior: 0,
    special: 0,
    session_title: '2025-2026 Regular Session',
  },
  url: `https://legiscan.com/NY/bill/S${id}/2025`,
  state_link: `https://www.nysenate.gov/legislation/bills/2025/S${id}`,
  status: 1,
  status_date: '2026-01-07',
  state: 'NY',
  bill_number: `S${id}`,
  title: `Doula bill ${id}`,
  description: 'Relates to doulas.',
  history: [
    { date: '2026-01-07', action: "REFERRED TO WOMEN'S ISSUES" },
    { date: '2025-12-17', action: 'REFERRED TO RULES' },
  ],
  sponsors: [
    { name: 'Samra Brouk', party: 'D', sponsor_type_id: 1, sponsor_order: 1 },
    { name: 'Lea Webb', party: 'D', sponsor_type_id: 2, sponsor_order: 2 },
  ],
  ...over,
});

/**
A fake API: `scopes` maps a scope to its pages of hits; `bills` answers getBill.
*/
function fakeApi(
  scopes: Record<string, SearchHit[][]>,
  bills: Record<number, LegiscanBill>
) {
  const billCalls: number[] = [];
  const api: Api = {
    search: async (scope, page) => {
      const pages = scopes[scope] ?? [[]];
      return { hits: pages[page - 1] ?? [], pageTotal: pages.length };
    },
    bill: async (id) => {
      billCalls.push(id);
      const found = bills[id];
      if (found === undefined) throw new Error(`no bill ${id}`);
      return found;
    },
    text: async () => {
      throw new Error('sync never reads a text');
    },
  };
  return { api, billCalls };
}

const hit = (id: number, hash = `h${id}`): SearchHit => ({
  bill_id: id,
  change_hash: hash,
});

const sast = (
  type_id: number,
  sast_bill_number: string,
  sast_bill_id: number
) => ({
  type_id,
  type: 'x',
  sast_bill_number,
  sast_bill_id,
});

const texts = (hash: string) => [
  {
    doc_id: 9,
    date: '2026-01-07',
    type: 'Introduced',
    mime: 'text/html',
    text_hash: hash,
  },
];

const many = (n: number) =>
  Array.from({ length: n }, (_, index) => hit(index + 1));

describe('toTracked', () => {
  test('drops the zeros LegiScan pads a number with', () => {
    expect(billNumber('S08622')).toBe('S8622');
    expect(billNumber('HB100')).toBe('HB100');
    expect(billNumber('A0')).toBe('A0');
    expect(toTracked(bill(1, { bill_number: 'S08622' }), 'd').number).toBe(
      'S8622'
    );
  });

  test('a passed resolution is adopted; a passed bill, or one with no type, became law', () => {
    expect(
      toTracked(bill(1, { status: 4, bill_type: 'R' }), 'd')
    ).toMatchObject({
      stage: 'adopted',
      final: true,
    });
    expect(toTracked(bill(1, { status: 4, bill_type: 'B' }), 'd').stage).toBe(
      'law'
    );
    expect(toTracked(bill(1, { status: 4 }), 'd').stage).toBe('law');
    expect(toTracked(bill(1, { status: 2, bill_type: 'R' }), 'd').stage).toBe(
      'passed-one-chamber'
    );
  });

  test('keeps the official link, the latest action, and primary sponsors only', () => {
    const tracked = toTracked(bill(8622), '2026-12-12');
    expect(tracked).toMatchObject({
      id: 8622,
      jurisdiction: 'NY',
      number: 'S8622',
      stage: 'introduced',
      stageDate: '2026-01-07',
      lastAction: { date: '2026-01-07', action: "REFERRED TO WOMEN'S ISSUES" },
      sponsors: ['Samra Brouk (D)'],
      officialUrl: 'https://www.nysenate.gov/legislation/bills/2025/S8622',
      final: false,
      matchedOn: '2026-12-12',
      session: {
        title: '2025-2026 Regular Session',
        yearStart: 2025,
        yearEnd: 2026,
        adjourned: false,
        special: false,
      },
    });
  });

  test('keeps the newest steps of the history, oldest first, and the count', () => {
    const tracked = toTracked(bill(8622), 'd');
    expect(tracked.history).toEqual([
      { date: '2025-12-17', action: 'REFERRED TO RULES' },
      { date: '2026-01-07', action: "REFERRED TO WOMEN'S ISSUES" },
    ]);
    expect(tracked.historyCount).toBe(2);
    const long = Array.from({ length: MAX_HISTORY + 5 }, (_, index) => ({
      date: `2026-01-${String((index % 28) + 1).padStart(2, '0')}`,
      action: ` step ${index} `,
    }));
    const capped = toTracked(bill(1, { history: long }), 'd');
    expect(capped.history).toHaveLength(MAX_HISTORY);
    expect(capped.historyCount).toBe(MAX_HISTORY + 5);
    expect(capped.history.at(-1)?.date).toBe('2026-01-28');
    expect(capped.history.every((step) => step.action.startsWith('step'))).toBe(
      true
    );
  });

  test('a law, a veto and a failure are final, and so is an archived session', () => {
    expect(toTracked(bill(1, { status: 4 }), 'd').final).toBe(true);
    expect(toTracked(bill(1, { status: 5 }), 'd').stage).toBe('vetoed');
    expect(toTracked(bill(1, { status: 6 }), 'd').stage).toBe('failed');
    const carried = toTracked(
      bill(1, { status: 3, session: { ...bill(1).session, prior: 1 } }),
      'd'
    );
    expect(carried.final).toBe(true);
  });

  test('tolerates missing optional fields', () => {
    const tracked = toTracked(
      bill(2, {
        state: 'us',
        status: 0,
        status_date: null,
        state_link: 'not a url',
        description: null,
        history: [{ date: '0000-00-00', action: 'x' }],
        sponsors: [{ name: 'A Person' }],
        session: {
          year_start: 2025,
          year_end: 2026,
          sine_die: 1,
          prior: 0,
          special: 1,
          session_name: '119th Congress',
        },
      }),
      'd'
    );
    expect(tracked).toMatchObject({
      jurisdiction: 'US',
      stage: 'prefiled',
      stageDate: null,
      officialUrl: null,
      description: '',
      lastAction: null,
      sponsors: ['A Person'],
      session: { title: '119th Congress', adjourned: true, special: true },
    });
    const bare = toTracked(
      bill(3, {
        state_link: undefined,
        history: undefined,
        sponsors: [{ name: 'Second', sponsor_order: 2 }, { name: 'First' }],
        session: {
          year_start: 2024,
          year_end: 2024,
          sine_die: 0,
          prior: 0,
          special: 0,
        },
      }),
      'd'
    );
    expect(bare).toMatchObject({
      officialUrl: null,
      lastAction: null,
      sponsors: ['First', 'Second'],
      session: { title: '2024' },
    });
    expect(toTracked(bill(4, { sponsors: undefined }), 'd').sponsors).toEqual(
      []
    );
  });

  test('keeps same-as, replaced-by and replaces links, and drops the other kinds', () => {
    const tracked = toTracked(
      bill(1, {
        sasts: [
          sast(1, 'A00010', 10),
          sast(3, 'S5665B', 11),
          sast(4, 'A7332', 12),
          sast(2, 'S9', 13),
          sast(5, 'S8', 14),
        ],
      }),
      'd'
    );
    expect(tracked.companions).toEqual([
      { kind: 'same-as', id: 10, number: 'A10' },
      { kind: 'replaced-by', id: 11, number: 'S5665B' },
      { kind: 'replaces', id: 12, number: 'A7332' },
    ]);
    expect(toTracked(bill(2), 'd').companions).toEqual([]);
  });

  test('refuses a status LegiScan has not documented', () => {
    expect(() => toTracked(bill(1, { status: 9 }), 'd')).toThrow(
      'unknown LegiScan status 9'
    );
  });
});

describe('searchAll', () => {
  test('pages through every scope and keeps one hit per bill', async () => {
    const { api } = fakeApi(
      { ALL: [[hit(1), hit(2)], [hit(3)]], US: [[hit(2), hit(4)]] },
      {}
    );
    const result = await searchAll(api);
    expect(result.hits.map((h) => h.bill_id)).toEqual([1, 2, 3, 4]);
    expect(result.requests).toBe(3);
  });
});

const previousSnapshot = (
  bills: Snapshot['bills'],
  searchMatches = bills.length
): Snapshot => ({
  format: SNAPSHOT_FORMAT,
  checkedOn: '2026-12-05',
  source: {
    name: 'LegiScan',
    url: 'https://legiscan.com/',
    license: 'CC BY 4.0',
    licenseUrl: 'x',
  },
  query: { text: 'doula', year: 3, scopes: ['ALL', 'US'] },
  searchMatches,
  requests: 0,
  bills,
});

describe('sync', () => {
  test('a first run reads every match and sorts by jurisdiction, then newest session, then number', async () => {
    const { api, billCalls } = fakeApi(
      { ALL: [[hit(10), hit(2), hit(3)]], US: [[hit(4)]] },
      {
        10: bill(10),
        2: bill(2),
        3: bill(3, { session: { ...bill(3).session, year_start: 2023 } }),
        4: bill(4, { state: 'US', bill_number: 'HR4' }),
      }
    );
    const snapshot = await sync(api, null, '2026-12-12');
    expect(billCalls).toEqual([10, 2, 3, 4]);
    expect(snapshot.bills.map((b) => `${b.jurisdiction} ${b.number}`)).toEqual([
      'NY S2',
      'NY S10',
      'NY S3',
      'US HR4',
    ]);
    expect(snapshot).toMatchObject({
      checkedOn: '2026-12-12',
      searchMatches: 4,
      requests: 6,
    });
  });

  test('reads new and changed bills, and an unmatched open bill every four weeks', async () => {
    const unchanged = toTracked(bill(1), '2026-12-05');
    const changed = toTracked(bill(2), '2026-12-05');
    const recentlyRead = toTracked(bill(3), '2026-12-05');
    const finished = toTracked(bill(4, { status: 4 }), '2026-11-01');
    const due = toTracked(bill(7), '2026-11-01');
    const { api, billCalls } = fakeApi(
      { ALL: [[hit(1), hit(2, 'new'), hit(5)]] },
      {
        2: bill(2, { change_hash: 'new', status: 2 }),
        5: bill(5),
        7: bill(7, { status: 3 }),
      }
    );
    const snapshot = await sync(
      api,
      previousSnapshot([unchanged, changed, recentlyRead, finished, due]),
      '2026-12-12'
    );
    expect(billCalls).toEqual([2, 5, 7]);
    const byId = new Map(snapshot.bills.map((b) => [b.id, b]));
    expect(byId.get(1)).toEqual({ ...unchanged, matchedOn: '2026-12-12' });
    expect(byId.get(2)).toMatchObject({
      stage: 'passed-one-chamber',
      readOn: '2026-12-12',
    });
    expect(byId.get(3)).toEqual(recentlyRead);
    expect(byId.get(4)).toEqual(finished);
    expect(byId.get(5)?.matchedOn).toBe('2026-12-12');
    expect(byId.get(7)).toMatchObject({
      stage: 'passed-both-chambers',
      matchedOn: '2026-11-01',
      readOn: '2026-12-12',
    });
  });

  test('a reread bill keeps its summary while its text is the same, and drops it when the text changes', async () => {
    const summary = {
      textHash: 'a',
      promptVersion: 2,
      text: 'Would cover doula care.',
      impact: null,
      model: 'm',
      writtenOn: '2026-12-05',
    };
    const kept = {
      ...toTracked(bill(1, { texts: texts('a') }), '2026-12-05'),
      summary,
    };
    const dropped = {
      ...toTracked(bill(2, { texts: texts('a') }), '2026-12-05'),
      summary,
    };
    const { api } = fakeApi(
      { ALL: [[hit(1, 'moved'), hit(2, 'moved')]] },
      {
        1: bill(1, { change_hash: 'moved', status: 2, texts: texts('a') }),
        2: bill(2, { change_hash: 'moved', status: 2, texts: texts('b') }),
      }
    );
    const snapshot = await sync(
      api,
      previousSnapshot([kept, dropped]),
      '2026-12-12'
    );
    const byId = new Map(snapshot.bills.map((b) => [b.id, b]));
    expect(byId.get(1)).toMatchObject({ stage: 'passed-one-chamber', summary });
    expect(byId.get(2)?.summary).toBeUndefined();
    expect(byId.get(2)?.text?.hash).toBe('b');
  });

  test('a snapshot in an older format has every bill read again', async () => {
    const finished = toTracked(bill(4, { status: 4 }), '2026-11-01');
    const unmatched = toTracked(bill(5, { status: 4 }), '2026-11-01');
    const { api, billCalls } = fakeApi(
      { ALL: [[hit(4)]] },
      { 4: bill(4, { status: 4 }), 5: bill(5, { status: 4 }) }
    );
    const old = {
      ...previousSnapshot([finished, unmatched], 1),
      format: undefined,
    };
    const snapshot = await sync(api, old, '2026-12-12');
    expect(billCalls).toEqual([4, 5]);
    expect(snapshot.format).toBe(SNAPSHOT_FORMAT);
  });

  test('an unmatched bill with no earlier match date takes this run as its date', async () => {
    const dropped = Object.assign(toTracked(bill(3), 'x'), {
      matchedOn: undefined,
    });
    const { api } = fakeApi({ ALL: [[hit(9)]] }, { 3: bill(3), 9: bill(9) });
    const snapshot = await sync(
      api,
      previousSnapshot([dropped], 1),
      '2026-12-12'
    );
    expect(snapshot.bills.find((b) => b.id === 3)?.matchedOn).toBe(
      '2026-12-12'
    );
  });

  test('refuses an empty search', async () => {
    const { api } = fakeApi({}, {});
    await expect(sync(api, null, 'd')).rejects.toThrow('no bills at all');
  });

  test('refuses a search that returns under half of last run', async () => {
    const { api } = fakeApi({ ALL: [[hit(1)]] }, { 1: bill(1) });
    await expect(sync(api, previousSnapshot([], 40), 'd')).rejects.toThrow(
      'under half of last run'
    );
  });

  test('accepts a drop when told the drop is real', async () => {
    const { api } = fakeApi({ ALL: [[hit(1)]] }, { 1: bill(1) });
    const snapshot = await sync(api, previousSnapshot([], 40), 'd', {
      acceptDrop: true,
    });
    expect(snapshot.searchMatches).toBe(1);
  });

  test('allows a drop when last run was small', async () => {
    const { api } = fakeApi({ ALL: [[hit(1)]] }, { 1: bill(1) });
    const snapshot = await sync(api, previousSnapshot([], 10), 'd');
    expect(snapshot.bills).toHaveLength(1);
  });

  test('refuses a run that would spend more than its request budget', async () => {
    const first = fakeApi({ ALL: [many(MAX_FIRST_RUN_REQUESTS + 1)] }, {});
    await expect(sync(first.api, null, 'd')).rejects.toThrow(
      `over the ${MAX_FIRST_RUN_REQUESTS}`
    );
    const weekly = fakeApi({ ALL: [many(MAX_BILL_REQUESTS + 1)] }, {});
    await expect(
      sync(weekly.api, previousSnapshot([], MAX_BILL_REQUESTS), 'd')
    ).rejects.toThrow(`over the ${MAX_BILL_REQUESTS} `);
  });
});

describe('daysBetween', () => {
  test('counts whole days, and treats a missing date as long ago', () => {
    expect(daysBetween('2026-11-14', '2026-12-12')).toBe(28);
    expect(daysBetween(undefined, '2026-12-12')).toBe(Infinity);
  });
});

describe('parseSearch', () => {
  test('reads results as an array or as an object of rows', () => {
    const summary = { page_total: 2 };
    expect(
      parseSearch({
        status: 'OK',
        searchresult: {
          summary,
          results: [{ bill_id: 1, change_hash: 'a', relevance: 99 }],
        },
      })
    ).toEqual({
      hits: [{ bill_id: 1, change_hash: 'a' }],
      pageTotal: 2,
    });
    expect(
      parseSearch({
        status: 'OK',
        searchresult: {
          summary: {},
          results: { 0: { bill_id: 2, change_hash: 'b' } },
        },
      })
    ).toEqual({
      hits: [{ bill_id: 2, change_hash: 'b' }],
      pageTotal: 1,
    });
    expect(
      parseSearch({ status: 'OK', searchresult: { summary } }).hits
    ).toEqual([]);
  });

  test('refuses an error, a missing summary, a row without ids, and a non-object', () => {
    expect(() =>
      parseSearch({ status: 'ERROR', alert: { message: 'Invalid API key' } })
    ).toThrow('Invalid API key');
    expect(() => parseSearch({ status: 'NOPE' })).toThrow('status NOPE');
    expect(() => parseSearch({ status: 'OK' })).toThrow(
      'no searchresult summary'
    );
    expect(() =>
      parseSearch({
        status: 'OK',
        searchresult: { summary: {}, results: [{ bill_id: 'x' }] },
      })
    ).toThrow('a row without');
    expect(() => parseSearch(null)).toThrow('not a JSON object');
  });
});

describe('latestText', () => {
  test('takes the newest dated text, then the higher doc_id, and falls back to the doc_id as its hash', () => {
    expect(latestText(undefined)).toBeNull();
    expect(latestText([])).toBeNull();
    expect(
      latestText([
        {
          doc_id: 1,
          date: '0000-00-00',
          type: 'Introduced',
          mime: 'text/html',
        },
        { doc_id: 2, date: '0000-00-00', type: 'Enrolled', mime: 'text/html' },
      ])
    ).toEqual({
      docId: 2,
      hash: '2',
      mime: 'text/html',
      type: 'Enrolled',
      date: null,
    });
    expect(
      latestText([
        {
          doc_id: 9,
          date: '0000-00-00',
          type: 'Introduced',
          mime: 'text/html',
        },
        { doc_id: 1, date: '2026-01-01', type: 'Engrossed', mime: 'text/html' },
      ])?.docId
    ).toBe(1);
    expect(
      latestText([
        {
          doc_id: 3,
          date: '2026-02-01',
          type: 'Engrossed',
          mime: 'application/pdf',
          text_hash: 'x',
        },
        {
          doc_id: 5,
          date: '2026-01-01',
          type: 'Introduced',
          mime: 'application/pdf',
          text_hash: 'y',
        },
        {
          doc_id: 4,
          date: '2026-02-01',
          type: 'Enrolled',
          mime: 'application/pdf',
        },
      ])
    ).toEqual({
      docId: 4,
      hash: '4',
      mime: 'application/pdf',
      type: 'Enrolled',
      date: '2026-02-01',
    });
  });
});

describe('parseBillText', () => {
  test('decodes the document and refuses a response without one', () => {
    const text = parseBillText({
      status: 'OK',
      text: {
        mime: 'text/html',
        doc: Buffer.from('<p>doula</p>').toString('base64'),
      },
    });
    expect(text.mime).toBe('text/html');
    expect(new TextDecoder().decode(text.bytes)).toBe('<p>doula</p>');
    expect(() =>
      parseBillText({ status: 'OK', text: { mime: 'text/html' } })
    ).toThrow('no document');
    expect(() => parseBillText({ status: 'OK' })).toThrow('no document');
  });
});

describe('parseBill', () => {
  test('returns a complete bill and refuses one missing a field', () => {
    expect(parseBill({ status: 'OK', bill: bill(1) }).bill_id).toBe(1);
    expect(() =>
      parseBill({ status: 'OK', bill: { ...bill(1), title: undefined } })
    ).toThrow('missing a field');
    expect(() => parseBill({ status: 'OK' })).toThrow('missing a field');
  });
});

describe('legiscanApi', () => {
  test('sends the key and the operation, and parses what comes back', async () => {
    const urls: string[] = [];
    let pauses = 0;
    const responses = [
      {
        status: 'OK',
        searchresult: { summary: { page_total: 1 }, results: [hit(7)] },
      },
      { status: 'OK', bill: bill(7) },
      {
        status: 'OK',
        text: {
          mime: 'text/plain',
          doc: Buffer.from('doula').toString('base64'),
        },
      },
    ];
    const api = legiscanApi(
      'KEY',
      async (url) => {
        urls.push(url);
        return Response.json(responses.shift());
      },
      async () => {
        pauses += 1;
      }
    );
    const searched = await api.search('US', 2);
    const billed = await api.bill(7);
    const texted = await api.text(70);
    expect(searched.hits).toEqual([hit(7)]);
    expect(billed.bill_id).toBe(7);
    expect(texted.mime).toBe('text/plain');
    expect(urls).toEqual([
      'https://api.legiscan.com/?key=KEY&op=getSearchRaw&state=US&query=doula&year=3&page=2',
      'https://api.legiscan.com/?key=KEY&op=getBill&id=7',
      'https://api.legiscan.com/?key=KEY&op=getBillText&id=70',
    ]);
    expect(pauses).toBe(3);
  });

  test('refuses an HTTP failure', async () => {
    const api = legiscanApi(
      'KEY',
      async () => new Response('', { status: 503 }),
      async () => {}
    );
    await expect(api.bill(1)).rejects.toThrow('getBill: HTTP 503');
  });

  test('pauses between requests by default', async () => {
    const api = legiscanApi('KEY', async () =>
      Response.json({ status: 'OK', bill: bill(1) })
    );
    const started = performance.now();
    await api.bill(1);
    expect(performance.now() - started).toBeGreaterThanOrEqual(200);
  });
});

describe('snapshot files', () => {
  test('a missing file is no snapshot; a written one reads back; a malformed one is refused', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'legislation-'));
    const file = path.join(directory, 'legislation.json');
    expect(readSnapshot(file)).toBeNull();
    const snapshot = previousSnapshot([toTracked(bill(1), 'd')]);
    writeSnapshot(file, snapshot);
    expect(readSnapshot(file)).toEqual(snapshot);
    expect(fs.existsSync(`${file}.tmp`)).toBe(false);
    fs.writeFileSync(file, '{}');
    expect(() => readSnapshot(file)).toThrow('not a snapshot');
    fs.rmSync(directory, { recursive: true });
  });
});
