import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetchWithSession } from '#testing/apiMock.js';
import type { VisitOverlapError } from '#lib/engagementDetail.js';
import { noteWrite } from '#lib/heldReads.svelte.js';
import { jsonResponse } from '#lib/testResponse.js';
import { sent, settle } from '#testing/sectionCalls.js';
import { visitOf, visitsPath, visitsSetup, type VisitsSetup } from '#testing/visitsSection.js';
import type { VisitEdit, VisitsSection } from './visitsSection.svelte.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

const next = visitOf('coming', { scheduledAt: '2026-12-22T18:00:00Z', scheduledEndAt: '2026-12-22T19:00:00Z' });
const unscheduled = visitOf('unscheduled');
const last = visitOf('earlier', { scheduledAt: '2026-11-02T15:00:00Z', notes: 'Walked through the plan.' });
const waiting = { itemId: 'item-1', text: 'Night feeds', addedBy: 'Jordan Client', addedAt: '2026-12-17T15:00:00Z' };
const first = { upcoming: [next, unscheduled], items: [last], next, last, waitingListItems: [waiting] };

const ids = (visits: { visitId: string }[]) => visits.map((visit) => visit.visitId);

async function loaded(options: VisitsSetup = {}) {
	const set = visitsSetup({ first, ...options });
	await set.section.load();
	apiFetchWithSession.mockClear();
	return set;
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	noteWrite(`${visitsPath}/between-cases`);
});

describe('VisitsSection reads', () => {
	it('holds what the first page names, and says nothing before it lands', async () => {
		const { section } = visitsSetup({ first, engagement: { hasVisits: true } });
		expect(section.hasSettled).toBe(false);
		expect(section.line).toEqual({ pending: true });

		await section.load();

		expect(ids(section.upcoming)).toEqual(['coming', 'unscheduled']);
		expect(ids(section.before)).toEqual(['earlier']);
		expect(section.lastVisit?.visitId).toBe('earlier');
		expect(section.waitingListItems).toHaveLength(1);
		expect(section.error).toBe('');
		expect(section.line).toMatchObject({ words: expect.stringContaining('Tue Dec 22') as string });
	});

	it('says there is nothing yet for an Engagement with no Visit', async () => {
		const { section } = await loaded({ first: {} });

		expect(section.upcoming).toEqual([]);
		expect(section.waitingListItems).toEqual([]);
		expect(section.line).toEqual({ words: 'None yet' });
	});

	it('names the next Visit the read finds, though the Engagement had none when it loaded', async () => {
		const { section } = await loaded({ first: { next }, engagement: { hasVisits: false } });

		expect(section.line).toMatchObject({ words: expect.stringContaining('Tue Dec 22') as string });
	});

	it('says why there are no Visits when the first read fails', async () => {
		const { section } = visitsSetup({ answer: () => jsonResponse('the Visits are down', 500) });

		await section.load();

		expect(section.error).toBe(SERVICE_PROBLEM);
		expect(section.isOutOfDate).toBe(false);
		expect(section.line).toMatchObject({ words: 'Could not be read', tone: 'error' });
	});

	// jscpd:ignore-start -- every section spec states its own out-of-date case over its own reads
	it('keeps the Visits, marked out of date, when a later read fails, until one answers', async () => {
		let isDown = false;
		const { section } = await loaded({ answer: () => (isDown ? jsonResponse('down', 500) : undefined) });

		isDown = true;
		await section.load();

		expect(section.isOutOfDate).toBe(true);
		expect(section.error).toBe('');
		expect(ids(section.upcoming)).toEqual(['coming', 'unscheduled']);
		expect(section.line).toMatchObject({ tone: 'error' });

		isDown = false;
		await section.load();
		expect(section.isOutOfDate).toBe(false);
	});
	// jscpd:ignore-end

	it('draws what was last read at once, and reads again behind it', async () => {
		await loaded();
		const held = Promise.withResolvers<Response>();
		const { section } = visitsSetup({ answer: () => held.promise });

		await section.load();

		expect(ids(section.upcoming)).toEqual(['coming', 'unscheduled']);
		expect(ids(section.before)).toEqual(['earlier']);

		held.resolve(jsonResponse({ upcoming: [], items: [], hasMore: false }));
		await vi.waitFor(() => expect(section.upcoming).toEqual([]));
	});

	it('leaves the rows a person loaded more of when a held read lands behind them', async () => {
		const options: VisitsSetup = {
			first: { ...first, hasMore: true, nextCursor: 'c1' },
			older: () => jsonResponse({ upcoming: [], items: [visitOf('older')], hasMore: false })
		};
		await loaded(options);
		const held = Promise.withResolvers<Response>();
		let isFirst = true;
		const { section } = visitsSetup({
			...options,
			answer: (path) => {
				if (path !== visitsPath || !isFirst) return;
				isFirst = false;
				return held.promise;
			}
		});
		await section.load();
		await section.earlier.loadMore();

		held.resolve(jsonResponse({ upcoming: [], items: [], hasMore: false }));
		await settle();

		expect(ids(section.before)).toEqual(['earlier', 'older']);
	});

	it('reads the older page from the cursor, and says why when it cannot', async () => {
		let isDown = true;
		const { section } = await loaded({
			first: { ...first, hasMore: true, nextCursor: 'c1' },
			older: () =>
				isDown ? jsonResponse('the page is down', 500) : jsonResponse({ upcoming: [], items: [visitOf('older')], hasMore: false })
		});

		await section.earlier.loadMore();
		expect(section.earlier.loadMoreError).toBe('We could not load more Visits.');
		expect(ids(section.before)).toEqual(['earlier']);

		isDown = false;
		await section.earlier.loadMore();

		expect(sent().at(-1)).toEqual(['POST', `${visitsPath}/list`, { cursor: 'c1' }]);
		expect(ids(section.before)).toEqual(['earlier', 'older']);
	});

	it('reads the Visits again when a change makes them stale', async () => {
		const { section, facts, stored } = await loaded();
		stored.upcoming = [];

		await facts.changed('visitAdded');

		expect(section.upcoming).toEqual([]);
	});
});

