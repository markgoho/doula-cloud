import { describe, expect, test } from 'bun:test';
import {
  aggregate,
  childPrefixes,
  collectQuery,
  count,
  dedupeByNpi,
  hasDoulaTaxonomy,
  outputPath,
  PAGE_SIZE,
  stateOf,
  toProvider,
  type FetchPage,
  type NppesResult,
} from './doula-registers';

const doula = (isPrimary: boolean) => ({
  code: '374J00000X',
  primary: isPrimary,
});

const record = (
  number: string,
  over: Partial<NppesResult> = {}
): NppesResult => ({
  number,
  enumeration_type: 'NPI-1',
  addresses: [{ address_purpose: 'LOCATION', state: 'NY' }],
  taxonomies: [doula(true)],
  ...over,
});

/**
A fake API: `matches` is every record the query could return.
*/
function fakeApi(
  matches: (parameters: {
    state: string;
    kind: string;
    postalPrefix?: string;
  }) => NppesResult[]
) {
  const calls: {
    state: string;
    kind: string;
    postalPrefix?: string;
    skip: number;
  }[] = [];
  const fetchPage: FetchPage = async (parameters, skip) => {
    calls.push({ ...parameters, skip });
    // The real API clamps skip at 1000.
    const start = Math.min(skip, 1000);
    return { results: matches(parameters).slice(start, start + PAGE_SIZE) };
  };
  return { fetchPage, calls };
}

const many = (n: number, prefix: string): NppesResult[] =>
  Array.from({ length: n }, (_, index) => record(`${prefix}${index}`));

describe('stateOf', () => {
  test('is the LOCATION address state, not the mailing one', () => {
    const r = record('1', {
      addresses: [
        { address_purpose: 'MAILING', state: 'NJ' },
        { address_purpose: 'LOCATION', state: 'NY' },
      ],
    });
    expect(stateOf(r)).toBe('NY');
  });

  test('falls back to the first address, then to empty', () => {
    expect(
      stateOf(
        record('1', {
          addresses: [{ address_purpose: 'MAILING', state: 'NJ' }],
        })
      )
    ).toBe('NJ');
    expect(stateOf(record('1', { addresses: [] }))).toBe('');
    expect(stateOf(record('1', { addresses: undefined }))).toBe('');
  });
});

describe('toProvider and hasDoulaTaxonomy', () => {
  test('doula as primary taxonomy', () => {
    expect(toProvider(record('1'))).toEqual({
      npi: '1',
      kind: 'NPI-1',
      state: 'NY',
      doulaIsPrimary: true,
    });
  });

  test('doula as a non-primary taxonomy of an organization', () => {
    const r = record('2', {
      enumeration_type: 'NPI-2',
      taxonomies: [{ code: '251S00000X', primary: true }, doula(false)],
    });
    expect(toProvider(r)).toEqual({
      npi: '2',
      kind: 'NPI-2',
      state: 'NY',
      doulaIsPrimary: false,
    });
    expect(hasDoulaTaxonomy(r)).toBe(true);
  });

  test('another taxonomy alone is not a doula', () => {
    const r = record('3', {
      taxonomies: [{ code: '251S00000X', primary: true }],
    });
    expect(hasDoulaTaxonomy(r)).toBe(false);
    expect(hasDoulaTaxonomy(record('4', { taxonomies: undefined }))).toBe(
      false
    );
    expect(
      toProvider(record('4', { taxonomies: undefined })).doulaIsPrimary
    ).toBe(false);
  });
});

describe('dedupeByNpi', () => {
  test('keeps the first record for each NPI', () => {
    const first = record('1');
    const again = record('1', {
      addresses: [{ address_purpose: 'LOCATION', state: 'NJ' }],
    });
    expect(dedupeByNpi([first, record('2'), again])).toEqual([
      first,
      record('2'),
    ]);
  });
});

describe('childPrefixes', () => {
  test('starts at two digits, then adds one digit', () => {
    const two = childPrefixes(undefined);
    expect(two).toHaveLength(100);
    expect(two[0]).toBe('00');
    expect(two[99]).toBe('99');
    expect(childPrefixes('10')).toEqual([
      '100',
      '101',
      '102',
      '103',
      '104',
      '105',
      '106',
      '107',
      '108',
      '109',
    ]);
  });
});

