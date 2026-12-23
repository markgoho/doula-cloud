import { page } from 'vitest/browser';
import { expect } from 'vitest';
import { goto } from './routePage.js';

/**
The login form as an ordinary visit draws it: nothing about a session
ending, and nobody sent anywhere.
*/
export async function expectOrdinaryLoginForm(): Promise<void> {
	await expect.element(page.getByLabelText('Email address')).toBeVisible();
	expect(page.getByText(/session/i).elements()).toHaveLength(0);
	expect(goto).not.toHaveBeenCalled();
}
