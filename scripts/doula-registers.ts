#!/usr/bin/env bun
// `bun scripts/doula-registers.ts`: counts the doulas and doula organizations
// the NPPES NPI Registry lists, and writes them to a dated JSON file that the
// /doula-registers page reads at build time (#3093).
//
// The page's own copy says how the count is made and what its limits are
// (docs/copy/doula-registers-page.md). The method, in short:
//
//   - One query per state and per kind (individual NPI-1, organization
//     NPI-2) for taxonomy_description=Doula. The API matches any of a
//     provider's taxonomies, so each record's own taxonomy list says whether
//     Doula (374J00000X) is its primary one.
//   - The API returns at most 200 records a request and ignores a skip past
//     1000, so a query yields at most 1,200 records. A query that fills
//     that is split by ZIP prefix (two digits, then more) until each part is
//     under it.
//   - Records are deduplicated by NPI across every query, and counted in the
//     state of the record's LOCATION address.
//
// Requests run one at a time with a pause between them.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const API_URL = 'https://npiregistry.cms.hhs.gov/api/';
export const API_VERSION = '2.1';
export const TAXONOMY_DESCRIPTION = 'Doula';
export const DOULA_TAXONOMY_CODE = '374J00000X';
export const PAGE_SIZE = 200;
export const MAX_SKIP = 1000;
// The most one query can return: the API clamps skip at MAX_SKIP.
export const QUERY_CAP = PAGE_SIZE + MAX_SKIP;
export const REQUEST_PAUSE_MS = 300;

export const KINDS = ['NPI-1', 'NPI-2'] as const;
export type Kind = (typeof KINDS)[number];

export const STATES = [
  'AL',
  'AK',
  'AZ',
  'AR',
  'CA',
  'CO',
  'CT',
  'DE',
  'DC',
  'FL',
  'GA',
  'HI',
  'ID',
  'IL',
  'IN',
  'IA',
  'KS',
  'KY',
  'LA',
  'ME',
  'MD',
  'MA',
  'MI',
  'MN',
  'MS',
  'MO',
  'MT',
  'NE',
  'NV',
  'NH',
  'NJ',
  'NM',
  'NY',
  'NC',
  'ND',
  'OH',
  'OK',
  'OR',
  'PA',
  'RI',
  'SC',
  'SD',
  'TN',
  'TX',
  'UT',
  'VT',
  'VA',
  'WA',
  'WV',
  'WI',
  'WY',
  'AS',
  'GU',
  'MP',
  'PR',
  'VI',
] as const;

/** The parts of an NPPES result this script reads. */
export type NppesResult = {
  number: string;
  enumeration_type: string;
  addresses?: { address_purpose?: string; state?: string }[];
  taxonomies?: { code?: string; primary?: boolean }[];
};

/** What the script keeps of a result. */
export type Provider = {
  npi: string;
  kind: Kind;
  state: string;
  doulaIsPrimary: boolean;
};

export type Page = { results: NppesResult[] };

/** One request to the API: the isolated network call. */
export type FetchPage = (
  params: { state: string; kind: Kind; postalPrefix?: string },
  skip: number
) => Promise<Page>;

export type Tally = { any: number; primary: number };
export type StateCounts = { organizations: Tally; individuals: Tally };

export type Output = {
  ranOn: string;
  source: {
    name: string;
    url: string;
    apiVersion: string;
  };
  query: {
    taxonomy_description: string;
    taxonomyCode: string;
    enumeration_type: readonly Kind[];
    limit: number;
    maxSkip: number;
    queryCap: number;
    states: readonly string[];
  };
  requests: number;
  splits: string[];
  unresolved: string[];
  skippedWithoutDoulaCode: number;
  totals: StateCounts;
  byState: Record<string, StateCounts>;
};

/** The record's state: its LOCATION address, else its first address. */
export function stateOf(result: NppesResult): string {
  const addresses = result.addresses ?? [];
  const location = addresses.find((a) => a.address_purpose === 'LOCATION');
  return (location ?? addresses[0])?.state ?? '';
}

/** Whether the record lists Doula (374J00000X) among its taxonomies. */
export function listsDoula(result: NppesResult): boolean {
  return (result.taxonomies ?? []).some((t) => t.code === DOULA_TAXONOMY_CODE);
}

export function toProvider(result: NppesResult): Provider {
  return {
    npi: result.number,
    kind: result.enumeration_type === 'NPI-2' ? 'NPI-2' : 'NPI-1',
    state: stateOf(result),
    doulaIsPrimary: (result.taxonomies ?? []).some(
      (t) => t.code === DOULA_TAXONOMY_CODE && t.primary === true
    ),
  };
}

/** The ZIP prefixes a capped query splits into: one digit longer. */
export function childPrefixes(prefix: string | undefined): string[] {
  if (prefix === undefined) {
    return Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));
  }
  return Array.from({ length: 10 }, (_, i) => `${prefix}${i}`);
}

/** The longest prefix there is: a 5-digit ZIP code. */
const MAX_PREFIX_LENGTH = 5;

export type Collected = {
  results: NppesResult[];
  requests: number;
  // A query that filled the cap and was split, named by state, kind, prefix.
  splits: string[];
  // A query that filled the cap and could not be split further.
  unresolved: string[];
};

/**
 * Every result for one state and kind. A query that returns QUERY_CAP
 * records is split by ZIP prefix and each part is collected in turn.
 */
