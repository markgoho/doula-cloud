import { page as testPage, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { zoneLabel } from '#lib/timezones.js';
import { asDoula, fixture, ownerWithoutSecondFactor, pageUrl, respond } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { practiceSession, toApiResponder, toPageState } from '../../../routeFixture.js';
import NameSetting from './name/TestNameSetting.svelte';
import Page from './TestSettings.svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';
// jscpd:ignore-start -- the module mocks every route spec installs

vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

const navigation = vi.hoisted(() => ({
	before: [] as ((navigation: unknown) => void)[],
	goto: vi.fn()
}));
vi.mock('$app/navigation', () => ({
	beforeNavigate: (callback: (navigation: unknown) => void) => {
		navigation.before.push(callback);
	},
	afterNavigate: vi.fn(),
	goto: navigation.goto,
	invalidateAll: vi.fn(),
	replaceState: vi.fn()
}));

async function setup(
	variant: Partial<typeof fixture> = {},
	answer: (path: string, init?: RequestInit) => Promise<Response> = toApiResponder(fixture)
) {
	Object.assign(pageState, toPageState({ ...fixture, ...variant }));
	apiFetchWithSession.mockImplementation(answer);
	await render(variant.url?.endsWith('/name') ? NameSetting : Page, {});
}

function rowFor(name: string) {
	return testPage.getByRole('link', { name: new RegExp(`^${name}`) });
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	navigation.before.length = 0;
	navigation.goto.mockReset();
});

