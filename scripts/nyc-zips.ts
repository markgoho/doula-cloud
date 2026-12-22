#!/usr/bin/env bun
// `HUD_USER_API_TOKEN=… bun scripts/nyc-zips.ts`: rewrites New York's NYC ZIP
// list in api/internal/payerrates/rates.json from HUD's latest quarter (#3709).
// The rule and the quarterly steps are in docs/environment.md, "The NYC ZIP list".
import { parseJson } from './parseJson';

export const HUD_API = 'https://www.huduser.gov/hudapi/public/usps';
export const STATE_FILE = 'https://data.ny.gov/d/juva-r6g2';
const STATE_ROWS =
  'https://data.ny.gov/resource/juva-r6g2.json?$select=zip_code,county_fips&$limit=10000';
const RATES_FILE = `${import.meta.dir}/../api/internal/payerrates/rates.json`;
const REFRESH =
  'HUD_USER_API_TOKEN=... bun scripts/nyc-zips.ts && bun run --cwd app sync-payer-rates';

export const NYC_COUNTIES: ReadonlyMap<string, string> = new Map([
  ['36005', 'Bronx'],
  ['36047', 'Kings'],
  ['36061', 'New York'],
  ['36081', 'Queens'],
  ['36085', 'Richmond'],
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
    throw new Error(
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
          county: NYC_COUNTIES.get(row.geoid) ?? row.geoid,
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

export function threeMonthsAfter(day: string): string {
  const date = new Date(day);
  date.setUTCMonth(date.getUTCMonth() + 3);
  return date.toISOString().slice(0, 10);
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
    throw new Error(
      `${removed.length} of ${before.length} ZIPs would leave the list; rates.json is unchanged.`
    );
  }
  const source = `${HUD_API}?type=2&query=NY&year=${year}&quarter=${quarter}`;
  const rule = [
    `"regionRule": {"default": "rest-of-state", "source": "${source}", "recheckBy": "${threeMonthsAfter(checked)}", "refresh": "${REFRESH}", "areas": [`,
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

if (import.meta.main) {
  const token = process.env['HUD_USER_API_TOKEN']?.trim();
  if (token === undefined || token === '')
    throw new Error('HUD_USER_API_TOKEN is not set.');
  const crosswalk = await fetchCrosswalk(token);
  const zips = nycZips(crosswalk.rows, await fetchStateFile());
  const rates = await Bun.file(RATES_FILE).text();
  const next = rewriteRates(
    rates,
    crosswalk,
    zips,
    new Date().toISOString().slice(0, 10)
  );
  const before = listedZips(rates);
  const after = listedZips(next);
  await Bun.write(RATES_FILE, next);
  console.log(`HUD ${crosswalk.year} quarter ${crosswalk.quarter}`);
  console.log(
    `${before.length} ZIPs before, ${after.length} after: ${zips.crosswalk.length} from HUD, ${zips.notInCrosswalk.length} HUD leaves out`
  );
  console.log(
    `added: ${after.filter((zip) => !before.includes(zip)).join(' ')}`
  );
  console.log(
    `removed: ${before.filter((zip) => !after.includes(zip)).join(' ')}`
  );
  console.log(`HUD leaves out: ${zips.notInCrosswalk.join(' ')}`);
  for (const split of zips.splits) {
    const shares = split.shares
      .map(
        ({ county, residential }) =>
          `${county} ${(residential * 100).toFixed(2)}%`
      )
      .join(', ');
    console.log(
      `split ${split.zip} ${split.isNyc ? 'NYC' : 'Rest of State'}: ${shares}`
    );
  }
}
