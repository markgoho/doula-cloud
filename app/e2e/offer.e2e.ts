import { parseJson, readJson } from '#lib/readJson.js';
import { expect, test } from '@playwright/test';
import { bffUrl } from './bffUrl';
import { API_URL } from './ports';
import { seedEngagement } from './stack';
import { enterPractice, signIn } from './auth';
import { seedContractorDoula } from './portalClient';
import { openSection } from './recordSection';
import { seedFoundingOwner, uniqueEmail } from './staffSignup';

// Drives ADR-0008's Offer flow (#317) through the two screens it adds:
// the make-an-offer panel on the Engagement, and the Doula's own inbox.
// offer.ts, OfferSection.svelte, and OfferInbox.svelte all have their own
// Vitest coverage; this is the only test that renders the real routes and
// hits the real API, proving the Offer lands, appears to the person
// offered, and mints her attachment when she takes it.
//
// Two people, because an Offer is one person asking another (#1598):
// the founding Owner sends, and a contractor Doula who joined through a
// real Staff invitation (seedContractorDoula) receives. The API refuses an
// Offer whose target is its sender, and the form does not list her.
test('Owner offers an Engagement to a Doula, who accepts it from her own inbox', async ({
	page,
	request,
	context
}) => {
	const { idToken, practiceId } = await seedFoundingOwner(request);

	const headers = await signIn(request, API_URL, idToken);

	// A contractor, which is what makes the fee required.
	const doula = await seedContractorDoula(request, practiceId, headers);

	const createClient = await request.post(bffUrl('POST /api/practices/{practiceId}/clients', { practiceId }), {
		headers,
		data: { givenName: 'Rosa', familyName: 'Martinez', email: uniqueEmail('client') }
	});
	const createClientBody = await createClient.text();
	expect(createClient.ok(), `create client failed: ${createClient.status()} ${createClientBody}`).toBe(true);
	const { id: clientId } = parseJson<{ id: string }>(createClientBody);
	const engagementId = seedEngagement(clientId, practiceId);

	await enterPractice(context, page, headers, practiceId);
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));

	await page.goto(`/practices/${practiceId}/engagements/${engagementId}`);
	await openSection(page, 'Offers');
	await expect(page.getByText('Nobody has been offered this work yet.')).toBeVisible();
	// #2004: the form opens only when asked.
	await page.getByRole('button', { name: 'Offer this work' }).click();

	// #1598: the person at the screen holds the Doula role too (a founding
	// Owner signs up with it), and she is not offered her own work.
	// *Offer this work to* opens with nothing chosen (#1914), so the Owner
	// answers it before the Doula question is asked.
	await page.getByLabel('Someone already at this Practice').check();
	await expect(page.getByRole('group', { name: 'Doula', exact: true })).toBeVisible();
	await expect(page.getByLabel('Jamie Owner')).toHaveCount(0);
	await page.getByLabel('Casey Contractor').check();
	await page.getByLabel('First Doula to say yes').check();
	await page.getByLabel('Fee (USD)').fill('450');
	await page.getByLabel('General area').fill('North side');
	await page.getByLabel('Due date', { exact: true }).fill('2027-01-04');
	await page.getByLabel('Terms').fill('Two prenatal visits, on call from 38 weeks.');
	await page.getByRole('button', { name: 'Send Offer' }).click();

	// The Practice side now names who was asked and what she has said, a
	// card.
	await expect(page.getByText('Offer sent to Casey Contractor.')).toBeVisible();
	await expect(page.getByText('Awaiting a decision')).toBeVisible();
	await expect(page.getByText('$450.00')).toBeVisible();

	// And the Doula's own inbox carries the four decidable facts, with no
	// Client name anywhere on it. Her session replaces the Owner's in this
	// browser; a plain Doula has no second factor to pass (#606).
	await enterPractice(context, page, doula.headers, practiceId);
	await page.goto(`/practices/${practiceId}/offers`);
	await expect(page.getByRole('heading', { name: 'Your offers' })).toBeVisible();
	// exact: true -- #515's hidden "North side, due Jan 4, 2027" sibling
	// (naming the Accept/Decline buttons) otherwise substring-matches too.
	await expect(page.getByText('North side', { exact: true })).toBeVisible();
	await expect(page.getByText('Jan 4, 2027', { exact: true })).toBeVisible();
	await expect(page.getByText('Two prenatal visits, on call from 38 weeks.')).toBeVisible();
	await expect(page.getByText('Rosa Martinez')).toHaveCount(0);

	await page.getByRole('button', { name: 'Accept' }).click();
	const yourWork = page.getByRole('region', { name: 'Your work', exact: true });
	await expect(yourWork.getByText('Payment not recorded yet')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Accept' })).toHaveCount(0);
	// #230's terminal rule, through the real stack: the Client's own
	// fields stop being served the moment the Offer leaves 'offered', so
	// the row keeps her fee and loses the area and the date.
	await expect(page.getByText('North side')).toHaveCount(0);
	await expect(page.getByText('Jan 4, 2027')).toHaveCount(0);
	await expect(page.getByText('$450.00')).toBeVisible();

	// And the Practice side reads the same answer back. { exact: true }
	// because the page now also carries #486's own Activity ledger, whose
	// "Offer accepted" row is a substring match for a bare 'Accepted'
	// query too.
	await enterPractice(context, page, headers, practiceId);
	await page.goto(`/practices/${practiceId}/engagements/${engagementId}`);
	await openSection(page, 'Offers');
	// The Offers section's card (#3035).
	const offers = page.getByRole('region', { name: 'Offers', exact: true });
	await expect(offers.getByText('Accepted', { exact: true })).toBeVisible();
	// Her acceptance put her on the Engagement, and the summary names her.
	await expect(page.getByText('Casey Contractor', { exact: true }).filter({ visible: true }).first()).toBeVisible();
});

