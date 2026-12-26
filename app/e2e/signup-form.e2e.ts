import { expect, test, type Page } from '@playwright/test';
import { enterPractice, signIn } from './auth';
import { API_URL, PREVIEW_SERVER_ORIGIN } from './ports';
import { seedContractorDoula } from './portalClient';
import { practiceSignupSource } from './stack';
import { seedAccountWithNoPractice, seedFoundingOwner, uniqueEmail, STAFF_PASSWORD } from './staffSignup';
import { findAnswer } from './typeToFind';

// Every other spec in this suite provisions its Practice with
// POST /api/staff/signup directly (fixture setup is not automation, #207) --
// this is the one spec that drives the signup journey itself (#2049: three
// question pages and a check page), so the screens under the whole suite
// are exercised at least once.

/**
 * Walks the journey from its first page to the check page: about you,
 * the Practice's name (left empty when none is given), where she works.
 */
async function walkToCheck(
	page: Page,
	{ email, practiceName, query = '' }: { email: string; practiceName?: string; query?: string }
) {
	await page.goto(`/signup${query}`);
	await page.getByLabel('First name').fill('Jamie');
	await page.getByLabel('Last name').fill('Owner');
	await page.getByLabel('Email address').fill(email);
	await page.getByLabel('Password').fill(STAFF_PASSWORD);
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/signup\/practice$/);
	if (practiceName) await page.getByLabel('What is your Practice called? (optional)').fill(practiceName);
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/signup\/where$/);
	await findAnswer(page, 'Find a state', 'New York');
	// #1166: chosen rather than left on whatever zone the runner reports,
	// so what the journey sends is the same on a laptop and in CI.
	await findAnswer(page, 'Find a timezone', 'Eastern time (New York)');
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/signup\/check$/);
}

