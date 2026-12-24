/**
 * Pre-build step: write every published Practice page's data where the
 * site's build will find it (#441).
 *
 * Runs before the site's `vite build` in the same `bun run build` the
 * deploy workflow already calls. Reads the Practices that chose a hosted
 * page (#440's `practice_websites`, mode 'hosted') and writes
 * `site/practice-pages/<slug>.json` for each; site/src/routes/p/[slug]/
 * prerenders each file into `p/<slug>.html`. The result is a static
 * file behind Firebase Hosting's CDN: no dynamic path on doula.cloud, no
 * Cloud Run rewrite, nothing to be up at the moment a Client or a Stripe
 * reviewer opens the page.
 *
 * Every value a Practice typed travels as JSON data and is printed by a
 * Svelte template, which escapes it. Nothing she typed is ever run
 * through a markdown renderer or inserted as HTML.
 *
 * Usage (#3341):
 *   DATABASE_URL=... bun scripts/sync-practice-pages.ts bundle <file>
 *   bun scripts/sync-practice-pages.ts unpack <file>
 *
 * `bundle` runs in practice-pages.yml, the only workflow that reads the
 * database for doula.cloud. `unpack` runs in the site deploy, which
 * builds from the bundle and never connects to Postgres.
 *
 * ## Why nothing here connects "if it can"
 *
 * `unpack` prunes. It has to -- a Practice who switches back to her own
 * website must lose her page on the next build, and the only way a
 * generated tree forgets something is by being rebuilt from scratch. So
 * "no rows" and "could not read the data" must never produce the same
 * output: an empty tree would delete every live page whose URL Stripe is
 * holding (#382). `bundle` with no `DATABASE_URL` fails, and `unpack`
 * fails on a missing, empty or wrong-format bundle; the deploy
 * workflow's build/deploy split means a failed build produces no
 * artifact and the live site stays exactly as it was. A local
 * `bun run build` runs neither and touches neither directory.
 */

import { mkdir, rm } from 'node:fs/promises'; // node-import:ignore: rm -rf of the generated directory, and mkdir so an empty list still leaves the directory; Bun has no equivalents
import { SQL } from 'bun';
import type { PracticePage } from '../site/src/lib/practicePage';
import type { RequestLink } from '../site/src/lib/requestLink';

/**
The whole generated directory. Rebuilt from the database on every run.
*/
const PAGES_ROOT = `${import.meta.dir}/../site/practice-pages`;

/**
The request links' directory, rebuilt the same way (#3178).
*/
const LINKS_ROOT = `${import.meta.dir}/../site/request-links`;

/**
 * The published pages, and the Owner each one names as its contact.
 *
 * The contact is chosen by one rule rather than two: order the
 * Practice's current Owners by who published the page last, then by how
 * long each has been an Owner, and take the first. An Admin publishes too
 * (#4435) and is never the contact, so an Admin's change leaves the page
 * naming the Owner it named before. Where no current Owner published it,
 * the longest-standing one is named, so a page does not print a dead
 * address the moment someone moves on.
 *
 * `practice_website_events` is filtered to mode 'hosted': the newest
 * event may be a switch away to her own website, which is not the act
 * that published what is on the page.
 */
const PUBLISHED_PAGES = `
  SELECT p.slug,
         p.name,
         w.service_description,
         w.cancellation_policy,
         support.name  AS support_name,
         support.email AS support_email,
         published.created_at AS published_at
    FROM practice_websites w
    JOIN practices p ON p.id = w.practice_id
    LEFT JOIN LATERAL (
           SELECT e.created_at
             FROM practice_website_events e
            WHERE e.practice_id = w.practice_id
              AND e.mode = 'hosted'
            ORDER BY e.created_at DESC
            LIMIT 1
         ) published ON true
    LEFT JOIN LATERAL (
           SELECT s.name, s.email
             FROM practice_memberships m
             JOIN staff s ON s.id = m.staff_id
            WHERE m.practice_id = w.practice_id
              AND 'owner' = ANY (m.roles)
            ORDER BY (
                   SELECT max(e.created_at)
                     FROM practice_website_events e
                    WHERE e.practice_id = w.practice_id
                      AND e.mode = 'hosted'
                      AND e.actor_staff_id = s.id
                  ) DESC NULLS LAST, m.created_at
            LIMIT 1
         ) support ON true
   WHERE w.mode = 'hosted'
     AND NOT p.for_testing
   ORDER BY p.slug
`;

