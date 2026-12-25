import { beforeEach, describe, expect, it, vi } from 'vitest';
import { noteWrite } from '#lib/heldReads.svelte.js';
import { SERVICE_PROBLEM, RefusalError } from '#lib/formErrors.js';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { defined } from '#testing/defined.js';
import { planOf, planSetup, type PlanSetup } from '#testing/planSection.js';
import { sent, settle } from '#testing/sectionCalls.js';
import type { PlanType } from './planSection.svelte.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

const base = '/api/practices/practice-1';
const pathOf = (type: PlanType) => `${base}/engagements/engagement-1/plans/${type}`;

const carePlan = planOf('care_plan');
const birthPlan = planOf('birth_plan');
const lighting = defined(carePlan.fields.at(-1));

const submit = () => new SubmitEvent('submit', { cancelable: true });

async function loaded(type: PlanType, options?: PlanSetup) {
	const set = planSetup(type, options);
	await set.section.load();
	apiFetchWithSession.mockClear();
	return set;
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	noteWrite(`${base}/between-cases`);
});

describe('PlanSection reads', () => {
	it.each<PlanType>(['care_plan', 'birth_plan'])('asks for no %s that was never started (#2591)', async (type) => {
		const { section } = planSetup(type);
		expect(section.isRead).toBe(false);
		expect(section.line).toEqual({ pending: true });

		await section.load();

		expect(sent()).toEqual([]);
		expect(section.isRead).toBe(true);
		expect(section.isUnread).toBe(false);
		expect(section.instance).toBeUndefined();
		expect(section.line).toEqual({ words: 'Not started' });
	});

	it.each<PlanType>(['care_plan', 'birth_plan'])('reads a started %s and says how far it is answered', async (type) => {
		const { section } = planSetup(type, { stored: planOf(type) });

		await section.load();

		expect(sent()).toEqual([['GET', pathOf(type), undefined]]);
		expect(section.instance?.answers).toEqual({ music: 'Quiet' });
		expect(section.line).toEqual({ words: '1 of 2 answered' });
	});

	it.each([
		['postpartum' as const, 'Not for postpartum care'],
		['birth' as const, 'Not needed now']
	])('says why no Birth Plan is wanted on %s care where none is offered', async (kind, words) => {
		const { section } = planSetup('birth_plan', { engagement: { kind, offersBirthPlanToStart: false } });

		await section.load();

		expect(section.line).toEqual({ words });
	});

	it('says a plan that exists could not be read, never that it is not started, through a retry', async () => {
		const retried = Promise.withResolvers<Response>();
		let answer: Response | Promise<Response> = jsonResponse('plans are down', 500);
		const { section } = planSetup('birth_plan', { stored: birthPlan, onRead: () => answer });

		await section.load();

		expect(section.isUnread).toBe(true);
		expect(section.error).toBe(SERVICE_PROBLEM);
		expect(JSON.stringify(section.line)).toMatch(/could not be read/i);

		answer = retried.promise;
		const retrying = section.load();

		expect(section.isUnread).toBe(true);

		retried.resolve(jsonResponse(birthPlan));
		await retrying;

		expect(section.isUnread).toBe(false);
		expect(section.instance).toEqual(birthPlan);
	});

	it.each([
		['takes a newer answer that lands behind the drawn facts', false, 'Loud'],
		['keeps what is drawn, and the draft, where the answer lands behind an open form', true, 'Quiet']
	])('%s', async (_name, isFormOpen, music) => {
		await loaded('birth_plan', { stored: birthPlan });
		const answered = Promise.withResolvers<Response>();
		const { section } = planSetup('birth_plan', { stored: birthPlan, onRead: () => answered.promise });

		await section.load();
		expect(section.instance?.answers).toEqual({ music: 'Quiet' });
		if (isFormOpen) {
			section.openForm();
			section.changeAnswer('lights', 'Low');
		}
		answered.resolve(jsonResponse(planOf('birth_plan', { answers: { music: 'Loud' } })));
		await settle();

		expect(section.instance?.answers.music).toBe(music);
		expect(section.draft).toEqual(isFormOpen ? { music: 'Quiet', lights: 'Low' } : {});
	});
});

