/**
 * A Practice's request link at doula.cloud/p/<slug>/request (#3178,
 * ADR-0070).
 *
 * The contract between the two halves of the page, as practicePage.ts is
 * for the Practice page: scripts/sync-practice-pages.ts reads the Practices
 * whose link is on out of Postgres and writes one JSON file each into
 * site/request-links/, and the route at src/routes/p/[slug]/request/
 * prerenders each file into HTML.
 *
 * No Svelte, Vite or Bun APIs are used in this file, because the root
 * `scripts/` tree imports it and runs under `bun test`.
 */

/*
 * One request link, as the sync script reads it out of Postgres.
 *
 * - slug: the path segment of doula.cloud/p/<slug>/request.
 * - name: the Practice's name, which the heading and the page print.
 * - hostedPage: whether the Practice also has a hosted page at
 *   doula.cloud/p/<slug>. A Practice on her own website has none, and the
 *   request page stands alone.
 */
export interface RequestLink {
	slug: string;
	name: string;
	hostedPage: boolean;
}

/**
 * The address a form posts to, which Firebase Hosting rewrites to the BFF.
 */
export function requestEndpoint(slug: string): string {
	return `/api/public/practices/${encodeURIComponent(slug)}/consultation-requests`;
}

/**
 * The path of a Practice's request page.
 */
export function requestPagePath(slug: string): string {
	return `/p/${encodeURIComponent(slug)}/request`;
}

/**
 * Every link, in slug order, from the modules a glob over the generated directory returned.
 */
export function collectRequestLinks(modules: Record<string, RequestLink>): RequestLink[] {
	return Object.values(modules).toSorted((a, b) => a.slug.localeCompare(b.slug));
}

/**
 * The longest a title's Practice name runs before it is cut, so a search
 * result and a browser tab show a name and not a paragraph.
 */
const TITLE_NAME_MAX = 60;

export function requestPageTitle(name: string): string {
	const collapsed = name.replaceAll(/\s+/g, ' ').trim();
	const shown = collapsed.length <= TITLE_NAME_MAX ? collapsed : `${collapsed.slice(0, TITLE_NAME_MAX).trimEnd()}…`;
	return `Request a consultation with ${shown}`;
}

/**
 * The fields the endpoint returns a message for, as `details` keys them.
 */
export const REQUEST_FIELDS = ['name', 'email', 'phone', 'message'] as const;
export type RequestField = (typeof REQUEST_FIELDS)[number];

export type FieldErrors = Partial<Record<RequestField, string>>;

/**
 * What the page does with the endpoint's answer to a JSON post.
 */
export type Outcome =
	| { kind: 'sent' }
	| { kind: 'redirect'; path: string }
	| { kind: 'errors'; errors: FieldErrors };

/**
 * The page's next step for an answer, mirroring where the endpoint sends a
 * form post without JavaScript: 404 is `closed`, 429 and 500 `try-later`,
 * the rest of the refusals `not-sent`. A 422 stays on the page with the
 * messages the BFF wrote for each field.
 */
export function outcomeOf(status: number, body: unknown): Outcome {
	if (status === 200) return { kind: 'sent' };
	if (status === 422) {
		const errors = fieldErrors(body);
		if (Object.keys(errors).length > 0) return { kind: 'errors', errors };
		return { kind: 'redirect', path: '/request/not-sent' };
	}
	if (status === 404) return { kind: 'redirect', path: '/request/closed' };
	if ([400, 413, 415].includes(status)) return { kind: 'redirect', path: '/request/not-sent' };
	return { kind: 'redirect', path: '/request/try-later' };
}

function fieldErrors(body: unknown): FieldErrors {
	if (typeof body !== 'object' || body === null || !('details' in body)) return {};
	const { details } = body;
	if (typeof details !== 'object' || details === null) return {};
	const errors: FieldErrors = {};
	for (const field of REQUEST_FIELDS) {
		const message = (details as Record<string, unknown>)[field];
		if (typeof message === 'string' && message !== '') errors[field] = message;
	}
	return errors;
}
