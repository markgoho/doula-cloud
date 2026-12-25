import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { knownName, rememberRecordNames } from './recordNames.svelte.js';
import {
	forgetSessionHeld,
	noteSessionHeld,
	portalLoginAfterRefusal,
	runSignOut,
	staffLoginAfterRefusal
} from './sessionEnded.js';
import { hearOtherTabs, tellOtherTabs } from './sessionChannel.js';
import { followOtherTabs, leaveEndedSession } from './sessionTabs.js';

const probeSession = vi.hoisted(() => vi.fn());
vi.mock('./api.js', () => ({ probeSession }));

class FakeChannel {
	static open: FakeChannel[] = [];
	#hear: ((event: { data: unknown }) => void) | undefined;
	posted: unknown[] = [];

	constructor(readonly name: string) {
		FakeChannel.open.push(this);
	}
	addEventListener(_type: string, hear: (event: { data: unknown }) => void) {
		this.#hear = hear;
	}
	postMessage(news: unknown) {
		this.posted.push(news);
	}
	close() {
		FakeChannel.open = FakeChannel.open.filter((each) => each !== this);
	}
	say(data: unknown) {
		this.#hear?.({ data });
	}
}

const windowListeners: Record<string, (event: { persisted: boolean }) => void> = {};
const stops: (() => void)[] = [];

beforeEach(() => {
	vi.stubGlobal('BroadcastChannel', FakeChannel);
	vi.stubGlobal('addEventListener', (type: string, listener: () => void) => (windowListeners[type] = listener));
	vi.stubGlobal('removeEventListener', vi.fn());
	probeSession.mockReset();
	probeSession.mockResolvedValue({ signedInAs: 'nobody' });
	forgetSessionHeld();
});

afterEach(() => {
	for (const stop of stops) stop();
	stops.length = 0;
	vi.unstubAllGlobals();
});

async function say(news: unknown) {
	FakeChannel.open[0]!.say(news);
	await new Promise((settle) => {
		setTimeout(settle, 0);
	});
}

function setup(pathname: string, { search = '', isHeld = false } = {}) {
	const tab = {
		location: { pathname, search, hash: '', reload: vi.fn(), replace: vi.fn() },
		document: { documentElement: { style: { visibility: '' } } }
	};
	if (isHeld) noteSessionHeld();
	rememberRecordNames([{ engagementId: 'e-1', name: 'Camille Boyd' }]);
	stops.push(followOtherTabs(tab));
	const expectUndisturbed = () => {
		expect(tab.location.replace).not.toHaveBeenCalled();
		expect(tab.location.reload).not.toHaveBeenCalled();
		expect(tab.document.documentElement.style.visibility).toBe('');
		expect(knownName('e-1')).toBe('Camille Boyd');
	};
	const expectLeft = () => {
		expect(tab.document.documentElement.style.visibility).toBe('hidden');
		expect(knownName('e-1')).toBeUndefined();
	};
	return { tab, expectUndisturbed, expectLeft };
}

describe('followOtherTabs', () => {
	it.each([
		['/practices/p-1/clients', '/login'],
		['/account', '/login'],
		['/portal/engagements/e-1', '/portal/login']
	])('forgets the person on %s and goes to %s when another tab signed out', async (pathname, login) => {
		const { tab, expectLeft } = setup(pathname);
		await say('signedOut');
		expect(tab.location.replace).toHaveBeenCalledExactlyOnceWith(login);
		expect(probeSession).not.toHaveBeenCalled();
		expectLeft();
	});

	it.each([
		['/practices/p-1', '/login?sessionEnded=true&returnTo=%2Fpractices%2Fp-1%3Ftab%3Done'],
		['/portal/engagements/e-1', '/portal/login?sessionEnded=true&returnTo=%2Fportal%2Fengagements%2Fe-1%3Ftab%3Done']
	])('says on the way out of %s that the session ended, when it ended by itself', async (pathname, login) => {
		const { tab, expectLeft } = setup(pathname, { search: '?tab=one' });
		await say('ended');
		expect(tab.location.replace).toHaveBeenCalledExactlyOnceWith(login);
		expectLeft();
	});

	it('stays when the service does not say who is signed in (#4606)', async () => {
		probeSession.mockResolvedValue(undefined);
		const { expectUndisturbed } = setup('/account');
		await say('ended');
		expect(probeSession).toHaveBeenCalledOnce();
		expectUndisturbed();
	});

	it('stays when a session is live after all', async () => {
		probeSession.mockResolvedValue({ signedInAs: 'client' });
		const { expectUndisturbed } = setup('/portal/engagements/e-1');
		await say('ended');
		expectUndisturbed();
	});

	it('stays where it went while it was asking', async () => {
		const { tab } = setup('/account');
		probeSession.mockImplementation(() => {
			tab.location.pathname = '/login';
			return Promise.resolve({ signedInAs: 'nobody' });
		});
		await say('ended');
		expect(tab.location.replace).not.toHaveBeenCalled();
	});

	it.each([
		['before', ['signedOut', 'ended']],
		['while', ['ended', 'signedOut']]
	])('does not say the session ended when another tab signed out %s it was asking', async (_when, all) => {
		const { promise, resolve: answer } = Promise.withResolvers<{ signedInAs: string }>();
		probeSession.mockReturnValue(promise);
		const { tab } = setup('/practices/p-1');
		for (const news of all) await say(news);
		answer({ signedInAs: 'nobody' });
		await say('ended');
		expect(tab.location.replace).toHaveBeenCalledExactlyOnceWith('/login');
	});

	it('leaves a tab where the person is signing out to its own way there', async () => {
		const { expectUndisturbed } = setup('/practices/p-1');
		await runSignOut(
			() => Promise.resolve({ ok: true }),
			() => say('ended')
		);
		expectUndisturbed();
	});

	it('loads again when somebody signs in, for the service to answer for them', async () => {
		const { tab, expectLeft } = setup('/practices/p-1');
		await say('started');
		expect(tab.location.reload).toHaveBeenCalledOnce();
		expect(tab.location.replace).not.toHaveBeenCalled();
		expectLeft();
	});

	it.each(['/', '/signup/check'])('loads %s again where somebody was signed in', async (pathname) => {
		const { tab, expectLeft } = setup(pathname, { isHeld: true });
		await say('signedOut');
		expect(tab.location.reload).toHaveBeenCalledOnce();
		expectLeft();
	});

	it.each(['/no-practice', '/mfa/enroll'])('goes from %s to sign-in where somebody was signed in', async (pathname) => {
		const { tab } = setup(pathname, { isHeld: true });
		await say('signedOut');
		expect(tab.location.replace).toHaveBeenCalledWith('/login');
	});

	it.each(['/', '/signup', '/login', '/portal/login', '/portal/sign-in', '/forgot-password'])(
		'leaves %s alone where nobody is signed in',
		async (pathname) => {
			const { expectUndisturbed } = setup(pathname);
			for (const news of ['signedOut', 'ended', 'started']) await say(news);
			expectUndisturbed();
		}
	);

	it('does nothing with a word it does not know', async () => {
		const { expectUndisturbed } = setup('/account');
		await say({ goTo: 'https://example.test' });
		expectUndisturbed();
	});
});

