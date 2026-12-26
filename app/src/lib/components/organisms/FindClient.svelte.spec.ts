import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import '#lib/styles/app.css';
import FindClient from './FindClient.svelte';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
const navigation = vi.hoisted(() => ({ after: undefined as (() => void) | undefined }));
vi.mock('$app/navigation', () => ({
	afterNavigate: (callback: () => void) => {
		navigation.after = callback;
	}
}));

const clientNamed = (clientId: string, name: string) => ({ clientId, name, careGroup: 'notYet' });
const answer = (items: unknown[], hasMore = false) => apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse({ items, hasMore })));

const field = () => page.getByRole('searchbox', { name: 'Find a Client' });

async function setup({ addHref }: { addHref?: string } = {}) {
	await render(FindClient, { practiceId: 'p1', timeZone: 'America/New_York', ...(addHref && { addHref }) });
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	answer([clientNamed('c1', 'Millie Boyd'), clientNamed('c2', 'Milly Okafor')]);
});

describe('FindClient', () => {
	it('asks for nothing until something is typed, then lists the Clients found', async () => {
		await setup();
		expect(apiFetchWithSession).not.toHaveBeenCalled();

		await field().fill('mil');

		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toHaveAttribute('href', '/practices/p1/clients/c1');
		await expect.element(page.getByRole('status')).toHaveTextContent('2 results');
		expect(String(apiFetchWithSession.mock.calls[0]![0])).not.toContain('mil');
	});

	it('puts the rows away when the field is emptied', async () => {
		await setup();
		await field().fill('mil');
		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toBeVisible();

		await page.getByRole('button', { name: 'Clear search' }).click();

		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).not.toBeInTheDocument();
	});

	it('goes to the first row on Enter', async () => {
		await setup();
		await field().fill('mil');
		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toBeVisible();

		await userEvent.keyboard('{Enter}');

		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toHaveFocus();
	});

	it('puts the rows away when focus leaves, and draws them again on the way back', async () => {
		await setup();
		await field().fill('mil');
		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toBeVisible();

		(field().element() as HTMLInputElement).blur();
		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).not.toBeInTheDocument();

		await field().click();
		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toBeVisible();
	});

	it('keeps the rows while one is pressed', async () => {
		await setup();
		await field().fill('mil');
		const row = page.getByRole('link', { name: 'Millie Boyd' });
		await expect.element(row).toBeVisible();

		const press = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
		row.element().dispatchEvent(press);

		expect(press.defaultPrevented).toBe(true);
	});

	it('empties itself once a page is opened', async () => {
		await setup();
		await field().fill('mil');

		navigation.after!();

		await expect.element(field()).toHaveValue('');
	});

	it('says when nobody matches, with the way to add the Client', async () => {
		answer([]);
		await setup({ addHref: '/practices/p1/clients/new?from=clients' });
		await field().fill('zelda');

		await expect.element(page.getByText('No Clients match').last()).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Add a Client' })).toHaveAttribute('href', '/practices/p1/clients/new?from=clients');
	});

	it('offers a contractor no Client to add', async () => {
		answer([]);
		await setup();
		await field().fill('zelda');

		await expect.element(page.getByText('No Clients match').last()).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Add a Client' })).not.toBeInTheDocument();
	});

	it('says when there are more', async () => {
		answer([clientNamed('c1', 'Millie Boyd')], true);
		await setup();
		await field().fill('mil');

		await expect.element(page.getByText('First 1 shown')).toBeVisible();
	});

	it('says when the read failed, and reads again', async () => {
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse({}, 500)));
		await setup();
		await field().fill('mil');
		await expect.element(page.getByText("Your Clients didn't load.")).toBeVisible();

		answer([clientNamed('c1', 'Millie Boyd')]);
		await page.getByRole('button', { name: 'Try again' }).click();

		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toBeVisible();
	});

	it('drops an answer that a later one overtook, whether it landed or failed', async () => {
		const first = Promise.withResolvers<Response>();
		apiFetchWithSession.mockImplementationOnce(() => first.promise);
		await setup();
		await field().fill('zel');
		await expect.element(page.getByLabelText('Loading Clients')).toBeVisible();
		await field().fill('mil');
		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toBeVisible();

		first.resolve(jsonResponse({ items: [clientNamed('c9', 'Zelda Ito')], hasMore: false }));

		await expect.element(page.getByRole('link', { name: 'Zelda Ito' })).not.toBeInTheDocument();

		const failing = Promise.withResolvers<Response>();
		apiFetchWithSession.mockImplementationOnce(() => failing.promise);
		await field().fill('zeld');
		await vi.waitFor(() => expect(apiFetchWithSession.mock.calls.length).toBeGreaterThan(2));
		await field().fill('mill');
		await vi.waitFor(() => expect(apiFetchWithSession.mock.calls.length).toBeGreaterThan(3));
		failing.reject(new TypeError('gone'));

		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toBeVisible();
		await expect.element(page.getByText("Your Clients didn't load.")).not.toBeInTheDocument();
	});
});
