#!/usr/bin/env bun
// Tells IndexNow (Bing, Yandex, Seznam, Naver) which doula.cloud URLs a
// site deploy changed (#3352). `.github/workflows/firebase-hosting-merge.yml`
// runs it after the deploy, with the sitemap that was live before it and
// the one just deployed.
//
//   bun scripts/indexnow.ts <previous sitemap.xml, or a missing path> <new sitemap.xml>
//
// A URL is submitted when it is new, when its `lastmod` changed, or when it
// left the sitemap, so the engine re-crawls it and finds it gone. A missing
// previous sitemap means everything is submitted.
import fs from 'node:fs';
import path from 'node:path';

export const HOST = 'doula.cloud';
export const KEY_LOCATION = `https://${HOST}/indexnow.txt`;
const KEY_FILE = path.join(
  import.meta.dir,
  '..',
  'site',
  'static',
  'indexnow.txt'
);
const ENDPOINT =
  process.env.INDEXNOW_ENDPOINT ?? 'https://api.indexnow.org/indexnow';
export const BATCH_SIZE = 10_000;

export function parseSitemap(xml: string): Map<string, string | null> {
  const entries = new Map<string, string | null>();
  for (const [, body = ''] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>([^<]+)<\/loc>/.exec(body)?.[1]?.trim();
    if (!loc) continue;
    entries.set(
      loc,
      /<lastmod>([^<]+)<\/lastmod>/.exec(body)?.[1]?.trim() ?? null
    );
  }
  return entries;
}

export function changedUrls(
  previous: Map<string, string | null> | null,
  next: Map<string, string | null>
): string[] {
  const changed = [...next]
    .filter(
      ([loc, lastmod]) => !previous?.has(loc) || previous.get(loc) !== lastmod
    )
    .map(([loc]) => loc);
  const removed = [...(previous?.keys() ?? [])].filter((loc) => !next.has(loc));
  return [...changed, ...removed];
}

export async function submit(
  urls: string[],
  key: string,
  endpoint = ENDPOINT
): Promise<number[]> {
  const statuses: number[] = [];
  for (let start = 0; start < urls.length; start += BATCH_SIZE) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: HOST,
        key,
        keyLocation: KEY_LOCATION,
        urlList: urls.slice(start, start + BATCH_SIZE),
      }),
    });
    statuses.push(response.status);
  }
  return statuses;
}

async function main(previousPath: string, nextPath: string): Promise<number> {
  const previous = fs.existsSync(previousPath)
    ? parseSitemap(fs.readFileSync(previousPath, 'utf8'))
    : null;
  const next = parseSitemap(fs.readFileSync(nextPath, 'utf8'));
  const urls = changedUrls(previous, next);
  if (urls.length === 0) {
    console.log('IndexNow: no URL changed; nothing submitted.');
    return 0;
  }
  const key = fs.readFileSync(KEY_FILE, 'utf8').trim();
  const statuses = await submit(urls, key);
  console.log(
    `IndexNow: submitted ${urls.length} URL(s); responses ${statuses.join(', ')}.`
  );
  for (const url of urls) console.log(`  ${url}`);
  if (statuses.some((status) => status !== 200 && status !== 202)) {
    console.log(
      `::warning::IndexNow refused a submission (responses ${statuses.join(', ')}).`
    );
    return 1;
  }
  return 0;
}

if (import.meta.main) {
  const [previousPath, nextPath] = process.argv.slice(2);
  if (!previousPath || !nextPath) {
    console.error(
      'usage: bun scripts/indexnow.ts <previous sitemap.xml> <new sitemap.xml>'
    );
    process.exit(2);
  }
  process.exit(await main(previousPath, nextPath));
}
