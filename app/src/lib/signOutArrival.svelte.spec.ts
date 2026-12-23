import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import { goto, pageState } from '#testing/routePage.js';
import { gotoWithOutcome } from './outcome.js';
import { SignOutArrival } from './signOutArrival.svelte.js';

const hooks = vi.hoisted(() => ({
	arrived: undefined as (() => void) | undefined,
	mounted: undefined as (() => () => void) | undefined
}));

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', async () => ({
	...(await import('#testing/routePage.js')),
	afterNavigate: (callback: () => void) => {
		hooks.arrived = callback;
	}
}));
vi.mock('svelte', async (importOriginal) => ({
	...(await importOriginal<typeof import('svelte')>()),
	onMount: (callback: () => () => void) => {
		hooks.mounted = callback;
	}
}));

const teardown: { run?: () => void } = {};

async function setup() {
	pageState.url = new URL('https://example.test/login?sessionEnded=true');
	const arrival = new SignOutArrival();
	teardown.run = hooks.mounted?.();
	goto.mockImplementationOnce(async () => hooks.arrived?.());
	await gotoWithOutcome('/login', 'Signed out');
	flushSync();
	return arrival;
}

beforeEach(() => goto.mockReset());
afterEach(() => teardown.run?.());

describe('SignOutArrival (#4110)', () => {
	it('says the sign-out over a session that ended by itself', async () => {
		const arrival = await setup();

		expect(arrival.outcome).toBe('Signed out');
		expect(arrival.hasSessionEnded).toBe(false);
	});

	it('reads the address alone on a visit no sign-out sent', async () => {
		const arrival = await setup();

		hooks.arrived?.();

		expect(arrival.outcome).toBeUndefined();
		expect(arrival.hasSessionEnded).toBe(true);
	});

	it('forgets the message when the page is restored from the back/forward cache', async () => {
		const arrival = await setup();

		// No interaction restores a page from that cache in a component test.
		dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
		expect(arrival.outcome).toBe('Signed out');
		dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
		expect(arrival.outcome).toBeUndefined();
	});
});
