import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { RecommendationAsked } from '#lib/writtenRecommendation.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import WrittenRecommendation from './WrittenRecommendation.svelte';
import '#lib/styles/app.css';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const holds = ["The Client's first and last name", "The practitioner's signature"];
const onRecord = {
	recommendationId: 'recommendation-1',
	practitionerName: 'Rosa Diaz',
	licenseNumber: '123456',
	signedOn: '2027-06-08',
	recordedByName: 'Priya Raman',
	recordedAt: '2027-06-11T15:00:00Z'
};
const button = (name: string) => page.getByRole('button', { name });
const link = (name: string) => page.getByRole('link', { name });
const name = page.getByLabelText("Practitioner's first and last name");
const license = page.getByLabelText("Practitioner's license number");
const day = page.getByLabelText('Day it was signed');

async function setup(asked: Partial<RecommendationAsked> = {}, answer = jsonResponse(onRecord, 201)) {
	apiFetchWithSession.mockResolvedValue(answer);
	const onRecorded = vi.fn<() => void>();
	await render(WrittenRecommendation, {
		asked: { payerName: 'New York Medicaid', holds, standingOrder: { lastDay: '2027-06-09', coversToday: true }, ...asked },
		zone: 'America/New_York',
		practiceId: 'practice-1',
		clientId: 'client-1',
		canRecord: true,
		onRecorded
	});
	return onRecorded;
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('A written recommendation on a Client record (#4201)', () => {
	it('shows the standing order, says what the paper has on it, and saves what it says', async () => {
		const onRecorded = await setup();
		await expect.element(page.getByText('Through Jun 9, 2027')).toBeVisible();

		await button('Add written recommendation').click();
		await expect.element(page.getByText('New York Medicaid asks for these on the paper:')).toBeVisible();
		await expect.element(page.getByText(holds[1]!)).toBeVisible();
		await name.fill('Rosa Diaz');
		await license.fill('123456');
		await day.fill('2027-06-08');
		await button('Save written recommendation').click();

		await expect.element(page.getByText('Written recommendation saved.')).toBeVisible();
		expect(onRecorded).toHaveBeenCalledOnce();
		const [path, init] = apiFetchWithSession.mock.calls[0]!;
		expect(path).toBe('/api/practices/practice-1/clients/client-1/written-recommendations');
		expect(JSON.parse(init!.body as string)).toEqual({ practitionerName: 'Rosa Diaz', licenseNumber: '123456', signedOn: '2027-06-08' });
	});

	it('shows who signed it and who recorded it after the order has ended, and opens a change on those', async () => {
		await setup({ onRecord, standingOrder: { lastDay: '2027-06-09', coversToday: false } });
		await expect.element(page.getByText('Rosa Diaz')).toBeVisible();
		await expect.element(page.getByText('Jun 8, 2027')).toBeVisible();
		await expect.element(page.getByText('Priya Raman, Jun 11, 2027')).toBeVisible();
		await expect.element(page.getByText('Ended Jun 9, 2027')).toBeVisible();

		await button('Change written recommendation').click();
		await expect.element(name).toHaveValue('Rosa Diaz');
		await expect.element(license).toHaveValue('123456');
		await expect.element(day).toHaveValue('2027-06-08');
	});

	it('names each blank answer, then the reason the server gives', async () => {
		const future = 'The day it was signed must be today or in the past';
		await setup({}, jsonResponse({ code: 'invalid_argument', message: future, details: { signedOn: future } }, 400));
		await button('Add written recommendation').click();
		await button('Save written recommendation').click();
		await expect.element(link("Enter the practitioner's first and last name")).toBeVisible();
		await expect.element(link("Enter the practitioner's license number")).toBeVisible();
		await expect.element(link('Enter the day it was signed')).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();

		await name.fill('Rosa Diaz');
		await license.fill('123456');
		await day.fill('2099-01-04');
		await button('Save written recommendation').click();
		await expect.element(link(future)).toBeVisible();
	});

	it('names no payer and no order where none asks', async () => {
		await setup({ payerName: undefined, holds: [], standingOrder: undefined, onRecord });
		await expect.element(page.getByText('Rosa Diaz')).toBeVisible();
		await expect.element(page.getByText('Standing order')).not.toBeInTheDocument();
	});
});
