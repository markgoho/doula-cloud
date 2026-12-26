import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { SvelteURL } from 'svelte/reactivity';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './OnCallScreen.svelte';
import { doulaFilter, readers, type Reader } from '../doulaFilterReaders.js';
import { toPageState } from '../../../routeFixture.js';
import { defined } from '#testing/defined.js';
import { pageState } from '#testing/routePage.js';
import { goto } from '$app/navigation';
import { data, fixture, roster } from './page.fixture.js';
import { question } from '#testing/question.js';

// jscpd:ignore-start -- the route spec header every route spec repeats over its own fixture
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), afterNavigate: vi.fn(), beforeNavigate: vi.fn(), invalidate: vi.fn(), snapshot: vi.fn() }));
// jscpd:ignore-end

const onCallPath = `/practices/${fixture.params.practiceId}/on-call`;
const names = roster.doulas.map((doula) => doula.name);
const own = defined(roster.doulas.find((doula) => doula.staffId === 'staff-1')).name;
const second = defined(roster.doulas.find((doula) => doula.staffId === 'staff-2')).name;

beforeEach(async () => {
	await testPage.viewport(1440, 900);
	vi.mocked(goto).mockReset();
});

async function setup(reader: Reader, query = '', read: 'landed' | 'pending' | 'failed' = 'landed') {
	pageState.url = new SvelteURL(`https://example.test${onCallPath}${query}`);
	pageState.data = { session: readers[reader] };
	const doulas = reader === 'solo' ? roster.doulas.filter((doula) => doula.staffId === 'staff-1') : roster.doulas;
	const landed = { data: { ...data, roster: { ...roster, doulas } } };
	const properties = { landed, pending: {}, failed: { hasReadFailed: true } };
	await render(Page, properties[read]);
	await expect.element(question('Days').group).toBeVisible();
}

// jscpd:ignore-start -- the same questions of three lists, each with its own answers, so a change to one list cannot edit what another promises
describe('the Doula filter on On call (#4120)', () => {
	it.each<[Reader, string[]]>([
		['ownerDoula', ['You', ...names.filter((name) => name !== own)]],
		['admin', [...names]],
		['employed', ['You']]
	])('offers %s its choices in order', async (reader, options) => {
		await setup(reader);

		await vi.waitFor(() => expect(doulaFilter.choices()).toEqual(options));
	});

	it.each<[Reader, string]>([
		['contractor', ''],
		['contractor', '?doula=staff-2'],
		['contractor', '?mine=true'],
		['solo', ''],
		['solo', '?mine=true']
	])('is not drawn for %s at "%s"', async (reader, query) => {
		await setup(reader, query);

		expect(doulaFilter.choices()).toEqual([]);
	});

	it.each<[Reader, string, string]>([
		['ownerDoula', '', ''],
		['ownerDoula', '?mine=true', 'You'],
		['ownerDoula', '?doula=staff-1', 'You'],
		['ownerDoula', '?doula=staff-2', second],
		['ownerDoula', '?doula=staff-gone', 'Another Doula'],
		['admin', '?mine=true', ''],
		['admin', '?doula=staff-2', second],
		['employed', '', ''],
		['employed', '?mine=true', 'You'],
		['employed', '?doula=staff-1', 'You'],
		['employed', '?doula=staff-2', ''],
		['solo', '?doula=staff-1', 'You'],
		['solo', '?doula=staff-gone', 'Another Doula']
	])('says for %s at "%s": "%s"', async (reader, query, said) => {
		await setup(reader, query);

		await vi.waitFor(() => expect(doulaFilter.said()).toBe(said));
	});

	it.each<[Reader, string, string, string]>([
		['ownerDoula', '', 'You', '?doula=staff-1'],
		['ownerDoula', '?mine=true', second, '?doula=staff-2'],
		['ownerDoula', '?mine=true', 'Any Doula', ''],
		['ownerDoula', '?days=7&cover=needed', second, '?days=7&doula=staff-2&cover=needed'],
		['ownerDoula', '?days=week&show=doulas&doula=staff-2', 'You', '?days=week&doula=staff-1&show=doulas'],
		['admin', '', own, '?doula=staff-1'],
		['employed', '?days=7', 'You', '?days=7&doula=staff-1'],
		['employed', '?mine=true', 'You', ''],
		['solo', '?doula=staff-1', 'You', '']
	])('writes for %s from "%s" choosing "%s": "%s"', async (reader, query, chosen, written) => {
		await setup(reader, query);

		await doulaFilter.choose(chosen);

		expect(goto).toHaveBeenCalledExactlyOnceWith(`${onCallPath}${written}`, { replaceState: false, reset: false });
	});

	it.each<['pending' | 'failed', Reader, string, string]>([
		['pending', 'ownerDoula', '', ''],
		['pending', 'ownerDoula', '?doula=staff-2', ''],
		['pending', 'admin', '', ''],
		['failed', 'ownerDoula', '', ''],
		['failed', 'ownerDoula', '?doula=staff-2', '']
	])('is held in place, disabled, while the read is %s for %s at "%s"', async (read, reader, query, said) => {
		await setup(reader, query, read);

		await expect.element(doulaFilter.select()).toBeDisabled();
		await vi.waitFor(() => expect(doulaFilter.said()).toBe(said));
	});

	it.each(['?mine=true', '?doula=staff-1'])('says "You" at "%s" for an Owner who is a Doula before the roster lands', async (query) => {
		await setup('ownerDoula', query, 'pending');

		await expect.element(doulaFilter.select()).toBeDisabled();
		await vi.waitFor(() => expect(doulaFilter.said()).toBe('You'));
	});

	it.each(['pending', 'failed'] as const)('stays usable for an employed Doula while the read is %s', async (read) => {
		await setup('employed', '?mine=true', read);

		await vi.waitFor(() => expect(doulaFilter.said()).toBe('You'));
	});
});
// jscpd:ignore-end
