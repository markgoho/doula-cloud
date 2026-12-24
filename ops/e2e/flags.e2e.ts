import { expect, test, type Page } from '../../app/e2e/playwrightTest';
import { resetFlags, seedPracticeWithStaff } from '../../app/e2e/stack';
import { STUB_TOTP_CODE } from '../../app/e2e/totpStub';
import { openSection, signedInOperator } from './operator';

/*
 * A Segment made, filled, put on the example Flag, held from deletion while
 * it is there, taken off and deleted; the Flag turned on and off for
 * everyone; each against the local stack at 320px and wide. The two walks
 * share the one example Flag, so they run in order.
 */

test.describe.configure({ mode: 'serial' });

const password = 'operator-flags-password';

test.beforeEach(() => resetFlags());

async function confirm(page: Page, button: string, done: string) {
	await page.getByLabel('Password').fill(password);
	await page.getByLabel('Authenticator app code').fill(STUB_TOTP_CODE);
	await page.getByRole('button', { name: button }).click();
	await expect(page.getByRole('heading', { name: done, level: 1 })).toBeVisible();
}

for (const width of [320, 1280]) {
	test(`An operator turns a Flag on for a Segment, a Practice and everyone at ${width}px`, async ({ page, request }) => {
		test.slow();
		await page.setViewportSize({ width, height: 800 });
		const fits = async (heading: string) => {
			await expect(page.getByRole('heading', { name: heading, level: 1, exact: true })).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		};
		const mark = crypto.randomUUID().slice(0, 8);
		const practice = `Flagged Practice ${mark}`;
		const segment = `Founding ${mark}`;
		const practiceId = seedPracticeWithStaff(practice, 1);
		const name = `Flag Operator ${mark}`;
		await signedInOperator(page, request, password, name);

		await openSection(page, 'Segments');
		await page.getByRole('link', { name: 'Create a Segment' }).click();
		await page.getByLabel('Segment name').fill(segment);
		await confirm(page, 'Create the Segment', `${segment} created`);
		await page.getByRole('link', { name: `Go to ${segment}` }).click();

		await page.getByRole('link', { name: 'Add a Practice' }).click();
		await page.getByLabel('Practice ID').fill('6f1d2f0c-6a55-4a52-9d0e-0d3f0f6f7a11');
		await page.getByLabel('Password').fill(password);
		await page.getByLabel('Authenticator app code').fill(STUB_TOTP_CODE);
		await page.getByRole('button', { name: 'Add the Practice' }).click();
		await expect(page.getByRole('alert').filter({ hasText: 'There is a problem' })).toContainText(
			'No Practice has this ID, or it has been deleted'
		);
		await fits(`Add a Practice to ${segment}`);
		await page.getByLabel('Practice ID').fill(practiceId);
		await confirm(page, 'Add the Practice', `${practice} added`);

		await openSection(page, 'Flags');
		await fits('Flags');
		await page.getByRole('link', { name: 'example', exact: true }).click();
		await fits('example');
		await expect(page.getByText('Off', { exact: true })).toBeVisible();
		await page.getByRole('link', { name: 'Add a Segment' }).click();
		await page.getByLabel('Segment').selectOption({ label: `${segment}, 1 Practice` });
		await confirm(page, 'Add the Segment', `${segment} added`);
		await page.getByRole('link', { name: 'Back to example' }).click();
		await page.getByRole('link', { name: 'Add a Practice' }).click();
		await page.getByLabel('Practice ID').fill(practiceId);
		await confirm(page, 'Add the Practice', `${practice} added`);
		await page.getByRole('link', { name: 'Back to example' }).click();
		await fits('example');

		await page.getByRole('link', { name: 'Turn on for everyone' }).click();
		await expect(page.getByRole('heading', { name: 'Check before you turn example on for everyone' })).toBeVisible();
		await confirm(page, 'Turn on for everyone', 'example is on for everyone');
		await page.getByRole('link', { name: 'Back to example' }).click();
		await page.getByRole('link', { name: 'Turn off for everyone' }).click();
		await expect(page.getByText('It still lists 1 Practice and 1 Segment, and stays on for them.', { exact: false })).toBeVisible();
		await confirm(page, 'Turn off for everyone', 'example is off for everyone');
		await page.getByRole('link', { name: 'Back to example' }).click();

		await page.getByRole('link', { name: segment, exact: true }).click();
		await expect(page.getByText('Remove this Segment from every Flag before you delete it.')).toBeVisible();
		await fits(segment);
		await page.getByRole('link', { name: 'example', exact: true }).click();
		await page.getByRole('link', { name: `Remove ${practice}` }).click();
		await confirm(page, 'Remove the Practice', `${practice} removed`);
		await page.getByRole('link', { name: 'Back to example' }).click();
		await page.getByRole('link', { name: `Remove ${segment}` }).click();
		await confirm(page, 'Remove the Segment', `${segment} removed`);

		await openSection(page, 'Segments');
		await fits('Segments');
		await page.getByRole('link', { name: segment, exact: true }).click();
		await page.getByRole('link', { name: 'Rename' }).click();
		await page.getByLabel('Segment name').fill(`Renamed ${mark}`);
		await confirm(page, 'Rename the Segment', `${segment} is now Renamed ${mark}`);
		await page.getByRole('link', { name: `Back to Renamed ${mark}` }).click();
		await page.getByRole('link', { name: `Remove ${practice}` }).click();
		await confirm(page, 'Remove the Practice', `${practice} removed`);
		await page.getByRole('link', { name: `Back to Renamed ${mark}` }).click();
		await page.getByRole('link', { name: 'Delete the Segment' }).click();
		await confirm(page, 'Delete the Segment', `Renamed ${mark} deleted`);

		await page.goto('/operator-log');
		const mine = page.getByRole('listitem').filter({ hasText: name });
		await expect(mine.getByRole('heading', { name: 'Deleted a Segment' })).toBeVisible();
		await expect(mine.getByText('example, from off to on for everyone')).toBeVisible();
		await fits('Operator log');
	});
}
