#!/usr/bin/env bun
// `HUD_USER_API_TOKEN=… bun scripts/nyc-zips.ts`: rewrites New York's NYC ZIP
// list in api/internal/payerrates/rates.json from HUD's latest quarter (#3709).
// The rule, and nyc-zips.yml, which runs this each month (#3892), are in
// docs/environment.md, "The NYC ZIP list". With `--report <file>`, as that
// workflow runs it, it writes what changed to the file as JSON, and rates.json
// only when the list itself changed.
import { parseJson } from './parseJson';

export const HUD_API = 'https://www.huduser.gov/hudapi/public/usps';
export const STATE_FILE = 'https://data.ny.gov/d/juva-r6g2';
const STATE_ROWS =
  'https://data.ny.gov/resource/juva-r6g2.json?$select=zip_code,county_fips&$limit=10000';
const RATES_FILE = `${import.meta.dir}/../api/internal/payerrates/rates.json`;

export const NYC_COUNTIES: ReadonlyMap<string, string> = new Map([
  ['36005', 'Bronx'],
  ['36047', 'Kings'],
  ['36061', 'New York'],
  ['36081', 'Queens'],
  ['36085', 'Richmond'],
]);

const COUNTY_NAMES: ReadonlyMap<string, string> = new Map([
  ...NYC_COUNTIES,
  ['36059', 'Nassau'],
  ['36119', 'Westchester'],
]);

export type HudRow = {
  zip: string;
  geoid: string;
  res_ratio: number;
  tot_ratio: number;
};
export type Crosswalk = { year: string; quarter: string; rows: HudRow[] };
export type StateRow = { zip_code: string; county_fips: string };
export type Split = {
  zip: string;
  isNyc: boolean;
  shares: { county: string; residential: number }[];
};
export type NycZips = {
  crosswalk: string[];
  notInCrosswalk: string[];
  splits: Split[];
};

export type Report =
  | { status: 'same'; quarter: string }
  | {
      status: 'changed';
      quarter: string;
      branch: string;
      added: string[];
      removed: string[];
      splits: string[];
      waits: string[];
    }
  | { status: 'undecided'; quarter: string; reason: string };

/**
What the rule or the script leaves to a person, as opposed to a failure.
*/
export class NeedsPerson extends Error {}

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export function parseCrosswalk(text: string): Crosswalk {
  const { data } = parseJson<{
    data?: { year?: unknown; quarter?: unknown; results?: HudRow[] };
  }>(text);
  const year = String(data?.year);
  const quarter = String(data?.quarter);
  const rows = data?.results;
  if (
    !/^\d{4}$/.test(year) ||
    !/^[1-4]$/.test(quarter) ||
    !Array.isArray(rows)
  ) {
    throw new Error('HUD: the response has no year, quarter and results.');
  }
  const isRow = (row: HudRow) =>
    /^\d{5}$/.test(row.zip) &&
    /^\d{5}$/.test(row.geoid) &&
    Number.isFinite(row.res_ratio) &&
    Number.isFinite(row.tot_ratio);
  if (rows.some((row) => !isRow(row))) {
    throw new Error('HUD: a row has no ZIP, county or ratio.');
  }
  return { year, quarter, rows };
}

export async function fetchCrosswalk(
  token: string,
  fetcher: Fetcher = fetch
): Promise<Crosswalk> {
  const response = await fetcher(`${HUD_API}?type=2&query=NY`, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`HUD: HTTP ${response.status}.`);
  return parseCrosswalk(await response.text());
}

export async function fetchStateFile(
  fetcher: Fetcher = fetch
): Promise<StateRow[]> {
  const response = await fetcher(STATE_ROWS);
  if (!response.ok) throw new Error(`data.ny.gov: HTTP ${response.status}.`);
  const rows = parseJson<StateRow[]>(await response.text());
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('data.ny.gov: the response has no rows.');
  }
  return rows;
}

const byText = (a: string, b: string) => a.localeCompare(b);

function winner(rows: HudRow[]): string {
  const [first, second] = rows.toSorted(
    (a, b) => b.res_ratio - a.res_ratio || b.tot_ratio - a.tot_ratio
  );
  if (first === undefined) throw new Error('A ZIP has no county.');
  if (
    first.res_ratio === second?.res_ratio &&
    first.tot_ratio === second.tot_ratio
  ) {
    throw new NeedsPerson(
      `${first.zip} is shared equally by ${first.geoid} and ${second.geoid}; the rule does not place it.`
    );
  }
  return first.geoid;
}

