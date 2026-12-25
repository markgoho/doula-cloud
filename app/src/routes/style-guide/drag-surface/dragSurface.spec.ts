import type { Component } from 'svelte';
import { defined } from '#testing/defined.js';
import { describe, expect, it } from 'vitest';
import { bindPage, type RouteFixture } from '../../routeFixture.js';
import { respondWith, toDemos, toRouteDemos, toSlug } from './dragSurface.js';
import type { LayoutModule } from '../../routeLayouts.js';

const stub: Component = () => ({});

function routeFixture(overrides: Partial<RouteFixture> = {}): RouteFixture {
	return {
		name: 'The Practice-wide invoice list',
		component: stub,
		params: { practiceId: 'practice-1' },
		url: 'https://example.test/practices/practice-1/invoices',
		readyText: 'Invoices',
		...overrides
	};
}

describe('toSlug', () => {
	it.each([
		['../description-list/+page.svelte', 'description-list'],
		['../data-table/+page.svelte', 'data-table']
	])('reads %s as "%s"', (modulePath, expected) => {
		expect(toSlug(modulePath)).toBe(expected);
	});

	it('is empty for a path with no directory to read', () => {
		expect(toSlug('+page.svelte')).toBe('');
	});
});

describe('toDemos', () => {
	it('pairs each registered page with the module of the same slug', () => {
		const demoList = toDemos({ '../button/+page.svelte': { default: stub } }, [
			{ name: 'Button', slug: 'button' }
		]);

		expect(demoList).toEqual([{ name: 'Button', slug: 'button', component: stub }]);
	});

	it('keeps the registry order rather than the glob order', () => {
		const demoList = toDemos(
			{
				'../text/+page.svelte': { default: stub },
				'../button/+page.svelte': { default: stub }
			},
			[
				{ name: 'Button', slug: 'button' },
				{ name: 'Text', slug: 'text' }
			]
		);

		expect(demoList.map((demo) => demo.slug)).toEqual(['button', 'text']);
	});

	// A component whose page is missing is the style-guide coverage spec's
	// finding to report, not a crash here.
	it('drops a registered page that has no module', () => {
		expect(toDemos({}, [{ name: 'Button', slug: 'button' }])).toEqual([]);
	});

	/*
	 * A demo page that renders more than one state declares each other one
	 * as a variant (#1638), and `toDemos` is the one reader of that export:
	 * the continuum check, the floor check and the picker all call it, so a
	 * state that is swept is a state a person can drag, under one name.
	 */
	it('offers one entry per state a page declares, the page as it stands first', () => {
		const demoList = toDemos(
			{
				'../overview-hub/+page.svelte': {
					default: stub,
					variants: [{ name: 'Overview hub, empty', props: { isEmpty: true } }]
				}
			},
			[{ name: 'Overview hub', slug: 'overview-hub' }]
		);

		expect(demoList).toEqual([
			{ name: 'Overview hub', slug: 'overview-hub', component: stub },
			{
				name: 'Overview hub, empty',
				slug: 'overview-hub',
				component: stub,
				props: { isEmpty: true }
			}
		]);
	});
});

