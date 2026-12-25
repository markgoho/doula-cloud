import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { onCallScreen } from '#testing/onCallSection.js';
import type { EngagementSummary } from '#lib/engagementDetail.js';
import { noteWrite } from '#lib/heldReads.svelte.js';
import type { EngagementOnCall } from '#lib/onCall.js';
import { jsonResponse } from '#lib/testResponse.js';
import { EngagementFacts } from './engagementFacts.svelte.js';
import { OnCallSection, type OnCallScreen } from './onCallSection.svelte.js';
import { detail, onCallPanel } from './page.fixture.js';
import { sent, settle } from '#testing/sectionCalls.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

const base = '/api/practices/practice-1/engagements/engagement-1';

const active: EngagementSummary = {
	...detail,
	status: 'active',
	kind: 'birth',
	birthOutcome: undefined,
	pregnancyEndedOn: undefined,
	dueDate: '2026-12-01',
	tonight: undefined,
	onCallWindow: undefined,
	doulas: [{ staffId: 'staff-1', name: 'Priya Raman', openVisits: 0 }],
	canAddDoulas: true,
	canAttachSelf: false
};

const quiet: EngagementOnCall = {
	...onCallPanel,
	window: { start: '2026-11-01', end: '2026-12-15' },
	tonight: { holders: [{ staffId: 'staff-1', name: 'Priya Raman' }], isNobody: false },
	gaps: []
};

const nobody: EngagementOnCall = {
	...quiet,
	tonight: { holders: [], isNobody: true },
	gaps: [
		{
			id: 'gap-9',
			engagementId: 'engagement-1',
			staffId: 'staff-1',
			staffName: 'Priya Raman',
			startsAt: '2026-11-14T10:00:00Z',
			endsAt: '2026-11-15T10:00:00Z'
		}
	]
};

interface SetupOptions {
	engagement?: Partial<EngagementSummary>;
	answer?: () => Response | Promise<Response>;
	screen?: Partial<OnCallScreen>;
}

function setup({ engagement, answer = () => jsonResponse(quiet), screen }: SetupOptions = {}) {
	apiFetchWithSession.mockImplementation(async () => answer());
	const current = { ...active, ...engagement };
	const facts = new EngagementFacts(
		() => current,
		() => Promise.resolve(current)
	);
	const say = vi.fn();
	const putDoulaOn = vi.fn();
	const giveDueDate = vi.fn();
	const section = new OnCallSection(
		onCallScreen({ facts, canGiveDueDate: () => true, giveDueDate, putDoulaOn, say, ...screen })
	);
	return { section, facts, say, putDoulaOn, giveDueDate };
}

async function returned() {
	await setup().section.load();
	const answer = Promise.withResolvers<Response>();
	const { section } = setup({ answer: () => answer.promise });
	await section.load();
	return { section, answer };
}

// jscpd:ignore-start -- the frozen clock each on-call spec sets for itself
beforeEach(() => {
	apiFetchWithSession.mockReset();
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-11-14T15:00:00Z'));
});

afterEach(() => {
	vi.useRealTimers();
});
// jscpd:ignore-end

describe('OnCallSection reads', () => {
	it('reads the panel and says who holds the birth tonight', async () => {
		const { section } = setup();
		expect(section.panel).toBeUndefined();

		await section.load();

		expect(sent()).toEqual([['GET', `${base}/on-call`, undefined]]);
		expect(section.panel).toEqual(quiet);
		expect(section.line).toEqual({ words: 'Priya Raman tonight' });
		expect(section.leadsWithGap).toBe(false);
	});

	it('is read again when a write on the record makes it stale', async () => {
		const { facts } = setup();

		await facts.changed('onCallChanged');

		expect(sent()).toEqual([['GET', `${base}/on-call`, undefined]]);
	});

	it('says it could not be read, and keeps saying so until a retry lands', async () => {
		const { section } = setup({ answer: () => jsonResponse('gone', 404) });
		await section.load();
		expect(section.isUnread).toBe(true);
		expect(section.line).toMatchObject({ words: 'Could not be read' });

		const retry = Promise.withResolvers<Response>();
		apiFetchWithSession.mockImplementation(() => retry.promise);
		const reading = section.load();
		expect(section.isUnread).toBe(true);

		retry.resolve(jsonResponse(quiet));
		await reading;

		expect(section.isUnread).toBe(false);
		expect(section.panel).toEqual(quiet);
	});

	it('draws the panel it last read while the new read is out, then the new one', async () => {
		const { section, answer } = await returned();
		expect(section.panel).toEqual(quiet);

		answer.resolve(jsonResponse(nobody));
		await vi.waitFor(() => expect(section.panel).toEqual(nobody));
	});

	it('drops the answer to a read a write overtook', async () => {
		const { section, answer } = await returned();

		noteWrite(`${base}/coverage-gaps`);
		answer.resolve(jsonResponse(nobody));
		await settle();

		expect(section.panel).toEqual(quiet);
	});

	it('keeps the held panel when the refresh fails, and says it could not be read when it is refused', async () => {
		await setup().section.load();
		const failing = setup({ answer: () => jsonResponse('down', 500) }).section;
		await failing.load();
		await settle();
		expect(failing.panel).toEqual(quiet);
		expect(failing.isUnread).toBe(false);

		const refused = setup({ answer: () => jsonResponse('no', 403) }).section;
		await refused.load();
		await vi.waitFor(() => expect(refused.isUnread).toBe(true));
	});
});

