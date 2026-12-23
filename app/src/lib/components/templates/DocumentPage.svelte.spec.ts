import type { ComponentProps } from 'svelte';
import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import DocumentPage from './DocumentPage.svelte';
// The loading Skeleton reserves space with `var(--text-body-size)`, which
// only exists once the tokens are loaded -- the real app loads them in the
// root layout. See ListPage.svelte.spec.ts's identical import.
import '#lib/styles/app.css';

function textSnippet(text: string) {
	return createRawSnippet(() => ({ render: () => `<p>${text}</p>` }));
}

type SetupOptions = Partial<ComponentProps<typeof DocumentPage>>;

async function setup(overrides: SetupOptions = {}) {
	return render(DocumentPage, {
		props: {
			title: 'Contract',
			backHref: '/portal/engagements/engagement-1',
			content: textSnippet('The agreed scope of service'),
			...overrides
		}
	});
}

// "Exactly one h1" is a fact about the whole rendered tree, not about any
// one heading -- the named `querySelector` exception for a document fact
// (.claude/rules/svelte-tests.md, case 3).
// The frame a document stands in before it has content: capped, with its
// way back and its one title, and none of the content.
async function expectFramedWithoutContent(container: HTMLElement) {
	expect(container.querySelector('center-l')).toHaveAttribute('max', 'var(--measure)');
	await expect.element(page.getByRole('link', { name: 'Back' })).toBeVisible();
	await expect.element(page.getByRole('heading', { level: 1, name: 'Contract' })).toBeVisible();
	await expect.element(page.getByText('The agreed scope of service')).not.toBeInTheDocument();
	expect(h1Count(container)).toBe(1);
}

function h1Count(container: HTMLElement) {
	return container.querySelectorAll('h1').length;
}

describe('DocumentPage.svelte', () => {
	it('renders the title as the one h1, and the content under it', async () => {
		const { container } = await setup();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Contract' })).toBeVisible();
		await expect.element(page.getByText('The agreed scope of service')).toBeVisible();
		expect(h1Count(container)).toBe(1);
	});

	it('names the screen in the tab title, with the Practice as the service', async () => {
		await setup({ serviceName: 'Riverside Doulas' });

		await expect.poll(() => document.title).toBe('Contract — Riverside Doulas');
	});

	it('puts the back link above the h1, labeled "Back" unless told otherwise', async () => {
		await setup();

		const back = page.getByRole('link', { name: 'Back' });
		await expect.element(back).toHaveAttribute('href', '/portal/engagements/engagement-1');
		const heading = page.getByRole('heading', { level: 1 }).element();
		expect(back.element().compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('draws no back link where the screen gives none, for a shell whose nav already answers it', async () => {
		await setup({ backHref: undefined });

		await expect.element(page.getByRole('heading', { level: 1, name: 'Contract' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Back' })).not.toBeInTheDocument();
	});

	it('takes a back label that names where the link goes', async () => {
		await setup({ backLabel: 'Back to Invoices' });

		await expect.element(page.getByRole('link', { name: 'Back to Invoices' })).toBeVisible();
	});

	it('takes the width it is given when it draws a side beside its column', async () => {
		const { container } = await setup({ isWide: true });

		expect(container.querySelector('center-l')).toHaveAttribute('max', 'none');
	});

	it('caps the page at the measure, inside the page gutters, and renders no chrome', async () => {
		const { container } = await setup();

		expect(container.querySelector('center-l')).toHaveAttribute('max', 'var(--measure)');
		expect(container.querySelector('center-l')).toHaveAttribute('gutters', 'var(--page-gutter)');
		expect(container.querySelector('nav')).toBeNull();
		expect(container.querySelector('header')).toBeNull();
	});

	it('renders the title, the back link and a skeleton while loading, instead of the content', async () => {
		const { container } = await setup({ read: { status: 'loading', label: 'Loading Contract' } });

		await expectFramedWithoutContent(container);
		await expect.element(page.getByRole('status', { name: 'Loading Contract' })).toBeVisible();
	});

	it('renders the title, the back link and a Notice on a load failure, instead of the content', async () => {
		const { container } = await setup({ read: { status: 'failed', message: 'Failed to load Contract' } });

		await expectFramedWithoutContent(container);
		await expect.element(page.getByText('Failed to load Contract')).toBeVisible();
		// `data-load-error` has no accessible signal by design -- it is the
		// fact accessibility.e2e.ts reads to refuse scanning this branch.
		expect(container.querySelector('[data-load-error]')).not.toBeNull();
	});

	it('draws what the page holds without its read under the failure, and nowhere else', async () => {
		const besideFailure = textSnippet('Call the Practice');
		const { unmount } = await setup({ read: { status: 'failed', message: 'Failed to load Contract' }, besideFailure });
		await expect.element(page.getByText('Call the Practice')).toBeVisible();
		await unmount();

		await setup({ besideFailure });
		await expect.element(page.getByText('The agreed scope of service')).toBeVisible();
		expect(page.getByText('Call the Practice').elements()).toHaveLength(0);
	});

	it('renders the title, the back link and the "none yet" sentence when the document does not exist yet', async () => {
		const { container } = await setup({ empty: 'No contract has been sent for your care yet.' });

		await expectFramedWithoutContent(container);
		await expect.element(page.getByText('No contract has been sent for your care yet.')).toBeVisible();
		expect(container.querySelector('[data-load-error]')).toBeNull();
	});

	it('offers the one action that makes the document beside its "none yet" sentence', async () => {
		await setup({ empty: 'No Birth Plan yet.', emptyAction: { label: 'Start the Birth Plan', href: '/plan' } });

		await expect
			.element(page.getByRole('link', { name: 'Start the Birth Plan' }))
			.toHaveAttribute('href', '/plan');
	});

	it('prefers a failed read over empty', async () => {
		await setup({ read: { status: 'failed', message: 'Failed to load Contract' }, empty: 'None yet.' });

		await expect.element(page.getByText('Failed to load Contract')).toBeVisible();
		await expect.element(page.getByText('None yet.')).not.toBeInTheDocument();
	});

	it('prefers loading over empty', async () => {
		await setup({ read: { status: 'loading', label: 'Loading Contract' }, empty: 'None yet.' });

		await expect.element(page.getByRole('status', { name: 'Loading Contract' })).toBeVisible();
		await expect.element(page.getByText('None yet.')).not.toBeInTheDocument();
	});
});
