import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page as testPage } from 'vitest/browser';
import type { SealedReadsPage } from '#lib/sealedReads.js';
import { jsonResponse } from '#lib/testResponse.js';
import SealedReads from './SealedReads.svelte';
import { sealedReadsPage } from './page.fixture.js';

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

async function setup(respond: (path: string) => Response = () => jsonResponse(sealedReadsPage)) {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((path: string) => Promise.resolve(respond(path)));
	await render(SealedReads, { practiceId: 'practice-1', clientId: 'client-1', zone: 'America/New_York', staffId: 'staff-1' });
	return { open: () => testPage.getByText('Who read private details', { exact: true }).click() };
}

describe('Who read private details', () => {
	it('asks for nothing until it is opened, then says who read which details', async () => {
		const { open } = await setup();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
		expect(testPage.getByRole('status', { includeHidden: true }).elements()).toHaveLength(0);

		await open();

		const own = testPage.getByRole('listitem').filter({ hasText: 'Payer: member ID, sex' });
		await expect.element(own).toHaveTextContent('You');
		await expect.element(testPage.getByRole('listitem').filter({ hasText: 'Claim to the payer' })).toHaveTextContent('DoulaCloud');
	});

	it('answers who read the member ID', async () => {
		const { open } = await setup((path) =>
			jsonResponse(path.includes('field=member_id') ? sealedReadsPage : ({ items: [], hasMore: false } satisfies SealedReadsPage))
		);
		await open();
		await expect.element(testPage.getByText('No reads recorded.')).toBeVisible();

		await testPage.getByRole('combobox', { name: 'Detail' }).selectOptions('Member ID');

		await expect.element(testPage.getByText('Payer: member ID, sex')).toBeVisible();
	});

	it('adds the next page under the first', async () => {
		const { open } = await setup((path) =>
			jsonResponse(
				path.includes('cursor=')
					? { items: [{ ...sealedReadsPage.items[0]!, id: 'older', source: 'archive', fields: ['member_id'] }], hasMore: false }
					: { ...sealedReadsPage, hasMore: true, nextCursor: 'next' }
			)
		);
		await open();

		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByText('Practice archive: member ID')).toBeVisible();
		await expect.element(testPage.getByText('Payer: member ID, sex')).toBeVisible();
	});

	it('says a failure and tries again', async () => {
		let isDown = true;
		const { open } = await setup(() => (isDown ? new Response('We could not answer', { status: 500 }) : jsonResponse(sealedReadsPage)));
		await open();
		await expect.element(testPage.getByText(SERVICE_PROBLEM)).toBeVisible();

		isDown = false;
		await testPage.getByRole('button', { name: 'Try again' }).click();

		await expect.element(testPage.getByText('Payer: member ID, sex')).toBeVisible();
	});
});
