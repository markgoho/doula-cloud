import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { EngagementOnCall } from '#lib/onCall.js';
import { session } from './engagements/[engagementId]/page.fixture.js';
import CoverGap from './CoverGap.svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const HOUR = 60 * 60 * 1000;

function onCallWith(gaps: EngagementOnCall['gaps']): EngagementOnCall {
	const today = new Date().toISOString().slice(0, 10);
	return {
		window: { start: today, end: today },
		rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 14, overridden: false, practice: { startRule: 'gestational_week', startWeek: 37, graceDays: 14 } },
		doulas: [{ staffId: 'staff-1', name: 'Priya Raman', stretches: [], onCall: [{ start: today, end: today }], otherBirthsTonight: 0 }],
		gaps
	};
}

function openGap(): EngagementOnCall['gaps'] {
	return [
		{
			id: 'gap-1',
			engagementId: 'engagement-1',
			staffId: 'staff-1',
			staffName: 'Priya Raman',
			startsAt: new Date(Date.now() - HOUR).toISOString(),
			endsAt: new Date(Date.now() + 5 * HOUR).toISOString()
		}
	];
}

async function setup(answer: Promise<Response> | Response) {
	apiFetchWithSession.mockImplementation((path: string) =>
		path.endsWith('/on-call') ? Promise.resolve(answer) : Promise.resolve(new Response('', { status: 500 }))
	);
	await render(CoverGap, {
		session: session as never,
		practiceId: 'practice-1',
		engagementId: 'engagement-1',
		clientName: 'Millie Boyd',
		onDone: vi.fn()
	});
}

describe('CoverGap', () => {
	it('says when nobody is on call, beside the Doulas who could take it', async () => {
		const gaps = openGap();
		await setup(jsonResponse(onCallWith(gaps)));

		await expect.element(page.getByText(/^Until /)).toBeVisible();
	});

	it('draws nothing when a Doula holds every hour', async () => {
		await setup(jsonResponse(onCallWith([])));

		await expect.element(page.getByText('Loading who is on call')).not.toBeInTheDocument();
		expect(page.getByText(/^Until /).elements()).toHaveLength(0);
	});

	it('says so when who is on call did not load', async () => {
		await setup(new Response('', { status: 500 }));

		await expect.element(page.getByText("We couldn't load who is on call. Reload the page to try again.")).toBeVisible();
	});
});
