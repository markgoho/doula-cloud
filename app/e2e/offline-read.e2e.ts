import { expect, test, type Page } from '@playwright/test';
import { engagementsOnDevice, readDevice } from './device';
import { HANDOFF_NOTE, MESSAGES, VISIT_DAY, setupPractice, signInOnce } from './offlinePractice';
import { openSection } from './recordSection';

const connectionProblem = (page: Page) => page.getByText('Check your connection and try again.').first();

test('with no signal a Doula opens the app and reads a Client never opened before (#1931)', async ({ page, request, context }) => {
	const account = await setupPractice(request);
	const { orla, practiceId, wren } = account;
	await signInOnce(page, account);
	const record = `/practices/${practiceId}/engagements/${orla.engagementId}`;

	await context.setOffline(true);
	await page.goto('/');

	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/clients$`));
	await expect(page.getByText('No signal', { exact: true })).toBeVisible();
	await expect(page.getByText(/^Saved /)).toBeVisible();
	await expect(page.getByText('1 Client on this device')).toBeVisible();
	await expect(page.getByText('Wren Quillfeather')).toHaveCount(0);
	await page.getByRole('link', { name: /Orla Quillfeather/ }).first().click();
	await expect(page.getByRole('heading', { level: 1, name: /Orla Quillfeather/ })).toBeVisible();

	await page.goto(record);
	await openSection(page, 'Messages');
	await expect(page.getByText(MESSAGES.at(-1)!, { exact: true })).toBeVisible();
	await openSection(page, 'Visits');
	await expect(page.getByRole('region', { name: 'Visits' }).getByText(VISIT_DAY).first()).toBeVisible();

	await page.goto(`${record}/handoff`);
	await expect(page.getByText(HANDOFF_NOTE)).toBeVisible();

	for (const path of [`/practices/${practiceId}/engagements/${wren.engagementId}`, `/practices/${practiceId}/clients/${wren.clientId}`, `/practices/${practiceId}/invoices`]) {
		await page.goto(path);
		await expect(connectionProblem(page)).toBeVisible();
	}
	await expect(page.getByText('Wren')).toHaveCount(0);
	expect(await engagementsOnDevice(page)).toEqual([orla.engagementId]);
	const device = await readDevice(page);
	expect(device!.text).not.toContain(wren.engagementId);
});

test('what is half typed stays written, and the signal brings what is new under it (#1931)', async ({ page, request, context }) => {
	const account = await setupPractice(request);
	await signInOnce(page, account);
	await context.setOffline(true);
	await page.goto(`/practices/${account.practiceId}/engagements/${account.orla.engagementId}`);
	await openSection(page, 'Messages');
	await expect(page.getByText(MESSAGES.at(-1)!, { exact: true })).toBeVisible();

	const reply = page.getByRole('textbox', { name: 'Message Orla' });
	await reply.fill('On my way to you');

	await account.send('Written while the signal was gone');
	await reply.blur();
	// Short enough that the page scrolls: only then can it hold its place as the "No signal" line goes.
	await page.setViewportSize({ width: 1280, height: 400 });
	await page.evaluate(() => scrollTo(0, 120));
	expect(await page.evaluate(() => scrollY)).toBe(120);
	const placeOnScreen = async () => {
		const box = await page.getByRole('heading', { level: 2, name: 'Messages' }).boundingBox();
		return box!.y;
	};
	const before = await placeOnScreen();
	await context.setOffline(false);
	await page.evaluate(() => dispatchEvent(new Event('online')));

	await expect(page.getByText('Written while the signal was gone')).toBeVisible();
	await expect(page.getByText('No signal', { exact: true })).toHaveCount(0);
	await expect(reply).toHaveValue('On my way to you');
	expect(Math.abs((await placeOnScreen()) - before)).toBeLessThan(2);
});

test('with no signal the Overview starts its heading where Clients does, on a phone (#1931)', async ({ page, request, context }) => {
	const account = await setupPractice(request);
	await signInOnce(page, account);
	await page.setViewportSize({ width: 390, height: 844 });
	await context.setOffline(true);
	await page.goto('/');
	await expect(page.getByText('No signal', { exact: true })).toBeVisible();
	const top = async (name: string) => {
		const heading = page.getByRole('heading', { level: 1, name });
		await expect(heading).toBeVisible();
		const box = await heading.boundingBox();
		return Math.round(box!.y);
	};
	const expected = await top('Clients');

	await page.getByRole('link', { name: 'Overview' }).click();
	await expect.poll(() => top('Overview')).toBe(expected);
	await expect(page.getByText('No signal', { exact: true })).toBeVisible();
});