export function nycZips(rows: HudRow[], stateRows: StateRow[]): NycZips {
  const byZip = Map.groupBy(rows, (row) => row.zip);
  const crosswalk: string[] = [];
  const splits: Split[] = [];
  const countiesWon = new Set<string>();
  for (const [zip, counties] of byZip) {
    const touching = counties.filter((row) => NYC_COUNTIES.has(row.geoid));
    if (touching.length === 0) continue;
    const county = winner(counties);
    const isNyc = NYC_COUNTIES.has(county);
    if (isNyc) {
      crosswalk.push(zip);
      countiesWon.add(county);
    }
    if (touching.length < counties.length) {
      splits.push({
        zip,
        isNyc,
        shares: counties.map((row) => ({
          county: COUNTY_NAMES.get(row.geoid) ?? row.geoid,
          residential: row.res_ratio,
        })),
      });
    }
  }
  if (countiesWon.size < NYC_COUNTIES.size) {
    throw new Error('HUD: a New York City county has no ZIP.');
  }
  const notInCrosswalk = Map.groupBy(stateRows, (row) => row.zip_code)
    .entries()
    .filter(
      ([zip, counties]) =>
        !byZip.has(zip) &&
        counties.every((row) => NYC_COUNTIES.has(row.county_fips))
    )
    .map(([zip]) => zip)
    .toArray();
  return {
    crosswalk: crosswalk.toSorted(byText),
    notInCrosswalk: notInCrosswalk.toSorted(byText),
    splits: splits.toSorted((a, b) => byText(a.zip, b.zip)),
  };
}

const REGION_RULE = /"regionRule": \{[\s\S]*?\n {6}\]\},/g;
const HUD_SOURCE =
  /\{"url": "https:\/\/www\.huduser\.gov\/hudapi\/[^"]*", "title": "[^"]*", "checked": "[^"]*"\}/g;
const STATE_SOURCE =
  /(\{"url": "https:\/\/data\.ny\.gov\/d\/juva-r6g2", "title": "[^"]*", "checked": ")[^"]*("\})/g;

function replaceOnce(
  text: string,
  pattern: RegExp,
  replace: (match: RegExpExecArray) => string
): string {
  const matches = text.matchAll(pattern).toArray();
  const [match] = matches;
  if (match === undefined || matches.length > 1) {
    throw new Error(
      `rates.json: ${matches.length} matches for ${pattern.source}, not 1.`
    );
  }
  return (
    text.slice(0, match.index) +
    replace(match) +
    text.slice(match.index + match[0].length)
  );
}

export function listedZips(rates: string): string[] {
  const rule = rates.match(REGION_RULE)?.join('') ?? '';
  return rule
    .matchAll(/"(\d{5})"/g)
    .map(([, zip = '']) => zip)
    .toArray();
}

const quoted = (list: string[]) => list.map((zip) => `"${zip}"`).join(', ');

export function rewriteRates(
  rates: string,
  { year, quarter }: Pick<Crosswalk, 'year' | 'quarter'>,
  zips: Pick<NycZips, 'crosswalk' | 'notInCrosswalk'>,
  checked: string
): string {
  const before = listedZips(rates);
  const after = new Set([...zips.crosswalk, ...zips.notInCrosswalk]);
  const removed = before.filter((zip) => !after.has(zip));
  if (removed.length * 10 > before.length) {
    throw new NeedsPerson(
      `${removed.length} of ${before.length} ZIPs would leave the list; rates.json is unchanged.`
    );
  }
  const source = `${HUD_API}?type=2&query=NY&year=${year}&quarter=${quarter}`;
  const rule = [
    `"regionRule": {"default": "rest-of-state", "source": "${source}", "areas": [`,
    `        {"region": "nyc", "places": [${quoted(zips.crosswalk)}]},`,
    `        {"region": "nyc", "source": "${STATE_FILE}", "places": [${quoted(zips.notInCrosswalk)}]}`,
    '      ]},',
  ].join('\n');
  const title = `HUD USPS ZIP Code Crosswalk, ZIP to county, ${year} quarter ${quarter}`;
  const withRule = replaceOnce(rates, REGION_RULE, () => rule);
  const withHud = replaceOnce(
    withRule,
    HUD_SOURCE,
    () => `{"url": "${source}", "title": "${title}", "checked": "${checked}"}`
  );
  return replaceOnce(
    withHud,
    STATE_SOURCE,
    ([, start = '', end = '']) => start + checked + end
  );
}

