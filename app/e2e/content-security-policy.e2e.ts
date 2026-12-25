import { expect, test } from '@playwright/test';

test('a page runs its own scripts and refuses one put into it (#4702)', async ({ page }) => {
	const refused: string[] = [];
	page.on('console', (message) => {
		if (message.text().includes('Content Security Policy')) refused.push(message.text());
	});

	await page.goto('/login');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	expect(refused).toEqual([]);

	await page.evaluate(() => {
		const script = document.createElement('script');
		script.textContent = "document.title = 'taken over'";
		document.head.append(script);
	});
	await expect.poll(() => refused.length).toBe(1);
	await expect(page).not.toHaveTitle('taken over');
});

test('a page lets Stripe’s script in, and no other site’s (#4702)', async ({ page }) => {
	for (const host of ['js.stripe.com', 'scripts.example.test']) {
		await page.route(`https://${host}/**`, (route) =>
			route.fulfill({ contentType: 'text/javascript', body: `document.body.dataset.ran = '${host}'` })
		);
	}
	await page.goto('/login');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

	const load = (source: string) =>
		page.evaluate(
			(address) =>
				new Promise<string>((resolve) => {
					const script = document.createElement('script');
					script.src = address;
					script.addEventListener('load', () => resolve('ran'));
					script.addEventListener('error', () => resolve('refused'));
					document.head.append(script);
				}),
			source
		);
	expect(await load('https://js.stripe.com/dahlia/stripe.js')).toBe('ran');
	expect(await load('https://scripts.example.test/a.js')).toBe('refused');
});