describe('leaveEndedSession (#4520)', () => {
	it.each([
		['nobody', { signedInAs: 'nobody' }],
		['a Client', { signedInAs: 'client' }]
	])('forgets, tells the other tabs and goes to sign-in where the service says %s is signed in', async (_who, current) => {
		probeSession.mockResolvedValue(current);
		const { tab, expectLeft } = setup('/practices/p-1/clients/c-1');

		await leaveEndedSession(tab);

		expect(tab.location.replace).toHaveBeenCalledExactlyOnceWith(
			'/login?sessionEnded=true&returnTo=%2Fpractices%2Fp-1%2Fclients%2Fc-1'
		);
		expect(FakeChannel.open[0]!.posted).toEqual(['ended']);
		expectLeft();
	});

	it.each([
		['the person is signed in', { signedInAs: 'staff' }],
		['the service does not say who is signed in', undefined]
	])('stays, and tells nobody, while %s', async (_, current) => {
		probeSession.mockResolvedValue(current);
		const { tab, expectUndisturbed } = setup('/practices/p-1');

		await leaveEndedSession(tab);

		expect(FakeChannel.open[0]!.posted).toEqual([]);
		expectUndisturbed();
	});

	it('leaves a person who is signing out here to that', async () => {
		const { tab, expectUndisturbed } = setup('/practices/p-1');
		await runSignOut(
			() => Promise.resolve({ ok: true }),
			() => leaveEndedSession(tab)
		);
		expect(FakeChannel.open[0]!.posted).toEqual([]);
		expectUndisturbed();
	});

	it('goes once when another tab signed out while it was asking', async () => {
		const { promise, resolve: answer } = Promise.withResolvers<{ signedInAs: string }>();
		probeSession.mockReturnValue(promise);
		const { tab } = setup('/practices/p-1');
		const leaving = leaveEndedSession(tab);
		await say('signedOut');
		answer({ signedInAs: 'nobody' });
		await leaving;
		expect(tab.location.replace).toHaveBeenCalledExactlyOnceWith('/login');
	});
});

describe('the channel', () => {
	it.each([
		['Staff', () => staffLoginAfterRefusal('/practices/p-1')],
		['portal', () => portalLoginAfterRefusal('/portal/engagements/e-1')]
	])('tells the other tabs of a refused %s session, and nothing about the person', (_population, refuse) => {
		refuse();
		expect(FakeChannel.open.map(({ name, posted }) => [name, posted])).toEqual([['doulacloud-session', ['ended']]]);
		stops.push(hearOtherTabs(vi.fn()));
	});

	it('is closed while the page is in the back/forward cache, and open again when it is shown', () => {
		const hear = vi.fn();
		stops.push(hearOtherTabs(hear));
		windowListeners.pagehide!({ persisted: true });
		expect(FakeChannel.open).toHaveLength(0);

		windowListeners.pageshow!({ persisted: false });
		expect(FakeChannel.open).toHaveLength(0);
		windowListeners.pageshow!({ persisted: true });
		FakeChannel.open[0]!.say('signedOut');
		expect(hear).toHaveBeenCalledExactlyOnceWith('signedOut');
	});

	it('does nothing in a browser without BroadcastChannel', () => {
		vi.stubGlobal('BroadcastChannel', undefined);
		expect(() => {
			stops.push(hearOtherTabs(vi.fn()));
			tellOtherTabs('signedOut');
		}).not.toThrow();
	});
});
