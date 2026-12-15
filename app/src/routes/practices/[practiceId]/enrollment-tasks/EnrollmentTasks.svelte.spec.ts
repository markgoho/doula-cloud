/*
 * #3470: the list of enrollment tasks, the Practice's on Billing setup and a
 * doula's own on her account.
 */
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import EnrollmentTasks from './EnrollmentTasks.svelte';
import { enrollmentTasks } from '../settings/billing-setup/page.fixture.js';
import '#lib/styles/app.css';

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

async function setup(tasks = enrollmentTasks, staffId?: string) {
	apiFetchWithSession.mockResolvedValueOnce(jsonResponse(staffId ? tasks : { items: tasks, hasMore: false }));
	await render(EnrollmentTasks, { practiceId: 'practice-1', timezone: 'America/New_York', staffId });
}

describe('Enrollment tasks', () => {
	it('lists every task of the Practice, who it is on, and links each to its page', async () => {
		await setup();

		await expect.element(testPage.getByText(/Needs a signed form on Bartholomew Featherstonehaugh-Cholmondeley since Jan 6, 2027/)).toBeVisible();
		await expect.element(testPage.getByText(/Done Jan 7, 2027/)).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Highmark Blue Cross Blue Shield of Western New York: Payments (remittance)' }))
			.toHaveAttribute('href', '/practices/practice-1/enrollment-tasks/task-1');
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/billing-setup/enrollment-tasks');
	});

	it('lists a doula’s own tasks from her own endpoint, without naming her', async () => {
		await setup([enrollmentTasks[0]], 'staff-2');

		await expect.element(testPage.getByRole('heading', { name: 'Your enrollment tasks' })).toBeVisible();
		await expect.element(testPage.getByText(/Needs a signed form since Jan 6, 2027/)).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/staff/staff-2/enrollment-tasks');
	});

	it('follows the pages of the Practice’s tasks until the last', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ items: [enrollmentTasks[0]], nextCursor: 'next page', hasMore: true }));
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ items: [enrollmentTasks[1]], hasMore: false }));
		await render(EnrollmentTasks, { practiceId: 'practice-1', timezone: 'America/New_York' });

		await expect.element(testPage.getByText(/Done Jan 7, 2027/)).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenNthCalledWith(2, '/api/practices/practice-1/billing-setup/enrollment-tasks?cursor=next%20page');
	});

	it('says nothing is waiting when there is no task', async () => {
		await setup([]);

		await expect.element(testPage.getByText('Nothing is waiting on anyone.')).toBeVisible();
	});

	it('shows the refusal in place of the list', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ code: 'FORBIDDEN', message: 'That task was not found' }, 403));
		await render(EnrollmentTasks, { practiceId: 'practice-1', timezone: 'America/New_York' });

		await expect.element(testPage.getByText('That task was not found')).toBeVisible();
	});
});
