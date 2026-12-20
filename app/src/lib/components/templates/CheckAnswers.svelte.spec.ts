// jscpd:ignore-start -- the same imports as QuestionPage; each template spec stays self-contained
import { defined } from '#testing/defined.js';
import type { ComponentProps } from 'svelte';
import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { JourneyStep } from '#lib/components/organisms/StepRail.svelte';
import CheckAnswers, { type AnswerSection } from './CheckAnswers.svelte';
// jscpd:ignore-end

function textSnippet(text: string) {
	return createRawSnippet(() => ({ render: () => `<p>${text}</p>` }));
}

const steps: JourneyStep[] = [
	{ label: 'Who Sarah is', href: '/clients/new/name', status: 'completed' },
	{ label: 'How to reach Sarah', href: '/clients/new/email', status: 'completed' },
	{ label: 'Check your answers', href: '/clients/new/check', status: 'current' }
];

const sections: AnswerSection[] = [
	{
		heading: 'Who Sarah is',
		answers: [
			{
				label: 'Given name',
				value: 'Sarah',
				changeHref: '/clients/new/name',
				changes: 'given name'
			},
			{
				label: 'Family name',
				value: 'Whitfield',
				changeHref: '/clients/new/name',
				changes: 'family name'
			}
		]
	},
	{
		heading: 'How to reach Sarah',
		answers: [
			{
				label: 'Email address',
				value: 'sarah@example.com',
				changeHref: '/clients/new/email',
				changes: 'email address'
			}
		]
	}
];

const grouped = (groups: { heading: string; lines: string[] }[]): AnswerSection[] => [
	{
		answers: [
			{ label: 'What else Okonkwo Birth Support asks', value: 'x', changeHref: '/clients/new/sections/0', changes: 'what else', groups }
		]
	}
];

type SetupOptions =Partial<ComponentProps<typeof CheckAnswers>>;

async function setup(overrides: SetupOptions = {}) {
	return render(CheckAnswers, {
		props: {
			journey: 'Adding a client',
			steps,
			backHref: '/clients/new/email',
			title: 'Check your answers before adding Sarah',
			sections,
			actions: textSnippet('Save this client'),
			...overrides
		}
	});
}

