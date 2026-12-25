/*
 * #865: the screen says what the terms are for and the fact that makes
 * editing them safe.
 *
 * The first fact is asserted for both callers on purpose. A Doula
 * reads this screen and cannot save from it, but "editing here cannot
 * reach a Contract already written" is orientation, not a write control,
 * and a screen that explains itself only to the person who may change it
 * leaves everyone else guessing.
 */
import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page as testPage, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { practiceSession, toApiResponder, toPageState, type RouteVariant } from '../../../../routeFixture.js';
import { asDoula, fixture, noClientYet, starting } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

/*
 * What the screen says it is -- the one fact both sessions are asked for.
 */
const PURPOSE = "Contracts you've already written won't change";
const READER_PURPOSE = "Contracts already written won't change";

interface SetupOptions {
	/*
	 * The fixture variant to mount. Omitted is the fixture's own session,
	 * which is an Owner.
	 */
	as?: RouteVariant;
}

async function setup({ as }: SetupOptions = {}) {
	Object.assign(pageState, toPageState(as ? { ...fixture, ...as } : fixture));
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(toApiResponder({ ...fixture, ...as }));
	await render(Page, {});
}

/*
 * `intro` matches a substring rather than the whole paragraph: the
 * assertion should fail when a fact goes missing, not when a comma moves.
 */
function intro(fact: string) {
	return testPage.getByText(fact, { exact: false });
}

describe('contract-template settings screen: it introduces itself (#865)', () => {
	it('says a Contract already written keeps its terms', async () => {
		await setup();

		await expect.element(intro(PURPOSE)).toBeVisible();
	});

	it('introduces itself to a caller who cannot change the terms', async () => {
		await setup({ as: asDoula });

		await expect.element(intro(READER_PURPOSE)).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'About the Contract' })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Read more about the Contract (opens in new tab)' }))
			.toHaveAttribute('href', expect.stringMatching(/\/help\/[a-z-]+\/settings\/contract-template$/));
		expect(testPage.getByText('Add a section for anything else', { exact: false }).query()).toBeNull();
	});
});

/*
 * #2194 (MO-G13): the save said "Saved." and nothing else, which tells
 * her something happened but not what, nor what it changes. The status
 * names what was saved and what it reaches from here; it is a polite
 * status in place, and takes no focus, because Save is still there
 * (docs/design/govuk-alignment.md, Notification banner).
 */
const SAVED =
	'Terms saved. New Contracts will use them.';

function saveButton() {
	return testPage.getByRole('button', { name: 'Save' });
}

function firstClientLink() {
	return testPage.getByRole('link', { name: 'Next, add your first Client' });
}

describe('contract-template settings screen: what a save says (#2194)', () => {
	it('says what was saved and what it changes from here', async () => {
		await setup();

		await saveButton().click();

		await expect.element(testPage.getByRole('status')).toHaveTextContent(SAVED);
	});

	it('leaves focus on Save, which is still there', async () => {
		await setup();

		await saveButton().click();

		await expect.element(testPage.getByRole('status')).toBeVisible();
		await expect.element(saveButton()).toHaveFocus();
	});

	it('links an Owner on to her first Client while the Practice holds none', async () => {
		await setup({ as: noClientYet });

		await expect
			.element(firstClientLink())
			.toHaveAttribute('href', '/practices/practice-1/clients/new?from=contract-template');
	});

	it('draws no link once the Practice holds a Client', async () => {
		await setup();

		await expect.element(saveButton()).toBeVisible();
		expect(firstClientLink().query()).toBeNull();
	});

	it('draws no link for a caller who cannot change the terms', async () => {
		await setup({
			as: { ...asDoula, pageData: { session: { ...practiceSession(['doula']).session, hasClients: false } } }
		});

		await expect.element(intro(READER_PURPOSE)).toBeVisible();
		expect(firstClientLink().query()).toBeNull();
	});
});

/*
 * #2244, #4605: an Owner or an Admin may change the terms, and a Doula reads
 * them as laid out, each detail by its name. No screen here shows a token.
 */
const noToken = () => expect(document.body.textContent).not.toContain('{{');

describe('contract-template settings screen: who gets the editor (#2244)', () => {
	it.each([
		['an Owner', fixture],
		['an Admin', { ...fixture, pageData: practiceSession(['admin']) }]
	])('gives %s the sections to change, and Save', async (_who, as) => {
		await setup({ as });

		await expect.element(testPage.getByRole('button', { name: /^Dates of care/ })).toBeVisible();
		await expect.element(saveButton()).toBeVisible();
		expect(testPage.getByText('Set by', { exact: false }).query()).toBeNull();
		noToken();
	});

	it('gives a Doula the terms to read, with no field and no Save', async () => {
		await setup({ as: asDoula });

		await expect.element(testPage.getByRole('heading', { name: 'Dates of care' })).toBeVisible();
		await expect.element(testPage.getByText('Care start date through Care end date')).toBeVisible();
		await expect.element(testPage.getByText('Set by Riverside Doula Collective')).toBeVisible();
		expect(testPage.getByRole('button', { name: /^Dates of care/ }).query()).toBeNull();
		expect(saveButton().query()).toBeNull();
		noToken();
	});

	it('gives a reader the starting terms, and no question', async () => {
		await setup({ as: { ...starting, ...asDoula } });

		await expect.element(testPage.getByRole('heading', { name: 'Dates of care' })).toBeVisible();
	});
});

