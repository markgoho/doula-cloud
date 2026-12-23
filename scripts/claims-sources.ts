#!/usr/bin/env bun
// `bun scripts/claims-sources.ts <last> <next>`: fetches every source of a
// claims rule, compares it with the copy in the folder <last>, writes the new
// copy to <next>, and opens an issue that names the rules when a source has
// changed or a watched index page has a document the inventory does not list
// (#3703). Run by claims-sources.yml. docs/environment.md, "The sources of the
// claims rules", has the rest.
import {
  readInventory,
  type Exception,
  type Index,
  type Inventory,
  type Rule,
} from './claims-rules.ts';
import {
  htmlToText,
  unpdfText,
  type PdfToText,
} from './legislationSummaries.ts';
import { issuesApi, type Api } from './nyc-zips-issue.ts';
import { parseJson } from './parseJson.ts';

const RATES_FILE = `${import.meta.dir}/../api/internal/payerrates/rates.json`;
export const LABEL = 'claims-source';
const ASSIGNEE = 'markgoho';
export const BRANCH = 'data/claims-sources';
const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const TRIES = 3;
const MIN_TEXT = 300;
const REFUSAL_TEXT = 1500;
const REFUSAL =
  /captcha|access denied|request rejected|are you a (human|robot)|unusual traffic|verify you are/i;
// Text goes on a public branch only for a government's own page.
const PUBLIC_TEXT = /(\.gov|\.state\.[a-z]{2}\.us|(^|\.)emedny\.org)$/;

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
export type Reader = {
  fetcher: Fetcher;
  pdfToText: PdfToText;
  sleep: (ms: number) => Promise<unknown>;
};
type PageSource = { url: string; title: string };
export type Payer = {
  id: string;
  name: string;
  sources: PageSource[];
  claimSources?: PageSource[];
};
export type Rates = { payers: Payer[]; adjustmentSources?: PageSource[] };
export type Watched = {
  url: string;
  title: string;
  rules: string[];
  payers: string[];
  quotes: string[];
  exception?: Exception;
};
export type Copy = {
  title: string;
  hash: string;
  textHash?: string;
  changedOn: string;
  quotes: string[];
};
export type Snapshot = { checkedOn: string; sources: Record<string, Copy> };
export type Page = { hash: string; text: string; isBinary: boolean };
export type Change = {
  source: Watched;
  gone: string[];
};
export type Failure = { source: PageSource; reason: string };

const digest = (data: string | Uint8Array) =>
  new Bun.CryptoHasher('sha256').update(data).digest('hex').slice(0, 32);

export const textFileOf = (url: string) =>
  `text/${digest(url).slice(0, 12)}.txt`;

/**
One address for a page: no fragment, and eMedNY's folders in one case.
*/
export function pageOf(url: string): string {
  const page = new URL(url);
  page.hash = '';
  return page.host.endsWith('emedny.org') ? page.href.toLowerCase() : page.href;
}

const flat = (text: string) =>
  text
    .replaceAll(/[“”]/g, '"')
    .replaceAll(/[‘’]/g, "'")
    .replaceAll(/\s+/g, ' ')
    .toLowerCase();

export function quotesOf({ quote = '' }: Rule): string[] {
  return quote
    .matchAll(/"([^"]+)"/g)
    .flatMap(([, words = '']) => words.split('[...]'))
    .map((words) => words.trim())
    .filter((words) => words.length >= 20)
    .toArray();
}

const keysOf = ({ source = '' }: Rule) =>
  source
    .matchAll(/\[([A-Za-z0-9.-]+)\]/g)
    .map(([, key]) => key)
    .toArray();

const isAbout = (rule: Rule, payer: Payer) =>
  (rule.facts ?? []).some((fact) =>
    (fact.split('.', 1)[0] ?? '')
      .split('|')
      .some((name) => new Bun.Glob(name).match(payer.id))
  );

const matches = (pattern: { url: string }, url: string) =>
  pattern.url.endsWith('/*') || pattern.url.endsWith('?*')
    ? pageOf(url).startsWith(pageOf(pattern.url).slice(0, -1))
    : pageOf(pattern.url) === pageOf(url);

