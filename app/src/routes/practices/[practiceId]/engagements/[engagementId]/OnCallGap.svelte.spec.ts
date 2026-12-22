import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { toApiResponder } from '../../../../routeFixture.js';
import { fixture, onCallPanel, session } from './page.fixture.js';
import OnCallGap from './OnCallGap.svelte';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const reference = { practiceId: 'practice-1', engagementId: 'engagement-1' };
const cover = { when: 'Dec 24 to 30', start: '2026-12-24', end: '2026-12-30', gapIds: [], gaps: [] };

async function setup() {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(toApiResponder(fixture));
	const onCall = onCallPanel;
	const { rerender } = await render(OnCallGap, {
		session,
		reference,
		clientName: 'Millie Boyd',
		description: '',
		onCall,
		cover,
		now: new Date('2026-12-22T15:00:00Z'),
		onDone: vi.fn()
	});
	const reads = () => apiFetchWithSession.mock.calls.length;
	await expect.poll(() => page.getByRole('status', { name: 'Loading who is available' }).elements()).toHaveLength(0);
	return { rerender, reads, onCall };
}

describe('OnCallGap.svelte', () => {
	it('keeps the Doulas it has read when the address changes and the gap does not (#3298)', async () => {
		const { rerender, reads } = await setup();
		const before = reads();
		expect(before).toBeGreaterThan(0);

		await rerender({ reference: { ...reference }, cover: { ...cover } });

		expect(reads()).toBe(before);
	});

	it('reads again when the gap or who is on call changes', async () => {
		const { rerender, reads, onCall } = await setup();
		const first = reads();

		await rerender({ cover: { ...cover, end: '2026-12-31' } });
		await expect.poll(reads).toBe(2 * first);

		await rerender({ onCall: { ...onCall } });
		await expect.poll(reads).toBe(3 * first);
	});
});