const press = (name: string) => testPage.getByRole('button', { name }).click();
const saved = () => {
	const [, init] = apiFetchWithSession.mock.lastCall as [string, RequestInit];
	return (JSON.parse(init.body as string) as { prose: string }).prose;
};

describe('contract-template settings screen: the terms as sections (#4591)', () => {
	it('reads them as a Client would, with a sample Client', async () => {
		await setup();
		await testPage.getByRole('radio', { name: 'Read as a Client' }).click();

		await expect.element(testPage.getByText('Mar 2, 2027 through Jun 14, 2027')).toBeVisible();
		await expect.element(testPage.getByText('between Riverside Doula Collective and Sarah Lee', { exact: false })).toBeVisible();
		noToken();
	});

	it('first asks an Owner with no terms of their own what the Contract covers', async () => {
		await setup({ as: starting });
		await expect.element(testPage.getByRole('radio', { name: 'Births' })).toBeChecked();
		expect(saveButton().query()).toBeNull();
		await press('Continue');
		await expect.element(testPage.getByRole('group', { name: 'What should your Contract cover?' })).toBeVisible();

		await press('Continue');
		await testPage.getByLabelText('Days of notice to cancel').fill('14');
		await press('Make my Contract');

		await expect.element(testPage.getByRole('button', { name: /^Canceling .* at least 14 days ahead\.$/ })).toBeVisible();
		await expect.element(saveButton()).toBeVisible();
	});

	it('keeps the starting terms where they are asked for', async () => {
		await setup({ as: starting });
		await press('Use the starting terms');

		await expect.element(testPage.getByRole('button', { name: /^Dates of care/ })).toBeVisible();
	});

	it('offers the sections that fit the answer, whatever the Rates say (#4625)', async () => {
		await setup({ as: starting });
		await testPage.getByRole('radio', { name: 'Postpartum care' }).click();
		await press('Use the starting terms');
		await press('Add a section');

		await expect.element(testPage.getByRole('button', { name: /^Shifts/ })).toBeVisible();
		expect(testPage.getByRole('button', { name: /^On call/ }).query()).toBeNull();
	});

	it('offers every section where the Rates cannot be read', async () => {
		await setup({ as: { ...fixture, respond: (path) => (path.endsWith('/rates') ? jsonResponse({ code: 'INTERNAL', message: 'It broke' }, 500) : fixture.respond!(path)) } });
		await press('Add a section');

		await expect.element(testPage.getByRole('button', { name: /^Shifts/ })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /^On call/ })).toBeVisible();
	});

	it('refuses a blank, shows where it is from either view, and saves once it is filled', async () => {
		await setup();
		await press('Add a section');
		await testPage.getByRole('button', { name: /^Canceling/ }).click();
		await testPage.getByRole('radio', { name: 'Read as a Client' }).click();
		apiFetchWithSession.mockClear();

		await saveButton().click();
		await expect
			.element(testPage.getByRole('link', { name: 'Fill in [days] under Canceling' }))
			.toHaveAttribute('href', `#${testPage.getByRole('textbox', { name: 'Canceling terms' }).element().id}`);
		expect(apiFetchWithSession).not.toHaveBeenCalled();

		await testPage.getByRole('textbox', { name: 'Canceling terms' }).click();
		await userEvent.keyboard('{Control>}a{/Control}Two weeks ahead.');
		await saveButton().click();

		await expect.element(testPage.getByRole('status')).toHaveTextContent(SAVED);
		expect(saved()).toMatch(/## Canceling\n\nTwo weeks ahead\.$/);
		expect(testPage.getByText('There is a problem').query()).toBeNull();
	});

	it('says why the service refused a save', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValue(jsonResponse({ code: 'INTERNAL', message: 'It broke' }, 500));

		await saveButton().click();

		await expect.element(testPage.getByText(SERVICE_PROBLEM)).toBeVisible();
		expect(testPage.getByText(SAVED).query()).toBeNull();
	});

	it('says why the terms could not be read, and offers none to save', async () => {
		await setup({ as: { ...fixture, respond: () => jsonResponse({ code: 'NOT_FOUND', message: 'No terms yet' }, 404) } });

		await expect.element(testPage.getByText('No terms yet')).toBeVisible();
		expect(saveButton().query()).toBeNull();
	});
});