describe('toRouteDemos', () => {
	it('names each route the way its own fixture names it', () => {
		const demos = toRouteDemos({
			'../../practices/[practiceId]/invoices/page.fixture.ts': { fixture: routeFixture() }
		}, {});

		expect(demos).toEqual([
			{
				name: 'The Practice-wide invoice list',
				slug: 'practices/[practiceId]/invoices',
				component: stub,
				fixture: expect.objectContaining({ readyText: 'Invoices' }) as unknown
			}
		]);
	});

	// A glob's key order is not the reader's order, so the picker would
	// otherwise reshuffle as routes come and go.
	it('sorts by route path rather than by glob order', () => {
		const demos = toRouteDemos({
			'../../practices/[practiceId]/invoices/page.fixture.ts': { fixture: routeFixture() },
			'../../account/page.fixture.ts': { fixture: routeFixture({ name: 'The account screen' }) }
		}, {});

		expect(demos.map((demo) => demo.slug)).toEqual(['account', 'practices/[practiceId]/invoices']);
	});

	/*
	 * A route that renders differently for different callers is several
	 * subjects behind one path (#913), and the picker offers each of them
	 * -- through `toSweptFixtures`, which is what the continuum check
	 * expands with too, so a branch that is swept can be dragged.
	 */
	it('offers one entry per session a route declares, under its own name', () => {
		const demos = toRouteDemos({
			'../../practices/[practiceId]/settings/payments/page.fixture.ts': {
				fixture: routeFixture({
					name: 'The Stripe Connect settings screen, as an Owner',
					variants: [
						{ name: 'The Stripe Connect settings screen, as an Admin' },
						{ name: 'The Stripe Connect settings screen, as a Doula' }
					]
				})
			}
		}, {});

		expect(demos.map((demo) => demo.name)).toEqual([
			'The Stripe Connect settings screen, as an Owner',
			'The Stripe Connect settings screen, as an Admin',
			'The Stripe Connect settings screen, as a Doula'
		]);
		// One route, one slug: the branches sit together in the picker and
		// the sort has one route to place rather than three.
		expect(new Set(demos.map((demo) => demo.slug))).toEqual(
			new Set(['practices/[practiceId]/settings/payments'])
		);
	});

	it('hands each entry the fixture of its own branch', () => {
		const [, doula] = toRouteDemos({
			'../../account/page.fixture.ts': {
				fixture: routeFixture({
					variants: [{ name: 'The account screen, as a Doula', readyText: 'Your account' }]
				})
			}
		}, {});

		expect(defined(doula).fixture).toMatchObject({ readyText: 'Your account' });
	});

	it("hands each entry its own fixture's page, props bound", () => {
		const component = bindPage<{ data: { invoices: string[] } }>(() => ({}), { data: { invoices: [] } });
		const [demo] = toRouteDemos({
			'../../account/page.fixture.ts': { fixture: routeFixture({ component }) }
		}, {});

		expect(defined(demo).component).toBe(component);
	});

	it('puts a route inside the layouts above it, outermost first', () => {
		const outer: LayoutModule = { default: () => ({}) };
		const inner: LayoutModule = { default: () => ({}) };
		const [demo] = toRouteDemos(
			{ '../../practices/[practiceId]/settings/mfa/page.fixture.ts': { fixture: routeFixture() } },
			{
				'../../practices/[practiceId]/settings/+layout.svelte': inner,
				'../../practices/+layout.svelte': outer,
				'../../portal/+layout.svelte': { default: () => ({}) },
				'../../+layout.svelte': { default: () => ({}) }
			}
		);

		expect(defined(demo).fixture?.component.props).toEqual({ layouts: [outer.default, inner.default], page: stub });
	});
});

const echoPath = (path: string) => new Response(path);

describe('respondWith', () => {
	const baseURL = 'https://api.example.test';

	it('answers an absolute request with what the fixture says for its path', async () => {
		const answer = respondWith(echoPath, baseURL, 'A screen');

		const response = await answer(`${baseURL}/api/practices/practice-1/invoices`);

		await expect(response.text()).resolves.toBe('/api/practices/practice-1/invoices');
	});

	/*
	 * `apiBaseURL()` is '' on a real deploy, where the app and the BFF share
	 * an origin -- so the path arrives already relative and must not be
	 * mangled by stripping a prefix that is not there.
	 */
	it('answers a same-origin request, where there is no base URL to strip', async () => {
		const answer = respondWith(echoPath, '', 'A screen');

		const response = await answer('/api/staff/session');

		await expect(response.text()).resolves.toBe('/api/staff/session');
	});

	it('reads a URL and a Request the same way it reads a string', async () => {
		const answer = respondWith(echoPath, baseURL, 'A screen');

		const fromURL = await answer(new URL(`${baseURL}/api/a`));
		const fromRequest = await answer(new Request(`${baseURL}/api/b`));

		await expect(fromURL.text()).resolves.toBe('/api/a');
		await expect(fromRequest.text()).resolves.toBe('/api/b');
	});

	/*
	 * A fixture with no `respond` describes a route that fetches nothing.
	 * If such a route fetches anyway, the fixture is wrong -- and letting it
	 * through to the real BFF would render whatever a developer's own
	 * database holds, which is a screen the continuum check never swept.
	 */
	it('refuses a fetch the fixture never described, naming the screen', async () => {
		const answer = respondWith(undefined, baseURL, 'The account screen');

		await expect(answer(`${baseURL}/api/account`)).rejects.toThrow(
			/The account screen fetched \/api\/account/
		);
	});
});