const unchanged: VisitEdit = {
	startedAt: '',
	durationMinutes: undefined,
	type: 'prenatal',
	place: undefined,
	notes: ''
};

// As the pane runs a save inside its form: the refusal is kept there.
async function change(section: VisitsSection, edit: Partial<VisitEdit>, visit = unscheduled) {
	let refusal: unknown;
	const hasWritten = await section.change(visit, { ...unchanged, ...edit }, async (send) => {
		try {
			await send();
		} catch (error) {
			refusal = error;
		}
	});
	return { hasWritten, refusal };
}

const writes = () => sent().filter(([method]) => method !== 'GET');

describe('VisitsSection changes a Visit', () => {

	it('sends one write per field left different, then reads the Visits again', async () => {
		const { section, changed } = await loaded();

		const { hasWritten } = await change(section, {
			startedAt: '2026-12-01T09:30',
			durationMinutes: 45,
			type: 'birth',
			place: 'home',
			notes: 'First check-in went well.'
		});

		expect(hasWritten).toBe(true);
		const url = `${visitsPath}/unscheduled`;
		const was = { type: unscheduled.type };
		expect(writes()).toEqual([
			['PATCH', `${url}/timing`, { startedAt: '2026-12-01T14:30:00.000Z', durationMinutes: 45, was }],
			['PUT', `${url}/type`, { type: 'birth', was }],
			['PATCH', `${url}/place`, { place: 'home', was }],
			['PATCH', `${url}/notes`, { notes: 'First check-in went well.', was }]
		]);
		expect(changed).toHaveBeenCalledExactlyOnceWith('visitChanged');
	});

	it('clears a start and a duration that were emptied', async () => {
		const { section } = await loaded();

		await change(section, {}, visitOf('timed', { startedAt: '2026-12-01T14:30:00Z', durationMinutes: 45 }));

		expect(writes().map(([method, path]) => [method, path])).toEqual([['PATCH', `${visitsPath}/timed/timing`]]);
		expect(apiFetchWithSession.mock.calls[0]?.[1]?.body).toBe(
			'{"startedAt":null,"durationMinutes":null,"was":{"startedAt":"2026-12-01T14:30:00Z","durationMinutes":45,"type":"prenatal"}}'
		);
	});

	it('sends nothing and reads nothing again for a change that changes nothing', async () => {
		const { section, changed } = await loaded();

		const { hasWritten } = await change(section, {});

		expect(hasWritten).toBe(false);
		expect(sent()).toEqual([]);
		expect(changed).not.toHaveBeenCalled();
	});

	it('stops at a refusal and reads again what was already written', async () => {
		const { section, changed } = await loaded({
			answer: (path) => (path.endsWith('/notes') ? jsonResponse('notes are down', 500) : undefined)
		});

		const { hasWritten, refusal } = await change(section, { durationMinutes: 45, notes: 'Typed' });

		expect(refusal).toMatchObject({ message: SERVICE_PROBLEM });
		expect(hasWritten).toBe(true);
		expect(changed).toHaveBeenCalledExactlyOnceWith('visitChanged');
		expect(sent().at(-1)).toEqual(['GET', visitsPath, undefined]);
	});

	it('reads nothing again when the first write is refused', async () => {
		const { section, changed } = await loaded({
			answer: (_path, init) => (init?.method ? jsonResponse('down', 500) : undefined)
		});

		await change(section, { notes: 'Typed' });

		expect(changed).not.toHaveBeenCalled();
	});
});

