import type { Page } from '@playwright/test';

/**
 * Answers a question with more than five answers: a word of the answer typed
 * in its box, then the answer (ADR-0089).
 */
export async function findAnswer(page: Page, box: string, answer: string): Promise<void> {
	await page.getByRole('searchbox', { name: box, exact: true }).fill(answer);
	await page.getByRole('radio', { name: answer, exact: true }).click();
}