describe('OnCallSection line and gap', () => {
	it('leads the record with a gap nobody covers', async () => {
		const { section } = setup({ answer: () => jsonResponse(nobody) });

		await section.load();

		expect(section.line).toMatchObject({ words: 'Nobody on call', tone: 'warning' });
		expect(section.leadsWithGap).toBe(true);
		expect(section.gapHeading).toBe('Nobody on call');
		expect(section.gapWhen).toBe('Until Sun Nov 15, 5:00am');
		expect(section.gap).toMatchObject({ clientName: active.clientDisplayName, onCall: nobody });
	});

	it('leads with the gap from the Engagement alone while the panel is out', () => {
		const { section } = setup({ engagement: { doulas: [] } });

		expect(section.line).toMatchObject({ words: 'No Doula' });
		expect(section.leadsWithGap).toBe(true);
		expect(section.gapHeading).toBe('No Doula');
		expect(section.gap).toBeUndefined();
	});

	it('says the day on call starts while it is still to come', () => {
		const { section } = setup({ engagement: { onCallWindow: { from: '2026-12-01', to: '2026-12-15' } } });

		expect(section.line).toEqual({ words: 'Starts Dec 1' });
	});

	it.each([
		[{ kind: 'postpartum' as const }, 'Postpartum care has no on-call days.', 'No on-call days'],
		[{ status: 'completed' as const }, 'On call has ended.', 'Ended'],
		[{ birthOutcome: 'live_birth' as const, pregnancyEndedOn: '2026-11-02' }, 'On call ended on Nov 2, 2026.', 'Ended Nov 2']
	])('has ended for %o', (engagement, words, line) => {
		const { section } = setup({ engagement });

		expect(section.isEnded).toBe(true);
		expect(section.endedWords).toBe(words);
		expect(section.line).toEqual({ words: line });
		expect(section.leadsWithGap).toBe(false);
	});

	it('goes on after nobody learned how the pregnancy ended, with no due date to mark, until care ends', () => {
		const { section } = setup({ engagement: { birthOutcome: 'unknown' } });

		expect(section.isEnded).toBe(false);
		expect(section.dueDate).toBeUndefined();
		expect(setup({ engagement: { birthOutcome: 'unknown', status: 'completed' } }).section.isEnded).toBe(true);
	});

	it('says who and when under a drawer, and nothing once the pregnancy has ended or with no due date', () => {
		expect(setup().section.description).toBe('37 weeks, due Dec 1');
		expect(setup({ engagement: { dueDate: '2027-12-01' } }).section.description).toBe('Due Dec 1, 2027');
		expect(setup({ engagement: { dueDate: undefined } }).section.description).toBe('');
		expect(setup({ engagement: { birthOutcome: 'loss' } }).section.description).toBe('');
	});

	it.each([
		[{ doulas: [] }, false, '', true],
		[{ doulas: [], canAttachSelf: true }, false, 'Add yourself', true],
		[{ doulas: [] }, true, 'Add a Doula', true],
		[{}, true, '', false]
	])('words the act that puts a Doula on: %o, asked %s', (engagement, isAsked, words, isWanted) => {
		const { section } = setup({ engagement, screen: { isAttachQuestion: () => isAsked } });

		expect(section.putDoulaOnWords).toBe(words);
		expect(section.isDoulaWanted).toBe(isWanted);
	});

	it('hands the screen the acts it owns', () => {
		const { section, giveDueDate, putDoulaOn } = setup();
		const press = new MouseEvent('click');

		section.giveDueDate();
		section.putDoulaOn(press);

		expect(section.canGiveDueDate).toBe(true);
		expect(giveDueDate).toHaveBeenCalledOnce();
		expect(putDoulaOn).toHaveBeenCalledWith(press);
	});
});

describe('OnCallSection writes', () => {
	const draft = { staffId: 'staff-1', startsAt: '2026-11-20T10:00:00Z', endsAt: '2026-11-21T10:00:00Z' };

	it('sends each write and reads nothing until told the panel changed', async () => {
		const { section } = setup();

		await section.recordGap(draft);
		await section.recordGap(draft, 'gap-9');
		await section.removeGap('gap-9');

		expect(sent()).toEqual([
			['POST', `${base}/coverage-gaps`, draft],
			['PUT', `${base}/coverage-gaps/gap-9`, draft],
			['DELETE', `${base}/coverage-gaps/gap-9`, undefined]
		]);

		apiFetchWithSession.mockClear();
		await section.changed();

		expect(defined(sent()[0])).toEqual(['GET', `${base}/on-call`, undefined]);
	});

	it('throws the refusal of a write it could not make', async () => {
		const { section } = setup({ answer: () => jsonResponse({ code: 'permission_denied', message: 'Not yours.' }, 403) });

		await expect(section.removeGap('gap-9')).rejects.toThrow('Not yours.');
	});

	it('says who was put on, and reads the panel again', async () => {
		const { section, say } = setup();

		await section.coverDone('Dana Ortiz is on call.');

		expect(say).toHaveBeenCalledWith('Dana Ortiz is on call.');
		expect(sent().map(([, path]) => path)).toContain(`${base}/on-call`);
	});
});
