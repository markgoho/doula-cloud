#!/usr/bin/env bun
// `LEGISCAN_API_KEY=… bun scripts/legislation.ts <snapshot.json>`: finds the
// state and federal bills that mention doulas and writes what each one says
// and where it stands to <snapshot.json>, which the /doula-legislation pages
// read at build time (#3242). The file it is given is also last week's
// snapshot, when there is one.
//
// The method, in short:
//
//   - LegiScan's full-text search (getSearchRaw) for SEARCH_QUERY, once for
//     every state (ALL) and once for Congress (US), deduplicated by bill_id.
//   - A matched bill is read with getBill when it is new or its change_hash
//     moved. An open bill the search no longer returns is read again every
//     four weeks, so it does not freeze at its last stage when its session
//     rolls out of the search. A free key has 10,000 queries a month, and a
//     run refuses to spend more than its cap.
//   - Nothing is written when the API reports an error, when the search
//     returns nothing, or when it returns less than half of last week's
//     matches: a broken week leaves last week's snapshot in place.
//     LEGISLATION_ACCEPT_DROP=true accepts a drop that is real, such as
//     sessions rolling over in January.
//
// Requests run one at a time with a pause between them.
import fs from 'node:fs'; // node-import:ignore: renameSync (atomic temp-and-rename write) and the synchronous readSnapshot/writeSnapshot other scripts call

export const API_URL = 'https://api.legiscan.com/';
export const SEARCH_QUERY = 'doula';
// LegiScan's `year`: 3 is "recent", the current and the prior sessions.
export const SEARCH_YEAR = 3;
export const SEARCH_SCOPES = ['ALL', 'US'] as const;
// LegiScan asks a public key to stay near 2 requests a second, sustained.
export const REQUEST_PAUSE_MS = 600;
// A free public key has 10,000 queries a month (LegiScan's API guidelines,
// read 2026-12-12). A weekly run never spends more than this on getBill, and
// the first run, which reads every match once, no more than the larger cap.
export const MAX_BILL_REQUESTS = 1500;
export const MAX_FIRST_RUN_REQUESTS = 5000;
// An open bill the search no longer returns is read again this often.
export const REREAD_DAYS = 28;
// Below this many matches last week, a drop is not treated as an outage.
export const DROP_GUARD_FLOOR = 20;

export type SearchHit = { bill_id: number; change_hash: string };

export type SearchPage = { hits: SearchHit[]; pageTotal: number };

export type LegiscanBill = {
  bill_id: number;
  change_hash: string;
  session: {
    year_start: number;
    year_end: number;
    sine_die: number;
    prior: number;
    special: number;
    session_title?: string;
    session_name?: string;
  };
  url: string;
  state_link?: string | null;
  status: number;
  status_date?: string | null;
  state: string;
  bill_number: string;
  // "B" for a bill; a resolution, memorial or amendment has another code.
  bill_type?: string;
  title: string;
  description?: string | null;
  history?: { date: string; action: string }[];
  sponsors?: {
    name: string;
    party?: string;
    sponsor_type_id?: number;
    sponsor_order?: number;
  }[];
  texts?: LegiscanText[];
  // Same-as, similar, replaced-by and other links to a companion bill.
  sasts?: LegiscanSast[];
};

export type LegiscanSast = {
  type_id: number;
  type?: string;
  sast_bill_number: string;
  sast_bill_id: number;
};

export type LegiscanText = {
  doc_id: number;
  date: string;
  type: string;
  mime: string;
  text_hash?: string;
};

export type BillText = { mime: string; bytes: Uint8Array };

export type Api = {
  search: (scope: string, page: number) => Promise<SearchPage>;
  bill: (id: number) => Promise<LegiscanBill>;
  text: (documentId: number) => Promise<BillText>;
};

export const STAGES = [
  'prefiled',
  'introduced',
  'passed-one-chamber',
  'passed-both-chambers',
  'law',
  'adopted',
  'vetoed',
  'failed',
] as const;
export type Stage = (typeof STAGES)[number];

