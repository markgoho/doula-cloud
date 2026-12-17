import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import Hub from './+page.svelte';
import '#lib/styles/app.css';
import { toPageState } from '../../../../routeFixture.js';
import { askableDays, detail, fixture, visitRequest, visits } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('$app/state', () => import('#testing/routePage.js'));

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));
vi.mock('$app/navigation', () => ({ invalidate: vi.fn(() => Promise.resolve()) }));

const waiting = visitRequest.request;
const asking = { canAsk: true, askableDays };

function answer(status: number, body: unknown = {}): Response {
	return {
		ok: status < 400,
		status,
		json: () => Promise.resolve(body),
		text: () => Promise.resolve(JSON.stringify(body))
	} as Response;
}

type Handler = (method: string, body: Record<string, unknown> | undefined) => Response | Promise<Response>;

function setup(state: unknown, handler?: Handler, record: unknown = detail, visitItems: unknown[] = visits) {
	Object.assign(pageState, toPageState(fixture));
	pageState.data = { ...pageState.data, ...(record as Record<string, unknown>) };
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		const method = init?.method ?? 'GET';
		if (path.includes('/visit-request')) {
			if (method === 'GET') return Promise.resolve(answer(200, state));
			const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
			return Promise.resolve(handler?.(method, body) ?? answer(500));
		}
		if (path.includes('/activity')) return Promise.resolve(answer(200, { items: [], hasMore: false }));
		if (path.includes('/visits')) return Promise.resolve(answer(200, { items: visitItems, hasMore: false }));
		return Promise.resolve(answer(200, record));
	});
}

