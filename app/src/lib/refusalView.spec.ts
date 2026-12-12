import { describe, expect, it, vi } from 'vitest';
import { CONNECTION_PROBLEM, RefusalError } from '#lib/formErrors.js';
import { isRefusedAnswer, refusalView, refusedAs, refusedBackToForm, refusingFetcher } from './refusalView.js';

const fieldIds = { staffId: 'who', scheduledAt: 'when' };

describe('refusalView', () => {
	it('is one forbidden message, and no summary, for a 403', () => {
		const view = refusalView(new RefusalError('Only an Owner can do that.', { staffId: 'x' }, 403), fieldIds);

		expect(view).toEqual({ forbidden: 'Only an Owner can do that.', errors: [] });
	});

	it('names each field the BFF named, in the order the form asks them', () => {
		const view = refusalView(
			new RefusalError('Check what you entered.', { scheduledAt: 'Enter a day', staffId: 'Pick a Doula' }, 400),
			fieldIds
		);

		expect(view.errors).toEqual([
			{ message: 'Pick a Doula', targetId: 'who' },
			{ message: 'Enter a day', targetId: 'when' }
		]);
	});

	it("aims the BFF's own message at the first field when it names none", () => {
		expect(refusalView(new RefusalError('Not allowed.', undefined, 400), fieldIds).errors).toEqual([
			{ message: 'Not allowed.', targetId: 'who' }
		]);
	});

	it('aims a key the form has no field for at the first field', () => {
		expect(refusalView(new RefusalError('No.', { shade: 'Unknown' }, 400), fieldIds).errors).toEqual([
			{ message: 'Unknown', targetId: 'who' }
		]);
	});

	it('leaves an entry untargeted when the form has no field to aim it at', () => {
		const view = refusalView(new RefusalError('No.', { shade: 'Unknown', tone: 'Unknown too' }, 400), {});

		expect(view.errors.map((entry) => entry.targetId)).toEqual([undefined, undefined]);
	});

	it('says the connection is the problem for a request that never arrived', () => {
		expect(refusalView(new TypeError('Failed to fetch'), fieldIds).errors).toEqual([
			{ message: CONNECTION_PROBLEM, targetId: 'who' }
		]);
	});
});

describe('isRefusedAnswer', () => {
	it.each([
		['a 400', new RefusalError('No.', undefined, 400), true],
		['a 403', new RefusalError('No.', undefined, 403), true],
		['a refusal naming a field, whatever its status', new RefusalError('No.', { email: 'No.' }, 409), true],
		['a 502 naming nothing', new RefusalError('No.', undefined, 502), false],
		['a dropped connection', new TypeError('Failed to fetch'), false]
	])('reads %s', (_case, cause, expected) => {
		expect(isRefusedAnswer(cause)).toBe(expected);
	});
});

describe('refusedAs', () => {
	it('hands a 403 to the form and returns no summary entries', () => {
		const forbidden = vi.fn();

		expect(refusedAs(fieldIds, forbidden)(new RefusalError('Only an Owner.', undefined, 403))).toEqual([]);
		expect(forbidden).toHaveBeenCalledWith('Only an Owner.');
	});

	it('returns the summary entries for a 400, and passes a list the submit built through', () => {
		const forbidden = vi.fn();
		const mapper = refusedAs(fieldIds, forbidden);

		expect(mapper(new RefusalError('No.', { staffId: 'Pick someone' }, 400))).toEqual([{ message: 'Pick someone', targetId: 'who' }]);
		expect(mapper([{ message: 'Enter a date', targetId: 'when' }])).toEqual([{ message: 'Enter a date', targetId: 'when' }]);
		expect(forbidden).not.toHaveBeenCalled();
	});
});

describe('refusedBackToForm', () => {
	it('goes back to the questions for a refused answer and keeps the field it names', () => {
		const backToForm = vi.fn();
		const mapper = refusedBackToForm(fieldIds, vi.fn(), backToForm);

		expect(mapper(new RefusalError('No.', { staffId: 'Pick someone' }, 400))).toEqual([{ message: 'Pick someone', targetId: 'who' }]);
		expect(backToForm).toHaveBeenCalledOnce();
	});

	it('stays on the check step, untargeted, for any other refusal', () => {
		const backToForm = vi.fn();
		const mapper = refusedBackToForm(fieldIds, vi.fn(), backToForm);

		expect(mapper(new RefusalError('Down.', undefined, 502))).toEqual([{ message: 'Down.' }]);
		expect(backToForm).not.toHaveBeenCalled();
	});
});

describe('refusingFetcher', () => {
	it('hands a good response through', async () => {
		const response = new Response('{}', { status: 200 });
		const fetcher = refusingFetcher(vi.fn(() => Promise.resolve(response)));

		expect(await fetcher('/x')).toBe(response);
	});

	it('throws the refusal with its status and the fields it named', async () => {
		const body = JSON.stringify({ code: 'INVALID_ARGUMENT', message: 'No.', details: { notes: 'Too long' } });
		const fetcher = refusingFetcher(vi.fn(() => Promise.resolve(new Response(body, { status: 400 }))));

		let refusal: unknown;
		try {
			await fetcher('/x');
		} catch (error) {
			refusal = error;
		}

		expect(refusal).toBeInstanceOf(RefusalError);
		expect(refusal).toMatchObject({ status: 400, message: 'No.', details: { notes: 'Too long' } });
	});
});
