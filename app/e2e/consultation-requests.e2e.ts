import { expect, test } from '@playwright/test';
import { API_URL } from './ports';
import { enterPractice, signIn } from './auth';
import { seedFoundingOwner } from './staffSignup';
import { seedConsultationRequest } from './stack';

// The Consultation Requests inbox (#3177), walked as the Practice's Owner:
// the landing page counts what waits, a request is added as a Client with
// its name carried over whole, and another is dismissed with a reason. A
// request arrives through the public door in production; the seed writes
// it as the database owner, since the runtime role cannot insert one.
test('An Owner adds one request as a Client and dismisses another', async ({ page, request, context }) => {
	const { idToken, practiceId } = await seedFoundingOwner(request);
	const staffHeaders = await signIn(request, API_URL, idToken);
	const longName = 'Wolfeschlegelsteinhausenbergerdorff'.repeat(3).slice(0, 100);
	const longMessage = 'We would like to talk about a birth doula. '.repeat(24).slice(0, 1000);
	const addedId = seedConsultationRequest(practiceId, {
		name: 'Dana Whitfield',
		email: 'dana.whitfield@example.com',
		phone: '585-555-0147',
		message: 'We are due in March.'
	});
	seedConsultationRequest(practiceId, {
		name: longName,
		email: `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}`,
		message: longMessage
	});

	await enterPractice(context, page, staffHeaders, practiceId);
	await expect(page.getByRole('link', { name: /Dana Whitfield/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /Consultation request/ })).toHaveCount(2);

	// The Overview's panel holds the whole request and both acts (#3604).
	await page.getByRole('link', { name: /Dana Whitfield/ }).click();
	await expect(page.getByRole('heading', { level: 2, name: 'Dana Whitfield' })).toBeVisible();
	await expect(page.getByText('We are due in March.')).toBeVisible();
	await expect(page.getByRole('link', { name: 'dana.whitfield@example.com' })).toHaveAttribute('href', 'mailto:dana.whitfield@example.com');

	// Add as a Client: the name arrives whole in the request's own words.
	await page.getByRole('link', { name: 'Add as a Client' }).click();
	await expect(page.getByRole('heading', { level: 1, name: "What is the Client's name?" })).toBeVisible();
	await expect(page.getByText('The request is from "Dana Whitfield".', { exact: false })).toBeVisible();
	await expect(page.getByText('dana.whitfield@example.com')).toBeVisible();
	await page.getByLabel('Given name').fill('Dana');
	await page.getByLabel('Family name (optional)').fill('Whitfield');
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/clients/[^/]+/engagement-requests/new$`));

	// The request now says who added it, and keeps only the message.
	await page.goto(`/practices/${practiceId}/consultation-requests/${addedId}`);
	await expect(page.getByRole('heading', { level: 1, name: 'Dana Whitfield' })).toBeVisible();
	await expect(page.getByText('Added by', { exact: false })).toBeVisible();
	await expect(page.getByText('We are due in March.')).toBeVisible();
	await expect(page.getByText('dana.whitfield@example.com')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Dismiss', exact: true })).toHaveCount(0);

	// The other request: at 320px with the longest name, address and
	// message a stranger can send, then dismissed with a reason.
	await page.setViewportSize({ width: 320, height: 800 });
	await page.goto(`/practices/${practiceId}/consultation-requests`);
	await page.getByRole('link', { name: longName }).click();
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	const { scrollWidth, clientWidth } = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		clientWidth: document.documentElement.clientWidth
	}));
	expect(scrollWidth, 'the request page scrolls sideways at 320px').toBeLessThanOrEqual(clientWidth);

	await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
	await expect(page.getByText('This cannot be undone.', { exact: false })).toBeVisible();
	await page.getByRole('button', { name: 'Dismiss request' }).click();
	await expect(page.getByRole('link', { name: 'Choose why you are dismissing this request' })).toBeVisible();
	await page.getByRole('radio', { name: 'Not a real request' }).check();
	await page.getByRole('button', { name: 'Dismiss request' }).click();
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/consultation-requests$`));
	await expect(page.getByText('Request dismissed')).toBeVisible();
	await expect(page.getByText('No requests waiting')).toBeVisible();
});