/**
Every page the rules rest on: those the inventory cites and those rates.json
lists, so a page added to either is watched with no other edit.
*/
export function watchList(inventory: Inventory, rates: Rates): Watched[] {
  const list = new Map<string, Watched>();
  const add = ({ url, title }: PageSource, rules: Rule[], payer?: string) => {
    const page = pageOf(url);
    const exception = inventory.watch.find((one) => matches(one, url));
    const watched = list.get(page) ?? {
      url,
      title,
      rules: [],
      payers: [],
      quotes: [],
      ...(exception !== undefined && { exception }),
    };
    watched.rules = [
      ...new Set([...watched.rules, ...rules.map(({ id }) => id)]),
    ];
    watched.quotes = [
      ...new Set([...watched.quotes, ...rules.flatMap((r) => quotesOf(r))]),
    ];
    if (payer !== undefined && !watched.payers.includes(payer)) {
      watched.payers.push(payer);
    }
    list.set(page, watched);
  };
  for (const source of inventory.sources) {
    add(
      { url: source.url, title: `${source.by}, ${source.title}` },
      inventory.rules.filter((rule) => keysOf(rule).includes(source.key))
    );
  }
  for (const payer of rates.payers) {
    const uncited = inventory.rules.filter(
      (rule) => rule.source === undefined && isAbout(rule, payer)
    );
    for (const source of payer.sources) add(source, uncited, payer.name);
    const forClaims = payer.claimSources ?? [];
    for (const source of forClaims) add(source, [], payer.name);
  }
  const forReasons = rates.adjustmentSources ?? [];
  for (const source of forReasons) add(source, []);
  return list.values().toArray();
}

/**
An exception for a page nobody watches any more is a mistake in rules.json.
*/
export function staleExceptions(
  { watch }: Inventory,
  list: Watched[]
): string[] {
  return watch
    .filter((one) => list.every(({ url }) => !matches(one, url)))
    .map(({ url }) => url);
}

const isStartedBy = (bytes: Uint8Array, magic: string) =>
  new TextDecoder().decode(bytes.slice(0, magic.length)) === magic;

const siteOf = (url: string) =>
  new URL(url).host.split('.').slice(-2).join('.');

// eMedNY prints its server's number and the time at the foot of a page.
const STAMP = /(\d{3}-)?\b\d{1,2}:\d{2}:\d{2} [AP]M\b/g;

const linesOf = (text: string) =>
  text
    .replaceAll(STAMP, ' ')
    .split('\n')
    .map((line) => line.replaceAll(/\s+/g, ' ').trim())
    .filter((line) => line !== '');

function mainOf(html: string): string {
  const main = /<main\b[^>]*>([\s\S]*)<\/main>/i.exec(html)?.[1];
  return main !== undefined && textOf(main).length >= MIN_TEXT ? main : html;
}

export const pageText = (html: string) => textOf(mainOf(html));

function textOf(html: string): string {
  const body = html
    .replaceAll(/<!--[\s\S]*?-->/g, ' ')
    .replaceAll(
      /<(nav|header|footer|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi,
      ' '
    )
    .replaceAll(/\s+/g, ' ')
    .replaceAll(
      /<\/?(p|div|li|tr|h[1-6]|br|table|ul|ol|section|dt|dd)\b[^>]*>/gi,
      '\n$&'
    )
    .replaceAll(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16))
    );
  return linesOf(htmlToText(body)).join('\n');
}

/**
The lines an exception asks for: those after the last `from`, before the next
`to`, that match `keep`.
*/
function kept(text: string, { keep, from, to }: Partial<Exception>): string {
  let lines = linesOf(text);
  if (from !== undefined) {
    const start = lines.findLastIndex((line) => new RegExp(from).test(line));
    if (start === -1) throw new Error(`has no line that matches ${from}`);
    lines = lines.slice(start + 1);
  }
  if (to !== undefined) {
    const end = lines.findIndex((line) => new RegExp(to).test(line));
    if (end === -1) throw new Error(`has no line that matches ${to}`);
    lines = lines.slice(0, end);
  }
  if (keep !== undefined) {
    lines = lines.filter((line) => new RegExp(keep, 'i').test(line));
  }
  return lines.join('\n');
}

