import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Page from './+page.svelte';
import { gotoWithOutcome } from '#lib/outcome.js';
import { SIGN_OUT_OF_EVERY_DEVICE, type SignOutOutcome } from '#lib/signOut.js';
import { jsonResponse } from '#lib/testResponse.js';
import { toApiResponder, toPageState } from '../../../../../routeFixture.js';
import { fixture, session } from './page.fixture.js';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

/*
 * #619's address, and #618's sign out everywhere (#2045). The `page` this route reads and the answer its
 * own fetch gets both come from its fixture (#596), so what this spec
 * renders and what the continuum sweep measures are one description.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const signOutTo = vi.hoisted(() => vi.fn<() => Promise<SignOutOutcome>>());
vi.mock('#lib/signOutTo.js', () => ({ signOutTo }));

// The address the fixture says signs her in today, so the spec asserts
// on the same screen the sweep measures.
const currentAddress = session.signInAddress;
const happyPath = toApiResponder(fixture);

interface SetupOptions {
	/**
	What GET /api/portal/session answers -- the fixture's own by default.
	*/
	load?: Response | Error;
	/**
	How #618's sign-out-everywhere ended.
	*/
	outcome?: SignOutOutcome;
}

async function setup({
	load,
	outcome = { ok: true }
}: SetupOptions = {}) {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	signOutTo.mockReset();
	signOutTo.mockResolvedValue(outcome);
	apiFetchWithSession.mockImplementation((path: string) => {
		if (load === undefined) return happyPath(path);
		return load instanceof Error ? Promise.reject(load) : Promise.resolve(load);
	});
	await render(Page);
}

const signOutEverywhereButton = () => page.getByRole('button', { name: 'Sign out of every device' });
const signOutEverywhereDialog = () =>
	page.getByRole('dialog', { name: 'Sign out of every device' });

// #2045: a summary, not a form. The address is a row whose Change opens a
// question page; nothing on this page is typed into.
describe('the Client-portal sign-in address screen', () => {
	it('shows the address that signs her in today, with a Change to its question page', async () => {
		await setup();

		await expect.element(page.getByText(currentAddress)).toBeVisible();
		const change = page.getByRole('link', { name: 'Change' });
		await expect
			.element(change)
			.toHaveAttribute('href', '/portal/engagements/engagement-1/sign-in-address/change');
		await expect.element(change).toHaveAccessibleDescription('sign-in address');
		expect(page.getByRole('textbox').elements()).toHaveLength(0);
	});

	it('says the address is her own, apart from what her Practice holds', async () => {
		await setup();

		await expect.element(page.getByText(/separate from the contact details your Practice holds/)).toBeVisible();
	});

	it('reports the page failing to load without pretending there is an address', async () => {
		await setup({ load: jsonResponse('', 500) });

		await expect.element(page.getByText(/problem with the service/)).toBeVisible();
		expect(page.getByRole('link', { name: 'Change' }).elements()).toHaveLength(0);
	});

	it('reports a thrown load the same way', async () => {
		await setup({ load: new Error('offline') });

		await expect.element(page.getByText(/problem with the service/)).toBeVisible();
	});

	// #1710: the question page sends the link and comes back here, and this
	// page says what it did, before its title and focused.
	it('says the link was sent when the question page sends her back', async () => {
		goto.mockImplementationOnce(async () => {
			await setup();
		});

		await gotoWithOutcome(fixture.url, 'Check your email.');

		const message = page.getByRole('status').filter({ hasText: 'Check your email.' });
		await expect.element(message).toBeVisible();
		await expect.element(message).toHaveFocus();
	});
});

// #618, ADR-0026: her own "sign out everywhere", its own last section on
// the same screen, apart from the address row (#2045).
describe('the Client-portal sign-out-everywhere control', () => {
	it('warns that it ends every session, this one included', async () => {
		await setup();

		await expect
			.element(page.getByRole('heading', { level: 2, name: 'Sign out of every device' }))
			.toBeVisible();
		await expect.element(page.getByText(/ends every session on every device, including this one/)).toBeVisible();
	});

	it('asks for confirmation before signing out of every device', async () => {
		await setup();

		await signOutEverywhereButton().click();

		await expect.element(signOutEverywhereDialog()).toBeVisible();
		expect(signOutTo).not.toHaveBeenCalled();
	});

	it('signs out of every device through the one sign-out, to the portal sign-in page', async () => {
		await setup();

		await signOutEverywhereButton().click();
		await signOutEverywhereDialog().getByRole('button', { name: 'Sign out of every device' }).click();

		expect(signOutTo).toHaveBeenCalledWith('/portal/(signed-out)/login', {
			pushOwner: { engagementId: 'engagement-1' },
			// #487: a Back press to this exact URL must not reuse the
			// still-signed-in load result instead of re-checking the session.
			isLoadStale: true,
			act: SIGN_OUT_OF_EVERY_DEVICE
		});
	});

	it('reports a failed sign-out-everywhere in the dialog that asked', async () => {
		await setup({ outcome: { ok: false, message: 'Sign-out failed' } });

		await signOutEverywhereButton().click();
		await signOutEverywhereDialog().getByRole('button', { name: 'Sign out of every device' }).click();

		await expect.element(signOutEverywhereDialog().getByText('Sign-out failed')).toBeVisible();
		await expect.element(signOutEverywhereDialog().getByText(/You are signed out/)).not.toBeInTheDocument();

		await signOutEverywhereDialog().getByRole('button', { name: 'Cancel' }).click();
		await signOutEverywhereButton().click();

		await expect.element(signOutEverywhereDialog().getByText(/You are signed out on every device/)).toBeVisible();
		await expect.element(signOutEverywhereDialog().getByText('Sign-out failed')).not.toBeInTheDocument();
	});
});

async function setupShared() {
	Object.assign(pageState, toPageState(fixture));
	pageState.data = { ...pageState.data, supportAccess: { id: 'support-1', name: 'Alex Rivera', seesMessages: false } };
	await setup();
}

describe('the sign-in address of a person the care is shared with (#4243)', () => {
	it('says nothing about contact details no Practice holds', async () => {
		await setupShared();

		await expect.element(page.getByRole('term').filter({ hasText: 'Sign-in address' })).toBeVisible();
		expect(page.getByText(/your Practice holds/).elements()).toHaveLength(0);
	});

	it('signs out of every device with no notifications to end', async () => {
		await setupShared();

		await signOutEverywhereButton().click();
		await signOutEverywhereDialog().getByRole('button', { name: 'Sign out of every device' }).click();

		expect(signOutTo).toHaveBeenCalledWith(
			'/portal/(signed-out)/login',
			expect.objectContaining({ pushOwner: undefined })
		);
	});
});
