import { expect, type Page } from '@playwright/test';
import { PREVIEW_SERVER_ORIGIN } from './ports';

export async function signInThroughTheForm(page: Page, { email, password, practiceId }: { email: string; password: string; practiceId: string }) {
	await page.goto(`${PREVIEW_SERVER_ORIGIN}/login`);
	await page.getByLabel('Email address').fill(email);
	await page.getByLabel('Password').fill(password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));
}

/**
Every Engagement on the device, the name of every row, and every row's bytes as
text, read without the app. Undefined where there is no database.
*/
export async function readDevice(page: Page): Promise<{ engagementIds: string[]; names: string[]; text: string } | undefined> {
	return page.evaluate(async () => {
		const databases = await indexedDB.databases();
		if (databases.every(({ name }) => name !== 'doulacloud-device')) return;
		const kept = await new Promise<{ engagementId: string; name: string; data: ArrayBuffer }[]>((resolve, reject) => {
			const opening = indexedDB.open('doulacloud-device');
			opening.addEventListener('error', () => reject(new Error('IndexedDB refused')));
			opening.addEventListener('success', () => {
				const reading = opening.result.transaction('kept').objectStore('kept').getAll();
				reading.addEventListener('success', () => {
					opening.result.close();
					resolve(reading.result as { engagementId: string; name: string; data: ArrayBuffer }[]);
				});
			});
		});
		return {
			engagementIds: kept.filter(({ name }) => name === 'engagement').map(({ engagementId }) => engagementId),
			names: kept.map(({ name }) => name),
			text: kept.map((row) => `${JSON.stringify(row)}${new TextDecoder('latin1').decode(row.data)}`).join('\n')
		};
	});
}

/**
The name of every row on the device, whatever it is about.
*/
export const rowsOnDevice = async (page: Page) => {
	const device = await readDevice(page);
	return device?.names;
};

export const engagementsOnDevice = async (page: Page) => {
	const device = await readDevice(page);
	return device?.engagementIds.toSorted((a, b) => a.localeCompare(b));
};

/**
How many things a person wrote and has not sent the device holds.
*/
export const typedCopies = (page: Page): Promise<number> =>
	page.evaluate(async () => {
		// Opening a database that is not there yet would make it, with nothing in it.
		const databases = await indexedDB.databases();
		if (databases.every(({ name }) => name !== 'doulacloud-device')) return 0;
		return new Promise<number>((resolve, reject) => {
			const opening = indexedDB.open('doulacloud-device');
			opening.addEventListener('error', () => reject(new Error('IndexedDB refused')));
			opening.addEventListener('success', () => {
				const counting = opening.result.transaction('unsent').objectStore('unsent').count();
				counting.addEventListener('success', () => {
					opening.result.close();
					resolve(counting.result);
				});
			});
		});
	});