export function splitLine({ zip, isNyc, shares }: Split): string {
  const parts = shares.map(
    ({ county, residential }) => `${county} ${(residential * 100).toFixed(2)}%`
  );
  return `${zip} ${isNyc ? 'NYC' : 'Rest of State'}: ${parts.join(', ')}`;
}

const quarterOf = ({ year, quarter }: Pick<Crosswalk, 'year' | 'quarter'>) =>
  `${year} quarter ${quarter}`;

export function compare(
  before: string[],
  after: string[],
  splits: Split[],
  quarter: string
): Report {
  const added = after.filter((zip) => !before.includes(zip));
  const removed = before.filter((zip) => !after.includes(zip));
  if (added.length + removed.length === 0) return { status: 'same', quarter };
  const moved = splits.filter(
    ({ zip }) => added.includes(zip) || removed.includes(zip)
  );
  const change = new Bun.CryptoHasher('sha256')
    .update(`+${added.join(' ')} -${removed.join(' ')}`)
    .digest('hex');
  return {
    status: 'changed',
    quarter,
    branch: `chore/nyc-zips-${change.slice(0, 10)}`,
    added,
    removed,
    splits: moved.map((split) => splitLine(split)),
    waits: [
      ...removed.map((zip) => `${zip} leaves the list`),
      ...moved
        .filter(({ isNyc }) => isNyc)
        .map(({ zip }) => `${zip} joins the list and crosses the city line`),
    ],
  };
}

export function refresh(
  rates: string,
  crosswalk: Crosswalk,
  stateRows: StateRow[],
  checked: string
): { report: Report; rates: string; zips?: NycZips } {
  const quarter = quarterOf(crosswalk);
  try {
    const zips = nycZips(crosswalk.rows, stateRows);
    const next = rewriteRates(rates, crosswalk, zips, checked);
    const report = compare(
      listedZips(rates),
      listedZips(next),
      zips.splits,
      quarter
    );
    return { report, rates: next, zips };
  } catch (error) {
    if (!(error instanceof NeedsPerson)) throw error;
    const report = {
      status: 'undecided',
      quarter,
      reason: error.message,
    } as const;
    return { report, rates };
  }
}

if (import.meta.main) {
  const token = process.env['HUD_USER_API_TOKEN']?.trim();
  if (token === undefined || token === '')
    throw new Error('HUD_USER_API_TOKEN is not set.');
  const [flag, reportFile] = process.argv.slice(2);
  if (flag !== undefined && (flag !== '--report' || reportFile === undefined))
    throw new Error('usage: bun scripts/nyc-zips.ts [--report <file>]');
  const crosswalk = await fetchCrosswalk(token);
  const rates = await Bun.file(RATES_FILE).text();
  const result = refresh(
    rates,
    crosswalk,
    await fetchStateFile(),
    new Date().toISOString().slice(0, 10)
  );
  const { report, zips } = result;
  console.log(`HUD ${report.quarter}: ${report.status}`);
  if (zips !== undefined) {
    console.log(
      `${listedZips(rates).length} ZIPs before, ${listedZips(result.rates).length} after: ${zips.crosswalk.length} from HUD, ${zips.notInCrosswalk.length} HUD leaves out`
    );
    if (report.status === 'changed') {
      console.log(`added: ${report.added.join(' ')}`);
      console.log(`removed: ${report.removed.join(' ')}`);
    }
    console.log(`HUD leaves out: ${zips.notInCrosswalk.join(' ')}`);
    for (const split of zips.splits) console.log(`split ${splitLine(split)}`);
  }
  if (reportFile !== undefined) {
    await Bun.write(reportFile, JSON.stringify(report));
  } else if (report.status === 'undecided') {
    throw new Error(report.reason);
  }
  if (reportFile === undefined || report.status === 'changed') {
    await Bun.write(RATES_FILE, result.rates);
  }
}
