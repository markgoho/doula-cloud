import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import VerificationLink from './VerificationLink.svelte';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

const send = () => page.getByRole('button', { name: 'Send a new verification link' });

describe('VerificationLink', () => {
	it('says the link is sent', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({}, 202));
		await render(VerificationLink, {});

		await send().click();

		await expect.element(page.getByText('Verification link sent')).toBeVisible();
	});

	it('says why the link could not be sent, and clears it on a retry that works', async () => {
		apiFetchWithSession.mockRejectedValueOnce(new Error('The network dropped'));
		apiFetchWithSession.mockResolvedValue(jsonResponse({}, 202));
		await render(VerificationLink, {});

		await send().click();
		await expect.element(page.getByRole('alert')).toBeVisible();
		await send().click();

		await expect.element(page.getByText('Verification link sent')).toBeVisible();
		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
	});
});