async function request(url: string, reader: Reader): Promise<Response> {
  const response = await reader.fetcher(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/pdf,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (response.url !== '' && siteOf(response.url) !== siteOf(url)) {
    throw new Error(`sent on to ${new URL(response.url).host}`);
  }
  return response;
}

async function readPage(
  source: PageSource & { exception?: Exception },
  reader: Reader
): Promise<Page> {
  const url = source.exception?.fetchUrl ?? source.url;
  const response = await request(url, reader);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (isStartedBy(bytes, '%PDF')) {
    let text = '';
    try {
      // unpdf empties the array it is given.
      text = await reader.pdfToText(new Uint8Array(bytes));
    } catch {
      // A PDF with no text to read is still compared by its bytes.
    }
    return {
      hash: digest(bytes),
      text: linesOf(text).join('\n'),
      isBinary: true,
    };
  }
  if (isStartedBy(bytes, 'PK')) {
    return { hash: digest(bytes), text: '', isBinary: true };
  }
  if (/\.(pdf|xlsx|docx)$/i.test(new URL(url).pathname)) {
    throw new Error('answered with a page and not the file');
  }
  const raw = new TextDecoder().decode(bytes);
  const isHtml = (response.headers.get('content-type') ?? '').includes('html');
  const { exception = {} } = source;
  const text = kept(isHtml ? pageText(raw) : raw, exception);
  if (text.length < ('keep' in exception ? 1 : MIN_TEXT)) {
    throw new Error(`answered with ${text.length} characters`);
  }
  if (text.length < REFUSAL_TEXT && REFUSAL.test(text)) {
    throw new Error('answered with a page that refuses a job');
  }
  return { hash: digest(text), text, isBinary: false };
}

async function inTries<T>(work: () => Promise<T>, reader: Reader): Promise<T> {
  for (let tried = 1; ; tried += 1) {
    try {
      return await work();
    } catch (error) {
      if (tried === TRIES) throw error;
      await reader.sleep(5000 * tried);
    }
  }
}

const reasonOf = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 120);

export type Outcome = {
  snapshot: Snapshot;
  texts: Record<string, string>;
  changes: Change[];
  failures: Failure[];
  report: string[];
};

const isFetched = ({ exception }: Watched) =>
  exception === undefined || exception.how === 'fetch';

/**
Sites are read side by side, and the pages of one site one at a time.
*/
async function bySite<T extends PageSource>(
  list: T[],
  read: (one: T) => Promise<void>
): Promise<void> {
  await Promise.all(
    Map.groupBy(list, ({ url }) => siteOf(url))
      .values()
      .map(async (pages) => {
        for (const page of pages) await read(page);
      })
  );
}

/**
Compares every page with its last copy. One that could not be read keeps its
last copy, so the change is found by the first run that can read it.
*/
export async function compare(
  list: Watched[],
  last: Snapshot | undefined,
  today: string,
  reader: Reader
): Promise<Outcome> {
  const outcome: Outcome = {
    snapshot: { checkedOn: today, sources: {} },
    texts: {},
    changes: [],
    failures: [],
    report: [],
  };
  const { sources } = outcome.snapshot;
  await bySite(
    list.filter((one) => isFetched(one)),
    async (source) => {
      const before = last?.sources[source.url];
      let page: Page;
      try {
        page = await inTries(() => readPage(source, reader), reader);
      } catch (error) {
        const reason = reasonOf(error);
        outcome.failures.push({ source, reason });
        outcome.report.push(`FAILED ${source.url}: ${reason}`);
        if (before !== undefined) sources[source.url] = before;
        return;
      }
      const words = flat(page.text);
      const quotes = source.quotes.filter((quote) =>
        words.includes(flat(quote))
      );
      const hasText = page.text.length >= MIN_TEXT || !page.isBinary;
      const textHash = hasText ? digest(page.text) : undefined;
      const isSame =
        before !== undefined &&
        (before.hash === page.hash ||
          (textHash !== undefined && before.textHash === textHash));
      sources[source.url] = {
        title: source.title,
        hash: page.hash,
        ...(textHash !== undefined && { textHash }),
        changedOn: isSame ? before.changedOn : today,
        quotes,
      };
      if (hasText && PUBLIC_TEXT.test(new URL(source.url).host)) {
        outcome.texts[textFileOf(source.url)] =
          `${source.url}\n\n${page.text}\n`;
      }
      if (before === undefined) {
        outcome.report.push(
          `first copy, ${quotes.length} quotes: ${source.url}`
        );
      } else if (!isSame) {
        const gone = before.quotes.filter(
          (quote) => source.quotes.includes(quote) && !quotes.includes(quote)
        );
        outcome.changes.push({ source, gone });
        outcome.report.push(`CHANGED ${source.url}`);
      }
    }
  );
  outcome.report.push(
    `${Object.keys(sources).length} pages with a copy, ${outcome.changes.length} changed, ${outcome.failures.length} not read`
  );
  return outcome;
}