describe('PlanSection starting a plan', () => {
	it('starts a Birth Plan at its questions', async () => {
		const { section, changed } = await loaded('birth_plan', {
			onPost: () => jsonResponse(planOf('birth_plan', { answers: {} }))
		});

		await section.start();

		expect(sent()[0]).toEqual(['POST', pathOf('birth_plan'), undefined]);
		expect(section.isFormOpen).toBe(true);
		expect(section.draft).toEqual({});
		expect(changed).toHaveBeenCalledWith('planChanged');
	});

	it('starts a Care Plan on its briefing, with no form', async () => {
		const { section, changed } = await loaded('care_plan', { onPost: () => jsonResponse(carePlan) });

		await section.start();

		expect(section.instance).toEqual(carePlan);
		expect(section.isFormOpen).toBe(false);
		expect(changed).toHaveBeenCalledWith('planChanged');
	});

	it('says why a start was refused, and offers it still', async () => {
		const { section, changed } = await loaded('birth_plan', {
			onPost: () => jsonResponse('the birth outcome is recorded', 409)
		});

		await section.start();

		expect(section.error).toBe('the birth outcome is recorded');
		expect(section.isUnread).toBe(false);
		expect(section.instance).toBeUndefined();
		expect(section.isFormOpen).toBe(false);
		expect(changed).not.toHaveBeenCalled();
	});
});

// A BFF that refuses the first save over a colleague's `music`, then takes the next.
function refusesOnce(type: PlanType, theirs: Record<string, string>, sends: unknown[]) {
	return (changes: unknown) => {
		sends.push(changes);
		return sends.length === 1
			? jsonResponse({ code: 'CONFLICT', message: 'Changed.', conflicts: ['music'], answers: theirs }, 409)
			: jsonResponse(planOf(type, { answers: theirs }));
	};
}

describe('PlanSection saving one answer (#3032)', () => {
	it.each([
		['saves it', 'Low', { fieldId: 'lights', answer: 'Low' }],
		['clears one saved empty', '', { fieldId: 'music', was: 'Quiet' }]
	])('%s, as one change', async (_name, typed, change) => {
		const saved = planOf('care_plan', { answers: { music: 'Quiet', lights: 'Low' } });
		const { section, changed } = await loaded('care_plan', { stored: carePlan, onPatch: () => jsonResponse(saved) });

		section.openAnswer();
		section.changeAnswer(change.fieldId, typed);
		await expect(section.saveAnswer()).resolves.toBe(true);

		expect(sent()).toEqual([['PATCH', pathOf('care_plan'), { changes: [change] }]]);
		expect(section.instance).toEqual(saved);
		expect(changed).toHaveBeenCalledWith('planChanged');
	});

	it('hands a refusal back to the question it was about, and keeps the plan', async () => {
		const { section, changed } = await loaded('care_plan', {
			stored: carePlan,
			onPatch: () => jsonResponse('answers do not match the plan', 400)
		});

		section.openAnswer();
		section.changeAnswer(lighting.id, 'Low');
		const refusal = await section.saveAnswer();

		expect(refusal).toBeInstanceOf(RefusalError);
		expect(section.error).toBe('');
		expect(section.instance).toEqual(carePlan);
		expect(changed).not.toHaveBeenCalled();
	});

	it('keeps the words of a save that got no answer, until the question is closed', async () => {
		const { section } = await loaded('care_plan', {
			stored: carePlan,
			onPatch: () => Promise.reject(new TypeError('offline'))
		});

		section.openAnswer();
		section.changeAnswer(lighting.id, 'Low');
		await expect(section.saveAnswer()).resolves.toBe(false);
		expect(section.error).not.toBe('');

		section.closeAnswer();

		expect(section.error).toBe('');
		expect(section.instance).toEqual(carePlan);
	});
});

