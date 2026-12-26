import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { TelehealthConsentAsked } from '#lib/telehealthConsent.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import TelehealthConsent from './TelehealthConsent.svelte';
import '#lib/styles/app.css';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const tell = ['Video and phone are a choice, and Visits can be in person instead at any time', 'Care goes on for a Client who says no'];
const onRecord = { agreedOn: '2027-01-04', notedOn: '2027-01-05', given: 'written', recordedByName: 'Priya Raman', recordedAt: '2027-01-06T15:00:00Z' } as const;
const button = (name: string) => page.getByRole('button', { name });

async function setup(asked: Partial<TelehealthConsentAsked> = {}, answer = jsonResponse(onRecord, 201), canRecord = true) {
	apiFetchWithSession.mockResolvedValue(answer);
	const onRecorded = vi.fn<() => void>();
	await render(TelehealthConsent, {
		asked: { payerName: 'New York Medicaid', tell, ...asked },
		name: 'Persephone',
		zone: 'America/New_York',
		practiceId: 'practice-1',
		clientId: 'client-1',
		canRecord,
		onRecorded
	});
	return onRecorded;
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('Telehealth consent on a Client record (#4071)', () => {
	it('says what the payer asks the Client is told, and saves how and when consent was given', async () => {
		const onRecorded = await setup();
		await expect.element(page.getByText('None on record')).toBeVisible();

		await button('Add telehealth consent').click();
		await expect.element(page.getByText('New York Medicaid asks that Persephone is told first:')).toBeVisible();
		expect(document.activeElement?.textContent).toContain('is told first:');
		await expect.element(page.getByText(tell[1]!)).toBeVisible();
		await page.getByRole('radio', { name: 'Spoken' }).click();
		await page.getByLabelText('Day Persephone agreed').fill('2027-01-04');
		await expect.element(page.getByText('A note on paper counts.')).toBeVisible();
		await page.getByLabelText('Day it was first written down').fill('2027-01-05');
		await button('Save telehealth consent').click();

		await expect.element(page.getByText('Telehealth consent saved.')).toBeVisible();
		expect(onRecorded).toHaveBeenCalledOnce();
		const [path, init] = apiFetchWithSession.mock.calls[0]!;
		expect(path).toBe('/api/practices/practice-1/clients/client-1/telehealth-consents');
		expect(JSON.parse(init!.body as string)).toEqual({ agreedOn: '2027-01-04', notedOn: '2027-01-05', given: 'spoken' });
	});

	it('shows how and when it was given, and who recorded it, and opens a change on those', async () => {
		await setup({ onRecord });
		await expect.element(page.getByText('In writing, Jan 4, 2027')).toBeVisible();
		await expect.element(page.getByText('Jan 5, 2027', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Priya Raman, Jan 6, 2027')).toBeVisible();

		await button('Change telehealth consent').click();
		await expect.element(page.getByRole('radio', { name: 'In writing' })).toBeChecked();
		await expect.element(page.getByLabelText('Day Persephone agreed')).toHaveValue('2027-01-04');
		await expect.element(page.getByLabelText('Day it was first written down')).toHaveValue('2027-01-05');

		await button('Cancel').click();
		await expect.element(button('Change telehealth consent')).toHaveFocus();
	});

	it('names each blank answer, then the reason the server gives', async () => {
		await setup({}, jsonResponse({ code: 'invalid_argument', message: 'The day consent was given must be today or in the past', details: { agreedOn: 'The day consent was given must be today or in the past' } }, 400));
		await button('Add telehealth consent').click();
		await button('Save telehealth consent').click();
		await expect.element(page.getByRole('link', { name: 'Choose how consent was given' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Enter the day consent was given' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Enter the day it was first written down' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();

		await page.getByRole('radio', { name: 'In writing' }).click();
		await page.getByLabelText('Day Persephone agreed').fill('2099-01-04');
		await page.getByLabelText('Day it was first written down').fill('2099-01-04');
		await button('Save telehealth consent').click();
		await expect.element(page.getByRole('link', { name: 'The day consent was given must be today or in the past' })).toBeVisible();
	});

	it('offers nothing to change on a closed record, and no list where no payer asks', async () => {
		await setup({ payerName: undefined, tell: [], onRecord }, undefined, false);
		await expect.element(page.getByText('In writing, Jan 4, 2027')).toBeVisible();
		await expect.element(button('Change telehealth consent')).not.toBeInTheDocument();
	});

	it('draws no empty list in the form where no payer asks', async () => {
		await setup({ payerName: undefined, tell: [], onRecord });
		await button('Change telehealth consent').click();
		await expect.element(page.getByText('asks that')).not.toBeInTheDocument();
	});
});
