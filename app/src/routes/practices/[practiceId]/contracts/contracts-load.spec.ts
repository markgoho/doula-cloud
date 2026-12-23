import { describe, expect, it, vi, afterEach } from 'vitest';
import { jsonResponse } from '#lib/testResponse.js';
import { loadedValue, settledRead } from '#lib/testStreamedRead.js';
import { load, type ContractsPageData } from './+page.js';

function setup(status: number, body: unknown) {
	const fetchMock = vi.fn(async (path: string) =>
		path.endsWith('/staff')
			? jsonResponse(
					{
						members: [
							{ staffId: 'staff-1', name: 'Marisol Terrazas', roles: ['doula'], employmentType: 'employee' },
							{ staffId: 'staff-2', name: 'Dee Whitlock', roles: ['admin'], employmentType: 'employee' }
						]
					},
					200
				)
			: jsonResponse(body, status)
	);
	vi.stubGlobal('fetch', fetchMock);
	return { fetchMock };
}

afterEach(() => {
	vi.unstubAllGlobals();
});

const emptyPage = { items: [], hasMore: false, total: 0 };
const asOwner = { roles: ['owner'], isContractor: false, hasOtherDoulas: true };
const asDoula = { roles: ['doula'], isContractor: false, hasOtherDoulas: true };
const asContractor = { roles: ['doula'], isContractor: true, hasOtherDoulas: true };

async function run(session: object, query = ''): Promise<ContractsPageData> {
	return (await load({
		depends: () => {},
		parent: async () => ({ session }),
		params: { practiceId: 'practice-1' },
		url: new URL(`https://example.test/practices/practice-1/contracts${query}`)
	} as Parameters<typeof load>[0])) as ContractsPageData;
}

const calledPaths = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls.map(([path]) => path as string);

describe('contracts/+page.ts load', () => {
	it('reads the first page of every group, each under its own view, and the void requests and roster for an Owner', async () => {
		const { fetchMock } = setup(200, emptyPage);

		const data = await run(asOwner);

		expect(calledPaths(fetchMock)).toEqual(
			expect.arrayContaining([
				'/api/practices/practice-1/contracts',
				'/api/practices/practice-1/contracts?view=signed',
				'/api/practices/practice-1/contracts?view=voided',
				'/api/practices/practice-1/contracts/void-requests',
				'/api/practices/practice-1/staff'
			])
		);
		await expect(loadedValue(data)).resolves.toEqual({
			groups: { 'not-signed': emptyPage, signed: emptyPage, voided: emptyPage },
			isMine: false,
			doula: ''
		});
		await expect(loadedValue({ read: data.voidRequests })).resolves.toEqual({ ...emptyPage, isMine: false, doula: '' });
		await expect(data.doulas).resolves.toEqual([{ value: 'staff-1', label: 'Marisol Terrazas' }]);
	});

	it.each([
		['an employed Doula', asDoula],
		['a contractor Doula', asContractor]
	])('makes no void requests read and no roster read for %s', async (_who, session) => {
		const { fetchMock } = setup(200, emptyPage);

		const data = await run(session);

		expect(data.voidRequests).toBeUndefined();
		await expect(data.doulas).resolves.toEqual([]);
		expect(calledPaths(fetchMock)).toEqual([
			'/api/practices/practice-1/contracts',
			'/api/practices/practice-1/contracts?view=signed',
			'/api/practices/practice-1/contracts?view=voided'
		]);
	});

	it('carries Mine and a Doula into every group read, for one who can narrow, and ignores Mine for one who cannot', async () => {
		const { fetchMock } = setup(200, emptyPage);

		const mine = await run(asDoula, '?mine=true&doula=staff-1');
		const notMine = await run(asContractor, '?mine=true');

		expect(calledPaths(fetchMock)).toEqual(
			expect.arrayContaining([
				'/api/practices/practice-1/contracts?mine=true&doula=staff-1',
				'/api/practices/practice-1/contracts?view=signed&mine=true&doula=staff-1',
				'/api/practices/practice-1/contracts?view=voided&mine=true&doula=staff-1'
			])
		);
		await expect(loadedValue(mine)).resolves.toMatchObject({ isMine: true, doula: 'staff-1' });
		await expect(loadedValue(notMine)).resolves.toMatchObject({ isMine: false });
	});

	it.each([
		['a Doula', '?doula=staff-1', { isMine: false, doula: 'staff-1' }],
		['"You"', '?mine=true', { isMine: true, doula: '' }]
	])('asks for the void requests on the care of %s, and says whose they are (#4231)', async (_who, query, narrowing) => {
		const { fetchMock } = setup(200, emptyPage);

		const data = await run({ ...asOwner, roles: ['owner', 'doula'] }, query);

		expect(calledPaths(fetchMock)).toContain(`/api/practices/practice-1/contracts/void-requests${query}`);
		await expect(loadedValue({ read: data.voidRequests })).resolves.toEqual({ ...emptyPage, ...narrowing });
	});

	it('hands a refusal to the screen rather than throwing mid-load, and leaves the other read alone', async () => {
		setup(403, { code: 'FORBIDDEN', message: 'not permitted to read this' });

		const data = await run(asOwner);

		await expect(settledRead(data)).resolves.toMatchObject({ isLoaded: false, response: { status: 403 } });
		await expect(settledRead({ read: data.voidRequests })).resolves.toMatchObject({ isLoaded: false, response: { status: 403 } });
	});

	it('answers an unreadable roster with no Doulas rather than a failed load', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async (path: string) => (path.endsWith('/staff') ? jsonResponse({}, 403) : jsonResponse(emptyPage, 200)))
		);

		const data = await run(asOwner);

		await expect(data.doulas).resolves.toEqual([]);
	});

	it('answers a roster that did not arrive with no Doulas', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async (path: string) => {
				if (path.endsWith('/staff')) throw new Error('offline');
				return jsonResponse(emptyPage, 200);
			})
		);

		const data = await run(asOwner);

		await expect(data.doulas).resolves.toEqual([]);
	});
});
