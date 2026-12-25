import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { SvelteURL } from 'svelte/reactivity';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './+page.svelte';
import { load, type ClientsListGate } from './+page.js';
import { forgetHeldReads } from '#lib/heldReadStore.svelte.js';
import { jsonResponse } from '#lib/testResponse.js';
import { loadEvent } from '#testing/loadEvent.js';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetch, apiFetchWithSession } from '#testing/apiMock.js';
import { optionsOf, readers, saidBy, type Reader } from '../doulaFilterReaders.js';
import { toApiResponder, toPageState } from '../../../routeFixture.js';
import { fixture } from './page.fixture.js';

// jscpd:ignore-start -- the route spec header every route spec repeats over its own fixture
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/navigation', async () => ({
	...(await import('#testing/routePage.js')),
	replaceState: vi.fn(),
	snapshot: vi.fn(),
	afterNavigate: vi.fn()
}));
// jscpd:ignore-end

const clientsPath = `/practices/${fixture.params['practiceId']}/clients`;

const member = (staffId: string, name: string) => ({ staffId, name, roles: ['doula'], employmentType: 'employee' });
const agency = [member('staff-1', 'Renata Alvarez'), member('staff-2', 'Priya Raman'), member('staff-3', 'Joss Adeyemi')];

interface Answers {
	counts?: { mine: number; doulas: Record<string, number> };
	roster?: 'landed' | 'pending' | 'refused' | 'offline';
}

function answer({ counts = { mine: 2, doulas: { 'staff-1': 2, 'staff-2': 4 } }, roster = 'landed' }: Answers, reader: Reader) {
	return (path: string) => {
		if (roster === 'offline') return Promise.reject(new TypeError('Failed to fetch'));
		if (path.endsWith('/staff')) {
			if (roster === 'pending') return Promise.withResolvers<Response>().promise;
			if (roster === 'refused') return Promise.resolve(jsonResponse({ error: 'no' }, 500));
			return Promise.resolve(jsonResponse({ members: reader === 'solo' ? agency.slice(0, 1) : agency, invitations: [] }));
		}
		if (path.endsWith('/client-drafts')) return Promise.resolve(jsonResponse({ items: [] }));
		return Promise.resolve(jsonResponse(path.includes('doula-counts') ? counts : { items: [{ clientId: 'client-1' }], hasMore: false, records: 1 }));
	};
}

beforeEach(async () => {
	await testPage.viewport(1440, 900);
	forgetHeldReads();
	goto.mockReset();
	apiFetch.mockReset();
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(toApiResponder(fixture));
});

async function setup(reader: Reader, query = '', answers: Answers = {}) {
	pageState.url = new SvelteURL(`https://example.test${clientsPath}${query}`);
	pageState.data = { session: readers[reader] };
	apiFetch.mockImplementation(answer(answers, reader));
	const data = (await load(
		loadEvent(load, { params: { practiceId: 'practice-1' }, parent: vi.fn().mockResolvedValue({ session: readers[reader] }), fetch: vi.fn() })
	)) as ClientsListGate;
	await render(Page, { data: { ...data, session: readers[reader] } });
	if (answers.roster !== 'pending') await Promise.all([data.doulas, data.everyDoula, data.hasMine]);
	await expect.element(testPage.getByRole('link', { name: 'Needs you', exact: true })).toBeVisible();
	return testPage.getByRole('combobox', { name: 'Doula', exact: true });
}

const noClients = { mine: 0, doulas: { 'staff-2': 4 } };