describe('PlanSection a Care Plan answer a colleague changed while it was open (#4214)', () => {
	const theirs = { music: 'Loud' };

	async function opened() {
		let stored = carePlan;
		const sends: unknown[] = [];
		const set = await loaded('care_plan', {
			stored: carePlan,
			onRead: () => jsonResponse(stored),
			onPatch: refusesOnce('care_plan', theirs, sends)
		});
		set.section.openAnswer();
		set.section.changeAnswer('music', 'Harp');
		const read = async () => {
			stored = planOf('care_plan', { answers: theirs });
			noteWrite(`${base}/a-colleague`);
			await set.section.load();
			await settle();
		};
		return { ...set, sends, read };
	}

	it('checks the save against what was opened, not against a read that landed since', async () => {
		const { section, sends, read } = await opened();
		await read();
		expect(section.instance?.answers).toEqual(theirs);

		await section.saveAnswer();

		expect(sends).toEqual([[{ fieldId: 'music', was: 'Quiet', answer: 'Harp' }]]);
	});

	it('keeps what was typed and names what is saved', async () => {
		const { section, changed } = await opened();

		await expect(section.saveAnswer()).resolves.toBe(false);

		expect(section.draft).toEqual({ music: 'Harp' });
		expect(section.error).toBe('');
		expect(section.instance?.answers).toEqual(theirs);
		expect(section.conflicts.map(({ field, saved }) => [field.id, saved])).toEqual([['music', 'Loud']]);
		expect(changed).not.toHaveBeenCalled();
	});

	it('replaces the saved answer on a second save', async () => {
		const { section, sends } = await opened();
		await section.saveAnswer();

		await expect(section.saveAnswer()).resolves.toBe(true);

		expect(sends[1]).toEqual([{ fieldId: 'music', was: 'Loud', answer: 'Harp' }]);
		expect(section.conflicts).toEqual([]);
	});

	it('sends no change once the saved answer is taken', async () => {
		const { section, sends } = await opened();
		await section.saveAnswer();

		section.useSaved('music');
		await section.saveAnswer();

		expect(section.draft).toEqual(theirs);
		expect(sends[1]).toEqual([]);
	});

	it('drops the refusal and reads the plan again when the question is closed', async () => {
		const { section } = await opened();
		await section.saveAnswer();
		apiFetchWithSession.mockClear();

		section.closeAnswer();
		await settle();

		expect(section.conflicts).toEqual([]);
		expect(sent()).toEqual([['GET', pathOf('care_plan'), undefined]]);
	});
});

describe('PlanSection the Birth Plan form', () => {
	it('edits a draft, which Cancel drops', async () => {
		const stored = planOf('birth_plan', {
			fields: [{ id: 'who', type: 'multi_select', label: 'Who', order: 0, options: ['Partner', 'Mother'] }],
			answers: { who: ['Partner'] }
		});
		const { section, acted } = await loaded('birth_plan', { stored });

		section.openForm();
		section.toggleOption('who', 'Mother');

		expect(acted.clear).toHaveBeenCalled();
		expect(section.draft).toEqual({ who: ['Partner', 'Mother'] });
		expect(section.instance?.answers).toEqual({ who: ['Partner'] });

		section.cancelForm();

		expect(section.isFormOpen).toBe(false);
		expect(section.isOpenerRefocused).toBe(true);

		section.openForm();

		expect(section.isOpenerRefocused).toBe(false);
		expect(section.draft).toEqual({ who: ['Partner'] });
	});

	it('sends the draft, closes the form, says so, then reports the change', async () => {
		const order: string[] = [];
		const { section, acted, changed } = await loaded('birth_plan', {
			stored: birthPlan,
			onPatch: () => jsonResponse(planOf('birth_plan', { answers: { music: 'Quiet', lights: 'Low' } }))
		});
		acted.say.mockImplementation(() => {
			order.push(`said with the form ${section.isFormOpen ? 'open' : 'closed'}`);
		});
		changed.mockImplementation(async () => {
			order.push('changed');
		});
		section.openForm();
		section.changeAnswer('lights', 'Low');

		await section.save(submit());

		expect(sent()).toEqual([['PATCH', pathOf('birth_plan'), { changes: [{ fieldId: 'lights', answer: 'Low' }] }]]);
		expect(acted.say).toHaveBeenCalledWith('Birth Plan saved.');
		expect(order).toEqual(['said with the form closed', 'changed']);
		expect(section.line).toEqual({ words: 'Complete' });
	});

	it('keeps the form and what was typed where the save fails', async () => {
		const { section, acted, changed } = await loaded('birth_plan', {
			stored: birthPlan,
			onPatch: () => jsonResponse('answers do not match the plan', 400)
		});
		section.openForm();
		section.changeAnswer('lights', 'Low');

		await section.save(submit());

		expect(section.error).toBe('answers do not match the plan');
		expect(section.isFormOpen).toBe(true);
		expect(section.draft).toEqual({ music: 'Quiet', lights: 'Low' });
		expect(acted.say).not.toHaveBeenCalled();
		expect(changed).not.toHaveBeenCalled();
	});
});

