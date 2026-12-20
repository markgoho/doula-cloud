import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { defined } from '#testing/defined.js';
import { describe, expect, it } from 'vitest';

/*
 * The unbounded-list gate -- wayfinder #418.
 *
 * The design brief asks that "a dense list stays at 60fps while scrolling
 * under a real Practice's data, not a fixture's". That cannot be measured
 * where the gate runs: a probe on #418 found headless Chromium paces
 * requestAnimationFrame at a fixed ~120Hz no matter what it is rendering,
 * so an fps assertion there always passes. See ADR-0020.
 *
 * So the requirement is enforced on the cause instead. A list stutters
 * because something handed it every row there is; `DataTable` has taken
 * `hasMore`/`onLoadMore` since #97 and a route that ignores them is
 * promising to render a Practice's entire history in one frame. This
 * asserts no route does that.
 *
 * `DataTable.performance.svelte.spec.ts` holds the other half -- what one
 * row is allowed to cost once the count is bounded.
 *
 * Not a home for #905's two first-column rules, checked and recorded
 * rather than left unstated. A consumer-side gate here would need to see
 * a column's shape, and it cannot: this file reads the `<DataTable ... />`
 * ATTRIBUTE text, while `columns` is a `<script>` constant naming an
 * array of objects the regex above never opens. Even with that reach,
 * neither rule is a caller error to catch. `datetimeAccessor` on a linked
 * first column is now honored by the component, so the hazard the rule
 * described is gone; `content` there is a documented precedence -- the
 * row link wins -- stated on `Column.content` and asserted in
 * `DataTable.svelte.spec.ts`, not a mistake a route can make silently.
 */

const ROUTES_ROOT = new URL('../../../routes/', import.meta.url).pathname;

/*
 * The four callers that used to render every row are all wired to a
 * cursor now (#446): Clients, Billing, Staff's Invitations, and Visits.
 * The waiting list is empty rather than deleted -- an unbounded caller
 * this suite finds tomorrow re-adds itself here, or fails the first test
 * below instead.
 */
const AWAITING_A_CURSOR = new Map<string, string>();

/**
Route files only: the style guide deliberately renders fixed demo data.
*/
function routeFiles(): string[] {
	const found: string[] = [];
	(function walk(directory: string) {
		for (const entry of readdirSync(directory)) {
			const full = path.join(directory, entry);
			if (statSync(full).isDirectory()) {
				if (entry !== 'style-guide') walk(full);
			} else if (entry.endsWith('.svelte')) {
				found.push(full);
			}
		}
	})(ROUTES_ROOT);
	return found.toSorted((left, right) => left.localeCompare(right));
}

/**
Every `<DataTable ... />` usage in a file, as its attribute text.
*/
function dataTableUsages(raw: string): string[] {
	return raw
		.matchAll(/<DataTable\b([\s\S]*?)\/>/g)
		.map((match) => defined(match[1]))
		.toArray();
}

function unboundedUsers(): string[] {
	const offenders: string[] = [];
	for (const filePath of routeFiles()) {
		const usages = dataTableUsages(readFileSync(filePath, 'utf8'));
		const unbounded = usages.filter((attributes) => !/\bhasMore\b/.test(attributes));
		if (unbounded.length > 0) offenders.push(path.relative(ROUTES_ROOT, filePath));
	}
	return offenders;
}

// Walked and read once, at module scope, so the cost of the whole-tree
// walk is paid on import rather than charged against either `it` below,
// which each used to call `unboundedUsers()` -- and its own fresh
// `readdirSync`/`readFileSync` walk -- a second time (#1211).
const unbounded = unboundedUsers();

describe('a route never hands a list every row there is', () => {
	it('passes hasMore to every DataTable it renders', () => {
		const unexcused = unbounded.filter((route) => !AWAITING_A_CURSOR.has(route));
		expect(unexcused).toEqual([]);
	});

	it('keeps no route on the waiting list once its endpoint paginates', () => {
		const bounded = AWAITING_A_CURSOR.keys()
			.filter((route) => !unbounded.includes(route))
			.toArray();
		expect(bounded).toEqual([]);
	});
});