// LegiScan's status values (manual v1.91, "Status / Progress").
const STAGE_BY_STATUS: Record<number, Stage> = {
  0: 'prefiled',
  1: 'introduced',
  2: 'passed-one-chamber',
  3: 'passed-both-chambers',
  4: 'law',
  5: 'vetoed',
  6: 'failed',
};
const FINAL_STAGES = new Set<Stage>(['law', 'adopted', 'vetoed', 'failed']);
// Bill types that become law when passed; anything else, such as a
// resolution, is adopted instead. A bill with no type is taken as a bill.
const LAW_TYPES = new Set(['B', 'RB', 'CB', 'SB']);

/**
NY's "S08622" is the legislature's "S8622".
*/
export function billNumber(raw: string): string {
  return raw.trim().replace(/^([A-Za-z]+)0+(?=\d)/, '$1');
}

// LegiScan's SAST types (manual v1.91, "SAST Types"): 1 Same As, 3 Replaced
// By, 4 Replaces. The others (similar, cross-filed, related) are not kept.
const COMPANION_BY_SAST: Record<number, Companion['kind']> = {
  1: 'same-as',
  3: 'replaced-by',
  4: 'replaces',
};

export type Companion = {
  kind: 'same-as' | 'replaced-by' | 'replaces';
  id: number;
  number: string;
};

export type TrackedBill = {
  id: number;
  changeHash: string;
  jurisdiction: string;
  number: string;
  session: {
    title: string;
    yearStart: number;
    yearEnd: number;
    adjourned: boolean;
    special: boolean;
  };
  title: string;
  description: string;
  stage: Stage;
  stageDate: string | null;
  lastAction: { date: string; action: string } | null;
  // The newest MAX_HISTORY steps, oldest first, and how many there were.
  history: { date: string; action: string }[];
  historyCount: number;
  sponsors: string[];
  officialUrl: string | null;
  legiscanUrl: string;
  // The newest version of the bill's text LegiScan holds.
  text: {
    docId: number;
    hash: string;
    mime: string;
    type: string;
    date: string | null;
  } | null;
  // Bills LegiScan links to this one, never found by title (#3315).
  companions: Companion[];
  // Written by scripts/legislationSummaries.ts from that text (#3304).
  summary?: BillSummary;
  // Archived by LegiScan, or past its last stage: nothing more will change.
  final: boolean;
  // Whether the search matched it this run; a tracked bill it no longer
  // matches stays on the record.
  matchedOn: string;
  // When getBill last read it.
  readOn: string;
};

// Raised when toTracked changes what it keeps, so the next run reads every
// bill again instead of trusting the stored copies.
export const SNAPSHOT_FORMAT = 5;

export type BillSummary = {
  textHash: string;
  promptVersion: number;
  // Null when no passage about doulas could be read from the text.
  text: string | null;
  // What it would mean for doulas there; null when the text does not make it clear.
  impact: string | null;
  model: string;
  writtenOn: string;
};

export type Snapshot = {
  format?: number;
  checkedOn: string;
  source: { name: string; url: string; license: string; licenseUrl: string };
  query: { text: string; year: number; scopes: readonly string[] };
  searchMatches: number;
  requests: number;
  bills: TrackedBill[];
};

const MAX_SPONSORS = 3;
export const MAX_HISTORY = 50;

function isoDate(value: string | null | undefined): string | null {
  const isDate =
    value !== undefined &&
    value !== null &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value));
  return isDate ? value : null;
}

/**
The newest text by date, then by LegiScan's doc_id; some states' texts are dated 0000-00-00, and sort by doc_id alone.
*/
export function latestText(
  texts: LegiscanText[] | undefined
): TrackedBill['text'] {
  const latest = (texts ?? [])
    .toSorted(
      (a, b) =>
        (isoDate(a.date) ?? '').localeCompare(isoDate(b.date) ?? '') ||
        a.doc_id - b.doc_id
    )
    .at(-1);
  return latest === undefined
    ? null
    : {
        docId: latest.doc_id,
        hash: latest.text_hash ?? String(latest.doc_id),
        mime: latest.mime,
        type: latest.type,
        date: isoDate(latest.date),
      };
}

