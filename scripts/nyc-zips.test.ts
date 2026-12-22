import { describe, expect, test } from 'bun:test';
import {
  fetchCrosswalk,
  fetchStateFile,
  HUD_API,
  listedZips,
  nycZips,
  parseCrosswalk,
  refresh,
  rewriteRates,
  type HudRow,
  type Report,
} from './nyc-zips';

const row = (
  zip: string,
  geoid: string,
  residential = 1,
  total = residential
): HudRow => ({ zip, geoid, res_ratio: residential, tot_ratio: total });

const FIVE_COUNTIES = [
  row('10451', '36005'),
  row('11249', '36047'),
  row('10001', '36061'),
  row('11372', '36081'),
  row('10301', '36085'),
];

// Recorded from HUD's API on 2026-12-22, cut to one ZIP.
const RECORDED = `{"data":{"year":"2026","quarter":"3","input":"NY","crosswalk_type":"zip-county","results":[{"zip":"11001","geoid":"36081","city":"FLORAL PARK","state":"NY","res_ratio":0.15909604519774012,"bus_ratio":0.0327653997378768,"oth_ratio":0.11929824561403508,"tot_ratio":0.14821175995150535},{"zip":"11001","geoid":"36059","city":"FLORAL PARK","state":"NY","res_ratio":0.8409039548022599,"bus_ratio":0.9672346002621232,"oth_ratio":0.8807017543859649,"tot_ratio":0.8517882400484946}]}}`;
const RECORDED_ERROR = `[{"error":"No data found using the value 10048 for type 2"}]`;