describe('PlanSection a save refused over another answer of the same question (#4191)', () => {
	const stored = planOf('birth_plan', {
		fields: [
			{ id: 'music', type: 'short_text', label: 'Music', order: 0 },
			{ id: 'lights', type: 'short_text', label: 'Lighting', order: 1 },
			{ id: 'room', type: 'short_text', label: 'Room', order: 2 }
		],
		answers: { music: 'Quiet', room: '4' }
	});
	const theirs = { music: 'Loud', room: '9' };

	async function refused() {
		const sends: unknown[] = [];
		const set = await loaded('birth_plan', {
			stored,
			onPatch: refusesOnce('birth_plan', theirs, sends)
		});
		set.section.openForm();
		set.section.changeAnswer('music', 'Harp');
		set.section.changeAnswer('lights', 'Low');
		await set.section.save(submit());
		return { ...set, sends };
	}

	it('keeps what was typed, names what is saved, and takes the answers left alone', async () => {
		const { section, acted, changed } = await refused();

		expect(section.isFormOpen).toBe(true);
		expect(section.error).toBe('');
		expect(section.draft).toEqual({ music: 'Harp', lights: 'Low', room: '9' });
		expect(section.conflicts.map(({ field, saved }) => [field.id, saved])).toEqual([['music', 'Loud']]);
		expect(acted.say).not.toHaveBeenCalled();
		expect(changed).not.toHaveBeenCalled();
	});

	it('saves again on purpose, against what is now saved', async () => {
		const { section, sends } = await refused();

		await section.save(submit());

		expect(sends[1]).toEqual([
			{ fieldId: 'music', was: 'Loud', answer: 'Harp' },
			{ fieldId: 'lights', answer: 'Low' }
		]);
		expect(section.conflicts).toEqual([]);
		expect(section.isFormOpen).toBe(false);
	});

	it('takes the saved answer for one question, and sends no change for it', async () => {
		const { section, sends } = await refused();

		section.useSaved('music');
		await section.save(submit());

		expect(sends[1]).toEqual([{ fieldId: 'lights', answer: 'Low' }]);
	});

	it('says an answer somebody cleared is not answered', async () => {
		const { section } = await loaded('birth_plan', {
			stored,
			onPatch: () => jsonResponse({ code: 'CONFLICT', message: 'Changed.', conflicts: ['music'], answers: {} }, 409)
		});
		section.openForm();
		section.changeAnswer('music', 'Harp');

		await section.save(submit());

		expect(section.conflicts.map(({ saved }) => saved)).toEqual(['Not answered yet']);
		section.cancelForm();
		expect(section.isFormOpen).toBe(false);
	});
});
