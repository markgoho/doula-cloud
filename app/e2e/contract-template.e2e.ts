import { expect, test } from '@playwright/test';
import { API_URL } from './ports';
import { enterPractice, signIn } from './auth';
import { seedFoundingOwner } from './staffSignup';

// Exercises the settings screen from app/src/routes/practices/[practiceId]/settings/contract-template
// end-to-end -- the pieces it's built from (contractTemplate.ts, ContractTermsEditor.svelte) have
// their own Vitest coverage, but this is the only test that renders the actual route and hits the real
// API, proving a new Practice's first questions, the draft and the save work together.
test('a new Practice answers what its Contract covers, changes the draft and saves it', async ({
	page,
	request,
	context
}) => {
	const { idToken, practiceId } = await seedFoundingOwner(request);

	const staffHeaders = await signIn(request, API_URL, idToken);
	await enterPractice(context, page, staffHeaders, practiceId);
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));

	// Through Settings, which is where these screens live now that the
	// shell's six-item nav replaced the temporary header of links (#452).
	await page.getByRole('link', { name: 'Settings' }).first().click();
	await page.getByRole('main').getByRole('link', { name: /^Contract/ }).click();
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/settings/contract-template$`));

	// Signup's own terms are still there, so the screen asks first.
	// This Practice has set no Rates, so what it offers is asked too.
	await page.getByRole('radio', { name: 'Births' }).check();
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByRole('group', { name: 'What should your Contract cover?' })).toBeVisible();
	await page.getByRole('checkbox', { name: 'Photos' }).check();
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.getByLabel('Prenatal visits').fill('4');
	await page.getByLabel('Postpartum visits').fill('2');
	await page.getByLabel('Due when the Client signs').fill('$400');
	await page.getByLabel('Weeks pregnant when the rest is due').fill('36');
	await page.getByLabel('Weeks pregnant when on call starts').fill('38');
	await page.getByRole('button', { name: 'Make my Contract' }).click();

	// The days of notice were left empty, so the draft has a blank and the
	// save refuses it.
	await page.getByRole('button', { name: 'Save' }).click();
	await page.getByRole('link', { name: 'Fill in [days] under Canceling' }).click();
	const canceling = page.getByRole('textbox', { name: 'Canceling terms' });
	await expect(canceling).toBeFocused();

	// Then save, navigate away and back -- each visit re-fetches
	// from the server (the route's onMount), proving the save round-tripped
	// through the real API rather than only updating client-side state.
	// A client-side nav, not a full page.reload(), matches how Firebase Auth
	// state is exercised elsewhere in this suite (plan-templates.e2e.ts).
	await canceling.fill('Let us know two weeks ahead.');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Terms saved.' })).toBeVisible();
	// #2194: a founding Owner holds no Client yet, so she is linked on to
	// her first one.
	await expect(page.getByRole('link', { name: 'Next, add your first Client' })).toBeVisible();

	// Another setting and back, each time through the page of every setting.
	await page.getByRole('link', { name: 'All Settings' }).click();
	await page.getByRole('main').getByRole('link', { name: /^Timezone/ }).click();
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/settings/timezone$`));
	await page.getByRole('link', { name: 'All Settings' }).click();
	await page.getByRole('main').getByRole('link', { name: /^Contract/ }).click();
	const sections = page.getByRole('list', { name: 'Sections' });
	await expect(sections.getByRole('button', { name: /^Canceling Let us know two weeks ahead\./ })).toBeVisible();
	await expect(sections.getByText('4 prenatal visits')).toBeVisible();
	await expect(sections.getByRole('button', { name: /^Photos/ })).toBeVisible();
	await expect(page.getByText('{{')).toHaveCount(0);
});
