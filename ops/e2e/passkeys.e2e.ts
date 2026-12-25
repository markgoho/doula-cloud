import { expect, test, type Page } from '../../app/e2e/playwrightTest';
import { STUB_TOTP_CODE } from '../../app/e2e/totpStub';
import { openSection, pressSignOut, signedInOperator } from './operator';

/*
 * A passkey added, used to sign in and to confirm a change, and removed,
 * against the local stack at 320px and wide. Chromium's own virtual
 * authenticator holds it, so the browser and doula-ops both do the real work.
 */

const password = 'operator-passkey-password';

async function plugInAuthenticator(page: Page) {
	const client = await page.context().newCDPSession(page);
	await client.send('WebAuthn.enable');
	const { authenticatorId } = await client.send('WebAuthn.addVirtualAuthenticator', {
		options: {
			protocol: 'ctap2',
			transport: 'internal',
			hasResidentKey: true,
			hasUserVerification: true,
			isUserVerified: true,
			automaticPresenceSimulation: true
		}
	});
	return {
		refuse: () => client.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false }),
		allow: () => client.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true })
	};
}

for (const width of [320, 1280]) {
	test(`An operator adds a passkey, signs in and confirms a change with it, and removes it at ${width}px`, async ({ page, request }) => {
		await page.setViewportSize({ width, height: 800 });
		const fits = async (heading: string | RegExp) => {
			await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		};
		const authenticator = await plugInAuthenticator(page);
		const name = `Passkey Operator ${crypto.randomUUID().slice(0, 8)}`;
		await signedInOperator(page, request, password, name);

		await openSection(page, 'Passkeys');
		await fits('Passkeys');
		await page.getByRole('link', { name: 'Add a passkey' }).click();
		await fits('Add a passkey');
		await page.getByLabel('Password').fill(password);
		await page.getByLabel('Authenticator app code').fill(STUB_TOTP_CODE);
		await authenticator.refuse();
		await page.getByRole('button', { name: 'Add a passkey' }).click();
		await expect(page.getByText('No passkey was made. Try again.')).toBeVisible();
		await fits('Save your passkey');
		await authenticator.allow();
		await page.getByRole('button', { name: 'Save the passkey' }).click();
		await fits('Passkey added');

		await pressSignOut(page);
		await page.getByRole('link', { name: 'Sign in again' }).click();
		await fits('Sign in');
		await authenticator.refuse();
		await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
		await expect(page.getByText('No passkey was used.')).toBeVisible();
		await authenticator.allow();
		await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
		await expect(page.getByText(`You are signed in as ${name}`)).toBeVisible();

		await openSection(page, 'Claude connector');
		await page.getByRole('link', { name: 'Make a key' }).click();
		await expect(page.getByLabel('Password')).toHaveCount(0);
		await page.getByRole('button', { name: 'Make the key' }).click();
		await fits(/^Key made, works until /);

		await openSection(page, 'Passkeys');
		await fits('Passkeys');
		await expect(page.getByText('Not used yet')).toHaveCount(0);
		await page.getByRole('link', { name: 'Remove Passkey' }).click();
		await fits('Remove Passkey');
		await page.getByRole('button', { name: 'Remove the passkey' }).click();
		await fits('Passkey removed');
		await page.getByRole('link', { name: 'Back to Passkeys' }).click();
		await expect(page.getByText('No passkeys yet.')).toBeVisible();

		await page.goto('/operator-log');
		const mine = page.getByRole('listitem').filter({ hasText: name });
		await expect(mine.getByRole('heading', { name: 'Added a passkey' })).toBeVisible();
		await expect(mine.getByRole('heading', { name: 'Removed a passkey' })).toBeVisible();
		await expect(mine.getByText('With a passkey')).toBeVisible();

		await pressSignOut(page);
		await page.getByRole('link', { name: 'Sign in again' }).click();
		await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
		await expect(page.getByText("That passkey didn't work here.")).toBeVisible();
	});
}
