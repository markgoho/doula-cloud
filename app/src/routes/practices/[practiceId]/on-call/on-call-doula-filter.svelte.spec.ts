import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { SvelteURL } from 'svelte/reactivity';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './OnCallScreen.svelte';
import { practiceSession, toPageState } from '../../../routeFixture.js';
import { defined } from '#testing/defined.js';
import { pageState } from '#testing/routePage.js';
import { goto } from '$app/navigation';
import { data, fixture, roster } from './page.fixture.js';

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

const many = { hasOtherDoulas: true, hasMultipleDoulas: true };
const readers = {
	ownerDoula: { ...practiceSession(['owner', 'doula']).session, ...many },
	admin: { ...practiceSession(['admin'], { staffId: 'staff-99' }).session, ...many },
	employed: { ...practiceSession(['doula']).session, ...many },
	contractor: { ...practiceSession(['doula']).session, ...many, isContractor: true },
	solo: { ...practiceSession(['owner', 'admin', 'doula']).session, hasOtherDoulas: false, hasMultipleDoulas: false }
};
type Reader = keyof typeof readers;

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
	await expect.element(testPage.getByRole('combobox', { name: 'Days', exact: true })).toBeVisible();
	return testPage.getByRole('combobox', { name: 'Doula', exact: true });
}

const optionsOf = (select: ReturnType<typeof testPage.getByRole>) =>
	[...(select.element() as HTMLSelectElement).options].map((option) => option.label);
const saidBy = (select: ReturnType<typeof testPage.getByRole>) =>
	(select.element() as HTMLSelectElement).selectedOptions[0]?.label ?? '';

describe('the Doula select on On call (#4120)', () => {
	it.each<[Reader, string[]]>([
		['ownerDoula', ['Any Doula', 'You', ...names.filter((name) => name !== own)]],
		['admin', ['Any Doula', ...names]],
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
		['ownerDoula', '?doula=staff-2', second],
		['ownerDoula', '?doula=staff-gone', ''],
		['admin', '?mine=true', 'Any Doula'],
		['admin', '?doula=staff-2', second],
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
		['ownerDoula', '', 'staff-1', '?doula=staff-1'],
		['ownerDoula', '?mine=true', 'staff-2', '?doula=staff-2'],
		['ownerDoula', '?mine=true', '', ''],
		['ownerDoula', '?days=7&cover=needed', 'staff-2', '?days=7&doula=staff-2&cover=needed'],
		['ownerDoula', '?days=week&show=doulas&doula=staff-2', 'staff-1', '?days=week&doula=staff-1&show=doulas'],
		['admin', '', 'staff-1', '?doula=staff-1'],
		['employed', '?days=7', 'staff-1', '?days=7&doula=staff-1'],
		['employed', '?mine=true', '', ''],
		['solo', '?doula=staff-1', '', '']
	])('writes for %s from "%s" choosing "%s": "%s"', async (reader, query, chosen, written) => {
		const select = await setup(reader, query);

		await select.selectOptions(chosen);

		expect(goto).toHaveBeenCalledExactlyOnceWith(`${onCallPath}${written}`, { replaceState: false, reset: false });
	});

	it.each<['pending' | 'failed', Reader, string, string]>([
		['pending', 'ownerDoula', '', 'Any Doula'],
		['pending', 'ownerDoula', '?doula=staff-2', ''],
		['pending', 'admin', '', 'Any Doula'],
		['failed', 'ownerDoula', '', 'Any Doula'],
		['failed', 'ownerDoula', '?doula=staff-2', '']
	])('is held in place, disabled, while the read is %s for %s at "%s"', async (read, reader, query, said) => {
		const select = await setup(reader, query, read);

		await expect.element(select).toBeDisabled();
		expect(saidBy(select)).toBe(said);
	});

	it.each(['pending', 'failed'] as const)('stays usable for an employed Doula while the read is %s', async (read) => {
		const select = await setup('employed', '?mine=true', read);

		await expect.element(select).toBeEnabled();
		expect(saidBy(select)).toBe('You');
	});
});
