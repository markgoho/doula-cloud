import { page } from 'vitest/browser';
import { expect, type Mock } from 'vitest';
import { gotoWithOutcome } from '#lib/outcome.js';
import { arrive } from './arrival.js';
import { pageState } from './routePage.js';

/**
Brings a sign-out to the sign-in page a spec has drawn, whose `afterNavigate` is `./arrival.js`'s.
*/
async function signOutOnto(goto: Mock): Promise<void> {
	goto.mockImplementationOnce(async () => arrive());
	await gotoWithOutcome(pageState.url.pathname, 'Signed out');
}

async function expectSaidAlone(): Promise<void> {
	const status = page.getByRole('status');
	await expect.element(status).toHaveTextContent('Signed out');
	await expect.element(status).toHaveFocus();
	expect(page.getByText(/For your security/).elements()).toHaveLength(0);
}

async function expectNothingSaid(): Promise<void> {
	await expect.element(page.getByText('Signed out')).not.toBeInTheDocument();
	expect(page.getByText(/For your security/).elements()).toHaveLength(0);
}

/**
Said once, in a focused status over a form that is ready, and not again on the next arrival (#4110).
*/
export async function expectSignedOutSaidOnce(goto: Mock): Promise<void> {
	await signOutOnto(goto);
	await expectSaidAlone();
	await expect.element(page.getByLabelText('Email address')).toBeVisible();
	arrive();
	await expectNothingSaid();
}

/**
On a page drawn with the session-ended flag: said in that notice's place, and neither is left once an empty form is refused.
*/
export async function expectSignedOutOverSessionEnded(goto: Mock, submit: string): Promise<void> {
	await signOutOnto(goto);
	await expectSaidAlone();
	await page.getByRole('button', { name: submit }).click();
	await expect.element(page.getByRole('link', { name: 'Enter your email address' })).toBeVisible();
	await expectNothingSaid();
}
