import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { SvelteURL } from 'svelte/reactivity';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './ScheduleScreen.svelte';
import { practiceSession, toPageState } from '../../../routeFixture.js';
import { data, fixture } from './page.fixture.js';
import type { SchedulePageData } from './+page.js';
import { pageState } from '#testing/routePage.js';
import { goto } from '$app/navigation';

// jscpd:ignore-start -- the route spec header every route spec repeats over its own fixture
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidate: vi.fn(), beforeNavigate: vi.fn(), afterNavigate: vi.fn() }));
vi.mock('#lib/staffVisitRequest.js', async (original) => ({
	...(await original<typeof import('#lib/staffVisitRequest.js')>()),
	loadVisitRequests: vi.fn().mockResolvedValue([])
}));
// jscpd:ignore-end

const schedulePath = `/practices/${fixture.params.practiceId}/schedule`;
const persephone = 'Persephone Vandermeulen-Achterberg, CD(DONA)';

const many = { hasOtherDoulas: true, hasMultipleDoulas: true };
const readers = {
	ownerDoula: { ...practiceSession(['owner', 'doula']).session, ...many },
	admin: { ...practiceSession(['admin'], { staffId: 'staff-9' }).session, ...many },
	employed: { ...practiceSession(['doula']).session, ...many },
	contractor: { ...practiceSession(['doula']).session, ...many, isContractor: true },
	solo: { ...practiceSession(['owner', 'admin', 'doula']).session, hasOtherDoulas: false, hasMultipleDoulas: false }
};
type Reader = keyof typeof readers;

const doulasReadBy = (reader: Reader) => {
	if (reader === 'solo') return data.doulas.slice(0, 1);
	return reader === 'ownerDoula' || reader === 'admin' ? data.doulas : [];
};

beforeEach(async () => {
	await testPage.viewport(1440, 900);
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-12-16T13:00:00Z'));
	vi.mocked(goto).mockReset();
});

afterEach(() => {
	vi.useRealTimers();
});

async function setup(reader: Reader, query = '', read: Partial<SchedulePageData> | 'pending' = {}) {
	pageState.url = new SvelteURL(`https://example.test${schedulePath}${query}`);
	pageState.data = { session: readers[reader] };
	await render(Page, read === 'pending' ? {} : { data: { ...data, doulas: doulasReadBy(reader), ...read } });
	await expect.element(testPage.getByRole('link', { name: 'Month', exact: true })).toBeVisible();
	return testPage.getByRole('combobox', { name: 'Doula', exact: true });
}

const optionsOf = (select: ReturnType<typeof testPage.getByRole>) =>
	[...(select.element() as HTMLSelectElement).options].map((option) => option.label);
const saidBy = (select: ReturnType<typeof testPage.getByRole>) =>
	(select.element() as HTMLSelectElement).selectedOptions[0]?.label ?? '';

describe('the Doula select on the Schedule (#4120)', () => {
	it.each<[Reader, string[]]>([
		['ownerDoula', ['Any Doula', 'You', 'Bo Ng']],
		['admin', ['Any Doula', persephone, 'Bo Ng']],
		['employed', ['Any Doula', 'You']]
	])('offers %s its choices in order', async (reader, options) => {
		const select = await setup(reader);

		await expect.element(select).toBeEnabled();
		expect(optionsOf(select)).toEqual(options);
	});

	it.each<[Reader, string]>([
		['contractor', ''],
		['contractor', '?doula=staff-2'],
		['contractor', '?mine=true'],
		['solo', ''],
		['solo', '?mine=true']
	])('is not drawn for %s at "%s"', async (reader, query) => {
		const select = await setup(reader, query);

		await expect.element(select).not.toBeInTheDocument();
	});

	it.each<[Reader, string, string]>([
		['ownerDoula', '', 'Any Doula'],
		['ownerDoula', '?mine=true', 'You'],
		['ownerDoula', '?doula=staff-1', 'You'],
		['ownerDoula', '?doula=staff-2', 'Bo Ng'],
		['ownerDoula', '?doula=staff-gone', ''],
		['admin', '?mine=true', 'Any Doula'],
		['admin', '?doula=staff-2', 'Bo Ng'],
		['admin', '?doula=staff-gone', ''],
		['employed', '', 'Any Doula'],
		['employed', '?mine=true', 'You'],
		['employed', '?doula=staff-1', 'You'],
		['employed', '?doula=staff-2', 'Any Doula'],
		['solo', '?doula=staff-1', 'You'],
		['solo', '?doula=staff-gone', '']
	])('says for %s at "%s": "%s"', async (reader, query, said) => {
		const select = await setup(reader, query);

		await expect.element(select).toBeEnabled();
		expect(saidBy(select)).toBe(said);
	});

	it.each<[Reader, string, string, string]>([
		['ownerDoula', '', 'staff-1', '?mine=true'],
		['ownerDoula', '?mine=true', 'staff-2', '?doula=staff-2'],
		['ownerDoula', '?doula=staff-2', '', ''],
		['ownerDoula', '?view=list&month=2026-12&needsDoula=true&type=birth', 'staff-2', '?view=list&month=2026-12&doula=staff-2&needsDoula=true&type=birth'],
		['ownerDoula', '?view=list&doula=staff-2&type=birth&cursor=abc', 'staff-1', '?view=list&mine=true&type=birth'],
		['admin', '', 'staff-1', '?doula=staff-1'],
		['employed', '?view=list&type=birth', 'staff-1', '?view=list&mine=true&type=birth'],
		['employed', '?mine=true', '', ''],
		['solo', '?doula=staff-1', '', '']
	])('writes for %s from "%s" choosing "%s": "%s"', async (reader, query, chosen, written) => {
		const select = await setup(reader, query);

		await select.selectOptions(chosen);

		expect(goto).toHaveBeenCalledExactlyOnceWith(`${schedulePath}${written}`, { reset: false });
	});

	it.each<[Reader, string, string]>([
		['ownerDoula', '', 'Any Doula'],
		['ownerDoula', '?mine=true', 'You'],
		['ownerDoula', '?doula=staff-2', ''],
		['admin', '', 'Any Doula']
	])('is held in place, disabled, for %s at "%s" while the roster is read', async (reader, query, said) => {
		const select = await setup(reader, query, 'pending');

		await expect.element(select).toBeDisabled();
		expect(saidBy(select)).toBe(said);
	});

	it('waits for nothing for an employed Doula, who reads no roster', async () => {
		const select = await setup('employed', '?mine=true', 'pending');

		await expect.element(select).toBeEnabled();
		expect(saidBy(select)).toBe('You');
	});

	it.each<[string, string]>([
		['', 'Any Doula'],
		['?mine=true', 'You'],
		['?doula=staff-2', '']
	])('stays, disabled, at "%s" when the roster did not load', async (query, said) => {
		const select = await setup('ownerDoula', query, { doulas: [], isRosterUnavailable: true });

		await expect.element(select).toBeDisabled();
		expect(saidBy(select)).toBe(said);
	});
});