describe('fetchCrosswalk', () => {
  test('sends the token to HUD in a header and reads the quarter', async () => {
    const calls: { url: string; init?: RequestInit | undefined }[] = [];
    const crosswalk = await fetchCrosswalk('t0ken', async (url, init) => {
      calls.push({ url, init });
      return new Response(RECORDED);
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${HUD_API}?type=2&query=NY`);
    expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBe(
      'Bearer t0ken'
    );
    expect(crosswalk.year).toBe('2026');
    expect(crosswalk.quarter).toBe('3');
    expect(crosswalk.rows).toHaveLength(2);
  });

  test('a refusal names the status and not the token', async () => {
    const refused = fetchCrosswalk(
      't0ken',
      async () => new Response('{"error":"Unauthenticated"}', { status: 401 })
    );
    await expect(refused).rejects.toThrow(/^HUD: HTTP 401\.$/);
  });

  test('refuses a body that is not a crosswalk', () => {
    expect(() => parseCrosswalk(RECORDED_ERROR)).toThrow('no year, quarter');
    expect(() =>
      parseCrosswalk(
        '{"data":{"year":"2026","quarter":"3","results":[{"zip":"1"}]}}'
      )
    ).toThrow('no ZIP, county or ratio');
  });
});

describe('fetchStateFile', () => {
  test('reads the rows, and refuses an error or an empty file', async () => {
    const rows = [{ zip_code: '11690', county_fips: '36081' }];
    expect(await fetchStateFile(async () => Response.json(rows))).toEqual(rows);
    await expect(
      fetchStateFile(async () => new Response('', { status: 500 }))
    ).rejects.toThrow('HTTP 500');
    await expect(fetchStateFile(async () => Response.json([]))).rejects.toThrow(
      'no rows'
    );
  });
});

describe('nycZips', () => {
  test('a split ZIP goes to the county with most residential addresses', () => {
    const { crosswalk, splits } = nycZips(
      [
        ...FIVE_COUNTIES,
        ...parseCrosswalk(RECORDED).rows,
        row('10470', '36119', 0.01),
        row('10470', '36005', 0.99),
        row('14604', '36055'),
      ],
      []
    );
    expect(crosswalk).toEqual([
      '10001',
      '10301',
      '10451',
      '10470',
      '11249',
      '11372',
    ]);
    expect(splits.map(({ zip, isNyc }) => [zip, isNyc])).toEqual([
      ['10470', true],
      ['11001', false],
    ]);
    expect(splits[0]?.shares).toEqual([
      { county: 'Westchester', residential: 0.01 },
      { county: 'Bronx', residential: 0.99 },
    ]);
  });

  test('a ZIP with no residential address goes by all its addresses', () => {
    const { crosswalk } = nycZips(
      [
        ...FIVE_COUNTIES,
        row('10203', '36061', 0, 1),
        row('11002', '36081', 0, 0.4),
        row('11002', '36059', 0, 0.6),
      ],
      []
    );
    expect(crosswalk).toContain('10203');
    expect(crosswalk).not.toContain('11002');
  });

  test('an even split is refused', () => {
    expect(() =>
      nycZips(
        [
          ...FIVE_COUNTIES,
          row('11002', '36081', 0.5),
          row('11002', '36059', 0.5),
        ],
        []
      )
    ).toThrow('11002 is shared equally');
  });

  test('the state file places only a ZIP HUD leaves out, wholly in the city', () => {
    const { notInCrosswalk } = nycZips(
      [...FIVE_COUNTIES, row('11096', '36059')],
      [
        { zip_code: '11695', county_fips: '36081' },
        { zip_code: '11690', county_fips: '36081' },
        { zip_code: '10001', county_fips: '36061' },
        { zip_code: '11096', county_fips: '36081' },
        { zip_code: '11002', county_fips: '36081' },
        { zip_code: '11002', county_fips: '36059' },
        { zip_code: '12207', county_fips: '36001' },
      ]
    );
    expect(notInCrosswalk).toEqual(['11690', '11695']);
  });

  test('a crosswalk without one of the five counties is refused', () => {
    expect(() => nycZips(FIVE_COUNTIES.slice(1), [])).toThrow(
      'county has no ZIP'
    );
  });
});

describe('rewriteRates', () => {
  const quarter = { year: '2027', quarter: '1' };

  test('changes the rule and its two sources in rates.json, and nothing else', async () => {
    const rates = await Bun.file(
      `${import.meta.dir}/../api/internal/payerrates/rates.json`
    ).text();
    const listed = listedZips(rates);
    const next = rewriteRates(
      rates,
      quarter,
      { crosswalk: listed.slice(1), notInCrosswalk: ['11690'] },
      '2027-06-30'
    );
    const url = `${HUD_API}?type=2&query=NY&year=2027&quarter=1`;
    const lines = rates.split('\n');
    const changed = next.split('\n').filter((line, at) => line !== lines[at]);
    expect(next.split('\n')).toHaveLength(lines.length);
    expect(changed).toHaveLength(5);
    expect(changed[0]).toContain(`"source": "${url}"`);
    expect(changed[3]).toContain('2027 quarter 1", "checked": "2027-06-30"');
    expect(changed[4]).toContain('"checked": "2027-06-30"');
    expect(() => JSON.parse(next) as unknown).not.toThrow();
  });

  test('refuses to drop more than a tenth of the list, or a file with no rule', async () => {
    const rates = await Bun.file(
      `${import.meta.dir}/../api/internal/payerrates/rates.json`
    ).text();
    const few = { crosswalk: ['10001'], notInCrosswalk: [] };
    expect(() => rewriteRates(rates, quarter, few, '2027-06-30')).toThrow(
      'would leave the list'
    );
    expect(() => rewriteRates('{}', quarter, few, '2027-06-30')).toThrow(
      '0 matches'
    );
  });
});

const RATES = `${import.meta.dir}/../api/internal/payerrates/rates.json`;
const COUNTY = '36061';
const COUNTY_ZIPS = new Set(FIVE_COUNTIES.map(({ zip }) => zip));

async function reportFor(
  drop: string[],
  extra: HudRow[] = []
): Promise<Report> {
  const rates = await Bun.file(RATES).text();
  const rows = [
    ...FIVE_COUNTIES,
    ...listedZips(rates)
      .filter((zip) => !COUNTY_ZIPS.has(zip))
      .map((zip) => row(zip, COUNTY)),
  ].filter(({ zip }) => !drop.includes(zip));
  return refresh(
    rates,
    { year: '2027', quarter: '1', rows: [...rows, ...extra] },
    [],
    '2027-06-08'
  ).report;
}

async function branchFor(zip: string): Promise<string> {
  const report = await reportFor([], [row(zip, COUNTY)]);
  return report.status === 'changed' ? report.branch : '';
}

describe('refresh', () => {
  test('the same ZIPs are no change, though the quarter moved', async () => {
    expect(await reportFor([])).toEqual({
      status: 'same',
      quarter: '2027 quarter 1',
    });
  });

  test('a ZIP wholly in the city waits for nobody', async () => {
    expect(await reportFor([], [row('10999', COUNTY)])).toMatchObject({
      status: 'changed',
      added: ['10999'],
      removed: [],
      splits: [],
      waits: [],
    });
  });

  test('a removed ZIP waits for a person', async () => {
    expect(await reportFor(['10002'])).toMatchObject({
      added: [],
      removed: ['10002'],
      waits: ['10002 leaves the list'],
    });
  });

  test('a split ZIP that changes sides waits for a person, either way', async () => {
    expect(
      await reportFor(
        ['10470'],
        [
          row('10470', '36005', 0.4),
          row('10470', '36119', 0.6),
          row('11001', '36081', 0.7),
          row('11001', '36059', 0.3),
        ]
      )
    ).toMatchObject({
      added: ['11001'],
      removed: ['10470'],
      splits: [
        '10470 Rest of State: Bronx 40.00%, Westchester 60.00%',
        '11001 NYC: Queens 70.00%, Nassau 30.00%',
      ],
      waits: [
        '10470 leaves the list',
        '11001 joins the list and crosses the city line',
      ],
    });
  });

  test('a split ZIP that keeps its side is no change', async () => {
    const shares = [row('10470', '36005', 0.8), row('10470', '36119', 0.2)];
    expect(await reportFor(['10470'], shares)).toMatchObject({
      status: 'same',
    });
  });

  test('one change has one branch, whatever the quarter', async () => {
    expect(await branchFor('10999')).toMatch(/^chore\/nyc-zips-[0-9a-f]{10}$/);
    expect(await branchFor('10999')).toBe(await branchFor('10999'));
    expect(await branchFor('10999')).not.toBe(await branchFor('10998'));
  });

  test('a tie, or a tenth of the list gone, is a decision and not a failure', async () => {
    const tie = [row('11002', '36081', 0.5), row('11002', '36059', 0.5)];
    expect(await reportFor([], tie)).toMatchObject({
      status: 'undecided',
      reason: expect.stringContaining('11002 is shared equally') as string,
    });
    const rates = await Bun.file(RATES).text();
    const most = listedZips(rates).filter((zip) => !COUNTY_ZIPS.has(zip));
    expect(await reportFor(most)).toMatchObject({
      status: 'undecided',
      reason: expect.stringContaining('would leave the list') as string,
    });
  });

  test('a response the rule cannot read is a failure', () => {
    expect(() =>
      refresh('{}', { year: '2027', quarter: '1', rows: [] }, [], '2027-06-08')
    ).toThrow('county has no ZIP');
  });
});