describe('CheckAnswers.svelte', () => {
	it('renders the title as the page h1', async () => {
		await setup();

		await expect
			.element(
				page.getByRole('heading', { level: 1, name: 'Check your answers before adding Sarah' })
			)
			.toBeVisible();
	});

	it('renders one h2 per section and one row per answer', async () => {
		const { container } = await setup();

		await expect.element(page.getByRole('heading', { level: 2, name: 'Who Sarah is' })).toBeVisible();
		expect(container.querySelectorAll(':scope .row')).toHaveLength(3);
		expect([...container.querySelectorAll(':scope dt')].map((node) => node.textContent)).toEqual([
			'Given name',
			'Family name',
			'Email address'
		]);
	});

	// #2033: the built-in questions are one group under the page's title.
	it('draws no heading over a group that has none', async () => {
		await setup({ sections: [{ answers: defined(sections[1]).answers }, defined(sections[0])] });

		await expect.element(page.getByText('sarah@example.com')).toBeVisible();
		expect(page.getByRole('heading', { level: 2 }).elements().map((node) => node.textContent)).toEqual(['Who Sarah is']);
	});

	// #2621: an answer of several is one row and one Change, each group under its heading.
	it('draws a grouped answer as one row with one Change, headed when there is more than one group', async () => {
		const { container, rerender } = await setup({
			sections: grouped([
				{ heading: 'Health', lines: ['Allergies: Peanuts', 'Doctor: Not answered'] },
				{ heading: 'Birth', lines: ['Birth plan: Not answered'] }
			])
		});

		expect(container.querySelectorAll(':scope .row')).toHaveLength(1);
		expect(container.querySelectorAll(':scope .row a')).toHaveLength(1);
		await expect.element(page.getByText('Health')).toBeVisible();
		await expect.element(page.getByText('Allergies: Peanuts')).toBeVisible();
		await expect.element(page.getByText('Birth plan: Not answered')).toBeVisible();

		await rerender({ sections: grouped([{ heading: 'Okonkwo Birth Support', lines: ['Partner: Dana'] }]) });

		await expect.element(page.getByText('Partner: Dana')).toBeVisible();
		await expect.element(page.getByText('Okonkwo Birth Support', { exact: true })).not.toBeInTheDocument();
	});

	/*
	 * Every row's link reads "Change", so on its own the page's link list is
	 * the same word repeated. GOV.UK answers that with visually-hidden text
	 * naming what changes; here it is joined by aria-describedby, because a
	 * Link atom takes a label and not children.
	 */
	it('names what each Change link changes', async () => {
		const { container } = await setup();

		const rows = [...container.querySelectorAll(':scope .row')];
		const named = rows.map((row) => {
			const link = row.querySelector('a');
			const describedBy = link?.getAttribute('aria-describedby') ?? '';
			return [link?.textContent.trim(), row.querySelector(`#${describedBy}`)?.textContent];
		});
		expect(named).toEqual([
			['Change', 'given name'],
			['Change', 'family name'],
			['Change', 'email address']
		]);
	});

	it('sends each Change link back to the question it answers', async () => {
		const { container } = await setup();

		expect(container.querySelector(':scope .row a')).toHaveAttribute('href', '/clients/new/name');
	});

	it('draws no step rail for a journey of one step', async () => {
		await setup({ steps: [{ ...steps[0]!, status: 'completed' }] });

		await expect.element(page.getByRole('navigation', { name: 'Adding a client' })).not.toBeInTheDocument();
		await expect.element(page.getByText(/steps completed/)).not.toBeInTheDocument();
	});

	it('renders the step rail as a landmark named after the journey', async () => {
		await setup();

		await expect.element(page.getByRole('navigation', { name: 'Adding a client' })).toBeVisible();
	});

	/*
	 * #2005: the check page draws the journey where every question page
	 * draws it -- in the column, under Back and over the title -- so the
	 * step indicator keeps one shape and one place through the journey.
	 * It used to sit in a column of its own beside the answers. Queried
	 * by element order: "where in the column" is a fact about the tree,
	 * not about any one role.
	 */
	it('draws the step rail in the column, under the back link and over the title', async () => {
		const { container } = await setup();

		const column = container.querySelector('.column')!;
		const order = [...column.querySelectorAll(':scope a, :scope nav, :scope h1')]
			.filter((node) => node.tagName !== 'A' || node.textContent.trim() === 'Back')
			.map((node) => node.tagName);
// jscpd:ignore-start -- the same back-link case as QuestionPage; each template spec stays self-contained
		expect(order.slice(0, 3)).toEqual(['A', 'NAV', 'H1']);
	});

	it('renders a back link above everything else in the column', async () => {
		const { container } = await setup();

		const links = [...container.querySelectorAll(':scope .column a')];
		expect(defined(links[0]).textContent.trim()).toBe('Back');
	});
// jscpd:ignore-end

	it('renders the error summary above the h1, and nothing there without one', async () => {
		const { container } = await setup({ errorSummary: textSnippet('There is a problem') });

		const nodes = [...(container.querySelector('.column')?.querySelectorAll(':scope p, :scope h1') ?? [])];
		const summaryIndex = nodes.findIndex((node) => node.textContent === 'There is a problem');
		const headingIndex = nodes.findIndex((node) => node.tagName === 'H1');
		expect(summaryIndex).toBeGreaterThanOrEqual(0);
		expect(summaryIndex).toBeLessThan(headingIndex);

		const { container: bare } = await setup();
		expect(bare.textContent).not.toContain('There is a problem');
	});

	it('renders the section caption above the title', async () => {
		const { container } = await setup({ caption: 'Adding a client' });

		expect(container.querySelector('.caption')?.textContent).toBe('Adding a client');
	});

	it('renders no caption when none is given', async () => {
		const { container } = await setup();

		expect(container.querySelector('.caption')).toBeNull();
	});

	it('renders the actions region', async () => {
		await setup();

		await expect.element(page.getByText('Save this client')).toBeVisible();
	});

	// #2049: GOV.UK's declaration sits after the answers and before the
	// button it describes.
	it('renders the declaration between the answers and the actions', async () => {
		await setup({ declaration: textSnippet('By saving, you agree to the Terms.') });

		const declaration = page.getByText('By saving, you agree to the Terms.');
		await expect.element(declaration).toBeVisible();
		const lastAnswer = page.getByText('sarah@example.com').element();
		const action = page.getByText('Save this client').element();
		expect(lastAnswer.compareDocumentPosition(declaration.element()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(declaration.element().compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('renders the page frame and no chrome beyond the journey rail', async () => {
		const { container } = await setup();

		expect(container.querySelector('center-l')).toHaveAttribute('max', 'none');
		expect(container.querySelector('center-l')).toHaveAttribute('gutters', 'var(--page-gutter)');
		expect(container.querySelector('main')).toBeNull();
		expect(container.querySelector('header')).toBeNull();
		expect(container.querySelectorAll('nav')).toHaveLength(1);
	});

	it('requires the answer sections and the actions at the type level', () => {
		// @ts-expect-error -- sections and actions are required regions, and
		// this unused directive is what fails `bun run check` if that ever
		// stops being true.
		const withoutSections: ComponentProps<typeof CheckAnswers> = {
			journey: 'Adding a client',
			steps,
			backHref: '/clients/new/email',
			title: 'Check your answers before adding Sarah'
		};

		expect(withoutSections.title).toBe('Check your answers before adding Sarah');
	});
});
