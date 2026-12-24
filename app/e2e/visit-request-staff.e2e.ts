import { expect, test } from '@playwright/test';
import { API_URL } from './ports';
import { enterPractice, signIn } from './auth';
import { seedPortalClient, signInPortalClient } from './portalClient';

// #3687: a Client asks for a visit, in her own browser; the Doula answers in
// hers, from the Schedule. Adding the Visit answers the request and the Client
// sees it as her next visit and can ask again; a reply can close a second one.
test('A Doula answers a Visit request with a Visit, and another with a reply', async ({ page, request, context, browser }) => {
	const { engagementId, clientEmail, practiceId, staffIdToken } = await seedPortalClient(request, 'Riverside Doulas');
	const staffHeaders = await signIn(request, API_URL, staffIdToken);
	const staffContext = await browser.newContext();
	const staffPage = await staffContext.newPage();
	await enterPractice(staffContext, staffPage, staffHeaders, practiceId);

	await signInPortalClient(page, request, clientEmail);
	await page.goto(`/portal/engagements/${engagementId}`);
	await page.getByRole('button', { name: 'Ask for a visit' }).click();
	const asking = page.getByRole('dialog', { name: 'Ask for a visit' });
	await asking.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').nth(2).click();
	await asking.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').nth(3).click();
	await asking.getByRole('checkbox', { name: 'Morning' }).click();
	await asking.getByLabel('Note (optional)').fill('Could we go over the birth plan again?');
	await asking.getByRole('button', { name: 'Ask for a visit' }).click();
	await expect(page.getByText('You asked for a visit', { exact: true })).toBeVisible();

	await staffPage.goto(`/practices/${practiceId}/schedule`);
	const card = staffPage.getByRole('region', { name: 'Visit requests' });
	await expect(card.getByText('Could we go over the birth plan again?')).toBeVisible();
	await expect(card.getByText(/morning$/)).toBeVisible();
	await card.getByRole('button', { name: 'Add a Visit for Pat Client' }).click();
	const adding = staffPage.getByRole('dialog', { name: 'Add a Visit' });
	await expect(adding.getByText('Could we go over the birth plan again?')).toBeVisible();
	await expect(adding.getByRole('radio', { name: 'Another day' })).toBeVisible();
	await adding.getByLabel('Time', { exact: true }).fill('10:00');
	await adding.getByRole('button', { name: 'Add a Visit', exact: true }).click();
	await expect(staffPage.getByRole('status').getByText('Visit added')).toBeVisible();
	await expect(staffPage.getByRole('region', { name: 'Visit requests' })).toHaveCount(0);

	await page.reload();
	await expect(page.getByText('You asked for a visit', { exact: true })).toHaveCount(0);
	await expect(page.getByText('Visit', { exact: true }).first()).toBeVisible();
	await expect(page.getByRole('button', { name: 'Ask for a visit' })).toBeVisible();

	await page.getByRole('button', { name: 'Ask for a visit' }).click();
	const again = page.getByRole('dialog', { name: 'Ask for a visit' });
	await again.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').nth(5).click();
	await again.getByRole('button', { name: 'Ask for a visit' }).click();
	await expect(page.getByText('You asked for a visit', { exact: true })).toBeVisible();

	await staffPage.reload();
	await staffPage.getByRole('button', { name: 'Reply to Pat Client' }).click();
	const replying = staffPage.getByRole('dialog', { name: 'Reply to Pat Client' });
	await replying.getByLabel('Message').fill('Friday works, I will send a time.');
	await replying.getByRole('checkbox', { name: 'Close the request' }).check();
	await replying.getByRole('button', { name: 'Send the reply' }).click();
	await expect(staffPage.getByRole('status').getByText('Reply sent, request closed')).toBeVisible();
	await expect(staffPage.getByRole('region', { name: 'Visit requests' })).toHaveCount(0);

	await page.reload();
	await expect(page.getByText('You asked for a visit', { exact: true })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Ask for a visit' })).toBeVisible();
	await context.close();
	await staffContext.close();
});

// #3707, ADR-0059: with no signal the request cards stay as they were read, and
// adding a Visit says it needs a connection and keeps the form.
test('With no signal the request cards stay readable and adding a Visit says it needs a connection', async ({ page, request, context, browser }) => {
	const { engagementId, clientEmail, practiceId, staffIdToken } = await seedPortalClient(request, 'Riverside Doulas');
	const staffHeaders = await signIn(request, API_URL, staffIdToken);
	const clientContext = await browser.newContext();
	const clientPage = await clientContext.newPage();
	await signInPortalClient(clientPage, request, clientEmail);
	await clientPage.goto(`/portal/engagements/${engagementId}`);
	await clientPage.getByRole('button', { name: 'Ask for a visit' }).click();
	const asking = clientPage.getByRole('dialog', { name: 'Ask for a visit' });
	await asking.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').nth(2).click();
	await asking.getByLabel('Note (optional)').fill('Could we go over the birth plan again?');
	await asking.getByRole('button', { name: 'Ask for a visit' }).click();
	await expect(clientPage.getByText('You asked for a visit', { exact: true })).toBeVisible();
	await clientContext.close();

	await enterPractice(context, page, staffHeaders, practiceId);
	await page.goto(`/practices/${practiceId}/schedule`);
	const cards = page.getByRole('region', { name: 'Visit requests' });
	await cards.getByRole('button', { name: 'Add a Visit for Pat Client' }).click();
	const adding = page.getByRole('dialog', { name: 'Add a Visit' });
	await adding.getByLabel('Time', { exact: true }).fill('10:00');

	await context.setOffline(true);
	try {
		await adding.getByRole('button', { name: 'Add a Visit', exact: true }).click();
		await expect(adding.getByRole('alert').getByText('We could not reach the service. Check your connection and try again.').first()).toBeVisible();
		await expect(adding.getByLabel('Time', { exact: true })).toHaveValue('10:00');
		await adding.getByRole('button', { name: 'Cancel' }).click();
		await expect(cards.getByText('Could we go over the birth plan again?')).toBeVisible();
	} finally {
		await context.setOffline(false);
	}
});
