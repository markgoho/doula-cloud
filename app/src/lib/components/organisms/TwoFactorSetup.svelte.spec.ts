import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { FormSubmission } from '#lib/formSubmission.svelte.js';
import TwoFactorSetup from './TwoFactorSetup.svelte';
import { signInWithEmailAndPassword, signOut } from '#testing/firebaseMock.js';

/*
 * What the page and the drawer give it differently. The steps themselves are
 * walked in the enroll page's spec, and to the end in a drawer in Your
 * account's.
 */
vi.mock('firebase/auth', () => import('#testing/firebaseMock.js'));
vi.mock('#lib/firebase.js', () => import('#testing/firebaseMock.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));

beforeEach(() => {
	signInWithEmailAndPassword.mockReset();
	signOut.mockReset();
	signOut.mockResolvedValue(undefined);
});

const setup = (cancel: { cancelHref?: string; onCancel?: () => void }) =>
	render(TwoFactorSetup, { readSession: () => Promise.resolve(undefined), submission: new FormSubmission(), onEnrolled: vi.fn(), ...cancel });

describe('TwoFactorSetup', () => {
	it('draws Cancel as a link where it goes to a screen', async () => {
		await setup({ cancelHref: '/practices' });

		await expect.element(page.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/practices');
		await expect.element(page.getByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
	});

	it('draws Cancel as a Button where it closes what it is in', async () => {
		const onCancel = vi.fn();
		await setup({ onCancel });

		await page.getByRole('button', { name: 'Cancel' }).click();

		expect(onCancel).toHaveBeenCalledOnce();
	});

	it('signs nobody in while who is signed in is not known', async () => {
		await setup({ cancelHref: '/' });

		await page.getByLabelText('Password').fill('correct horse');
		await page.getByRole('button', { name: 'Continue' }).click();

		await expect.element(page.getByRole('button', { name: 'Continue' })).toBeEnabled();
		expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
	});
});
