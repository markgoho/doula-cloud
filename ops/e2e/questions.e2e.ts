import { expect, test } from '../../app/e2e/playwrightTest';
import { seedQuestion } from '../../app/e2e/stack';
import { openSection, signedInOperator } from './operator';

/*
 * What the Q&A was asked, read against the local stack at 320px and wide:
 * found by its words and the filter, opened on its own page, marked, found
 * again on the way back, and deleted with the one asked after it, with each
 * change in the Operator log.
 */

for (const width of [320, 1280]) {
	test(`An operator finds, marks and deletes a question at ${width}px`, async ({ page, request }) => {
		await page.setViewportSize({ width, height: 800 });
		const word = `zq${crypto.randomUUID().slice(0, 8)}`;
		const first = seedQuestion(`What does ${word} cost?`, 'It costs $25 a birth.');
		seedQuestion(`And twins, ${word}?`, 'Still one Credit.', first);
		const name = `Reading Operator ${word}`;
		await signedInOperator(page, request, 'operator-questions-password', name);

		await openSection(page, 'Questions');
		await expect(page.getByRole('heading', { name: 'Questions', level: 1 })).toBeVisible();
		await page.getByRole('searchbox').fill(word);
		await page.keyboard.press('Enter');
		const row = page.locator(`a[href="/questions/${first}"]`);
		await expect(page.getByText(`After: What does ${word} cost?`)).toBeVisible();
		await page.getByLabel('Show', { exact: true }).selectOption('Answered');
		await expect(page).toHaveURL('/questions?show=answered');
		await expect(page.getByText('2 questions', { exact: true })).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

		await row.click();
		await expect(page.getByText('It costs $25 a birth.')).toBeVisible();
		await page.getByLabel('What to fix').fill('Say it is per birth.');
		await page.getByRole('button', { name: 'Mark “Fix this”' }).click();
		await expect(page.getByRole('button', { name: 'Remove “Fix this”' })).toBeFocused();
		await expect(page.getByText('Say it is per birth.')).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		await expect(page).toHaveURL(`/questions/${first}`);

		await page.getByRole('link', { name: 'Back to Questions' }).click();
		await expect(page).toHaveURL('/questions?show=answered');
		await expect(row).toBeFocused();
		await expect(row).toContainText('Marked: Fix this');
		await expect(page.getByRole('searchbox')).toHaveValue(word);
		await row.click();

		await page.getByRole('link', { name: 'Delete this question' }).click();
		await page.getByRole('checkbox', { name: `And twins, ${word}?` }).check();
		await page.getByRole('button', { name: 'Delete' }).click();
		await expect(page.getByRole('heading', { name: '2 questions deleted', level: 1 })).toBeFocused();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

		await page.goto(`/questions/${first}`);
		await expect(page.getByText('There is no question at this address.')).toBeVisible();
		await page.goto('/operator-log');
		const mine = page.getByRole('listitem').filter({ hasText: name });
		await expect(mine.getByRole('heading', { name: 'Marked a question', exact: true })).toBeVisible();
		await expect(mine.getByRole('heading', { name: 'Deleted a question', exact: true }).first()).toBeVisible();
	});
}