describe('VisitsSection reassigns a Visit', () => {
	it('sends the Staff member, hands the form who was emailed, and reads again', async () => {
		const { section, changed } = await loaded({
			answer: (_path, init) =>
				init?.method === 'PATCH' ? jsonResponse({ visitId: 'coming', notifiedStaffIds: ['staff-2'] }) : undefined
		});
		let emailed: string[] = [];

		await section.reassign('coming', 'staff-2', async (send) => {
			emailed = await send(true);
		});

		expect(emailed).toEqual(['staff-2']);
		expect(sent()[0]).toEqual(['PATCH', `${visitsPath}/coming`, { staffId: 'staff-2', allowOverlap: true }]);
		expect(changed).toHaveBeenCalledExactlyOnceWith('visitReassigned');
	});

	it('reads nothing again when the send is refused', async () => {
		const { section, changed } = await loaded({
			answer: (_path, init) =>
				init?.method === 'PATCH'
					? jsonResponse({ code: 'VISIT_OVERLAP', message: 'Jordan Reyes already has a Visit then', overlaps: [] }, 409)
					: undefined
		});
		let refusal: VisitOverlapError | undefined;

		await section.reassign('coming', 'staff-2', async (send) => {
			try {
				await send(undefined);
			} catch (error) {
				refusal = error as VisitOverlapError;
			}
		});

		expect(refusal?.message).toBe('Jordan Reyes already has a Visit then');
		expect(changed).not.toHaveBeenCalled();
	});
});

describe('VisitsSection writes the rest', () => {
	it.each(['visitAdded', 'visitMoved'] as const)('reports %s after a drawer saved', async (made) => {
		const { section, changed } = await loaded();

		await section.saved(made);

		expect(changed).toHaveBeenCalledExactlyOnceWith(made);
	});

	it.each([
		['adds', (section: VisitsSection) => section.listActs.onAdd('Car seat'), 'POST', '/visit-list'],
		[
			'changes',
			(section: VisitsSection) => section.listActs.onChange('item-1', { text: 'Stroller', was: 'Car seat' }),
			'PUT',
			'/visit-list/item-1'
		],
		['removes', (section: VisitsSection) => section.listActs.onRemove('item-1'), 'DELETE', '/visit-list/item-1'],
		['marks done', (section: VisitsSection) => section.listActs.onMarkDone('item-1'), 'PUT', '/visit-list/item-1/done']
	])('%s an item on the list and reads again', async (_name, act, method, tail) => {
		const { section, changed } = await loaded();

		await act(section);

		expect(sent()[0]?.slice(0, 2)).toEqual([method, `${visitsPath.replace('/visits', '')}${tail}`]);
		expect(changed).toHaveBeenCalledExactlyOnceWith('visitListChanged');
	});

	it('throws a refused item and reports nothing', async () => {
		const { section, changed } = await loaded({
			answer: (_path, init) => (init?.method ? jsonResponse('down', 500) : undefined)
		});

		await expect(section.listActs.onAdd('Car seat')).rejects.toThrow(SERVICE_PROBLEM);

		expect(changed).not.toHaveBeenCalled();
	});

	it('reads again when the list had moved on', async () => {
		const { section, changed } = await loaded();

		await section.listActs.onMovedOn();

		expect(changed).toHaveBeenCalledExactlyOnceWith('visitListMovedOn');
	});
});
