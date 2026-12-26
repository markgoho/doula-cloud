import { sentJson } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
// jscpd:ignore-start -- the route spec header and setup every settings screen spec repeats over its own fixture
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { asDoula, fixture, setting } from './page.fixture.js';
import '#lib/styles/app.css';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const path = '/api/practices/practice-1/care-length';
const birth = () => testPage.getByRole('textbox', { name: 'Birth care' });
const postpartum = () => testPage.getByRole('textbox', { name: 'Postpartum care' });
const save = () => testPage.getByRole('button', { name: 'Save' }).click();

beforeEach(() => {
	apiFetchWithSession.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

// jscpd:ignore-end

async function setup(loaded: Response = jsonResponse(setting)) {
	apiFetchWithSession.mockResolvedValueOnce(loaded);
	await render(Page, {});
	await expect.element(birth()).toHaveValue('6');
}

describe('the Length of care screen', () => {
	it('opens on the weeks for each kind of care, and says who changed them', async () => {
		await setup();

		await expect.element(postpartum()).toHaveValue('26');
		await expect.element(birth()).toHaveAccessibleDescription('After the birth');
		await expect.element(testPage.getByText(/Last changed by Marguerite Ashworth-Delacroix-Whitfield/)).toBeVisible();
	});

	it('sends both together, says it saved, and drops that once a box is edited', async () => {
		await setup(jsonResponse({ birthWeeks: 6, postpartumWeeks: 12 }));
		await birth().fill('8');
		apiFetchWithSession.mockResolvedValue(jsonResponse({ ...setting, birthWeeks: 8 }));
		await save();

		await expect.element(testPage.getByText('Length of care saved.')).toBeVisible();
		const [sentPath, init] = defined(apiFetchWithSession.mock.calls[1]);
		expect(sentPath).toBe(path);
		expect(sentJson(init)).toEqual({ birthWeeks: 8, postpartumWeeks: 12 });

		await postpartum().fill('10');
		await expect.element(testPage.getByText('Length of care saved.')).not.toBeInTheDocument();
	});

	it('names each box that is not 1 to 52 weeks, and sends nothing', async () => {
		await setup();
		await birth().fill('0');
		await postpartum().fill('53');
		await save();

		await expect.element(birth()).toBeInvalid();
		await expect.element(postpartum()).toBeInvalid();
		expect(testPage.getByRole('link', { name: /^Enter the weeks for (birth|postpartum) care, from 1 to 52$/ }).elements()).toHaveLength(2);
		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
	});

	// jscpd:ignore-start -- the check every settings screen makes for a Doula
	it('draws a notice and reads nothing for a Doula', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asDoula }));
		await render(Page, {});

		await expect.element(testPage.getByText('Only a Practice Owner or Admin can see or change the length of care.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Save' })).not.toBeInTheDocument();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
	// jscpd:ignore-end
});