// #1625: the Practice of one whose only Owner is a contractor Doula. The
// Staff screen's Membership edit makes her one, and that state is legal
// (GLOSSARY.md, Employment type: either value may pair with any roles).
// Nobody can send her an Offer and she cannot send one to herself, so
// her two ways on are the two each solo Owner has: the Start new work form
// names her, and one press puts her on an Engagement that has no Doula.
test('A solo Owner who is a contractor Doula is named on the Start new work form, and puts herself on an Engagement', async ({
	page,
	request,
	context
}) => {
	const { idToken, practiceId, staffId } = await seedFoundingOwner(request);
	const headers = await signIn(request, API_URL, idToken);

	const editMembership = await request.patch(bffUrl('PATCH /api/practices/{practiceId}/staff/{staffId}/membership', { practiceId, staffId }), {
		headers,
		data: { roles: ['owner', 'admin', 'doula'], employmentType: 'contractor' }
	});
	const editMembershipBody = await editMembership.text();
	expect(editMembership.ok(), `edit membership failed: ${editMembership.status()} ${editMembershipBody}`).toBe(true);

	const createClient = await request.post(bffUrl('POST /api/practices/{practiceId}/clients', { practiceId }), {
		headers,
		data: { givenName: 'Rosa', familyName: 'Martinez', email: uniqueEmail('client') }
	});
	const createClientBody = await createClient.text();
	expect(createClient.ok(), `create client failed: ${createClient.status()} ${createClientBody}`).toBe(true);
	const { id: clientId } = parseJson<{ id: string }>(createClientBody);
	const engagementId = seedEngagement(clientId, practiceId);

	await enterPractice(context, page, headers, practiceId);
	await page.goto(`/practices/${practiceId}/engagements/${engagementId}`);

	await expect(page.getByText('No Doula', { exact: true }).last()).toBeVisible();
	await page.getByRole('button', { name: 'Add a Doula' }).click();
	await page.getByRole('button', { name: 'Add me' }).click();

	await expect(page.getByText('You are on this work.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Add me' })).toHaveCount(0);
	await openSection(page, 'Activity');
	// The audit trail: the entry's title, and the Doula it added as its value (#3624).
	await expect(page.getByRole('listitem').filter({ hasText: 'Doula added' }).filter({ hasText: 'Jamie Owner' })).toBeVisible();

	// And it holds on a fresh read: she is the Doula, and there is no control.
	await page.reload();
	await expect(page.getByRole('listitem').filter({ hasText: 'Doula added' }).filter({ hasText: 'Jamie Owner' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Add me' })).toHaveCount(0);
	await expect(page.getByText('No Doula', { exact: true })).toHaveCount(0);

	// The Start new work form, for a second Client: she is the only Doula at
	// the Practice, so her option is there and is selected when the form
	// opens, and the submit attaches her.
	const createSecond = await request.post(bffUrl('POST /api/practices/{practiceId}/clients', { practiceId }), {
		headers,
		data: { givenName: 'Ines', familyName: 'Duarte', email: uniqueEmail('client') }
	});
	const createSecondBody = await createSecond.text();
	expect(createSecond.ok(), `create client failed: ${createSecond.status()} ${createSecondBody}`).toBe(true);
	const { id: secondClientId } = parseJson<{ id: string }>(createSecondBody);

	await page.goto(`/practices/${practiceId}/clients/${secondClientId}/engagement-requests/new`);
	await expect(page.getByRole('radio', { name: 'Jamie Owner (you)' })).toBeChecked();
	await page.getByRole('radio', { name: 'Postpartum', exact: true }).check();
	// The form's own write answers with the Engagement it started, which
	// is how this walk finds the page that names her.
	const written = page.waitForResponse(
		(response) =>
			response.request().method() === 'POST' &&
			response.url().endsWith(`/clients/${secondClientId}/engagement-requests`)
	);
	await page.getByRole('button', { name: 'Start new work with Ines' }).click();
	const writtenResponse = await written;
	const { engagementId: startedEngagementId } = await readJson<{ engagementId: string }>(writtenResponse);
	// #1611: an approved start lands on the Engagement it started.
	await expect(page).toHaveURL(
		new RegExp(`/practices/${practiceId}/engagements/${startedEngagementId}$`)
	);
	await openSection(page, 'Activity');
	await expect(page.getByRole('listitem').filter({ hasText: 'Doula added' }).filter({ hasText: 'Jamie Owner' })).toBeVisible();
	await expect(page.getByText('No Doula', { exact: true })).toHaveCount(0);
});

// #1598: the path that is not an Offer. A solo Owner (Owner, Admin and
// employee Doula from signup) opens an Engagement that started with No
// Doula yet. The Offers form has nobody to list, because its only Doula
// is the person at the screen, and one press puts her on the Engagement.
test('A solo Owner puts herself on an Engagement that started with no Doula', async ({
	page,
	request,
	context
}) => {
	const { idToken, practiceId } = await seedFoundingOwner(request);
	const headers = await signIn(request, API_URL, idToken);

	const createClient = await request.post(bffUrl('POST /api/practices/{practiceId}/clients', { practiceId }), {
		headers,
		data: { givenName: 'Rosa', familyName: 'Martinez', email: uniqueEmail('client') }
	});
	const createClientBody = await createClient.text();
	expect(createClient.ok(), `create client failed: ${createClient.status()} ${createClientBody}`).toBe(true);
	const { id: clientId } = parseJson<{ id: string }>(createClientBody);
	const engagementId = seedEngagement(clientId, practiceId);

	await enterPractice(context, page, headers, practiceId);
	await page.goto(`/practices/${practiceId}/engagements/${engagementId}`);

	await expect(page.getByText('No Doula', { exact: true }).last()).toBeVisible();
	await openSection(page, 'Offers');
	// #2004: the form opens only when asked.
	await page.getByRole('button', { name: 'Offer this work' }).click();
	await expect(page.getByText(/^There is no one at this Practice to offer this work to/)).toBeVisible();
	await expect(page.getByLabel('Jamie Owner')).toHaveCount(0);
	await page.getByRole('button', { name: 'Cancel' }).click();

	await page.locator('.split-back a').click();
	await page.getByRole('button', { name: 'Add a Doula' }).click();
	await page.getByRole('button', { name: 'Add me' }).click();

	await expect(page.getByText('You are on this work.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Add me' })).toHaveCount(0);
	await expect(page.getByText('No Doula', { exact: true })).toHaveCount(0);
	await openSection(page, 'Activity');
	// The audit trail: the entry's title, and the Doula it added as its value (#3624).
	await expect(page.getByRole('listitem').filter({ hasText: 'Doula added' }).filter({ hasText: 'Jamie Owner' })).toBeVisible();

	// And it holds on a fresh read: she is the Doula, and there is no control.
	await page.reload();
	await expect(page.getByRole('listitem').filter({ hasText: 'Doula added' }).filter({ hasText: 'Jamie Owner' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Add me' })).toHaveCount(0);
	await expect(page.getByText('No Doula', { exact: true })).toHaveCount(0);
});

// #3764: the same attach from the Doula's own page, and the same refusal for
// a contractor, whose page lists her Clients and offers no control.
test("An Owner adds a Doula to a Client from the Doula's page, and a contractor's page offers no such control", async ({
	page,
	request,
	context
}) => {
	const { idToken, practiceId, staffId } = await seedFoundingOwner(request);
	const headers = await signIn(request, API_URL, idToken);
	const contractor = await seedContractorDoula(request, practiceId, headers);

	const createClient = await request.post(bffUrl('POST /api/practices/{practiceId}/clients', { practiceId }), {
		headers,
		data: { givenName: 'Rosa', familyName: 'Martinez', email: uniqueEmail('client') }
	});
	const createClientBody = await createClient.text();
	expect(createClient.ok(), `create client failed: ${createClient.status()} ${createClientBody}`).toBe(true);
	const { id: clientId } = parseJson<{ id: string }>(createClientBody);
	const engagementId = seedEngagement(clientId, practiceId);

	await enterPractice(context, page, headers, practiceId);

	await page.goto(`/practices/${practiceId}/staff/${contractor.staffId}`);
	await expect(page.getByText('No Clients in care')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Add to a Client' })).toHaveCount(0);
	const refused = await request.put(
		bffUrl('PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}', {
			practiceId,
			engagementId,
			staffId: contractor.staffId
		}),
		{ headers }
	);
	expect(refused.status()).toBe(422);

	await page.goto(`/practices/${practiceId}/staff/${staffId}`);
	const clients = page.getByRole('region', { name: 'Clients', exact: true });
	await expect(clients.getByText('No Clients in care')).toBeVisible();
	await page.getByRole('button', { name: 'Add to a Client' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Rosa Martinez' }).click();
	await page.getByRole('button', { name: 'Add to this Client' }).click();

	await expect(page.getByText('You are on this work.')).toBeVisible();
	await clients.getByRole('link', { name: 'Rosa Martinez' }).click();
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/engagements/${engagementId}$`));
	await openSection(page, 'Activity');
	await expect(page.getByRole('listitem').filter({ hasText: 'Doula added' }).filter({ hasText: 'Jamie Owner' })).toBeVisible();
});