// jscpd:ignore-start -- the same questions of three lists, each with its own answers, so a change to one list cannot edit what another promises
describe('the Doula select on Clients (#4120)', () => {
	it.each<[string, Reader, string, Answers, string[]]>([
		['Doulas with a Client', 'ownerDoula', '', {}, ['Any Doula', 'You', 'Priya Raman']],
		['no "You" without a Client', 'ownerDoula', '', { counts: noClients }, ['Any Doula', 'Priya Raman']],
		['"You" while it is on', 'ownerDoula', '?mine=true', { counts: noClients }, ['Any Doula', 'You', 'Priya Raman']],
		['the Doula applied who holds no Client, last', 'ownerDoula', '?doula=staff-3', {}, ['Any Doula', 'You', 'Priya Raman', 'Joss Adeyemi']],
		['every Doula with a Client by name', 'admin', '', {}, ['Any Doula', 'Renata Alvarez', 'Priya Raman']],
		['the two', 'employed', '', {}, ['Any Doula', 'You']],
		['the two', 'employed', '?mine=true', { counts: noClients }, ['Any Doula', 'You']],
		['the two under Past', 'employed', '?care=past', {}, ['Any Doula', 'You']],
		['the same under Past', 'ownerDoula', '?care=past', {}, ['Any Doula', 'You', 'Priya Raman']]
	])('offers %s: %s at "%s"', async (_what, reader, query, answers, options) => {
		const select = await setup(reader, query, answers);

		await expect.element(select).toBeEnabled();
		await vi.waitFor(() => expect(optionsOf(select)).toEqual(options));
	});

	it.each<[Reader, string, Answers]>([
		['contractor', '', {}],
		['contractor', '?doula=staff-2', {}],
		['contractor', '?mine=true', {}],
		['solo', '', {}],
		['solo', '?mine=true', {}],
		['employed', '', { counts: noClients }],
		['employed', '?doula=staff-2', { counts: noClients }],
		['employed', '?care=nowork', {}],
		['ownerDoula', '?care=nowork', {}],
		['admin', '?care=past', {}],
		['admin', '?care=nowork', {}]
	])('is not drawn for %s at "%s"', async (reader, query, answers) => {
		const select = await setup(reader, query, answers);

		await expect.element(select).not.toBeInTheDocument();
	});

	it.each<[Reader, string, string]>([
		['ownerDoula', '', 'Any Doula'],
		['ownerDoula', '?mine=true', 'You'],
		['ownerDoula', '?doula=staff-1', 'You'],
		['ownerDoula', '?doula=staff-2', 'Priya Raman'],
		['ownerDoula', '?doula=staff-3', 'Joss Adeyemi'],
		['ownerDoula', '?doula=staff-gone', ''],
		['admin', '?care=past&doula=staff-2', 'Priya Raman'],
		['admin', '?mine=true', 'Any Doula'],
		['employed', '', 'Any Doula'],
		['employed', '?mine=true', 'You'],
		['employed', '?doula=staff-1', 'You'],
		['employed', '?doula=staff-2', ''],
		['employed', '?care=nowork&mine=true', 'You'],
		['solo', '?doula=staff-gone', '']
	])('says for %s at "%s": "%s"', async (reader, query, said) => {
		const select = await setup(reader, query);

		await expect.element(select).toBeEnabled();
		await vi.waitFor(() => expect(saidBy(select)).toBe(said));
	});

	it.each<[Reader, string, string, string]>([
		['ownerDoula', '', 'staff-1', '?mine=true'],
		['ownerDoula', '?mine=true', 'staff-2', '?doula=staff-2'],
		['ownerDoula', '?doula=staff-2', '', ''],
		[
			'ownerDoula',
			'?needs=true&owes=true&noContract=true&due=2027-03&all=true&cursor=abc',
			'staff-2',
			'?needs=true&owes=true&noContract=true&doula=staff-2&due=2027-03&all=true'
		],
		['ownerDoula', '?care=past&doula=staff-2', 'staff-1', '?care=past&mine=true'],
		['admin', '', 'staff-1', '?doula=staff-1'],
		['employed', '?owes=true', 'staff-1', '?mine=true&owes=true'],
		['employed', '?mine=true', '', ''],
		['solo', '?doula=staff-1', '', '']
	])('writes for %s from "%s" choosing "%s": "%s"', async (reader, query, chosen, written) => {
		const select = await setup(reader, query);

		await select.selectOptions(chosen);

		await vi.waitFor(() =>
			expect(goto).toHaveBeenCalledExactlyOnceWith(`${clientsPath}${written}`, { state: { clientsName: '' }, replaceState: false, reset: false })
		);
	});

	it.each<[Reader, string, string]>([
		['ownerDoula', '', 'Any Doula'],
		['ownerDoula', '?mine=true', 'You'],
		['ownerDoula', '?doula=staff-2', ''],
		['admin', '', 'Any Doula']
	])('is held in place, disabled, for %s at "%s" while the roster is read', async (reader, query, said) => {
		const select = await setup(reader, query, { roster: 'pending' });

		await expect.element(select).toBeDisabled();
		await vi.waitFor(() => expect(saidBy(select)).toBe(said));
	});

	it('says "You", not the reader\'s own name, to the only Doula of a Practice', async () => {
		const select = await setup('solo', '?doula=staff-1');

		await expect.element(select).toBeEnabled();
		await vi.waitFor(() => expect(optionsOf(select)).toEqual(['Any Doula', 'You']));
		expect(saidBy(select)).toBe('You');
	});

	it('says "You" for the reader\'s own id before the roster lands', async () => {
		const select = await setup('ownerDoula', '?doula=staff-1', { roster: 'pending' });

		await expect.element(select).toBeDisabled();
		await vi.waitFor(() => expect(saidBy(select)).toBe('You'));
	});

	describe.each(['refused', 'offline'] as const)('with the roster read %s', (roster) => {
		it.each<[Reader, string, string[], string]>([
			['ownerDoula', '', ['Any Doula', 'You'], 'Any Doula'],
			['ownerDoula', '?mine=true', ['Any Doula', 'You'], 'You'],
			['ownerDoula', '?doula=staff-2', ['Any Doula', 'You'], ''],
			['admin', '', ['Any Doula'], 'Any Doula'],
			['employed', '', ['Any Doula', 'You'], 'Any Doula'],
			['employed', '?mine=true', ['Any Doula', 'You'], 'You']
		])('stays usable for %s at "%s"', async (reader, query, options, said) => {
			const select = await setup(reader, query, { roster });

			await expect.element(select).toBeEnabled();
			await vi.waitFor(() => expect(optionsOf(select)).toEqual(options));
			expect(saidBy(select)).toBe(said);
		});
	});
});
// jscpd:ignore-end
