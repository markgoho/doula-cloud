import type { ComponentProps } from 'svelte';
import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import FormPage from './FormPage.svelte';
import InPanel from '#testing/InPanel.svelte';
// The loading Skeleton reserves space with `var(--text-body-size)`, which
// only exists once the tokens are loaded -- the real app loads them in the
// root layout. See practice-landing.svelte.spec.ts's identical import.
import '#lib/styles/app.css';

function textSnippet(text: string) {
	return createRawSnippet(() => ({ render: () => `<p>${text}</p>` }));
}

type SetupOptions = Partial<ComponentProps<typeof FormPage>>;

/*
 * Nested under `props` rather than passed flat, unlike the other Template
 * specs: `intro` is also the name of a Svelte mount option (the transition
 * flag), so a flat `intro` is read as an option and every real prop beside
 * it is rejected as unknown. The region name is ADR-0018's and stays.
 */
async function setup(overrides: SetupOptions = {}) {
	return render(FormPage, {
		props: {
			title: 'New client',
			fieldsets: [
				{ legend: 'About the client', content: textSnippet('Name and contact') },
				{ legend: 'Birth preferences', content: textSnippet('Questions the Practice added') }
			],
			actions: textSnippet('Save client'),
			...overrides
		}
	});
}

describe('FormPage.svelte', () => {
	it('draws a back link that names where it goes, above the error summary and the title', async () => {
		await setup({ backHref: '/practices/p1/settings', backLabel: 'Settings', errorSummary: textSnippet('There is a problem') });

		const back = page.getByRole('link', { name: 'Settings' });
		await expect.element(back).toBeVisible();
		await expect.element(back).toHaveAttribute('href', '/practices/p1/settings');
		const summary = page.getByText('There is a problem').element();
		const title = page.getByRole('heading', { level: 1, name: 'New client' }).element();
		expect(back.element().compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(back.element().compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('draws the back link while the page is still loading', async () => {
		await setup({ backHref: '/practices/p1/settings', read: { status: 'loading', label: 'Loading the form' } });

		await expect.element(page.getByRole('link', { name: 'Back' })).toBeVisible();
	});

	it('draws no back link when none is given', async () => {
		await setup();

		expect(page.getByRole('link').elements()).toHaveLength(0);
	});

	it('renders the title as the page h1', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 1, name: 'New client' })).toBeVisible();
	});

	it('draws an act beside the title', async () => {
		await setup({ titleAction: createRawSnippet(() => ({ render: () => '<a href="#add">Add a question</a>' })) });

		await expect.element(page.getByRole('link', { name: 'Add a question' })).toBeVisible();
	});

	// #1710: a save that lands on a form says what it did there, in
	// GOV.UK's position for a notification banner, before the h1, and
	// after an error summary, which comes first on any page that has one.
	it('renders the outcome as a focused status, before the title and after the error summary', async () => {
		await setup({
			outcome: 'Ada saved as a Client.',
			errorSummary: textSnippet('There is a problem')
		});

		const status = page.getByRole('status').filter({ hasText: 'Ada saved as a Client.' });
		await expect.element(status).toHaveFocus();
		const summary = page.getByText('There is a problem').element();
		const notice = status.element();
		const title = page.getByRole('heading', { level: 1, name: 'New client' }).element();
		expect(summary.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(notice.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	// The message belongs to the form once it is there to read; a
	// Skeleton in its place would announce the message twice, once now and
	// again when the form arrives and the region mounts a second time.
	it('renders no outcome while the form loads', async () => {
		await setup({ outcome: 'Ada saved as a Client.', read: { status: 'loading', label: 'Loading the Client' } });

		await expect.element(page.getByText('Ada saved as a Client.')).not.toBeInTheDocument();
	});

	it('renders each fieldset with its legend as a real fieldset element', async () => {
		const { container } = await setup();

		expect(container.querySelectorAll('fieldset')).toHaveLength(2);
		await expect.element(page.getByText('About the client')).toBeVisible();
		await expect.element(page.getByText('Questions the Practice added')).toBeVisible();
	});

	// #425: `invite` has two groups and no name for either, so an entry
	// with no legend must not print an empty one.
	it('renders a group with no legend as a plain stack, not an unnamed fieldset', async () => {
		const { container } = await setup({
			fieldsets: [{ content: textSnippet('Email address') }, { content: textSnippet('Roles') }]
		});

		expect(container.querySelectorAll('fieldset')).toHaveLength(0);
		expect(container.querySelectorAll('legend')).toHaveLength(0);
		await expect.element(page.getByText('Email address')).toBeVisible();
		await expect.element(page.getByText('Roles')).toBeVisible();
	});

	// The old key was the legend, so two groups sharing one -- or two
	// unnamed groups, both `undefined` -- collided into a single node.
	it('renders both of two fieldsets that share a legend', async () => {
		const { container } = await setup({
			fieldsets: [
				{ legend: 'Birth preferences', content: textSnippet('First section') },
				{ legend: 'Birth preferences', content: textSnippet('Second section') }
			]
		});

		expect(container.querySelectorAll('fieldset')).toHaveLength(2);
		await expect.element(page.getByText('First section')).toBeVisible();
		await expect.element(page.getByText('Second section')).toBeVisible();
	});

	it('renders a variable number of fieldsets, as ADR-0017 requires', async () => {
		const { container } = await setup({ fieldsets: [] });

		expect(container.querySelectorAll('fieldset')).toHaveLength(0);
		await expect.element(page.getByText('Save client')).toBeVisible();
	});

	it('always renders the actions region', async () => {
		await setup();

		await expect.element(page.getByText('Save client')).toBeVisible();
	});

	it('omits the intro and the error summary region when neither is given', async () => {
		await setup();

		await expect.element(page.getByText('Tell us about the birth')).not.toBeInTheDocument();
		await expect.element(page.getByText('There is a problem')).not.toBeInTheDocument();
	});

	/*
	 * ADR-0018's rule, asserted rather than trusted (#467): the region is a
	 * named Snippet prop and the Template renders nothing of its own into
	 * it -- no empty box, no hidden live region for a screen reader to trip
	 * over on a clean form. Four children: the h1, two fieldsets and the
	 * actions cluster.
	 */
	it('renders nothing in the error summary region when no snippet is passed', async () => {
		const { container } = await setup();

		expect(container.querySelectorAll(':scope center-l > stack-l > *')).toHaveLength(4);
	});

	it('renders the intro between the title and the first fieldset', async () => {
		await setup({ intro: textSnippet('Tell us about the birth') });

		const intro = page.getByText('Tell us about the birth').element();
		const legend = page.getByText('About the client').element();

		expect(intro.compareDocumentPosition(legend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	/*
	 * Above the <h1>, which is GOV.UK's position and the one `QuestionPage`
	 * already takes. It sat below the title until #467: on a refused submit
	 * the problem is why the reader is back on this page at all, so she
	 * meets it before the page's own name.
	 */
	it('renders the error summary above the title, the intro and the fields', async () => {
		await setup({
			errorSummary: textSnippet('There is a problem'),
			intro: textSnippet('Tell us about the birth')
		});

		const summary = page.getByText('There is a problem').element();
		const title = page.getByRole('heading', { level: 1, name: 'New client' }).element();
		const intro = page.getByText('Tell us about the birth').element();
		const legend = page.getByText('About the client').element();

		expect(summary.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(summary.compareDocumentPosition(intro) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(summary.compareDocumentPosition(legend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('caps the form at the form measure, not the full page width, and renders no chrome', async () => {
		const { container } = await setup();

		expect(container.querySelector('center-l')).toHaveAttribute('max', 'var(--form-max)');
		expect(container.querySelector('center-l')).toHaveAttribute('gutters', 'var(--page-gutter)');
		expect(container.querySelector('form')).toBeNull();
		expect(container.querySelector('nav')).toBeNull();
	});

	it('drops the form cap for a summary screen that asks for isWide (#3437)', async () => {
		const { container } = await setup({ isWide: true });

		expect(container.querySelector('center-l')).toHaveAttribute('max', 'none');
	});

	it('renders the title and a skeleton while loading, instead of the fieldsets (#480)', async () => {
		const { container } = await setup({ read: { status: 'loading', label: 'Loading your account' } });

		expect(container.querySelector('center-l')).toHaveAttribute('max', 'var(--form-max)');
		await expect.element(page.getByRole('heading', { level: 1, name: 'New client' })).toBeVisible();
		await expect.element(page.getByRole('status', { name: 'Loading your account' })).toBeVisible();
		expect(container.querySelectorAll('fieldset')).toHaveLength(0);
		await expect.element(page.getByText('Save client')).not.toBeInTheDocument();
	});

	it('renders the title and a Notice on a load failure, instead of the fieldsets (#480)', async () => {
		const { container } = await setup({ read: { status: 'failed', message: 'Failed to load your account' } });

		expect(container.querySelector('center-l')).toHaveAttribute('max', 'var(--form-max)');
		await expect.element(page.getByRole('heading', { level: 1, name: 'New client' })).toBeVisible();
		await expect.element(page.getByText('Failed to load your account')).toBeVisible();
		expect(container.querySelectorAll('fieldset')).toHaveLength(0);
	});

});

describe('FormPage.svelte in a settings panel (#3617)', () => {
	it.each([
		['loaded', undefined],
		['loading', { status: 'loading', label: 'Loading the rates' }],
		['failed', { status: 'failed', message: 'Rates did not load.' }]
	] as const)('titles a %s page as a level 2 heading', async (_state, read) => {
		await render(InPanel, {
			props: {
				component: FormPage,
				props: { title: 'Rates', fieldsets: [{ legend: 'Rates', content: textSnippet('Birth rate') }], read }
			}
		});

		await expect.element(page.getByRole('heading', { level: 2, name: 'Rates' })).toBeVisible();
		expect(page.getByRole('heading', { level: 1 }).query()).toBeNull();
	});
});
