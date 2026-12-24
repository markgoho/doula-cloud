import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { CantdoRequest, CantdoState } from '#lib/cantDo.js';
import CantDo from './CantDo.svelte';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import '#lib/styles/app.css';

const apiFetchWithSession = vi.hoisted(() => vi.fn<(path: string, init?: RequestInit) => Promise<Response>>());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

const mine: CantdoRequest = {
	id: 'r1',
	engagementId: 'e1',
	clientName: 'Adaeze Nwosu',
	staffId: 's1',
	name: 'Priya Raman',
	reason: 'My own surgery',
	createdAt: '2026-12-23T22:20:00Z',
	openVisits: 0,
	isYours: true,
	canKeepOn: false
};
const theirs: CantdoRequest = { ...mine, isYours: false, canKeepOn: true };

const reads = { count: 0 };

async function setup(state: CantdoState, answers: Record<string, () => Response> = {}) {
	// A held read is keyed on the work, so each test reads its own.
	reads.count += 1;
	apiFetchWithSession.mockImplementation((path, init) => {
		const answer = answers[`${init?.method ?? 'GET'} ${path.split('/').at(-1)}`];
		return Promise.resolve(answer ? answer() : jsonResponse(state));
	});
	const onAnswered = vi.fn();
	await render(CantDo, { practiceId: 'p1', engagementId: `e${reads.count}`, timeZone: 'America/New_York', onAnswered });
	return { onAnswered };
}

const nothing: CantdoState = { canAsk: false, requests: [] };
const refusal = (message: string) => () => jsonResponse({ code: 'CONFLICT', message }, 409);
const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
const dialog = () => page.getByRole('dialog');

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('CantDo, for the Doula on the work', () => {
	it('asks with the reason, shows the request, and can take it straight back', async () => {
		await setup(
			{ canAsk: true, requests: [] },
			{
				'POST cant-do': () => jsonResponse({ canAsk: false, requests: [mine] }, 201),
				'DELETE cant-do': () => jsonResponse({ canAsk: true, requests: [] })
			}
		);

		await click("I can't do this one");
		await page.getByLabelText('Reason (optional)').fill('  My own surgery ');
		await dialog().getByRole('button', { name: "I can't do this one" }).click();

		await expect.element(page.getByText("You said you can't do this one")).toBeVisible();
		await expect.element(page.getByText('Asked Dec 23', { exact: false })).toBeVisible();
		const [, init] = apiFetchWithSession.mock.calls.find((call) => call[1]?.method === 'POST')!;
		expect(init!.body).toBe(JSON.stringify({ reason: 'My own surgery' }));
		await expect.element(dialog()).not.toBeInTheDocument();
		await click('Take back');
		await expect.element(page.getByText('Taken back')).toBeVisible();
	});

	it('says why a reason is refused and keeps the form open', async () => {
		await setup({ canAsk: true, requests: [] }, { 'POST cant-do': refusal('This work has completed.') });

		await click("I can't do this one");
		await page.getByLabelText('Reason (optional)').fill('My own surgery');
		await dialog().getByRole('button', { name: "I can't do this one" }).click();

		await expect.element(page.getByText('This work has completed.')).toBeVisible();
		await expect.element(dialog()).toBeVisible();
	});

	it('takes the request back', async () => {
		await setup({ canAsk: false, requests: [mine] }, { 'DELETE cant-do': () => jsonResponse({ canAsk: true, requests: [] }) });

		await click('Take back');

		await expect.element(page.getByText('Taken back')).toBeVisible();
		await expect.element(page.getByRole('button', { name: "I can't do this one" })).toBeVisible();
	});

	it('says why it could not be taken back', async () => {
		await setup({ canAsk: false, requests: [mine] }, { 'DELETE cant-do': refusal('It was already answered.') });

		await click('Take back');

		await expect.element(page.getByText('It was already answered.')).toBeVisible();
	});
});

