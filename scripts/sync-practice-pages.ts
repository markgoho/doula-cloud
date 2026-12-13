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
 * Usage:
 *   SYNC_PRACTICE_PAGES=required DATABASE_URL=... bun scripts/sync-practice-pages.ts
 *   DATABASE_URL=... bun scripts/sync-practice-pages.ts bundle <file>   (#3341)
 *   bun scripts/sync-practice-pages.ts unpack <file>                    (#3341)
 *
 * ## Why the switch, and why it defaults to off
 *
 * This script prunes. It has to -- a Practice who switches back to her
 * own website must lose her page on the next build, and the only way a
 * generated tree forgets something is by being rebuilt from scratch. So
 * "no rows" and "could not reach the database" would produce the same
 * output if this connected opportunistically: an empty tree, deleting
 * every live page whose URL Stripe is holding, against a review #382
 * established is ongoing.
 *
 * There is therefore no "connect if you can". Either SYNC_PRACTICE_PAGES
 * is `required`, in which case a database that cannot be reached fails
 * the build -- and the deploy workflow's build/deploy split means a
 * failed build produces no artifact and the live site stays exactly as
 * it was -- or the variable is absent, in which case this touches
 * nothing at all. The second case is a local `bun run build`, which has
 * no credential and should never silently publish a stale or empty set
 * of pages.
 */

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { SQL } from 'bun';
import type { PracticePage } from '../site/src/lib/practicePage';
import type { RequestLink } from '../site/src/lib/requestLink';

/** The whole generated directory. Rebuilt from the database on every run. */
const PAGES_ROOT = path.resolve(import.meta.dirname, '../site/practice-pages');

/** The request links' directory, rebuilt the same way (#3178). */
const LINKS_ROOT = path.resolve(import.meta.dirname, '../site/request-links');

/**
 * The published pages, and the Owner each one names as its contact.
 *
 * The contact is chosen by one rule rather than two: order the
 * Practice's current Owners by whether each is the person who published
 * the page, then by how long she has been an Owner, and take the first.
 * That is the publisher when she is still an Owner -- she is the person
 * who decided what the page says, and #440 recorded her on the event row
 * for exactly that reason -- and the longest-standing Owner when she has
 * since left, so a page does not print a dead address the moment someone
 * moves on.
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
           SELECT e.actor_staff_id, e.created_at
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
            ORDER BY (s.id = published.actor_staff_id) DESC, m.created_at
            LIMIT 1
         ) support ON true
   WHERE w.mode = 'hosted'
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
  const missing = (
    [
      'service_description',
      'cancellation_policy',
      'support_name',
      'support_email',
    ] as const
  ).filter((field) => !row[field]);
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
        pages: rows.map(toPage),
        requestLinks: linkRows.map(toRequestLink),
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
    throw new Error('bundle is missing its pages or request links');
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
    await writeFile(
      path.join(root, `${item.slug}.json`),
      renderPage(item),
      'utf8'
    );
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
    await writeFile(file, renderBundle(data), 'utf8');
    console.log(
      `sync-practice-pages: bundled ${data.pages.length} page(s) and ${data.requestLinks.length} request link(s) into ${file}.`
    );
    return;
  }
  if (mode === 'unpack' && file) {
    await writeSiteData(parseBundle(await readFile(file, 'utf8')));
    return;
  }

  if (process.env.SYNC_PRACTICE_PAGES !== 'required') {
    console.log(
      "sync-practice-pages: SYNC_PRACTICE_PAGES is not 'required'; leaving site/practice-pages alone."
    );
    return;
  }

  await writeSiteData(await readSiteData(requireDatabaseUrl()));
}

// Only when run as a program. Importing this file from a test must not
// open a database connection.
if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error('sync-practice-pages:', error);
    process.exit(1);
  });
}