// #1531: the Practice this creates has a brand-new Owner with an
// unverified email and no second factor, and neither keeps her out of
// it: she lands on her Practice overview straight after Create your
// Practice, with no visit to /mfa/enroll (ADR-0026's amendment for
// #1492). The IndexedDB/cookie checks below are about the signup
// exchange itself.
test('Signing up through the journey lands the new Owner on her Practice overview', async ({ page }) => {
	await walkToCheck(page, { email: uniqueEmail('signup-form'), practiceName: 'Riverside Doulas' });

	// #2049: a reload on the check page keeps every answer but the
	// password, which is asked for again on the first page.
	await page.reload();
	await expect(page.getByText('Riverside Doulas')).toBeVisible();
	await page.getByRole('button', { name: 'Create your Practice' }).click();
	await page.getByRole('link', { name: 'Enter a password' }).click();
	await expect(page).toHaveURL(/\/signup\?from=check$/);
	await page.getByLabel('Password').fill(STAFF_PASSWORD);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(/\/signup\/check$/);

	// #1547: the agreement sentence sits above the button and is its description.
	await expect(page.getByRole('button', { name: 'Create your Practice' })).toHaveAccessibleDescription(
		/^By creating your Practice, you agree to the Terms of Service \(opens in new tab\) and the Privacy Policy \(opens in new tab\)/
	);
	await page.getByRole('button', { name: 'Create your Practice' }).click();

	await expect(page).toHaveURL(/\/practices\/[^/?]+$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
	// #2182: the act that made the Practice says so, by name, in a status
	// that takes focus on arrival -- and only on arrival: a reload of the
	// same Overview says nothing.
	const created = page.getByRole('status').filter({ hasText: 'Riverside Doulas is ready. Start with a Client you have now.' });
	await expect(created).toBeVisible();
	await expect(created).toBeFocused();
	// The Practice's name is the top bar's to show (#2141), so that is
	// where the name typed at signup is looked for.
	await expect(page.getByText('Riverside Doulas', { exact: true }).locator('visible=true')).toBeVisible();

	// #149: the app exchanges the ID token for the session cookie and signs
	// out of the Firebase JS SDK locally, and the SDK keeps its user in memory
	// only (#2233), so nothing shows up in indexedDBLocalPersistence's store.
	const authRecordCount = await page.evaluate(
		() =>
			new Promise<number>((resolve) => {
				const openRequest = indexedDB.open('firebaseLocalStorageDb');
				openRequest.addEventListener('error', () => resolve(0));
				openRequest.addEventListener('success', () => {
					const database = openRequest.result;
					if (!database.objectStoreNames.contains('firebaseLocalStorage')) {
						database.close();
						resolve(0);
						return;
					}
					const countRequest = database
						.transaction('firebaseLocalStorage', 'readonly')
						.objectStore('firebaseLocalStorage')
						.count();
					countRequest.addEventListener('success', () => {
						database.close();
						resolve(countRequest.result);
					});
					countRequest.addEventListener('error', () => {
						database.close();
						resolve(0);
					});
				});
			})
	);
	expect(authRecordCount, 'Identity Platform credential left behind in IndexedDB after signup').toBe(0);

	// HttpOnly means no script on the page can read the session credential
	// this way. Name only, never a value: see session-cookie.e2e.ts for the
	// attribute checks.
	const readableCookies = await page.evaluate(() => document.cookie);
	expect(readableCookies, 'session cookie is readable from document.cookie').not.toContain('__session');

	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
	await expect(created).toHaveCount(0);
});

// #1393: the tags on the first address reach the Practice's row, across the
// journey's pages and a reload that drops them from the address.
test('The UTM tags she arrived with are stored on the Practice and dropped from the tab', async ({ page }) => {
	await walkToCheck(page, {
		email: uniqueEmail('signup-tagged'),
		query: '?utm_source=booth&utm_medium=card&utm_campaign=january&utm_content=front'
	});
	await page.reload();
	await page.getByRole('button', { name: 'Create your Practice' }).click();
	await page.getByRole('link', { name: 'Enter a password' }).click();
	await page.getByLabel('Password').fill(STAFF_PASSWORD);
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.getByRole('button', { name: 'Create your Practice' }).click();

	await expect(page).toHaveURL(/\/practices\/[^/?]+$/);
	const practiceId = new URL(page.url()).pathname.split('/').at(-1)!;
	expect(practiceSignupSource(practiceId)).toBe('booth|card|january|front');
	expect(await page.evaluate(() => sessionStorage.getItem('signup-draft'))).toBeNull();
});

// #1536: a solo doula who works under her own name leaves the Practice
// name empty, and the Practice she lands in is called by her name, first
// name then last name.
test('An empty Practice name gives the new Practice her own name', async ({ page }) => {
	await walkToCheck(page, { email: uniqueEmail('signup-own-name') });
	await page.getByRole('button', { name: 'Create your Practice' }).click();

	await expect(page).toHaveURL(/\/practices\/[^/?]+$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
	await expect(page.getByRole('navigation').getByText('Jamie Owner', { exact: true }).locator('visible=true')).toBeVisible();
});

// #3377: an account with no Practice that signs in is sent to /no-practice,
// and "Set up a Practice" there does not ask for the address and password
// she has just signed in with. She names herself and her Practice, and the
// session she holds makes it.
test('A signed-in account with no Practice sets one up without being asked for a password', async ({
	page,
	request,
	context
}) => {
	const { headers, email } = await seedAccountWithNoPractice(request);
	await context.addCookies([
		{
			name: '__session',
			value: headers.Cookie.replace('__session=', ''),
			url: PREVIEW_SERVER_ORIGIN,
			httpOnly: true,
			secure: false,
			sameSite: 'Lax'
		}
	]);

	await page.goto('/no-practice');
	await page.getByRole('link', { name: 'Set up a Practice' }).click();

	await expect(page).toHaveURL(/\/signup$/);
	await expect(page.getByText(email)).toBeVisible();
	await expect(page.getByLabel('Email address')).toHaveCount(0);
	await expect(page.getByLabel('Password')).toHaveCount(0);
	await page.getByLabel('First name').fill('Jamie');
	await page.getByLabel('Last name').fill('Owner');
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/signup\/practice$/);
	await page.getByLabel('What is your Practice called? (optional)').fill('Second Wind Doulas');
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/signup\/where$/);
	await findAnswer(page, 'Find a state', 'New York');
	await findAnswer(page, 'Find a timezone', 'Eastern time (New York)');
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/signup\/check$/);
	await expect(page.getByText(email)).toBeVisible();
	await page.getByRole('button', { name: 'Create your Practice' }).click();

	await expect(page).toHaveURL(/\/practices\/[^/?]+$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
	await expect(
		page.getByRole('status').filter({ hasText: 'Second Wind Doulas is ready. Start with a Client you have now.' })
	).toBeVisible();
});