export type Unlisted = { index: Index; documents: string[] };

export function linksIn(html: string, index: Index): string[] {
  const pattern = new RegExp(index.links, 'i');
  const links = html
    .matchAll(/href\s*=\s*["']([^"'#]+)/gi)
    .map(([, link = '']) => link.replaceAll('&amp;', '&').trim())
    .filter((link) => URL.canParse(link, index.url))
    .map((link) => new URL(link, index.url).href)
    .filter((link) => pattern.test(link))
    .map((link): [string, string] => [pageOf(link), link]);
  return new Map(links).values().toArray();
}

/**
What each index page links to that no rule rests on and nobody has set aside.
*/
export async function readIndexes(
  indexes: Index[],
  list: Watched[],
  reader: Reader
): Promise<{ found: Unlisted[]; failures: Failure[] }> {
  const listed = new Set(list.map(({ url }) => pageOf(url)));
  const found: Unlisted[] = [];
  const failures: Failure[] = [];
  await bySite(indexes, async (index) => {
    try {
      const response = await inTries(() => request(index.url, reader), reader);
      const links = linksIn(await response.text(), index);
      if (links.length === 0) throw new Error('has none of the links it had');
      const documents = links.filter(
        (link) =>
          !listed.has(pageOf(link)) &&
          index.read.every((one) => !matches(one, link))
      );
      found.push({ index, documents });
    } catch (error) {
      failures.push({ source: index, reason: reasonOf(error) });
    }
  });
  return { found, failures };
}

type Issue = { number: number; state: string; body: string | null };
type Run = { repo: string; url: string };

const markerOf = (kind: string, url: string) =>
  `<!-- ${LABEL}: ${kind} ${pageOf(url)} -->`;

const bullets = (lines: string[]) =>
  lines.map((line) => `- ${line}`).join('\n');

export function changeText(
  { source, gone }: Change,
  rules: Rule[],
  run: Run
): { title: string; body: string } {
  const named = rules.filter(({ id }) => source.rules.includes(id));
  const tree = `https://github.com/${run.repo}`;
  const history = PUBLIC_TEXT.test(new URL(source.url).host)
    ? `**What changed:** the last commit of [the text](${tree}/commits/${BRANCH}/${textFileOf(source.url)}), if the page has text.`
    : "**What changed:** open the page. Its text is not kept, because it is not a government's own.";
  return {
    title: `A claims rule's source changed: ${source.title}`,
    body: [
      `[${source.title}](${source.url}) is not the page our rules were read from.`,
      named.length > 0
        ? `**Rules that rest on it:**\n\n${bullets(named.map(({ id, rule }) => `**${id}** ${rule}`))}`
        : '**No rule cites it by name.**',
      ...(source.payers.length > 0
        ? [`**Payers that list it:** ${source.payers.join(', ')}`]
        : []),
      ...(gone.length > 0
        ? [
            `**Quotes that are no longer on it:**\n\n${bullets(gone.map((quote) => `"${quote}"`))}`,
          ]
        : []),
      history,
      '**To settle it:** read the page, correct each rule in `api/internal/payerrates/rules.json` and its value in `rates.json`, then run `bun scripts/claims-rules.ts`. Close this issue when the rules are right. The job does not close it, and it says so here if the page changes again.',
      `**Run:** ${run.url}`,
      markerOf('page', source.url),
    ].join('\n\n'),
  };
}

export function unlistedText(
  { index, documents }: Unlisted,
  run: Run
): { title: string; body: string } {
  return {
    title: `Documents no claims rule lists: ${index.title}`,
    body: [
      `[${index.title}](${index.url}) links to these, and the inventory of claims rules does not list them:`,
      bullets(documents.map((url) => `<${url}>`)),
      '**To settle it:** read each one. If a rule rests on it, add it to `sources` in `api/internal/payerrates/rules.json` and cite it. If not, add it under the index in `indexes` with the reason. The next run closes this issue: `gh workflow run claims-sources.yml`.',
      `**Run:** ${run.url}`,
      markerOf('index', index.url),
    ].join('\n\n'),
  };
}

function openIssues(api: Api): Issue[] {
  const all: Issue[] = [];
  for (let page = 1; ; page += 1) {
    const some = api(
      `?labels=${LABEL}&creator=github-actions%5Bbot%5D&state=open&per_page=100&page=${page}`,
      'GET'
    ) as Issue[];
    all.push(...some);
    if (some.length < 100) return all;
  }
}

/**
One open issue for each changed page and one for each index page.
*/
export function syncIssues(
  changes: Change[],
  unlisted: Unlisted[],
  rules: Rule[],
  api: Api,
  run: Run
): string[] {
  const open = openIssues(api);
  const find = (marker: string) =>
    open.find(({ body }) => (body ?? '').includes(marker));
  const comment = (issue: number, body: string) =>
    api(`/${issue}/comments`, 'POST', { body });
  const create = (text: { title: string; body: string }) => {
    const { number } = api('', 'POST', {
      ...text,
      labels: [LABEL],
      assignees: [ASSIGNEE],
    }) as Issue;
    return `opened #${number}: ${text.title}`;
  };
  const done: string[] = [];
  for (const change of changes) {
    const text = changeText(change, rules, run);
    const existing = find(markerOf('page', change.source.url));
    if (existing === undefined) {
      done.push(create(text));
      continue;
    }
    api(`/${existing.number}`, 'PATCH', text);
    comment(existing.number, `The page changed again - ${run.url}.`);
    done.push(`updated #${existing.number}: ${text.title}`);
  }
  for (const one of unlisted) {
    const text = unlistedText(one, run);
    const existing = find(markerOf('index', one.index.url));
    if (one.documents.length === 0) {
      if (existing === undefined) continue;
      comment(
        existing.number,
        `The inventory lists every document on the page - ${run.url}. Closed by the job.`
      );
      api(`/${existing.number}`, 'PATCH', {
        state: 'closed',
        state_reason: 'completed',
      });
      done.push(`closed #${existing.number}`);
    } else if (existing === undefined) {
      done.push(create(text));
    } else {
      api(`/${existing.number}`, 'PATCH', text);
      done.push(`updated #${existing.number}: ${text.title}`);
    }
  }
  return done;
}

export async function readSnapshot(
  folder: string
): Promise<Snapshot | undefined> {
  const file = Bun.file(`${folder}/sources.json`);
  return (await file.exists())
    ? parseJson<Snapshot>(await file.text())
    : undefined;
}

export async function writeSnapshot(
  last: string,
  folder: string,
  { snapshot, texts }: Outcome
): Promise<void> {
  const sources = Object.fromEntries(
    Object.entries(snapshot.sources).toSorted(([a], [b]) => (a < b ? -1 : 1))
  );
  await Bun.write(
    `${folder}/sources.json`,
    `${JSON.stringify({ ...snapshot, sources }, undefined, 2)}\n`
  );
  for (const url of Object.keys(sources)) {
    const name = textFileOf(url);
    const before = Bun.file(`${last}/${name}`);
    const text =
      texts[name] ??
      ((await before.exists()) ? await before.text() : undefined);
    if (text !== undefined) await Bun.write(`${folder}/${name}`, text);
  }
}

if (import.meta.main) {
  const [last = '', next = ''] = process.argv.slice(2);
  const inventory = await readInventory();
  const rates = parseJson<Rates>(await Bun.file(RATES_FILE).text());
  const reader: Reader = {
    fetcher: fetch,
    pdfToText: unpdfText,
    sleep: Bun.sleep,
  };
  const list = watchList(inventory, rates);
  const outcome = await compare(
    list,
    await readSnapshot(last),
    new Date().toISOString().slice(0, 10),
    reader
  );
  const indexes = await readIndexes(inventory.indexes, list, reader);
  const failures = [...outcome.failures, ...indexes.failures];
  console.log(outcome.report.join('\n'));
  for (const { index, documents } of indexes.found) {
    console.log(`${index.url}: ${documents.length} documents not listed`);
    for (const url of documents) console.log(`  ${url}`);
  }
  for (const { source, reason } of indexes.failures) {
    console.log(`FAILED ${source.url}: ${reason}`);
  }
  const repo = process.env['GITHUB_REPOSITORY'];
  if (repo !== undefined) {
    const done = syncIssues(
      outcome.changes,
      indexes.found,
      inventory.rules,
      issuesApi(repo),
      { repo, url: process.env['RUN_URL'] ?? '' }
    );
    console.log(done.join('\n'));
  }
  await writeSnapshot(last, next, outcome);
  const output = process.env['GITHUB_OUTPUT'];
  if (output !== undefined) {
    await Bun.write(output, `not-read=${failures.length}\n`);
  }
}