const days = (...picked: number[]) => picked.map((index) => askableDays[index]);

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('A Client asks for a visit', () => {
	it('offers the ask under the next visit, and asks for the days she picks', async () => {
		setup(asking, (method, body) => {
			expect(method).toBe('POST');
			expect(body).toEqual({ days: days(1, 2), timesOfDay: ['morning'], note: 'Early is easier' });
			return answer(201, { ...waiting, days: days(1, 2), timesOfDay: ['morning'], note: 'Early is easier' });
		});
		await render(Hub);
		await page.getByRole('button', { name: 'Ask for a visit' }).click();

		await expect.element(page.getByRole('heading', { name: 'Ask for a visit' })).toBeVisible();
		await expect.element(page.getByText('Marguerite picks the day and time.')).toBeVisible();

		await page.getByRole('button', { name: 'Ask for a visit' }).last().click();
		await expect.element(page.getByText('Pick at least one day')).toBeVisible();

		const group = page.getByRole('group', { name: 'Which days work?' });
		await group.getByRole('checkbox').nth(1).click();
		await group.getByRole('checkbox').nth(2).click();
		await page.getByRole('checkbox', { name: 'Morning' }).click();
		await page.getByLabelText('Note (optional)').fill('Early is easier');
		await page.getByRole('button', { name: 'Ask for a visit' }).last().click();

		await expect.element(page.getByText('You asked for a visit')).toBeVisible();
		await expect.element(page.getByText('Early is easier')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Ask for a visit' })).not.toBeInTheDocument();
		expect(document.activeElement?.textContent).toBe('You asked for a visit');
	});

	it('names the Practice when no Doula is on her care yet', async () => {
		setup(asking, undefined, { ...detail, lastMessage: undefined }, []);
		await render(Hub);
		await expect.element(page.getByRole('heading', { name: 'Visits' })).toBeVisible();
		await page.getByRole('button', { name: 'Ask for a visit' }).click();
		await expect.element(page.getByText(/picks the day and time\.$/)).toBeVisible();
	});

	it('keeps what she typed when there is no signal, and says so', async () => {
		setup(asking);
		const base = apiFetchWithSession.getMockImplementation()!;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
			init?.method === 'POST' ? Promise.reject(new TypeError('Failed to fetch')) : base(path, init)
		);
		await render(Hub);
		await page.getByRole('button', { name: 'Ask for a visit' }).click();
		await page.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').nth(1).click();
		await page.getByLabelText('Note (optional)').fill('Still here');
		await page.getByRole('button', { name: 'Ask for a visit' }).last().click();

		await expect
			.element(page.getByRole('alert').getByText('We could not reach the service. Check your connection and try again.'))
			.toBeVisible();
		await expect.element(page.getByLabelText('Note (optional)')).toHaveValue('Still here');
		await expect.element(page.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').nth(1)).toBeChecked();
	});

	it('puts a refusal beside the question it is about', async () => {
		setup(asking, () =>
			answer(422, { code: 'INVALID_ARGUMENT', message: 'Invalid', details: { note: 'Use 500 characters or fewer for the note' } })
		);
		await render(Hub);
		await page.getByRole('button', { name: 'Ask for a visit' }).click();
		await page.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').nth(1).click();
		await page.getByRole('button', { name: 'Ask for a visit' }).last().click();
		await expect.element(page.getByText('Use 500 characters or fewer for the note')).toBeVisible();
	});

	it('offers none on care that has ended, and draws no section for nothing', async () => {
		setup({ canAsk: false, askableDays }, undefined, { ...detail, careEnded: true }, []);
		await render(Hub);
		await expect.element(page.getByRole('heading', { name: 'Messages' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Ask for a visit' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('heading', { name: 'Visits' })).not.toBeInTheDocument();
	});

	it('says so when the read of her request fails', async () => {
		setup(asking);
		const base = apiFetchWithSession.getMockImplementation()!;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
			path.includes('/visit-request') ? Promise.resolve(answer(500, { message: 'The service is busy' })) : base(path, init)
		);
		await render(Hub);
		await expect.element(page.getByRole('alert').getByText('The service is busy')).toBeVisible();
	});
});

describe('A Client changes or cancels her request', () => {
	it('shows what she asked for, and changes it with the days that are still open', async () => {
		const stale = { ...waiting, days: ['2020-01-01', askableDays[2]!] };
		setup({ ...visitRequest, request: stale }, (method, body) => {
			expect(method).toBe('PUT');
			expect(body?.days).toEqual([askableDays[2]]);
			return answer(200, { ...stale, days: [askableDays[2]!], changedAt: '2026-12-17T16:00:00Z' });
		});
		await render(Hub);
		await expect.element(page.getByText('You asked for a visit')).toBeVisible();
		await page.getByRole('button', { name: 'Change' }).click();
		await expect.element(page.getByRole('heading', { name: 'Change the request' })).toBeVisible();
		await expect.element(page.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').nth(2)).toBeChecked();
		await page.getByRole('button', { name: 'Save the request' }).click();
		await expect.element(page.getByRole('status').getByText('Request saved')).toBeVisible();
	});

	it('cancels it and offers the ask again', async () => {
		setup(visitRequest, (method) => {
			expect(method).toBe('DELETE');
			return answer(204);
		});
		await render(Hub);
		await page.getByRole('button', { name: 'Cancel the request' }).click();
		await expect.element(page.getByRole('status').getByText('Request canceled')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Ask for a visit' })).toHaveFocus();
	});

	it('says why when the cancel fails', async () => {
		setup(visitRequest, () => answer(500, {}));
		await render(Hub);
		await page.getByRole('button', { name: 'Cancel the request' }).click();
		await expect.element(page.getByRole('alert')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Change' })).toBeVisible();
	});

	it('reads the request again when a person answered it first', async () => {
		let reads = 0;
		setup(visitRequest, () => answer(409, { code: 'VISIT_REQUEST_NOT_WAITING', message: 'That request was already answered' }));
		const base = apiFetchWithSession.getMockImplementation()!;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
			if (path.includes('/visit-request') && (init?.method ?? 'GET') === 'GET') {
				reads += 1;
				return Promise.resolve(answer(200, reads > 1 ? asking : visitRequest));
			}
			return base(path, init);
		});
		await render(Hub);
		await page.getByRole('button', { name: 'Cancel the request' }).click();
		await expect.element(page.getByText('That request was already answered')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Ask for a visit' })).toBeVisible();
	});

	it('reads it again too when the change finds it answered', async () => {
		let reads = 0;
		setup(visitRequest, () => answer(409, { code: 'VISIT_REQUEST_NOT_WAITING', message: 'That request was already answered' }));
		const base = apiFetchWithSession.getMockImplementation()!;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
			if (path.includes('/visit-request') && (init?.method ?? 'GET') === 'GET') {
				reads += 1;
				return Promise.resolve(answer(200, reads > 1 ? asking : visitRequest));
			}
			return base(path, init);
		});
		await render(Hub);
		await page.getByRole('button', { name: 'Change' }).click();
		await page.getByRole('button', { name: 'Save the request' }).click();
		await expect.element(page.getByText('That request was already answered')).toBeVisible();
		await userEvent.keyboard('{Escape}');
	});
});
