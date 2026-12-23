import { describe, expect, it, vi } from 'vitest';
import { RefusalError } from './formErrors.js';
import { PortalEndConsent } from './portalEndConsent.svelte.js';

const refusal = new RefusalError('Saving ends that access.', undefined, 409, 'PORTAL_ACCESS_WOULD_END');

const refusedOnce = () =>
	vi.fn(async (isEndConfirmed: boolean) => {
		if (!isEndConfirmed) throw refusal;
		return 'saved';
	});

async function asked() {
	const consent = new PortalEndConsent();
	const send = refusedOnce();
	const result = consent.run(send);
	await vi.waitFor(() => expect(consent.open).toBe(true));
	return { consent, send, result };
}

describe('PortalEndConsent', () => {
	it('sends once when nothing would end', async () => {
		const send = vi.fn(async () => 'saved');

		await expect(new PortalEndConsent().run(send)).resolves.toBe('saved');
		expect(send).toHaveBeenCalledExactlyOnceWith(false);
	});

	it('asks, then sends again confirmed', async () => {
		const { consent, send, result } = await asked();
		expect(consent.message).toBe('Saving ends that access.');
		consent.confirm();
		consent.open = false;

		await expect(result).resolves.toBe('saved');
		expect(send).toHaveBeenLastCalledWith(true);
	});

	it('opens without answering', () => {
		const consent = new PortalEndConsent();
		consent.open = true;

		expect(consent.open).toBe(true);
	});

	it('saves nothing when the dialog is closed', async () => {
		const { consent, send, result } = await asked();
		consent.open = false;

		await expect(result).resolves.toBeUndefined();
		expect(send).toHaveBeenCalledOnce();
	});

	it('passes on every other failure', async () => {
		const failure = new Error('Failed to fetch');

		await expect(new PortalEndConsent().run(() => Promise.reject(failure))).rejects.toBe(failure);
	});
});
