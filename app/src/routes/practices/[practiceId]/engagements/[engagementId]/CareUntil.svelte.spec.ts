import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { sentJson } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
import '#lib/styles/app.css';
import CareUntil from './CareUntil.svelte';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const given = {
	reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
	careWeeks: 6,
	canChange: true,
	timeZone: 'America/New_York',
	onSaved: vi.fn()
};
const change = () => testPage.getByRole('button', { name: 'Change length of care' });
const weeks = () => testPage.getByRole('textbox', { name: 'Care after the birth' });
const save = () => testPage.getByRole('button', { name: 'Save' }).click();

beforeEach(() => {
	apiFetchWithSession.mockReset();
	given.onSaved.mockReset();
});

describe('Care until (ADR-0090)', () => {
	it('saves the weeks for this Client alone', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ careWeeks: 30 }));
		await render(CareUntil, given);
		await expect.element(testPage.getByText('Care until 6 weeks after the birth')).toBeVisible();

		await change().click();
		await expect.element(weeks()).toHaveValue('6');
		await weeks().fill('30');
		await save();

		await expect.poll(() => given.onSaved.mock.calls).toEqual([[30]]);
		const [path, init] = defined(apiFetchWithSession.mock.calls[0]);
		expect(path).toBe('/api/practices/practice-1/engagements/engagement-1/care-length');
		expect(sentJson(init)).toEqual({ careWeeks: 30 });
		await expect.element(weeks()).not.toBeInTheDocument();
	});

	it('refuses weeks outside 1 to 52, and Cancel sends nothing', async () => {
		await render(CareUntil, given);
		await change().click();
		await weeks().fill('60');
		await save();

		await expect.element(weeks()).toBeInvalid();
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(weeks()).not.toBeInTheDocument();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('says the day after the birth, with no change for someone who may not make one', async () => {
		await render(CareUntil, { ...given, canChange: false, birthOutcome: 'live_birth', pregnancyEndedOn: '2020-01-01' });

		await expect.element(testPage.getByText('Care until Feb 12, 2020')).toBeVisible();
		await expect.element(change()).not.toBeInTheDocument();
	});

	it('draws nothing where the day is not known', async () => {
		const { container } = await render(CareUntil, { ...given, birthOutcome: 'unknown' });

		expect(container.textContent.trim()).toBe('');
	});
});