describe('CantDo, for an Owner or an Admin', () => {
	it('keeps the Doula on and says so', async () => {
		const { onAnswered } = await setup(
			{ canAsk: false, requests: [theirs] },
			{ 'POST keep-on': () => jsonResponse(nothing) }
		);
		await expect.element(page.getByText("Priya Raman can't do this one")).toBeVisible();
		await expect.element(page.getByText('My own surgery')).toBeVisible();

		await click('Keep on');

		await vi.waitFor(() => expect(onAnswered).toHaveBeenCalledWith('Priya Raman is kept on'));
	});

	it('offers no Keep on for a contractor', async () => {
		await setup({ canAsk: false, requests: [{ ...theirs, canKeepOn: false }] });

		await expect.element(page.getByRole('button', { name: 'Remove Priya Raman' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Keep on' })).not.toBeInTheDocument();
	});

	it('removes the Doula after a confirm', async () => {
		const { onAnswered } = await setup(
			{ canAsk: false, requests: [theirs] },
			{ 'DELETE s1': () => jsonResponse({ engagementId: 'e1', doulas: [], canAttachSelf: false }) }
		);

		await click('Remove Priya Raman');
		await dialog().getByRole('button', { name: 'Remove Priya Raman' }).click();

		await vi.waitFor(() =>
			expect(onAnswered).toHaveBeenCalledWith(
				'Priya Raman is removed from this work. We emailed Priya Raman to say so.',
				{ doulas: [], canAttachSelf: false }
			)
		);
	});

	it('says why a removal was refused', async () => {
		const { onAnswered } = await setup(
			{ canAsk: false, requests: [theirs] },
			{ 'DELETE s1': refusal('This work was not found at this Practice.') }
		);

		await click('Remove Priya Raman');
		await dialog().getByRole('button', { name: 'Remove Priya Raman' }).click();

		await expect.element(page.getByText('This work was not found at this Practice.')).toBeVisible();
		expect(onAnswered).not.toHaveBeenCalled();
		await dialog().getByRole('button', { name: 'Cancel' }).click();
		await expect.element(dialog()).not.toBeInTheDocument();
	});
});

describe('CantDo, given the page\'s own read', () => {
	it('draws it without a read of its own', async () => {
		await render(CantDo, {
			practiceId: 'p1',
			engagementId: 'given',
			timeZone: 'America/New_York',
			first: () => ({ canAsk: true, requests: [] })
		});

		await expect.element(page.getByRole('button', { name: "I can't do this one" })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});

describe('CantDo, when it cannot be read', () => {
	it('says so', async () => {
		await setup(nothing, { 'GET cant-do': refusal('') });

		await expect.element(page.getByText('We could not load this.')).toBeVisible();
	});

	// The record says "No signal" once; a second line here would move the page
	// when the signal comes back.
	it('draws nothing when there was no signal', async () => {
		apiFetchWithSession.mockRejectedValue(new TypeError(CONNECTION_PROBLEM));
		await render(CantDo, { practiceId: 'p1', engagementId: 'no-signal', timeZone: 'America/New_York' });

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalled());
		await expect.element(page.getByText('We could not load this.')).not.toBeInTheDocument();
	});

});

describe('CantDo, refusals a form and a row make', () => {
	it('refuses a reason over 500 characters before it is sent', async () => {
		await setup({ canAsk: true, requests: [] });

		await click("I can't do this one");
		await page.getByLabelText('Reason (optional)').fill('word '.repeat(101));
		await dialog().getByRole('button', { name: "I can't do this one" }).click();

		await expect.element(page.getByText('Use 500 characters or fewer for the reason')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
	});

	it('says why a Doula could not be kept on, on a request with no reason', async () => {
		await setup(
			{ canAsk: false, requests: [{ ...theirs, reason: undefined }] },
			{ 'POST keep-on': refusal('That was already answered or taken back.') }
		);

		await click('Keep on');

		await expect.element(page.getByText('That was already answered or taken back.')).toBeVisible();
	});
});

describe('CantDo, the form at 320px', () => {
	it('sends a long reason with nowhere to break it', async () => {
		await page.viewport(320, 640);
		await setup({ canAsk: true, requests: [] }, { 'POST cant-do': () => jsonResponse({ canAsk: false, requests: [mine] }, 201) });

		await click("I can't do this one");
		await page.getByLabelText('Reason (optional)').fill('x'.repeat(500));
		await dialog().getByRole('button', { name: "I can't do this one" }).click();

		await expect.element(page.getByText("You said you can't do this one")).toBeVisible();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
	});
});
