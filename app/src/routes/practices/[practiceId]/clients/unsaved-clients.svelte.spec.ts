import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { ClientDraft } from '#lib/clientDrafts.js';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { clientDrafts } from './unsavedFixture.js';
import UnsavedClients from './UnsavedClients.svelte';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const [first] = clientDrafts;

const setup = (drafts: readonly ClientDraft[] = clientDrafts) =>
	render(UnsavedClients, { practiceId: 'practice-1', drafts, timeZone: 'America/New_York' });

const dialog = () => page.getByRole('alertdialog').or(page.getByRole('dialog'));

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('the forms not saved yet (#1715)', () => {
	it('each open the form again, named by what was typed', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { name: 'Not saved yet' })).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Wilhelmina Featherstonehaugh-Abernathy-Villiers' }))
			.toHaveAttribute('href', '/practices/practice-1/clients/new/name?draft=draft-1');
		await expect.element(page.getByRole('link', { name: clientDrafts[1]!.email })).toBeVisible();
		await expect.element(page.getByText('started Oct 1, 11:00am')).toBeVisible();
	});

	it.each([
		[{ givenName: '', familyName: '', preferredName: 'Mim' }, 'Mim'],
		[{ givenName: '', familyName: '', requestName: 'Dana Whitfield' }, 'Dana Whitfield'],
		[{ givenName: '', familyName: '' }, 'No name yet']
	])('are named %o as %s', async (typed, name) => {
		await setup([{ ...first!, ...typed }]);

		await expect.element(page.getByRole('link', { name })).toBeVisible();
	});

	it('draw nothing when there is none', async () => {
		await setup([]);

		await expect.element(page.getByRole('heading', { name: 'Not saved yet' })).not.toBeInTheDocument();
	});

	it('are discarded one at a time, once that is confirmed', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ message: 'failed' }, 500)).mockResolvedValueOnce(new Response(undefined, { status: 204 }));
		await setup();

		await page.getByRole('button', { name: 'Discard the draft: Wilhelmina' }).click();
		await dialog().getByRole('button', { name: 'Discard' }).click();
		await expect.element(page.getByText("We couldn't discard the draft. Try again.")).toBeVisible();

		await dialog().getByRole('button', { name: 'Discard' }).click();
		await expect.element(page.getByText('Draft discarded')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Wilhelmina' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('link', { name: clientDrafts[1]!.email })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenLastCalledWith('/api/practices/practice-1/client-drafts/draft-1', expect.objectContaining({ method: 'DELETE' }));
	});

	it('stay when the question is left', async () => {
		await setup();

		await page.getByRole('button', { name: 'Discard the draft: Wilhelmina' }).click();
		await dialog().getByRole('button', { name: 'Cancel' }).click();

		await expect.element(page.getByRole('link', { name: 'Wilhelmina' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});