describe('the Settings overview', () => {
	it('shows an Owner every group, each setting with its value, and deletion last', async () => {
		await setup();

		for (const heading of ['Practice', 'Care', 'Getting paid', 'Insurance', 'Security', 'DoulaCloud account']) {
			await expect.element(testPage.getByRole('heading', { name: heading, exact: true })).toBeVisible();
		}
		await expect.element(testPage.getByText(zoneLabel('America/Indiana/Indianapolis'))).toBeVisible();
		await expect.element(testPage.getByText('Written', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('3 questions', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('1 question', { exact: true })).toBeVisible();
		await expect
			.element(testPage.getByText('From the day a doula takes the birth, until 14 days past the due date'))
			.toBeVisible();
		await expect.element(testPage.getByText('Birth $12,345.00 with 12.5 postpartum hours, postpartum $9,876.00, postpartum $145.00 an hour, $155.50 overnight')).toBeVisible();
		await expect.element(testPage.getByText('T1032 HD TS U7 U8 $99,999.99, T1033 none')).toBeVisible();
		await expect.element(testPage.getByText('128 Credits')).toBeVisible();
		await expect.element(testPage.getByText('2 addresses')).toBeVisible();
		await expect.element(testPage.getByText(pageUrl).first()).toBeVisible();

		await expect.element(rowFor('Website')).toHaveAttribute('href', '/practices/practice-1/settings/website');
		await expect.element(rowFor('Care Plan')).toHaveAttribute('href', '/practices/practice-1/settings/plan-templates');
		await expect
			.element(rowFor('Birth Plan'))
			.toHaveAttribute('href', '/practices/practice-1/settings/plan-templates?plan=birth_plan');
		await expect.element(rowFor('Claim charges')).toHaveAttribute('href', '/practices/practice-1/settings/claim-charges');
		await expect.element(rowFor('Claims')).toHaveAttribute('href', '/practices/practice-1/settings/billing-setup');
		await expect.element(rowFor('Stripe and invoices')).toHaveAttribute('href', '/practices/practice-1/settings/payments');
		await expect.element(rowFor('Credits')).toHaveAttribute('href', '/practices/practice-1/settings/credits');
		await expect.element(rowFor('Activity')).toHaveAttribute('href', '/practices/practice-1/activity');
		await expect.element(rowFor('Download your data')).toHaveAttribute('href', '/practices/practice-1/settings/export');
		await expect
			.element(rowFor('Delete this Practice'))
			.toHaveAttribute('href', '/practices/practice-1/settings/delete');
	});

	it('shows a Doula the templates to read and Activity, and nothing she may not change', async () => {
		await setup(asDoula);

		await expect.element(rowFor('Care Plan')).toBeVisible();
		await expect.element(rowFor('Birth Plan')).toBeVisible();
		await expect.element(rowFor('Contract')).toBeVisible();
		await expect.element(rowFor('Activity')).toBeVisible();
		for (const hidden of ['Practice name', 'Rates', 'Claim charges', 'Credits', 'Delete this Practice']) {
			expect(rowFor(hidden).query()).toBeNull();
		}
	});

	it('gives an Admin the Owner-or-Admin settings and none of the Owner-only ones', async () => {
		await setup({ pageData: practiceSession(['admin']) });

		await expect.element(rowFor('Practice name')).toHaveAttribute('href', '/practices/practice-1/settings/name');
		await expect.element(rowFor('Website')).toHaveAttribute('href', '/practices/practice-1/settings/website');
		await expect.element(rowFor('Request link')).toHaveAttribute('href', '/practices/practice-1/settings/request-link');
		await expect.element(rowFor('Timezone')).toHaveAttribute('href', '/practices/practice-1/settings/timezone');
		await expect.element(rowFor('Rates')).toHaveAttribute('href', '/practices/practice-1/settings/rates');
		await expect.element(rowFor('Activity')).toBeVisible();
		await expect.element(rowFor('Care Plan')).toBeVisible();
		await expect.element(rowFor('Contract')).toBeVisible();
		for (const ownerOnly of ['Two-factor authentication for all Staff', 'Download your data', 'Delete this Practice']) {
			expect(rowFor(ownerOnly).query()).toBeNull();
		}
	});

	it('says nothing about two-factor beside the download, even to an Owner without it', async () => {
		await setup(ownerWithoutSecondFactor);

		await expect.element(rowFor('Download your data')).not.toHaveTextContent('two-factor');
	});

	it('reads a listed zone the label the Timezone question offered', async () => {
		await setup(
			{},
			(path) => Promise.resolve(path.endsWith('/timezone') ? jsonResponse({ timezone: 'America/Phoenix' }) : respond(path))
		);

		await expect.element(testPage.getByText('Mountain time, no daylight saving (Phoenix)')).toBeVisible();
	});

	it('says which value could not be read, and still shows the rest', async () => {
		await setup({}, (path: string) =>
			Promise.resolve(path.endsWith('/rates') ? jsonResponse({ message: 'internal error' }, 500) : respond(path))
		);

		await expect.element(testPage.getByText("Couldn't load")).toBeVisible();
		await expect.element(testPage.getByText('128 Credits')).toBeVisible();
	});

	it('reads the values three at a time', async () => {
		let inFlight = 0;
		let most = 0;
		await setup({}, async (path: string) => {
			inFlight += 1;
			most = Math.max(most, inFlight);
			await new Promise((resolve) => { setTimeout(resolve, 5); });
			inFlight -= 1;
			return respond(path);
		});

		await expect.element(testPage.getByText('128 Credits')).toBeVisible();
		expect(most).toBeLessThanOrEqual(3);
	});
});

function leave(to: string) {
	const navigationEvent = {
		type: 'link',
		from: { url: new URL('https://example.test/practices/practice-1/settings') },
		to: { url: new URL(to) },
		cancel: vi.fn()
	};
	for (const callback of navigation.before) callback(navigationEvent);
	return navigationEvent;
}

describe('a setting', () => {
	it('is a page of its own, headed by its name, with one link up to every setting', async () => {
		await setup({ url: 'https://example.test/practices/practice-1/settings/name' });

		await expect.element(testPage.getByRole('heading', { name: 'Practice name', level: 1 })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'All Settings' })).toHaveAttribute('href', '/practices/practice-1/settings');
		expect(testPage.getByRole('link', { name: 'Rates' }).elements()).toHaveLength(0);
	});

	it('has no link up from the overview itself', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
		expect(testPage.getByRole('link', { name: 'All Settings' }).elements()).toHaveLength(0);
	});
});

