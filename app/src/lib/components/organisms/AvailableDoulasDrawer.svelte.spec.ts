import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { HoleTarget } from '#lib/availableDoulas.js';
import AvailableDoulasDrawer from './AvailableDoulasDrawer.svelte';

// jscpd:ignore-start -- the style-guide page declares the same hole and Staff member, which a spec cannot import from a route
const hole: HoleTarget = {
	practiceId: 'p',
	timeZone: 'America/New_York',
	engagementId: 'casey',
	clientName: 'Casey Estrada',
	dueDate: '2026-12-16',
	start: '2026-12-24',
	end: '2026-12-30',
	kind: 'nobody',
	gapIds: []
};

const member = (staffId: string, name: string, employmentType: string) => ({
	staffId,
	name,
	email: '',
	roles: ['doula'],
	employmentType,
	workState: '',
	workStateReportedAt: '',
	hasNpi: false
});
// jscpd:ignore-end

const ok = (body: unknown) => Response.json(body, { status: 200 });

const roster = () => ({ from: hole.start, to: hole.end, today: '2026-12-15', windows: [], noWindow: [], doulas: [] });

interface SetupOptions {
	members?: unknown[];
	failRead?: boolean;
	failWrite?: boolean;
}

async function setup({ members = [member('bethany', 'Bethany Kroll', 'employee'), member('lena', 'Lena Vasquez', 'contractor')], failRead = false, failWrite = false }: SetupOptions = {}) {
	const onDone = vi.fn();
	const fetcher = vi.fn(async (path: string, init?: RequestInit) => {
		if (failRead) return new Response('{}', { status: 500 });
		if (init?.method === 'PUT' || init?.method === 'POST') {
			return failWrite ? new Response('{"message":"Refused"}', { status: 422 }) : ok({});
		}
		if (path.includes('/staff')) return ok({ members, invitations: { items: [], hasMore: false } });
		return ok({ from: hole.start, to: hole.end, today: '2026-12-15', windows: [], noWindow: [], doulas: [] });
	});
	await render(AvailableDoulasDrawer, { open: true, hole, fetcher, description: '39 weeks, due Dec 16', onDone });
	return { fetcher, onDone };
}

describe('AvailableDoulasDrawer', () => {
	it('names the Client, the days, and each Doula with one fact', async () => {
		await setup();
		await expect.element(page.getByRole('dialog', { name: 'Casey Estrada' })).toBeVisible();
		await expect.element(page.getByText('Dec 24 to Dec 30')).toBeVisible();
		await expect.element(page.getByText('Free all 7 days')).toBeVisible();
		await expect.element(page.getByText('Contractor')).toBeVisible();
	});

	it('puts an employee on call and reports it done', async () => {
		const { fetcher, onDone } = await setup();
		await page.getByRole('button', { name: 'Put on call, Bethany Kroll' }).click();
		await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
		expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('/attachments/bethany/on-call'), expect.anything());
	});

	it('says why a Doula could not be put on call, and stays open', async () => {
		await setup({ failWrite: true });
		await page.getByRole('button', { name: 'Put on call, Bethany Kroll' }).click();
		await expect.element(page.getByRole('alert')).toBeVisible();
		await expect.element(page.getByRole('dialog', { name: 'Casey Estrada' })).toBeVisible();
	});

	it('asks a contractor for a fee, then sends the Offer', async () => {
		const { fetcher, onDone } = await setup();
		await page.getByRole('button', { name: 'Send an Offer, Lena Vasquez' }).click();
		await expect.element(page.getByRole('dialog', { name: 'Send an Offer' })).toBeVisible();
		await page.getByRole('button', { name: 'Send the Offer' }).click();
		await expect.element(page.getByText('Enter a fee', { exact: true })).toBeVisible();
		await page.getByLabelText('Fee for the days').fill('0');
		await page.getByRole('button', { name: 'Send the Offer' }).click();
		await expect.element(page.getByText('Enter a fee greater than zero')).toBeVisible();
		await page.getByLabelText('Fee for the days').fill('350');
		await page.getByLabelText('Area').fill('Irondequoit');
		await page.getByRole('button', { name: 'Send the Offer' }).click();
		await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
		const post = fetcher.mock.calls.find(([, init]) => init?.method === 'POST')!;
		expect(JSON.parse(post[1]!.body as string)).toMatchObject({ staffId: 'lena', amountCents: 35_000, clientFirstInitial: 'C', clientArea: 'Irondequoit' });
	});

	it('shows a refused Offer and goes back to the list on Cancel', async () => {
		await setup({ failWrite: true });
		await page.getByRole('button', { name: 'Send an Offer, Lena Vasquez' }).click();
		await page.getByLabelText('Fee for the days').fill('350');
		await page.getByRole('button', { name: 'Send the Offer' }).click();
		await expect.element(page.getByRole('alert')).toBeVisible();
		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(page.getByRole('button', { name: 'Put on call, Bethany Kroll' })).toBeVisible();
	});

	it('draws nothing while there is no hole to fill', async () => {
		await render(AvailableDoulasDrawer, { open: true, fetcher: vi.fn() });
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it('makes the first Doula the primary choice and the rest secondary', async () => {
		await setup({ members: [member('a', 'Alpha Doula', 'employee'), member('b', 'Beta Doula', 'employee')] });
		await expect.element(page.getByRole('button', { name: 'Put on call, Alpha Doula' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Put on call, Beta Doula' })).toBeVisible();
	});

	it('keeps the list of the days asked last when an earlier read lands late', async () => {
		const answers: ((value: Response) => void)[] = [];
		const fetcher = vi.fn(() => new Promise<Response>((resolve) => {
			answers.push(resolve);
		}));
		const { rerender } = await render(AvailableDoulasDrawer, { open: true, hole, fetcher });
		await vi.waitFor(() => expect(answers.length).toBe(2));
		await rerender({ hole: { ...hole, clientName: 'Dana Pruitt' } });
		await vi.waitFor(() => expect(answers.length).toBe(4));
		for (const [index, resolve] of answers.entries()) {
			resolve(ok(index === 0 ? { members: [member('stale', 'Stale Doula', 'employee')], invitations: { items: [], hasMore: false } } : roster()));
		}
		await expect.element(page.getByRole('dialog', { name: 'Dana Pruitt' })).toBeVisible();
		await expect.element(page.getByText('Stale Doula')).not.toBeInTheDocument();
	});

	it('ignores an earlier read that failed late', async () => {
		const answers: ((value: Response) => void)[] = [];
		const fetcher = vi.fn(() => new Promise<Response>((resolve) => {
			answers.push(resolve);
		}));
		const { rerender } = await render(AvailableDoulasDrawer, { open: true, hole, fetcher });
		await vi.waitFor(() => expect(answers.length).toBe(2));
		await rerender({ hole: { ...hole, clientName: 'Dana Pruitt' } });
		await vi.waitFor(() => expect(answers.length).toBe(4));
		for (const [index, resolve] of answers.entries()) {
			resolve(index < 2 ? new Response('{}', { status: 500 }) : ok(index === 2 ? { members: [], invitations: { items: [], hasMore: false } } : roster()));
		}
		await expect.element(page.getByText('No Doula is available for these days.')).toBeVisible();
	});

	it('says when nobody is free', async () => {
		await setup({ members: [] });
		await expect.element(page.getByText('No Doula is available for these days.')).toBeVisible();
	});

	it('says when the read failed', async () => {
		await setup({ failRead: true });
		await expect.element(page.getByText('Who is available did not load.')).toBeVisible();
	});
});
