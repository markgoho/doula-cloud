import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { apiFetch } from './api.js';
import UnsentAtSignOut from './components/UnsentAtSignOut.svelte';
import { forgetSignal, noteNoSignal, noteSignal } from './signalState.svelte.js';
import { isLeavingUnsent } from './unsentAtSignOut.svelte.js';
import { forgetUnsentWrites, unsentState } from './unsentWrites.svelte.js';
import { PRACTICE, allowed, emptyDevice, expireSecret, signedInWith } from '#testing/deviceStore.js';

async function writeOffline(...bodies: string[]) {
	noteNoSignal();
	for (const body of bodies) {
		await apiFetch(`/api/practices/${PRACTICE}/engagements/e-1/messages`, { method: 'POST', body: JSON.stringify({ body }) });
	}
}

beforeEach(async () => {
	await emptyDevice();
	await signedInWith(allowed('staff-1', 'e-1'));
	await render(UnsentAtSignOut);
});

afterEach(async () => {
	vi.restoreAllMocks();
	forgetSignal();
	forgetUnsentWrites();
	await emptyDevice();
});

describe('isLeavingUnsent', () => {
	it('asks nothing with nothing to send, or with no Staff session on the device', async () => {
		expect(await isLeavingUnsent()).toBe(true);
		expireSecret();
		expect(await isLeavingUnsent()).toBe(true);
	});

	it('sends what it can and asks nothing once all of it is sent', async () => {
		await writeOffline('On my way');
		noteSignal();
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ messageId: 'm-1' }));
		expect(await isLeavingUnsent()).toBe(true);
	});

	it('says how many are not sent, and stays signed in', async () => {
		await writeOffline('On my way', 'Two minutes');
		const leaving = isLeavingUnsent();

		await expect.element(page.getByRole('heading', { name: '2 not sent yet' })).toBeVisible();
		await expect.element(page.getByText('Signing out deletes them.')).toBeVisible();
		await page.getByRole('button', { name: 'Stay signed in' }).click();

		expect(await leaving).toBe(false);
		expect(unsentState.count).toBe(2);
		expect(page.getByRole('dialog').elements()).toHaveLength(0);
	});

	it('goes on when the choice is to delete it', async () => {
		await writeOffline('On my way');
		const leaving = isLeavingUnsent();
		await page.getByRole('button', { name: 'Delete it and sign out' }).click();
		expect(await leaving).toBe(true);
	});
});
