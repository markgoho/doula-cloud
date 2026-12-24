import { createRawSnippet } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import type { Outcome, StepUpOutcome } from '../act.ts';
import { SERVICE_PROBLEM } from '../session.ts';
import ListedPractices from './ListedPractices.svelte';
import PracticeIdField from './PracticeIdField.svelte';
import ReadScreen from './ReadScreen.svelte';
import SegmentNameField from './SegmentNameField.svelte';
import StepUpChange from './StepUpChange.svelte';

const appPage = vi.hoisted(() => ({ data: { operator: { name: 'Mark Goho', email: 'mark@example.com' } } }));
vi.mock('$app/state', () => ({ page: appPage }));
const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));
const freshIdToken = vi.hoisted(() => vi.fn(async () => 'fresh-token'));
vi.mock('../firebase.ts', () => ({ freshIdToken }));

beforeEach(() => {
	goto.mockReset();
	vi.stubGlobal(
		'fetch',
		vi.fn<typeof fetch>(async () => new Response(undefined, { status: 204 }))
	);
});

const signedOutRead = async (): Promise<Outcome<string>> => ({ kind: 'signed-out' });

const said = createRawSnippet((value: () => string) => ({ render: () => `<p>Read ${value()}</p>` }));

describe('ReadScreen', () => {
	it('draws what it read', async () => {
		await render(ReadScreen<string>, { title: 'Flags', load: async () => ({ kind: 'ok', value: 'it' }), children: said });

		await expect.element(page.getByText('Read it')).toBeVisible();
	});

	it('keeps its heading and says why when the read fails', async () => {
		await render(ReadScreen<string>, { title: 'Flags', load: () => Promise.reject(new TypeError('down')), children: said });

		await expect.element(page.getByRole('heading', { level: 1, name: 'Flags' })).toBeVisible();
		await expect.element(page.getByText(SERVICE_PROBLEM)).toBeVisible();
	});

	it('sends a signed-out operator to sign in', async () => {
		await render(ReadScreen<string>, { title: 'Flags', load: signedOutRead, children: said });

		await expect.poll(() => goto).toHaveBeenCalledWith('/sign-in');
	});
});

const back = { href: '/flags/example', label: 'Back to example' };

async function change(send: (key: string) => Promise<StepUpOutcome<string>>, more: object = {}) {
	await render(StepUpChange<string>, {
		heading: 'Turn it on',
		submitLabel: 'Turn on',
		back,
		send,
		done: (value: string) => ({ heading: `${value} is on` }),
		children: createRawSnippet((errorFor: () => (field: string) => string | undefined) => ({
			render: () => '<p></p>',
			setup: (element) => {
				$effect(() => {
					element.textContent = `Beside the field: ${errorFor()('field') ?? 'nothing'}`;
				});
			}
		})),
		...more
	});
}

async function press() {
	await page.getByLabelText('Password').fill('pw');
	await page.getByLabelText('Authenticator app code').fill('123456');
	await page.getByRole('button', { name: 'Turn on' }).click();
}

describe('StepUpChange', () => {
	it('sends after a fresh code, says what it did and links back', async () => {
		const send = vi.fn(async (): Promise<StepUpOutcome<string>> => ({ kind: 'ok', value: 'example' }));
		await change(send);
		await expect.element(page.getByRole('link', { name: 'Back to example' })).toHaveAttribute('href', '/flags/example');

		await press();

		await expect.element(page.getByRole('heading', { level: 1, name: 'example is on' })).toHaveFocus();
		await expect.element(page.getByRole('link', { name: 'Back to example' })).toHaveAttribute('href', '/flags/example');
		expect(freshIdToken).toHaveBeenCalledWith('mark@example.com', 'pw', '123456');
		expect(send).toHaveBeenCalledOnce();
	});

	it('links on to where the change says', async () => {
		await change(async () => ({ kind: 'ok', value: 'example' }), {
			done: () => ({ heading: 'Made', next: { href: '/segments/s-1', label: 'Go to Founding' } })
		});

		await press();

		await expect.element(page.getByRole('link', { name: 'Go to Founding' })).toHaveAttribute('href', '/segments/s-1');
	});

	it('shows what the change answered with', async () => {
		await change(async () => ({ kind: 'ok', value: 'example' }), { result: said });

		await press();

		await expect.element(page.getByText('Read example')).toBeVisible();
	});

	it('sends nothing while a field is wrong', async () => {
		const send = vi.fn();
		await change(send, { check: () => [{ message: 'Enter a Practice ID', targetId: 'field' }] });

		await page.getByRole('button', { name: 'Turn on' }).click();

		await expect.element(page.getByRole('link', { name: 'Enter a Practice ID' })).toBeVisible();
		await expect.element(page.getByText('Beside the field: Enter a Practice ID')).toBeVisible();
		expect(send).not.toHaveBeenCalled();
	});

	it('says why it was refused', async () => {
		await change(async () => ({ kind: 'refused', errors: [{ message: 'Already on.' }] }));

		await press();

		await expect.element(page.getByText('Already on.')).toBeVisible();
	});

	it('sends a signed-out operator to sign in', async () => {
		await change(async () => ({ kind: 'signed-out' }));

		await press();

		await expect.poll(() => goto).toHaveBeenCalledWith('/sign-in');
	});
});

describe('ListedPractices', () => {
	const ways = { empty: 'No Practice is listed.', addHref: '/add', removeHref: (id: string) => `/${id}/remove` };

	it('links each Practice, and the way to take it off by name', async () => {
		const practices = [
			{ id: 'p-1', name: 'Rooted', deleted: false },
			{ id: 'p-2', name: 'Gone', deleted: true }
		];
		await render(ListedPractices, { practices, ...ways });

		await expect.element(page.getByRole('link', { name: 'Rooted', exact: true })).toHaveAttribute('href', '/practices/p-1');
		await expect.element(page.getByRole('link', { name: 'Remove Rooted' })).toHaveAttribute('href', '/p-1/remove');
		await expect.element(page.getByText('Gone (deleted)')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Remove Gone (deleted)' })).toHaveAttribute('href', '/p-2/remove');
	});

	it('says there is none, and offers to add one', async () => {
		await render(ListedPractices, { practices: [], ...ways });

		await expect.element(page.getByText('No Practice is listed.')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Add a Practice' })).toHaveAttribute('href', '/add');
	});
});

describe('the fields', () => {
	it('take what is typed and show what is wrong', async () => {
		await render(PracticeIdField, { error: 'Enter a Practice ID' });
		await render(SegmentNameField, { value: 'Founding' });

		await page.getByLabelText('Practice ID').fill('p-1');
		await page.getByLabelText('Segment name').fill('First ten');

		await expect.element(page.getByLabelText('Practice ID')).toHaveValue('p-1');
		await expect.element(page.getByText('Enter a Practice ID')).toBeVisible();
		await expect.element(page.getByLabelText('Segment name')).toHaveValue('First ten');
	});

	it('start empty', async () => {
		await render(PracticeIdField, {});
		await render(SegmentNameField, {});

		await expect.element(page.getByLabelText('Practice ID')).toHaveValue('');
		await expect.element(page.getByLabelText('Segment name')).toHaveValue('');
	});
});