/**
 * The Practices whose request link is on (#3178, ADR-0070).
 *
 * `standing = 'active'` is the deletion window's rule: a Practice that is
 * pending deletion or deleted is treated as off whatever `enabled` holds,
 * so her page is gone at the next build. A link that is on has a slug,
 * because turning it on mints one; the filter keeps a row that somehow has
 * none from writing a file named "null".
 *
 * `hosted_page` is whether she also has a page at /p/<slug>. A Practice
 * on her own website has none, and her `/p/<slug>` stays a 404.
 */
const REQUEST_LINKS = `
  SELECT p.slug,
         p.name,
         COALESCE(w.mode = 'hosted', false) AS hosted_page
    FROM practice_request_links l
    JOIN practices p ON p.id = l.practice_id
    LEFT JOIN practice_websites w ON w.practice_id = l.practice_id
   WHERE l.enabled
     AND p.standing = 'active'
     AND p.slug IS NOT NULL
     AND NOT p.for_testing
   ORDER BY p.slug
`;

interface RequestLinkRow {
  slug: string;
  name: string;
  hosted_page: boolean;
}

export function toRequestLink(row: RequestLinkRow): RequestLink {
  return { slug: row.slug, name: row.name, hostedPage: row.hosted_page };
}

interface PublishedRow {
  slug: string;
  name: string;
  service_description: string | null;
  cancellation_policy: string | null;
  support_name: string | null;
  support_email: string | null;
  published_at: Date | null;
}

/**
 * Turns a database row into the page it describes, refusing a row that
 * cannot make a complete one.
 *
 * A hosted row without its two facts is impossible (00045's CHECK), and
 * a Practice without an Owner is impossible too -- so a row that fails
 * here means something is wrong that publishing a half-page would only
 * hide. Stripe's written standard asks for a support contact by name;
 * a page missing one is a page that fails the review it exists to pass.
 */
export function toPage(row: PublishedRow): PracticePage {
  const required = {
    service_description: row.service_description,
    cancellation_policy: row.cancellation_policy,
    support_name: row.support_name,
    support_email: row.support_email,
  };
  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([field]) => field);
  if (missing.length > 0) {
    throw new Error(
      `practice page ${row.slug} is missing ${missing.join(', ')}; refusing to publish an incomplete page`
    );
  }
  return {
    slug: row.slug,
    name: row.name,
    serviceDescription: row.service_description as string,
    cancellationPolicy: row.cancellation_policy as string,
    supportName: row.support_name as string,
    supportEmail: row.support_email as string,
    publishedAt: (row.published_at ?? new Date()).toISOString(),
  };
}

interface SiteData {
  pages: PracticePage[];
  requestLinks: RequestLink[];
}

/**
 * Reads every published page and every request link, as the site_builder
 * role and nothing more, in one transaction so the two agree.
 */
async function readSiteData(databaseUrl: string): Promise<SiteData> {
  const sql = new SQL({ url: databaseUrl, max: 1 });
  try {
    // SET ROLE inside a transaction, which pins one connection, so the
    // read genuinely happens under the role 00046 created. Explicit
    // rather than relying on the login user inheriting it: if the grant
    // is ever missing this fails here, loudly, instead of quietly
    // returning zero rows through a policy that did not match and
    // deleting every page.
    return await sql.begin(async (tx) => {
      await tx`SET ROLE site_builder`;
      const rows = (await tx.unsafe(PUBLISHED_PAGES)) as PublishedRow[];
      const linkRows = (await tx.unsafe(REQUEST_LINKS)) as RequestLinkRow[];
      return {
        pages: rows.map((row) => toPage(row)),
        requestLinks: linkRows.map((row) => toRequestLink(row)),
      };
    });
  } finally {
    await sql.close();
  }
}

