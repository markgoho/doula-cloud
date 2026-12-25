import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { apiFetch } from '#lib/api.js';
import { lengthWords } from '#lib/hours.js';
import { noteNoSignal, noteSignal } from '#lib/signalState.svelte.js';
import { didSendUnsent, unsentState } from '#lib/unsentWrites.svelte.js';
import '#lib/styles/app.css';
import { toPageState } from '../../../routeFixture.js';
import { PRACTICE, allowed, emptyDevice, signedInWith } from '#testing/deviceStore.js';
import { endOffline } from '#testing/offlineEnd.js';
import { pageState } from '#testing/routePage.js';
import Page from './+page.svelte';
import Screen from './NotSentScreen.svelte';
import { fixture } from './page.fixture.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const CARE = `/api/practices/${PRACTICE}/engagements/e-1`;
const VISIT = { visitId: 'v-1', scheduledAt: '2026-11-13T15:00:00Z' };

/**
The service: `take` answers each write, and the two reads that name the care are answered.
*/
function service(take: (body: Record<string, unknown>) => Response) {
	const taken: Record<string, unknown>[] = [];
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
		if (input === CARE) return Response.json({ clientDisplayName: 'Orla Quillfeather' });
		if (input === `${CARE}/visits` && (init?.method ?? 'GET') === 'GET') return Response.json({ upcoming: [], items: [VISIT], hasMore: false });
		const body = JSON.parse(init!.body as string) as Record<string, unknown>;
		taken.push(body);
		return take(body);
	});
	return taken;
}

const write = (path: string, method: string, body: object) => apiFetch(`${CARE}${path}`, { method, body: JSON.stringify(body) });
const changed = () => Response.json({ code: 'CHANGED_SINCE', message: 'changed', now: { notes: 'Theirs' } }, { status: 409 });

async function notesChangedBySomeoneElse() {
	noteNoSignal();
	await write('/visits/v-1/notes', 'PATCH', { notes: 'Mine', was: {} });
	noteSignal();
	service(changed);
	await didSendUnsent(apiFetch);
	await render(Page);
}

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-14T15:00:00Z') });
	await emptyDevice();
	await signedInWith(allowed('staff-1', 'e-1'));
});

afterEach(endOffline);

describe('Not sent yet', () => {
	it('says when there is nothing', async () => {
		await render(Page);
		await expect.element(page.getByText('Everything is sent.')).toBeVisible();
	});

	it('names the Client and the Visit, and shows both versions of what changed', async () => {
		await notesChangedBySomeoneElse();

		await expect.element(page.getByRole('link', { name: 'Orla Quillfeather' })).toHaveAttribute('href', '/practices/practice-1/engagements/e-1');
		await expect.element(page.getByText('This changed while you were offline')).toBeVisible();
		for (const words of ['Fri Nov 13, 10:00am', 'Mine', 'Theirs']) await expect.element(page.getByText(words, { exact: true })).toBeVisible();
	});

	it('saves the one that is picked', async () => {
		await notesChangedBySomeoneElse();
		const taken = service(() => Response.json({}));

		await page.getByRole('button', { name: 'Save yours: Visit notes, Orla Quillfeather' }).click();

		await expect.element(page.getByRole('status')).toHaveTextContent('Saved');
		expect(taken).toEqual([{ notes: 'Mine', was: { notes: 'Theirs' } }]);
		await expect.element(page.getByText('Everything is sent.')).toBeVisible();
	});

	it('says nothing is saved where it changed once more', async () => {
		await notesChangedBySomeoneElse();
		const taken = service(changed);
		await page.getByRole('button', { name: /^Save yours/ }).click();
		await vi.waitFor(() => expect(taken).toHaveLength(1));
		await expect.element(page.getByText('This changed while you were offline')).toBeVisible();
		await expect.element(page.getByText('Saved', { exact: true })).not.toBeInTheDocument();
	});

	it('leaves what is there', async () => {
		await notesChangedBySomeoneElse();
		const taken = service(changed);
		await page.getByRole('button', { name: /^Keep what is there/ }).click();
		await expect.element(page.getByRole('status')).toHaveTextContent('Kept what is there');
		expect(taken).toEqual([]);
		expect(unsentState.count).toBe(0);
	});

	it('deletes one that waits, once that is confirmed', async () => {
		noteNoSignal();
		vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
		await write('/messages', 'POST', { body: 'On my way' });
		await render(Page);
		await expect.element(page.getByRole('link', { name: 'A Client' })).toBeVisible();
		await expect.element(page.getByText('On my way')).toBeVisible();

		await page.getByRole('button', { name: /^Delete: Message/ }).click();
		await page.getByRole('button', { name: 'Cancel' }).click();
		expect(unsentState.count).toBe(1);
		await page.getByRole('button', { name: /^Delete: Message/ }).click();
		await expect.element(page.getByText("It's only on this device.")).toBeVisible();
		await page.getByRole('button', { name: 'Delete Message', exact: true }).click();

		await expect.element(page.getByRole('status')).toHaveTextContent('Deleted');
		expect(unsentState.count).toBe(0);
	});

	it('says what each one is, and the act that settles it', async () => {
		const screen = await render(Screen, fixture.component.props as never);
		const { container } = screen;
		for (const words of [
			'New Visit', 'Fri Nov 20, 10:00am to 12:00pm', 'Visit day and time', 'You already have a Visit then', 'Visit start', 'Visit length',
			lengthWords(90), 'Visit type', 'Postpartum', 'Visit place', 'Nothing', 'May have been sent already'
		]) expect(container.textContent).toContain(words);
		await expect.element(page.getByRole('button', { name: /^Save anyway: Visit day and time/ })).toBeVisible();
		expect(page.getByRole('button', { name: /^Send again/ }).elements()).toHaveLength(2);
	});
});
