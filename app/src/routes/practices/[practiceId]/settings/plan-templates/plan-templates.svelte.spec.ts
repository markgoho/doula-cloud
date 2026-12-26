/*
 * A plan's questions (#2193, #3617): the plan type's questions as they are
 * asked, each the way into its own drawer, one "Add a question" beside the
 * heading, and no Save of its own -- what a question's save did is said
 * here when it lands (#2194, #1710).
 */
import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './PlanTemplateList.svelte';
import { practiceSession, toApiResponder, toPageState, type RouteFixture } from '../../../../routeFixture.js';
import { asDoula, birthTemplate, careTemplate, fixture } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));

const replaceState = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ replaceState, goto: vi.fn(), afterNavigate: vi.fn() }));

const takeOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ takeOutcome }));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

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
	return testPage.getByRole('link').filter({ hasNotText: /Add a (question|heading)|Read more about/ });
}

describe('plan-templates settings screen: the plan type (#3617)', () => {
	it('shows the Care Plan questions by default, titled for the plan', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Care Plan' })).toBeVisible();
		await expect.element(changeLinks().first()).toHaveTextContent(defined(careTemplate.fields[0]).label);
	});

	it('opens on the plan type the address names', async () => {
		await setup({ url: `${fixture.url}?plan=birth_plan` });

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Birth Plan' })).toBeVisible();
		await expect.element(changeLinks().first()).toHaveTextContent(defined(birthTemplate.fields[0]).label);
	});
});

describe('plan-templates settings screen: the list (#2193)', () => {
	it("makes each question the way into its own drawer, on the plan type's address", async () => {
		await setup();

		await expect.element(changeLinks().first()).toHaveAttribute(
			'href',
			`/practices/practice-1/settings/plan-templates/care_plan/${defined(careTemplate.fields[0]).id}`
		);
		expect(changeLinks().elements()).toHaveLength(careTemplate.fields.length);
	});

	it('opens each Birth Plan question on the Birth Plan address', async () => {
		await setup({ url: `${fixture.url}?plan=birth_plan` });

		await expect.element(changeLinks().first()).toHaveAttribute(
			'href',
			`/practices/practice-1/settings/plan-templates/birth_plan/${defined(birthTemplate.fields[0]).id}`
		);
	});

	it('has one add, which opens a new question, and no Save', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Add a question' }))
			.toHaveAttribute('href', '/practices/practice-1/settings/plan-templates/care_plan/new');
		expect(testPage.getByRole('button', { name: 'Save' }).query()).toBeNull();
	});

	it('says what the save that landed here did', async () => {
		await setup({ outcome: 'Care Plan questions saved' });

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Care Plan questions saved' })).toBeVisible();
	});

	it('says so when the plan type cannot be read', async () => {
		const refusing: RouteFixture = {
			...fixture,
			respond: () => jsonResponse({ message: "The Plan Template couldn't be read." }, 500)
		};
		await setup({ subject: refusing });

		await expect.element(testPage.getByText(SERVICE_PROBLEM)).toBeVisible();
		expect(changeLinks().query()).toBeNull();
	});
});

describe('plan-templates settings screen: what plans keep', () => {
	it('says a plan already filled in keeps its questions', async () => {
		await setup();

		await expect.element(testPage.getByText("For your Staff. Clients don't see it.")).toBeVisible();
	});
});

/*
 * #2244: the PUT refuses a Doula, so a Doula
 * gets the questions to read and no control whose save the BFF would
 * refuse: no Change, no "Add a question", and a line that says who may.
 */
describe('plan-templates settings screen: a reader who may not change them (#2244)', () => {
	it('lists the questions to a Doula, with nothing that changes them', async () => {
		await setup({ subject: { ...fixture, pageData: asDoula.pageData } });

		await expect.element(testPage.getByText(defined(careTemplate.fields[0]).label)).toBeVisible();
		await expect.element(testPage.getByText('Set by Riverside Doula Collective')).toBeVisible();
		expect(changeLinks().query()).toBeNull();
		expect(testPage.getByRole('link', { name: 'Add a question' }).query()).toBeNull();
	});

	it('gives an Admin the editor an Owner has', async () => {
		await setup({ subject: { ...fixture, pageData: practiceSession(['admin']) } });

		await expect.element(changeLinks().first()).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Add a question' })).toBeVisible();
		expect(testPage.getByText('Set by', { exact: false }).query()).toBeNull();
	});

	it('tells an Owner nothing about who may change them', async () => {
		await setup();

		await expect.element(changeLinks().first()).toBeVisible();
		expect(testPage.getByText('Set by', { exact: false }).query()).toBeNull();
	});
});

describe('the Plan Templates list: the title line and the help block (#4345)', () => {
	const birth = `${fixture.url}?plan=birth_plan`;

	it.each([
		['an Owner, on the Care Plan', fixture.pageData, fixture.url, "For your Staff. Clients don't see it.", 'About the Care Plan', 'care-plan'],
		['a Doula, on the Care Plan', asDoula.pageData, fixture.url, "Clients don't see it.", 'About the Care Plan', 'care-plan'],
		['an Owner, on the Birth Plan', fixture.pageData, birth, 'Your Clients can read and print it.', 'About the Birth Plan', 'birth-plan'],
		['a Doula, on the Birth Plan', asDoula.pageData, birth, 'Clients can read and print it.', 'About the Birth Plan', 'birth-plan']
	])('speaks to %s', async (_, pageData, url, line, heading, at) => {
		await setup({ subject: { ...fixture, pageData }, url });

		await expect.element(testPage.getByText(line, { exact: true })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: heading })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: /Read more about the/ }))
			.toHaveAttribute('href', expect.stringMatching(new RegExp(`/help/[a-z-]+/settings/${at}$`)));
	});
});
