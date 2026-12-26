import { expect, test } from '../../app/e2e/playwrightTest';
import { finalizePracticeDeletion, seedPracticeWithStaff } from '../../app/e2e/stack';
import { signedInOperator, openSection } from './operator';

/*
 * The Practice list read against the local stack: a new Practice is at
 * the top with its Owner's contact and its acts, and one whose Deletion
 * finalized is only on the Deleted list.
 */

test('An operator reads the Practice list and the Deleted list', async ({ page, request }) => {
	await page.setViewportSize({ width: 1920, height: 900 });
	const suffix = crypto.randomUUID().slice(0, 8);
	const live = `Lakeside Birth ${suffix}`;
	const gone = `Closed Doulas ${suffix}`;
	const goneId = seedPracticeWithStaff(gone, 1);
	finalizePracticeDeletion(goneId);
	const liveId = seedPracticeWithStaff(live, 3);
	await signedInOperator(page, request, 'operator-list-password', 'List Operator');

	await openSection(page, 'Practices');

	await expect(page.getByRole('heading', { name: 'Practices', level: 1 })).toBeVisible();
	await expect(page.getByRole('navigation', { name: 'Operations' }).getByRole('link', { name: 'Practices' })).toHaveAttribute('aria-current', 'page');
	const practice = page.getByRole('link', { name: new RegExp(`^${live}`) });
	await expect(practice).toContainText('Staff 1');
	await expect(practice).toContainText('3 Staff');
	await expect(page.getByRole('link', { name: new RegExp(`^${gone}`) })).toHaveCount(0);

	await practice.focus();
	await expect(practice).toBeFocused();
	await page.keyboard.press('Enter');

	await expect(page).toHaveURL(`/practices/${liveId}`);
	await expect(page.getByRole('heading', { name: live, level: 1 })).toBeVisible();
	await expect(page.getByText(/^staff-.+@doula-cloud\.invalid$/)).toBeVisible();
	await expect(page.getByText('Not given', { exact: true })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Give a founding grant' })).toHaveAttribute(
		'href',
		`/practices/${liveId}/founding-grant`
	);

	await page.getByRole('link', { name: 'Back to Practices' }).click();
	await expect(practice).toBeFocused();
	await page.getByRole('link', { name: 'Deleted', exact: true }).click();

	await expect(page).toHaveURL('/practices?show=deleted');
	await expect(page.getByRole('link', { name: new RegExp(`^${live}`) })).toHaveCount(0);
	await page.getByRole('link', { name: new RegExp(`^${gone}`) }).click();
	await expect(page).toHaveURL(`/practices/${goneId}`);
	await expect(page.getByRole('heading', { name: gone, level: 1 })).toBeVisible();
	await expect(page.getByText(/^Deleted [A-Z][a-z]+ \d{1,2}, \d{4}$/)).toBeVisible();
	await expect(page.getByRole('link', { name: 'Refund Credits' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Back to Practices' })).toHaveAttribute('href', '/practices?show=deleted');
});
