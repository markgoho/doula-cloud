import { expect, test } from '../../app/e2e/playwrightTest';
import { seedConsentWithdrawal, seedPracticeWithStaff } from '../../app/e2e/stack';
import { openSection, signedInOperator } from './operator';

for (const width of [320, 1280]) {
	test(`An operator records a notice to Stedi at ${width}px`, async ({ page, request }) => {
		await page.setViewportSize({ width, height: 800 });
		const practice = `Withdrawn Practice ${crypto.randomUUID().slice(0, 8)}`;
		const practiceId = seedPracticeWithStaff(practice, 1);
		seedConsentWithdrawal(practiceId);
		const name = `Notifying Operator ${crypto.randomUUID().slice(0, 8)}`;
		await signedInOperator(page, request, 'operator-notifying-password', name);
		await expect(page.getByRole('link', { name: /to send to Stedi$/ })).toBeVisible();

		await openSection(page, 'Stedi notices');
		const notice = page.getByRole('listitem').filter({ hasText: practice });
		await expect(notice.getByText(`enr-waiting-${practiceId}`)).toBeVisible();
		await expect(notice.getByRole('link', { name: 'Open the email' })).toHaveAttribute('href', /^mailto:/);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

		await notice.getByRole('button', { name: 'Record as sent' }).click();
		await expect(notice.getByRole('heading', { name: 'Notice recorded as sent' })).toBeVisible();

		await page.reload();
		await expect(page.getByRole('heading', { name: 'Stedi notices', level: 1 })).toBeVisible();
		await expect(page.getByText(practice)).toHaveCount(0);

		await openSection(page, 'Operator log');
		const mine = page.getByRole('listitem').filter({ hasText: name });
		await expect(mine.getByRole('heading', { name: 'Sent a notice to Stedi', exact: true })).toBeVisible();
	});
}