export async function collectQuery(
  fetchPage: FetchPage,
  state: string,
  kind: Kind,
  postalPrefix?: string
): Promise<Collected> {
  const out: Collected = {
    results: [],
    requests: 0,
    splits: [],
    unresolved: [],
  };
  for (let skip = 0; skip <= MAX_SKIP; skip += PAGE_SIZE) {
    const page = await fetchPage({ state, kind, postalPrefix }, skip);
    out.requests += 1;
    out.results.push(...page.results);
    if (page.results.length < PAGE_SIZE) return out;
  }
  const label = `${state} ${kind}${postalPrefix === undefined ? '' : ` ${postalPrefix}*`}`;
  if (postalPrefix !== undefined && postalPrefix.length >= MAX_PREFIX_LENGTH) {
    out.unresolved.push(label);
    return out;
  }
  out.splits.push(label);
  out.results = [];
  for (const prefix of childPrefixes(postalPrefix)) {
    const part = await collectQuery(fetchPage, state, kind, prefix);
    out.results.push(...part.results);
    out.requests += part.requests;
    out.splits.push(...part.splits);
    out.unresolved.push(...part.unresolved);
  }
  return out;
}

/** Keeps one record per NPI, in first-seen order. */
export function dedupeByNpi(results: NppesResult[]): NppesResult[] {
  const seen = new Map<string, NppesResult>();
  for (const result of results) {
    if (!seen.has(result.number)) seen.set(result.number, result);
  }
  return [...seen.values()];
}

const emptyCounts = (): StateCounts => ({
  organizations: { any: 0, primary: 0 },
  individuals: { any: 0, primary: 0 },
});

function addTo(counts: StateCounts, provider: Provider): void {
  const tally =
    provider.kind === 'NPI-2' ? counts.organizations : counts.individuals;
  tally.any += 1;
  if (provider.doulaIsPrimary) tally.primary += 1;
}

/** National and per-state counts, with states in alphabetical order. */
export function aggregate(providers: Provider[]): {
  totals: StateCounts;
  byState: Record<string, StateCounts>;
} {
  const totals = emptyCounts();
  const states = new Map<string, StateCounts>();
  for (const provider of providers) {
    addTo(totals, provider);
    const counts = states.get(provider.state) ?? emptyCounts();
    addTo(counts, provider);
    states.set(provider.state, counts);
  }
  const byState = Object.fromEntries(
    [...states.entries()].sort(([a], [b]) => a.localeCompare(b))
  );
  return { totals, byState };
}

/** Runs the whole count with the given page fetcher. */
export async function count(
  fetchPage: FetchPage,
  ranOn: string,
  states: readonly string[] = STATES
): Promise<Output> {
  const all: NppesResult[] = [];
  let requests = 0;
  const splits: string[] = [];
  const unresolved: string[] = [];
  for (const state of states) {
    for (const kind of KINDS) {
      const collected = await collectQuery(fetchPage, state, kind);
      all.push(...collected.results);
      requests += collected.requests;
      splits.push(...collected.splits);
      unresolved.push(...collected.unresolved);
    }
  }
  const unique = dedupeByNpi(all);
  const doulas = unique.filter(listsDoula);
  const { totals, byState } = aggregate(doulas.map(toProvider));
  return {
    ranOn,
    source: {
      name: 'NPPES NPI Registry API',
      url: `${API_URL}?version=${API_VERSION}`,
      apiVersion: API_VERSION,
    },
    query: {
      taxonomy_description: TAXONOMY_DESCRIPTION,
      taxonomyCode: DOULA_TAXONOMY_CODE,
      enumeration_type: KINDS,
      limit: PAGE_SIZE,
      maxSkip: MAX_SKIP,
      queryCap: QUERY_CAP,
      states,
    },
    requests,
    splits,
    unresolved,
    skippedWithoutDoulaCode: unique.length - doulas.length,
    totals,
    byState,
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The one network call: a polite, retrying request to the API. */
export const fetchFromApi: FetchPage = async (params, skip) => {
  const search = new URLSearchParams({
    version: API_VERSION,
    taxonomy_description: TAXONOMY_DESCRIPTION,
    state: params.state,
    enumeration_type: params.kind,
    limit: String(PAGE_SIZE),
    skip: String(skip),
  });
  if (params.postalPrefix !== undefined)
    search.set('postal_code', `${params.postalPrefix}*`);
  for (let attempt = 1; ; attempt += 1) {
    await sleep(REQUEST_PAUSE_MS * attempt);
    try {
      const response = await fetch(`${API_URL}?${search}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as {
        results?: NppesResult[];
        Errors?: unknown;
      };
      if (body.Errors !== undefined)
        throw new Error(JSON.stringify(body.Errors));
      return { results: body.results ?? [] };
    } catch (error) {
      if (attempt >= 5) throw error;
    }
  }
};

export function outputPath(ranOn: string): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.join(
    here,
    '..',
    'site',
    'src',
    'lib',
    'data',
    `doula-registers-${ranOn}.json`
  );
}

if (import.meta.main) {
  const ranOn = new Date().toISOString().slice(0, 10);
  const output = await count(fetchFromApi, ranOn);
  const file = outputPath(ranOn);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(output, null, '\t')}\n`);
  console.log(`Wrote ${file}`);
  console.log(JSON.stringify(output.totals), `${output.requests} requests`);
  if (output.unresolved.length > 0) {
    console.error('Queries still at the cap:', output.unresolved.join(', '));
    process.exitCode = 1;
  }
}