describe('leaving a setting with something typed', () => {
	it('lets a move through when nothing was typed', async () => {
		await setup();

		const event = leave('https://example.test/practices/practice-1/settings/rates');

		expect(event.cancel).not.toHaveBeenCalled();
	});

	it('asks first when something was typed, and goes when it is confirmed', async () => {
		await setup({ url: 'https://example.test/practices/practice-1/settings/name' });
		await testPage.getByLabelText('Practice name', { exact: true }).fill('Rooted Birth Circle');

		const event = leave('https://example.test/practices/practice-1/settings/rates');

		expect(event.cancel).toHaveBeenCalled();
		await expect.element(testPage.getByRole('heading', { name: 'Leave without saving?' })).toBeVisible();
		await userEvent.click(testPage.getByRole('button', { name: 'Leave without saving' }));
		expect(navigation.goto).toHaveBeenCalledWith('/practices/practice-1/settings/rates');
	});

	it('goes to the place on the page the link named', async () => {
		await setup({ url: 'https://example.test/practices/practice-1/settings/name' });
		await testPage.getByLabelText('Practice name', { exact: true }).fill('Rooted Birth Circle');

		leave('https://example.test/practices/practice-1/engagements/engagement-1#contract');
		await userEvent.click(testPage.getByRole('button', { name: 'Leave without saving' }));

		expect(navigation.goto).toHaveBeenCalledWith('/practices/practice-1/engagements/engagement-1#contract');
	});

	it.each([
		{
			name: 'lets a move through once a save landed',
			answer: () => jsonResponse({ name: 'Rooted Birth Circle' }),
			shown: 'Practice name changed to Rooted Birth Circle',
			isAsked: false
		},
		{
			name: 'still asks after a save the boundary refused, so the answers are not lost',
			answer: () => jsonResponse({ message: 'Enter a name of 100 characters or fewer' }, 400),
			shown: 'Enter a name of 100 characters or fewer',
			isAsked: true
		}
	])('$name', async ({ answer, shown, isAsked }) => {
		await setup({ url: 'https://example.test/practices/practice-1/settings/name' }, (path: string, init?: RequestInit) =>
			Promise.resolve(init?.method === 'PUT' ? answer() : respond(path))
		);
		await testPage.getByLabelText('Practice name', { exact: true }).fill('Rooted Birth Circle');
		await userEvent.click(testPage.getByRole('button', { name: 'Save' }));
		await expect.element(testPage.getByText(shown, { exact: false }).first()).toBeVisible();

		const event = leave('https://example.test/practices/practice-1/settings/rates');

		expect(event.cancel.mock.calls.length > 0).toBe(isAsked);
	});

	it('still asks after a press that is not on a button', async () => {
		await setup({ url: 'https://example.test/practices/practice-1/settings/name' });
		await testPage.getByLabelText('Practice name', { exact: true }).fill('Rooted Birth Circle');
		await userEvent.click(testPage.getByRole('heading', { name: 'Practice name', level: 1 }));

		const event = leave('https://example.test/practices/practice-1/settings/rates');

		expect(event.cancel).toHaveBeenCalled();
	});

	it('stays on the setting when told to keep editing', async () => {
		await setup({ url: 'https://example.test/practices/practice-1/settings/name' });
		await testPage.getByLabelText('Practice name', { exact: true }).fill('Rooted Birth Circle');
		leave('https://example.test/practices/practice-1/settings/rates');

		await userEvent.click(testPage.getByRole('button', { name: 'Keep editing' }));

		expect(navigation.goto).not.toHaveBeenCalled();
	});

	it('holds a page unload with the browser’s own prompt', async () => {
		await setup({ url: 'https://example.test/practices/practice-1/settings/name' });
		await testPage.getByLabelText('Practice name', { exact: true }).fill('Rooted Birth Circle');
		const event = { type: 'leave', to: undefined, from: undefined, cancel: vi.fn() };
		for (const callback of navigation.before) callback(event);

		expect(event.cancel).toHaveBeenCalled();
	});
});