export function toTracked(
  bill: LegiscanBill,
  matchedOn: string,
  readOn: string = matchedOn
): TrackedBill {
  const status = STAGE_BY_STATUS[bill.status];
  const stage =
    status === 'law' &&
    bill.bill_type !== undefined &&
    !LAW_TYPES.has(bill.bill_type)
      ? 'adopted'
      : status;
  if (stage === undefined) {
    throw new Error(
      `Bill ${bill.bill_id}: unknown LegiScan status ${bill.status}.`
    );
  }
  const history = (bill.history ?? []).filter(
    (step) => isoDate(step.date) !== null
  );
  const ordered = history.toSorted((a, b) => a.date.localeCompare(b.date));
  const last = ordered.at(-1);
  const sponsors = (bill.sponsors ?? [])
    .filter(
      (sponsor) =>
        sponsor.sponsor_type_id === undefined || sponsor.sponsor_type_id === 1
    )
    .toSorted((a, b) => (a.sponsor_order ?? 0) - (b.sponsor_order ?? 0))
    .slice(0, MAX_SPONSORS)
    .map((sponsor) =>
      sponsor.party ? `${sponsor.name} (${sponsor.party})` : sponsor.name
    );
  const official = bill.state_link?.trim();
  return {
    id: bill.bill_id,
    changeHash: bill.change_hash,
    jurisdiction: bill.state.toUpperCase(),
    number: billNumber(bill.bill_number),
    session: {
      title:
        bill.session.session_title ??
        bill.session.session_name ??
        `${bill.session.year_start}`,
      yearStart: bill.session.year_start,
      yearEnd: bill.session.year_end,
      adjourned: bill.session.sine_die === 1,
      special: bill.session.special === 1,
    },
    title: bill.title.trim(),
    description: (bill.description ?? '').trim(),
    stage,
    stageDate: isoDate(bill.status_date),
    lastAction:
      last === undefined
        ? null
        : { date: last.date, action: last.action.trim() },
    history: ordered
      .slice(-MAX_HISTORY)
      .map((step) => ({ date: step.date, action: step.action.trim() })),
    historyCount: ordered.length,
    sponsors,
    officialUrl:
      official !== undefined && URL.canParse(official) ? official : null,
    legiscanUrl: bill.url,
    text: latestText(bill.texts),
    companions: (bill.sasts ?? []).flatMap((sast) => {
      const kind = COMPANION_BY_SAST[sast.type_id];
      return kind === undefined
        ? []
        : [
            {
              kind,
              id: sast.sast_bill_id,
              number: billNumber(sast.sast_bill_number),
            },
          ];
    }),
    final: FINAL_STAGES.has(stage) || bill.session.prior === 1,
    matchedOn,
    readOn,
  };
}

/**
Every match across the scopes, one per bill_id, in first-seen order.
*/
export async function searchAll(
  api: Api
): Promise<{ hits: SearchHit[]; requests: number }> {
  const seen = new Map<number, SearchHit>();
  let requests = 0;
  for (const scope of SEARCH_SCOPES) {
    let pageTotal = 1;
    for (let page = 1; page <= pageTotal; page += 1) {
      const result = await api.search(scope, page);
      requests += 1;
      pageTotal = result.pageTotal;
      for (const hit of result.hits) {
        if (!seen.has(hit.bill_id)) seen.set(hit.bill_id, hit);
      }
    }
  }
  return { hits: seen.values().toArray(), requests };
}

function compareBills(a: TrackedBill, b: TrackedBill): number {
  return (
    a.jurisdiction.localeCompare(b.jurisdiction) ||
    b.session.yearStart - a.session.yearStart ||
    a.number.localeCompare(b.number, 'en-US', { numeric: true }) ||
    a.id - b.id
  );
}

/**
Whole days from one bare date to another; a missing or bad date is long ago.
*/
export function daysBetween(from: string | undefined, to: string): number {
  const start = Date.parse(from ?? '');
  if (Number.isNaN(start)) return Infinity;
  return Math.floor((Date.parse(to) - start) / 86_400_000);
}

