import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { StaffVisitRequest } from '#lib/staffVisitRequest.js';
import VisitRequestCards from './VisitRequestCards.svelte';
import '#lib/styles/app.css';

const nextFrame = () =>
	new Promise((resolve) => {
		requestAnimationFrame(resolve);
	});

const quinn: StaffVisitRequest = {
	id: 'r1',
	engagementId: 'e1',
	clientId: 'c1',
	clientName: 'Quinn Bishop',
	days: ['2026-12-18', '2026-12-21', '2026-12-22'],
	timesOfDay: ['morning'],
	note: 'Could we go over the birth plan again?',
	requestedAt: '2026-12-14T15:00:00Z',
	doulas: [{ staffId: 's1', name: 'Priya Raman' }]
};
const bare: StaffVisitRequest = { ...quinn, id: 'r2', engagementId: 'e2', clientName: 'Jordan Client', note: '', timesOfDay: [], doulas: [] };

async function setup(options: { hasManyDoulas?: boolean; canAdd?: boolean; recordHref?: (request: StaffVisitRequest) => string } = {}) {
	const onAdd = vi.fn();
	const onReply = vi.fn();
	await render(VisitRequestCards, { requests: [quinn, bare], canAdd: true, ...options, onAdd, onReply });
	return { onAdd, onReply };
}

describe('VisitRequestCards', () => {
	it('says who asked, for which days, and the note', async () => {
		await setup({ recordHref: (request) => `/clients/${request.clientId}` });

		await expect.element(page.getByText('Quinn Bishop')).toBeVisible();
		await expect.element(page.getByText('Fri Dec 18, Mon Dec 21 or Tue Dec 22, morning')).toBeVisible();
		await expect.element(page.getByText('Could we go over the birth plan again?')).toBeVisible();
	});

	it('leaves the name off a card on the Client\'s own page', async () => {
		await setup();

		expect(page.getByText('Quinn Bishop', { exact: true }).elements()).toHaveLength(0);
		await expect.element(page.getByText('Fri Dec 18, Mon Dec 21 or Tue Dec 22, morning')).toBeVisible();
	});

	it('shows a long note\'s first lines and reads the rest in place', async () => {
		const note = `${'We would like to talk about the birth plan, the hospital bag and who comes. '.repeat(6)}The last words.`;
		await render(VisitRequestCards, { requests: [{ ...quinn, note }], canAdd: true, onAdd: vi.fn(), onReply: vi.fn() });

		const preview = page.getByText('We would like to talk', { exact: false }).first();
		const readMore = page.getByRole('button', { name: 'Read more: Quinn Bishop' });
		await expect.element(readMore).toHaveAttribute('aria-expanded', 'false');
		expect(preview.element().scrollHeight).toBeGreaterThan(preview.element().clientHeight);
		await readMore.click();
		await expect.element(page.getByRole('button', { name: 'Show less: Quinn Bishop' })).toHaveAttribute('aria-expanded', 'true');
		expect(preview.element().scrollHeight).toBeLessThanOrEqual(preview.element().clientHeight);
		expect(readMore.elements()).toHaveLength(0);
	});

	it('offers nothing to open where a wide card shows the whole note', async () => {
		await page.viewport(1280, 640);
		const note = 'Could we go over the birth plan again, and talk about who comes to the hospital with us in January?';
		await render(VisitRequestCards, { requests: [{ ...quinn, note }], canAdd: true, onAdd: vi.fn(), onReply: vi.fn() });

		const words = page.getByText(note);
		await expect.element(words).toBeVisible();
		expect(words.element().scrollHeight).toBeLessThanOrEqual(words.element().clientHeight);
		await nextFrame();
		await nextFrame();
		expect(page.getByText('Read more').elements()).toHaveLength(0);
	});

	it('names the Doulas only where there are several', async () => {
		await setup();
		expect(page.getByText('Priya Raman').elements()).toHaveLength(0);
	});

	it('names the Doulas where there are several', async () => {
		await setup({ hasManyDoulas: true });
		await expect.element(page.getByText('Priya Raman')).toBeVisible();
	});

	it('hands the request to Add a Visit and to Reply', async () => {
		const { onAdd, onReply } = await setup();

		await page.getByRole('button', { name: 'Add a Visit for Quinn Bishop' }).click();
		await page.getByRole('button', { name: 'Reply to Jordan Client' }).click();

		expect(onAdd).toHaveBeenCalledWith(quinn);
		expect(onReply).toHaveBeenCalledWith(bare);
	});

	it('offers no Add a Visit to someone who would be refused', async () => {
		await setup({ canAdd: false });

		expect(page.getByRole('button', { name: /^Add a Visit/ }).elements()).toHaveLength(0);
		await expect.element(page.getByRole('button', { name: 'Reply to Quinn Bishop' })).toBeVisible();
	});

	it('links the name to the Client when it is given where to', async () => {
		await setup({ recordHref: (request) => `/clients/${request.clientId}` });

		await expect.element(page.getByRole('link', { name: 'Quinn Bishop' })).toHaveAttribute('href', '/clients/c1');
	});
});
