/*
 * A plan's questions (#2193, #3617): GOV.UK's "Add another" shape. A
 * Summary list of the plan type's questions, a Change on each to its own
 * page, one "Add a question", and no Save of its own -- what a question's
 * save did is said here when it lands (#2194, #1710).
 *
 * #866's Care Plan / Birth Plan switcher stays: `aria-selected` names the
 * current type, a roving `tabindex` keeps both reachable, and arrow keys
 * move focus between them without switching the plan shown (manual
 * activation -- selecting a tab fetches its template).
 */
import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { practiceSession, toApiResponder, toPageState, type RouteFixture } from '../../../../routeFixture.js';
import { asDoula, birthTemplate, careTemplate, fixture } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));

const replaceState = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ replaceState, goto: vi.fn() }));

const takeOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ takeOutcome }));

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({
	apiFetchWithSession
}));

interface SetupOptions {
	subject?: RouteFixture;
	url?: string;
	outcome?: string;
}

async function setup({ subject = fixture, url = fixture.url, outcome }: SetupOptions = {}) {
	Object.assign(pageState, toPageState({ ...subject, url }));
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(toApiResponder(subject));
	replaceState.mockReset();
	takeOutcome.mockReset();
	takeOutcome.mockReturnValue(outcome);
	await render(Page, {});
}

function changeLinks() {
	return testPage.getByRole('listitem').getByRole('link');
}

describe('plan-templates settings screen: the plan type (#3617)', () => {
	it('shows the Care Plan questions by default, titled for the plan', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Care Plan' })).toBeVisible();
		await expect.element(changeLinks().first()).toHaveTextContent(careTemplate.fields[0].label);
	});

	it('opens on the plan type the address names', async () => {
		await setup({ url: `${fixture.url}?plan=birth_plan` });

		await expect.element(testPage.getByRole('heading', { name: 'Birth Plan' })).toBeVisible();
		await expect.element(changeLinks().first()).toHaveTextContent(birthTemplate.fields[0].label);
	});
});

describe('plan-templates settings screen: the list (#2193)', () => {
	it("gives each question a Change to its own page, on the plan type's address", async () => {
		await setup();

		await expect.element(changeLinks().first()).toHaveAttribute(
			'href',
			`/practices/practice-1/settings/plan-templates/care_plan/${careTemplate.fields[0].id}`
		);
		expect(changeLinks().elements()).toHaveLength(careTemplate.fields.length);
	});

	it('gives each Birth Plan question a Change on the Birth Plan address', async () => {
		await setup({ url: `${fixture.url}?plan=birth_plan` });

		await expect.element(changeLinks().first()).toHaveAttribute(
			'href',
			`/practices/practice-1/settings/plan-templates/birth_plan/${birthTemplate.fields[0].id}`
		);
	});

	it('has one add, which asks the kind of answer first, and no Save', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Add a question' }))
			.toHaveAttribute('href', '/practices/practice-1/settings/plan-templates/care_plan/kind');
		expect(testPage.getByRole('button', { name: 'Save' }).query()).toBeNull();
	});

	it('says what the save that landed here did', async () => {
		await setup({ outcome: 'Care Plan questions saved.' });

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Care Plan questions saved.' })).toBeVisible();
	});

	it('says so when the plan type cannot be read', async () => {
		const refusing: RouteFixture = {
			...fixture,
			respond: () => jsonResponse({ message: 'The Plan Template could not be read.' }, 500)
		};
		await setup({ subject: refusing });

		await expect.element(testPage.getByText('The Plan Template could not be read.')).toBeVisible();
		expect(changeLinks().query()).toBeNull();
	});
});

describe('plan-templates settings screen: what plans keep', () => {
	it('says a plan already filled in keeps its questions', async () => {
		await setup();

		await expect.element(testPage.getByText('Plans already filled in keep their questions.')).toBeVisible();
	});
});

/*
 * #2244: the PUT is OwnerOnly (#1407), so a reader who is not an Owner
 * gets the questions to read and no control whose save the BFF would
 * refuse: no Change, no "Add a question", and a line that says who may.
 */
describe('plan-templates settings screen: a reader who may not change them (#2244)', () => {
	it.each([
		['a Doula', asDoula.pageData],
		['an Admin', practiceSession(['admin'])]
	])('lists the questions to %s, with nothing that changes them', async (_who, pageData) => {
		await setup({ subject: { ...fixture, pageData } });

		await expect.element(testPage.getByText(careTemplate.fields[0].label)).toBeVisible();
		await expect.element(testPage.getByText('Only a Practice Owner can change these questions.')).toBeVisible();
		expect(changeLinks().query()).toBeNull();
		expect(testPage.getByRole('link', { name: 'Add a question' }).query()).toBeNull();
	});

	it('tells an Owner nothing about who may change them', async () => {
		await setup();

		await expect.element(changeLinks().first()).toBeVisible();
		expect(testPage.getByText('Only a Practice Owner can change these questions.').query()).toBeNull();
	});
});