export async function sync(
  api: Api,
  previous: Snapshot | null,
  checkedOn: string,
  { acceptDrop = false }: { acceptDrop?: boolean } = {}
): Promise<Snapshot> {
  const { hits, requests: searchRequests } = await searchAll(api);
  if (hits.length === 0) {
    throw new Error(
      'The search returned no bills at all; keeping the last snapshot.'
    );
  }
  const before = previous?.searchMatches ?? 0;
  if (!acceptDrop && before >= DROP_GUARD_FLOOR && hits.length * 2 < before) {
    throw new Error(
      `The search returned ${hits.length} bills, under half of last run's ${before}; keeping the last snapshot. If the drop is real, such as sessions rolling over in January, run the workflow by hand with accept-drop.`
    );
  }

  const known = new Map((previous?.bills ?? []).map((bill) => [bill.id, bill]));
  const hitIds = new Set(hits.map((hit) => hit.bill_id));
  const isOutdated = previous === null || previous.format !== SNAPSHOT_FORMAT;
  // A matched bill is read when it is new or its hash moved. An open bill
  // the search no longer returns has no hash to compare, so it is read again
  // once every REREAD_DAYS, until it is final.
  const toFetch = [
    ...hits
      .filter(
        (hit) =>
          isOutdated || known.get(hit.bill_id)?.changeHash !== hit.change_hash
      )
      .map((hit) => hit.bill_id),
    ...known
      .values()
      .filter(
        (bill) =>
          !hitIds.has(bill.id) &&
          (isOutdated ||
            (!bill.final && daysBetween(bill.readOn, checkedOn) >= REREAD_DAYS))
      )
      .map((bill) => bill.id),
  ];
  const budget = isOutdated ? MAX_FIRST_RUN_REQUESTS : MAX_BILL_REQUESTS;
  if (toFetch.length > budget) {
    throw new Error(
      `${toFetch.length} bills to read is over the ${budget} a run may spend.`
    );
  }

  const bills = new Map(known);
  for (const hit of hits) {
    const bill = bills.get(hit.bill_id);
    if (bill !== undefined)
      bills.set(hit.bill_id, { ...bill, matchedOn: checkedOn });
  }
  for (const id of toFetch) {
    const read = toTracked(
      await api.bill(id),
      hitIds.has(id) ? checkedOn : (known.get(id)?.matchedOn ?? checkedOn),
      checkedOn
    );
    const summary = known.get(id)?.summary;
    bills.set(
      id,
      summary !== undefined && summary.textHash === read.text?.hash
        ? { ...read, summary }
        : read
    );
  }

  return {
    format: SNAPSHOT_FORMAT,
    checkedOn,
    source: {
      name: 'LegiScan',
      url: 'https://legiscan.com/',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    },
    query: { text: SEARCH_QUERY, year: SEARCH_YEAR, scopes: SEARCH_SCOPES },
    searchMatches: hits.length,
    requests: searchRequests + toFetch.length,
    bills: bills.values().toArray().toSorted(compareBills),
  };
}

type Envelope = { status?: string; alert?: { message?: string } } & Record<
  string,
  unknown
>;

function asEnvelope(body: unknown, op: string): Envelope {
  const envelope = body as Envelope | null;
  if (envelope === null || typeof envelope !== 'object') {
    throw new Error(`LegiScan ${op}: the response is not a JSON object.`);
  }
  if (envelope.status !== 'OK') {
    throw new Error(
      `LegiScan ${op}: ${envelope.alert?.message ?? `status ${String(envelope.status)}`}.`
    );
  }
  return envelope;
}

/**
getSearchRaw's page: the manual's example has `results` as an array, but tolerate an object of rows too.
*/
export function parseSearch(body: unknown): SearchPage {
  const result = asEnvelope(body, 'getSearchRaw')['searchresult'] as
    { summary?: { page_total?: number }; results?: unknown } | undefined;
  if (result === undefined || result.summary === undefined) {
    throw new Error('LegiScan getSearchRaw: no searchresult summary.');
  }
  const rows: unknown[] = Array.isArray(result.results)
    ? result.results
    : Object.values((result.results ?? {}) as Record<string, unknown>);
  const hits = rows.map((row) => {
    const hit = row as Partial<SearchHit>;
    if (
      typeof hit.bill_id !== 'number' ||
      typeof hit.change_hash !== 'string'
    ) {
      throw new TypeError(
        `LegiScan getSearchRaw: a row without bill_id and change_hash: ${JSON.stringify(row)}.`
      );
    }
    return { bill_id: hit.bill_id, change_hash: hit.change_hash };
  });
  return { hits, pageTotal: Number(result.summary.page_total ?? 1) };
}