// #4864: a contractor Doula follows the door on Add a Client. The journey
// asks only about the new Practice, and both Practices are then in the
// switcher.
test('A contractor Doula sets up a Practice of their own from Add a Client', async ({ page, request, context }) => {
	const agency = await seedFoundingOwner(request, { practiceName: 'Rooted Test Collective' });
	const owner = await signIn(request, API_URL, agency.idToken);
	const contractor = await seedContractorDoula(request, agency.practiceId, owner);
	await enterPractice(context, page, contractor.headers, agency.practiceId);

	await page.goto(`/practices/${agency.practiceId}/clients/new`);
	await page.getByRole('link', { name: 'Set up a Practice' }).click();

	await expect(page).toHaveURL(/\/signup\/practice$/);
	await page.getByLabel('What is your Practice called? (optional)').fill('Casey Birth Care');
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/signup\/where$/);
	await expect(page.getByText('Which state do you work from?')).toHaveCount(0);
	await findAnswer(page, 'Find a timezone', 'Eastern time (New York)');
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/signup\/check$/);
	await expect(page.getByText("Other Practices you work at can't see this one.")).toBeVisible();
	await page.getByRole('button', { name: 'Create your Practice' }).click();

	await expect(
		page.getByRole('status').filter({ hasText: 'Casey Birth Care is ready. Start with a Client you have now.' })
	).toBeVisible();
	await expect(page).not.toHaveURL(new RegExp(agency.practiceId));
	await page.getByRole('button', { name: 'Casey Birth Care' }).filter({ visible: true }).click();
	await expect(page.getByRole('link', { name: /Rooted Test Collective/ }).filter({ visible: true })).toBeVisible();
});

// #3758: Sign out on the journey's first page navigates to the page it is
// on, so only the real router shows that the status arrives and takes focus.
test('Signing out on the first page says so and keeps the names typed', async ({ page, request, context }) => {
	const { headers } = await seedAccountWithNoPractice(request);
	await context.addCookies([
		{
			name: '__session',
			value: headers.Cookie.replace('__session=', ''),
			url: PREVIEW_SERVER_ORIGIN,
			httpOnly: true,
			secure: false,
			sameSite: 'Lax'
		}
	]);

	await page.goto('/signup');
	await page.getByLabel('First name').fill('Tasha');
	await page.getByLabel('Last name').fill('Bell');
	await page.getByRole('button', { name: 'Sign out' }).click();

	const signedOut = page.getByRole('status').filter({ hasText: 'Signed out' });
	await expect(signedOut).toBeVisible();
	await expect(signedOut).toBeFocused();
	await expect(page.getByLabel('Email address')).toBeVisible();
	await expect(page.getByLabel('First name')).toHaveValue('Tasha');
	await expect(page.getByLabel('Last name')).toHaveValue('Bell');

	await page.reload();
	await expect(page.getByLabel('Email address')).toBeVisible();
	await expect(signedOut).toHaveCount(0);
});

// #1547 (ADR-0053): pressing Create your Practice is the Practice's agreement
// to the Terms of Service and the Privacy Policy, and the Practice's
// activity, reached from Settings, shows it in a few words, with who and
// the date.
test("The Practice's activity shows that its Owner agreed to the terms at signup", async ({ page }) => {
	await walkToCheck(page, { email: uniqueEmail('signup-terms') });
	await page.getByRole('button', { name: 'Create your Practice' }).click();
	await expect(page).toHaveURL(/\/practices\/[^/?]+$/);

	await page.getByRole('link', { name: 'Settings' }).filter({ visible: true }).first().click();
	await page.getByRole('link', { name: 'Activity' }).click();

	const agreement = page.getByRole('listitem').filter({ hasText: 'Terms accepted' });
	await expect(agreement).toBeVisible();
	await expect(agreement).toContainText('You,');
	await expect(agreement.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/);
});