/**
 * One page's file: its data as JSON, and nothing else.
 *
 * JSON because JSON.stringify is a complete escaper for arbitrary text,
 * whatever she typed. Two spaces and a trailing newline: the file is
 * generated, but it is also the thing anyone debugging a rejected Stripe
 * review will read.
 */
export function renderPage(page: PracticePage | RequestLink): string {
  return `${JSON.stringify(page, null, 2)}\n`;
}

/**
 * Replaces the generated directory with exactly the pages given.
 *
 * Removed wholesale and rewritten rather than reconciled, because the
 * requirement is a directory that matches the database and not one that
 * has been patched toward it. The directory is generated output and is
 * gitignored, so there is nothing here for the removal to lose.
 *
 * The file is named for the slug alone, and the slug is assigned once and
 * never recomputed (00046), so renaming a Practice never moves the URL
 * Stripe holds (#382).
 */
export async function writePages(
  pages: PracticePage[],
  root = PAGES_ROOT
): Promise<void> {
  await writeJsonFiles(pages, root);
}

/**
 * The request links' directory, rebuilt from the database as the pages'
 * is: a link a Practice turned off, or one in her deletion window, has no
 * file at the next build and so no page.
 */
export async function writeRequestLinks(
  links: RequestLink[],
  root = LINKS_ROOT
): Promise<void> {
  await writeJsonFiles(links, root);
}

/**
 * The bundle's shape version (#3341). The site build refuses any other, so
 * a bundle written by an older query never builds against newer page code.
 */
export const BUNDLE_FORMAT = 1;

export interface Bundle extends SiteData {
  format: number;
}

export function renderBundle(data: SiteData): string {
  return `${JSON.stringify({ format: BUNDLE_FORMAT, ...data })}\n`;
}

/**
 * Parses a bundle and refuses anything that is not one, so a missing,
 * empty or wrong-format file fails the build instead of deploying a site
 * with no Practice pages in it.
 */
export function parseBundle(text: string): SiteData {
  const bundle = JSON.parse(text) as Partial<Bundle> | null;
  if (bundle?.format !== BUNDLE_FORMAT) {
    throw new Error(
      `bundle format is ${String(bundle?.format)}, expected ${BUNDLE_FORMAT}`
    );
  }
  if (!Array.isArray(bundle.pages) || !Array.isArray(bundle.requestLinks)) {
    throw new TypeError('bundle is missing its pages or request links');
  }
  return { pages: bundle.pages, requestLinks: bundle.requestLinks };
}

async function writeJsonFiles(
  items: (PracticePage | RequestLink)[],
  root: string
): Promise<void> {
  await rm(root, { recursive: true, force: true });
  await mkdir(root, { recursive: true });
  for (const item of items) {
    await Bun.write(`${root}/${item.slug}.json`, renderPage(item));
  }
}

async function writeSiteData({ pages, requestLinks }: SiteData): Promise<void> {
  await writePages(pages);
  await writeRequestLinks(requestLinks);
  console.log(
    `sync-practice-pages: wrote ${pages.length} published Practice page(s) and ${requestLinks.length} request link(s).`
  );
}

function requireDatabaseUrl(): string {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      'DATABASE_URL is unset; refusing to write Practice page data with no Practices in it'
    );
  }
  return databaseUrl;
}

async function main(): Promise<void> {
  const [mode, file] = process.argv.slice(2);
  if (mode === 'bundle' && file) {
    const data = await readSiteData(requireDatabaseUrl());
    await Bun.write(file, renderBundle(data));
    console.log(
      `sync-practice-pages: bundled ${data.pages.length} page(s) and ${data.requestLinks.length} request link(s) into ${file}.`
    );
    return;
  }
  if (mode === 'unpack' && file) {
    await writeSiteData(parseBundle(await Bun.file(file).text()));
    return;
  }

  throw new Error('usage: sync-practice-pages.ts bundle|unpack <file>');
}

// Only when run as a program. Importing this file from a test must not
// open a database connection.
if (import.meta.main) {
  try {
    await main();
  } catch (error: unknown) {
    console.error('sync-practice-pages:', error);
    process.exitCode = 1;
  }
}