export function parseBill(body: unknown): LegiscanBill {
  const bill = asEnvelope(body, 'getBill')['bill'] as
    Partial<LegiscanBill> | undefined;
  if (
    bill === undefined ||
    typeof bill.bill_id !== 'number' ||
    typeof bill.change_hash !== 'string' ||
    typeof bill.state !== 'string' ||
    typeof bill.bill_number !== 'string' ||
    typeof bill.title !== 'string' ||
    typeof bill.status !== 'number' ||
    typeof bill.url !== 'string' ||
    bill.session === undefined
  ) {
    throw new Error(
      'LegiScan getBill: the bill is missing a field the page needs.'
    );
  }
  return bill as LegiscanBill;
}

export function parseBillText(body: unknown): BillText {
  const text = asEnvelope(body, 'getBillText')['text'] as
    { mime?: unknown; doc?: unknown } | undefined;
  if (
    text === undefined ||
    typeof text.mime !== 'string' ||
    typeof text.doc !== 'string'
  ) {
    throw new Error('LegiScan getBillText: no document in the response.');
  }
  return { mime: text.mime, bytes: Buffer.from(text.doc, 'base64') };
}

export function legiscanApi(
  key: string,
  fetcher: (url: string) => Promise<Response> = fetch,
  pause: () => Promise<void> = () => Bun.sleep(REQUEST_PAUSE_MS)
): Api {
  async function get(parameters: Record<string, string>): Promise<unknown> {
    const url = new URL(API_URL);
    url.searchParams.set('key', key);
    for (const [name, value] of Object.entries(parameters))
      url.searchParams.set(name, value);
    await pause();
    const response = await fetcher(url.href);
    if (!response.ok)
      throw new Error(`LegiScan ${parameters['op']}: HTTP ${response.status}.`);
    return response.json();
  }
  return {
    search: async (scope, page) =>
      parseSearch(
        await get({
          op: 'getSearchRaw',
          state: scope,
          query: SEARCH_QUERY,
          year: String(SEARCH_YEAR),
          page: String(page),
        })
      ),
    bill: async (id) => parseBill(await get({ op: 'getBill', id: String(id) })),
    text: async (documentId) =>
      parseBillText(await get({ op: 'getBillText', id: String(documentId) })),
  };
}

export function readSnapshot(file: string): Snapshot | null {
  if (!fs.existsSync(file)) return null;
  const snapshot = JSON.parse(fs.readFileSync(file, 'utf8')) as Snapshot;
  if (!Array.isArray(snapshot.bills))
    throw new Error(`${file} is not a snapshot: no bills list.`);
  return snapshot;
}

export function writeSnapshot(file: string, snapshot: Snapshot): void {
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(snapshot, null, '\t')}\n`);
  fs.renameSync(temporary, file);
}

if (import.meta.main) {
  const file = process.argv[2];
  if (file === undefined)
    throw new Error('Usage: bun scripts/legislation.ts <snapshot.json>');
  const key = process.env['LEGISCAN_API_KEY']?.trim();
  if (key === undefined || key === '')
    throw new Error('LEGISCAN_API_KEY is not set.');
  const checkedOn = new Date().toISOString().slice(0, 10);
  const snapshot = await sync(legiscanApi(key), readSnapshot(file), checkedOn, {
    acceptDrop: process.env['LEGISLATION_ACCEPT_DROP'] === 'true',
  });
  writeSnapshot(file, snapshot);
  console.log(
    `${snapshot.bills.length} bills (${snapshot.searchMatches} matched this run) in ${snapshot.requests} requests, written to ${file}.`
  );
}