describe('aggregate', () => {
  test('splits organizations and individuals, primary and any, by state', () => {
    const { totals, byState } = aggregate([
      { npi: '1', kind: 'NPI-1', state: 'NY', doulaIsPrimary: true },
      { npi: '2', kind: 'NPI-1', state: 'NY', doulaIsPrimary: false },
      { npi: '3', kind: 'NPI-2', state: 'CA', doulaIsPrimary: false },
      { npi: '4', kind: 'NPI-2', state: 'NY', doulaIsPrimary: true },
    ]);
    expect(totals).toEqual({
      organizations: { any: 2, primary: 1 },
      individuals: { any: 2, primary: 1 },
    });
    expect(Object.keys(byState)).toEqual(['CA', 'NY']);
    expect(byState.NY).toEqual({
      organizations: { any: 1, primary: 1 },
      individuals: { any: 2, primary: 1 },
    });
  });
});

describe('collectQuery', () => {
  test('a short query takes one request', async () => {
    const { fetchPage, calls } = fakeApi(() => many(5, 'a'));
    const out = await collectQuery(fetchPage, 'NY', 'NPI-1');
    expect(out.results).toHaveLength(5);
    expect(out.requests).toBe(1);
    expect(out.splits).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  test('pages through a query that fills pages but not the cap', async () => {
    const { fetchPage } = fakeApi(() => many(450, 'a'));
    const out = await collectQuery(fetchPage, 'NY', 'NPI-1');
    expect(out.results).toHaveLength(450);
    expect(out.requests).toBe(3);
  });

  test('a query that reaches the cap is split by ZIP prefix and the parts are summed', async () => {
    const { fetchPage } = fakeApi(({ postalPrefix }) => {
      if (postalPrefix === undefined) return many(2000, 'whole');
      return postalPrefix === '10' || postalPrefix === '11'
        ? many(3, `z${postalPrefix}-`)
        : [];
    });
    const out = await collectQuery(fetchPage, 'NY', 'NPI-1');
    expect(out.results).toHaveLength(6);
    expect(out.splits).toEqual(['NY NPI-1']);
    expect(out.unresolved).toEqual([]);
    // Six pages for the capped query, then one for each of 100 prefixes.
    expect(out.requests).toBe(106);
  });

  test('a prefix that is still capped is split again, and a full ZIP that is capped is reported', async () => {
    const { fetchPage } = fakeApi(({ postalPrefix }) => {
      if (postalPrefix === undefined || postalPrefix === '10')
        return many(1300, 'big');
      if (postalPrefix === '100') return many(1300, 'bigger');
      if (postalPrefix?.startsWith('1000'))
        return many(1300, `z${postalPrefix}`);
      return [];
    });
    const out = await collectQuery(fetchPage, 'NY', 'NPI-1');
    expect(out.splits).toEqual([
      'NY NPI-1',
      'NY NPI-1 10*',
      'NY NPI-1 100*',
      'NY NPI-1 1000*',
    ]);
    expect(out.unresolved).toEqual([
      'NY NPI-1 10000*',
      'NY NPI-1 10001*',
      'NY NPI-1 10002*',
      'NY NPI-1 10003*',
      'NY NPI-1 10004*',
      'NY NPI-1 10005*',
      'NY NPI-1 10006*',
      'NY NPI-1 10007*',
      'NY NPI-1 10008*',
      'NY NPI-1 10009*',
    ]);
  });
});

describe('count', () => {
  test('dedupes across states, counts by location state, and drops a record without the doula code', async () => {
    const shared = record('9', {
      addresses: [
        { address_purpose: 'LOCATION', state: 'NY' },
        { address_purpose: 'MAILING', state: 'NJ' },
      ],
    });
    const stranger = record('8', {
      taxonomies: [{ code: '251S00000X', primary: true }],
    });
    const org = record('7', {
      enumeration_type: 'NPI-2',
      taxonomies: [{ code: '251S00000X', primary: true }, doula(false)],
    });
    const { fetchPage } = fakeApi(({ state, kind }) => {
      if (kind === 'NPI-2') return state === 'NY' ? [org] : [];
      return state === 'NY' || state === 'NJ' ? [shared, stranger] : [];
    });
    const out = await count(fetchPage, '2026-12-11', ['NY', 'NJ']);
    expect(out.ranOn).toBe('2026-12-11');
    expect(out.totals).toEqual({
      organizations: { any: 1, primary: 0 },
      individuals: { any: 1, primary: 1 },
    });
    expect(out.byState).toEqual({
      NY: {
        organizations: { any: 1, primary: 0 },
        individuals: { any: 1, primary: 1 },
      },
    });
    expect(out.skippedWithoutDoulaCode).toBe(1);
    expect(out.requests).toBe(4);
    expect(out.query.taxonomy_description).toBe('Doula');
  });
});

describe('outputPath', () => {
  test('is a dated file under the site data folder', () => {
    expect(outputPath('2026-12-11')).toEndWith(
      'site/src/lib/data/doula-registers-2026-12-11.json'
    );
  });
});
