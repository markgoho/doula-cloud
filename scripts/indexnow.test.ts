import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  BATCH_SIZE,
  changedUrls,
  HOST,
  KEY_LOCATION,
  parseSitemap,
  submit,
} from './indexnow.ts';

const ROOT = path.join(import.meta.dir, '..');
const SCRIPT = path.join(import.meta.dir, 'indexnow.ts');
const KEY = fs
  .readFileSync(path.join(ROOT, 'site', 'static', 'indexnow.txt'), 'utf8')
  .trim();

const sitemap = (...entries: [string, string?][]) =>
  [
    '<?xml version="1.0" encoding="utf-8" standalone="yes"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(
      ([loc, lastmod]) =>
        `<url><loc>${loc}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`
    ),
    '</urlset>',
  ].join('\n');

type Received = {
  host: string;
  key: string;
  keyLocation: string;
  urlList: string[];
};
let received: Received[] = [];
let status = 200;
let server: ReturnType<typeof Bun.serve>;
let endpoint: string;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      received.push((await request.json()) as Received);
      return new Response(null, { status });
    },
  });
  endpoint = `http://localhost:${server.port}/indexnow`;
});
afterAll(() => server.stop(true));
beforeEach(() => {
  received = [];
  status = 200;
});

describe('the key', () => {
  test('is 8 to 128 hexadecimal characters or dashes, as IndexNow requires', () => {
    expect(KEY).toMatch(/^[a-zA-Z0-9-]{8,128}$/);
  });
});

describe('parseSitemap', () => {
  test('reads each loc with its lastmod, or null when it has none', () => {
    const parsed = parseSitemap(
      sitemap(
        ['https://doula.cloud/'],
        ['https://doula.cloud/guides', '2026-12-11']
      )
    );
    expect([...parsed]).toEqual([
      ['https://doula.cloud/', null],
      ['https://doula.cloud/guides', '2026-12-11'],
    ]);
  });
});

describe('changedUrls', () => {
  const previous = parseSitemap(
    sitemap(
      ['https://doula.cloud/'],
      ['https://doula.cloud/guides', '2026-12-11'],
      ['https://doula.cloud/tools', '2026-12-10']
    )
  );

  test('lists a new URL, one whose lastmod moved, and one removed, and nothing unchanged', () => {
    const next = parseSitemap(
      sitemap(
        ['https://doula.cloud/'],
        ['https://doula.cloud/guides', '2026-12-13'],
        ['https://doula.cloud/compare', '2026-12-13']
      )
    );
    expect(changedUrls(previous, next)).toEqual([
      'https://doula.cloud/guides',
      'https://doula.cloud/compare',
      'https://doula.cloud/tools',
    ]);
  });

  test('lists a URL that gained a lastmod', () => {
    const next = parseSitemap(
      sitemap(
        ['https://doula.cloud/', '2026-12-13'],
        ['https://doula.cloud/guides', '2026-12-11'],
        ['https://doula.cloud/tools', '2026-12-10']
      )
    );
    expect(changedUrls(previous, next)).toEqual(['https://doula.cloud/']);
  });

  test('lists everything when there is no previous sitemap', () => {
    const next = parseSitemap(
      sitemap(
        ['https://doula.cloud/'],
        ['https://doula.cloud/guides', '2026-12-11']
      )
    );
    expect(changedUrls(null, next)).toEqual([
      'https://doula.cloud/',
      'https://doula.cloud/guides',
    ]);
  });
});

describe('submit', () => {
  test('posts the host, key, key location and URLs', async () => {
    expect(await submit(['https://doula.cloud/guides'], KEY, endpoint)).toEqual(
      [200]
    );
    expect(received).toEqual([
      {
        host: HOST,
        key: KEY,
        keyLocation: KEY_LOCATION,
        urlList: ['https://doula.cloud/guides'],
      },
    ]);
  });

  test(`splits more than ${BATCH_SIZE} URLs across requests`, async () => {
    const urls = Array.from(
      { length: BATCH_SIZE + 1 },
      (_, index) => `https://doula.cloud/p/${index}`
    );
    expect(await submit(urls, KEY, endpoint)).toEqual([200, 200]);
    expect(received.map((body) => body.urlList.length)).toEqual([
      BATCH_SIZE,
      1,
    ]);
  });
});

describe('the script', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'indexnow-'));
  });

  const run = (previous: string, next: string) => {
    const nextPath = path.join(dir, 'next.xml');
    fs.writeFileSync(nextPath, next);
    const previousPath = path.join(dir, 'previous.xml');
    if (previous) fs.writeFileSync(previousPath, previous);
    return new Promise<{ code: number | null; stdout: string }>((resolve) => {
      const child = Bun.spawn(['bun', SCRIPT, previousPath, nextPath], {
        env: { ...process.env, INDEXNOW_ENDPOINT: endpoint },
        stdout: 'pipe',
      });
      void child.exited.then(async (code) =>
        resolve({ code, stdout: await new Response(child.stdout).text() })
      );
    });
  };

  test('submits nothing when no URL changed', async () => {
    const same = sitemap(['https://doula.cloud/guides', '2026-12-11']);
    const result = await run(same, same);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('nothing submitted');
    expect(received).toEqual([]);
  });

  test('submits every URL when there is no previous sitemap', async () => {
    const result = await run(
      '',
      sitemap(
        ['https://doula.cloud/'],
        ['https://doula.cloud/guides', '2026-12-11']
      )
    );
    expect(result.code).toBe(0);
    expect(received[0]?.urlList).toEqual([
      'https://doula.cloud/',
      'https://doula.cloud/guides',
    ]);
  });

  test('warns and exits non-zero when IndexNow refuses', async () => {
    status = 403;
    const result = await run('', sitemap(['https://doula.cloud/']));
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('::warning::IndexNow refused');
  });

  test('prints its usage without both paths', () => {
    expect(spawnSync('bun', [SCRIPT]).status).toBe(2);
  });
});

describe('the site deploy', () => {
  const workflow = fs.readFileSync(
    path.join(ROOT, '.github', 'workflows', 'firebase-hosting-merge.yml'),
    'utf8'
  );

  test('runs the script after the deploy, against the sitemap it just deployed', () => {
    expect(workflow.indexOf('bun scripts/indexnow.ts')).toBeGreaterThan(
      workflow.indexOf('name: Deploy to Firebase')
    );
    expect(workflow).toContain('site/build/sitemap.xml');
  });
});
