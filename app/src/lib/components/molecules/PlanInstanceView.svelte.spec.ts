import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PlanInstanceView from './PlanInstanceView.svelte';
import type { Answers, Field, Masthead } from '#lib/planInstance.js';

const defaultFields: Field[] = [
	{ id: 'heading', type: 'section_header', label: 'Birth Setting', order: 0 },
	{ id: 'location', type: 'single_select', label: 'Planned birth location', options: ['Home', 'Hospital'], order: 1 },
	{ id: 'atmosphere', type: 'long_text', label: 'Atmosphere preferences', order: 2 },
	{ id: 'consent-photos', type: 'checkbox', label: 'OK to take photos', order: 3 },
	{ id: 'notify', type: 'multi_select', label: 'Notify', options: ['Partner', 'Doula'], order: 4 }
];

const masthead: Masthead = {
	clientName: 'Hannah Sorensen',
	doulas: [],
	practiceName: 'Rooted Birth Collective',
	changedOn: '2026-10-27'
};

interface SetupOptions {
	fields?: Field[];
	answers?: Answers;
	masthead?: Masthead;
	headingLevel?: 2 | 3;
}

async function setup({ fields = defaultFields, answers = {}, masthead, headingLevel = 2 }: SetupOptions = {}) {
	await render(PlanInstanceView, { fields, answers, masthead, headingLevel });
}

function valueFor(label: string) {
	return page.getByText(label).element().nextElementSibling as HTMLElement;
}

describe('PlanInstanceView.svelte', () => {
	// #2209: the page that prints names the plan before its first question,
	// so a stranger in scrubs handed it knows whose it is and how current.
	it('opens with whose plan it is, her Doula, whose Practice, and the day it last changed', async () => {
		await setup({ masthead: { ...masthead, doulas: ['Maya Okonkwo'] } });

		await expect.element(page.getByText('Name')).toBeVisible();
		expect(valueFor('Name')).toHaveTextContent('Hannah Sorensen');
		expect(valueFor('Doula')).toHaveTextContent('Maya Okonkwo');
		expect(valueFor('Practice')).toHaveTextContent('Rooted Birth Collective');
		expect(valueFor('Last changed')).toHaveTextContent('Oct 27, 2026');
	});

	// #2355: the label the Engagement hub uses for more than one Doula.
	it('names every Doula on the Engagement under one Doulas row', async () => {
		await setup({ masthead: { ...masthead, doulas: ['Maya Okonkwo', 'Lena Vasquez'] } });

		await expect.element(page.getByText('Doulas', { exact: true })).toBeVisible();
		expect(valueFor('Doulas')).toHaveTextContent('Maya Okonkwo, Lena Vasquez');
	});

	it('names only the Practice while nobody is on the Engagement', async () => {
		await setup({ masthead });

		await expect.element(page.getByText('Practice', { exact: true })).toBeVisible();
		expect(page.getByText('Doula', { exact: true }).query()).toBeNull();
		expect(page.getByText('Doulas', { exact: true }).query()).toBeNull();
	});

	it('renders no masthead when none is given', async () => {
		await setup();

		await expect.element(page.getByText('Planned birth location')).toBeVisible();
		expect(page.getByText('Last changed').query()).toBeNull();
	});
	// #2018, #2243: the print pages put it under the <h1>, the Engagement
	// page under a section's <h2>.
	it('renders a section_header field at the level it is given', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 2, name: 'Birth Setting' })).toBeVisible();
	});

	it('renders a level-3 heading under a section heading', async () => {
		await setup({ headingLevel: 3 });

		await expect.element(page.getByRole('heading', { level: 3, name: 'Birth Setting' })).toBeVisible();
	});

	it('renders the stored value for a text-shaped field', async () => {
		await setup({ answers: { location: 'Hospital', atmosphere: 'Quiet, dim lighting' } });

		await expect.element(page.getByText('Hospital')).toBeInTheDocument();
		await expect.element(page.getByText('Quiet, dim lighting')).toBeInTheDocument();
	});

	it('renders an em dash for a text-shaped field with no answer', async () => {
		await setup();

		await expect.element(valueFor('Planned birth location')).toHaveTextContent('Not answered');
	});

	it('renders Yes for a checkbox field answered true', async () => {
		await setup({ answers: { 'consent-photos': true } });

		await expect.element(valueFor('OK to take photos')).toHaveTextContent('Yes');
	});

	it('renders No for a checkbox field answered false', async () => {
		await setup({ answers: { 'consent-photos': false } });

		await expect.element(valueFor('OK to take photos')).toHaveTextContent('No');
	});

	it('renders an em dash for a checkbox field nobody answered, as progress counts it', async () => {
		await setup();

		await expect.element(valueFor('OK to take photos')).toHaveTextContent('Not answered');
	});

	it('renders the joined selected options for a multi_select field', async () => {
		await setup({ answers: { notify: ['Partner', 'Doula'] } });

		await expect.element(page.getByText('Partner, Doula')).toBeInTheDocument();
	});

	it('renders an em dash for a multi_select field with no selected options', async () => {
		await setup();

		await expect.element(valueFor('Notify')).toHaveTextContent('Not answered');
	});

	// A `<dl>` may only directly contain `<dt>`, `<dd>` and `<div>`, so a
	// section heading sits between lists rather than inside one -- see the
	// component, and e2e/accessibility.e2e.ts for the scan that found it.
	it('renders one list per section, with each heading outside its list', async () => {
		await setup({
			fields: [
				{ id: 'unfiled', type: 'short_text', label: 'Who is coming', order: 0 },
				{ id: 'heading', type: 'section_header', label: 'Birth Setting', order: 1 },
				{ id: 'location', type: 'short_text', label: 'Planned birth location', order: 2 }
			]
		});

		const lists = document.querySelectorAll('dl');
		expect(lists).toHaveLength(2);
		for (const list of lists) {
			expect([...list.children].every((child) => child.tagName === 'DIV')).toBe(true);
		}
		// The fields asked before any heading keep a list of their own.
		expect(lists[0]?.textContent).toContain('Who is coming');
		expect(lists[1]?.textContent).toContain('Planned birth location');
	});

	it('renders a section heading that has no fields under it, and no empty list', async () => {
		await setup({
			fields: [{ id: 'heading', type: 'section_header', label: 'Birth Setting', order: 0 }]
		});

		await expect.element(page.getByRole('heading', { name: 'Birth Setting' })).toBeInTheDocument();
		expect(document.querySelectorAll('dl')).toHaveLength(0);
	});

	// #2755: the record reads the answered questions, in the template's order,
	// and a heading only over one that has an answer.
	it('answeredOnly keeps the questions that have an answer, and a heading only over one', async () => {
		await render(PlanInstanceView, {
			fields: [
				{ id: 'first', type: 'section_header', label: 'Birth Setting', order: 0 },
				{ id: 'location', type: 'short_text', label: 'Planned birth location', order: 1 },
				{ id: 'second', type: 'section_header', label: 'Pain Relief', order: 2 },
				{ id: 'epidural', type: 'short_text', label: 'Epidural', order: 3 }
			],
			answers: { location: 'Hospital' },
			headingLevel: 3,
			answeredOnly: true
		});

		await expect.element(page.getByRole('heading', { name: 'Birth Setting' })).toBeVisible();
		await expect.element(page.getByText('Hospital')).toBeVisible();
		expect(page.getByRole('heading', { name: 'Pain Relief' }).elements()).toHaveLength(0);
		expect(page.getByText('Epidural').elements()).toHaveLength(0);
	});

	// #3029: the record's Birth Plan, every part closed on arriving.
	describe('isFolded', () => {
		const partFields: Field[] = [
			{ id: 'first', type: 'section_header', label: 'Birth Setting', order: 0 },
			{ id: 'location', type: 'short_text', label: 'Planned birth location', order: 1 },
			{ id: 'music', type: 'short_text', label: 'Music', order: 2 },
			{ id: 'second', type: 'section_header', label: 'Pain Relief', order: 3 },
			{ id: 'epidural', type: 'short_text', label: 'Epidural', order: 4 },
			{ id: 'empty', type: 'section_header', label: 'Nothing asked', order: 5 }
		];

		function renderFolded(fields: Field[], answers: Answers) {
			return render(PlanInstanceView, { fields, answers, headingLevel: 3, isFolded: true });
		}

		it('closes every part, naming how many of its questions are answered', async () => {
			await renderFolded(partFields, { location: 'Hospital' });

			await expect.element(page.getByText('1 of 2 answered')).toBeVisible();
			await expect.element(page.getByText('0 of 1 answered')).toBeVisible();
			expect(page.getByText('Nothing asked').elements()).toHaveLength(0);
			await expect.element(page.getByText('Hospital')).not.toBeVisible();
			expect([...document.querySelectorAll('details')].some((fold) => fold.open)).toBe(false);
		});

		it('opens a part to its answers, and names the questions left in one line', async () => {
			await renderFolded(partFields, { location: 'Hospital' });
			await page.getByText('Birth Setting').click();

			await expect.element(page.getByText('Hospital')).toBeVisible();
			await expect.element(page.getByText('Not answered: Music')).toBeVisible();
		});

		it('names a part with no answers by its questions alone', async () => {
			await renderFolded(partFields, {});
			await page.getByText('Pain Relief').click();

			await expect.element(page.getByText('Not answered: Epidural')).toBeVisible();
			expect(document.querySelectorAll('dl')).toHaveLength(0);
		});

		it('shares one name across the parts, so opening one closes the other', async () => {
			await renderFolded(partFields, { location: 'Hospital', epidural: 'No' });
			const [first, second] = [...document.querySelectorAll('details')];
			expect(first.name).not.toBe('');
			expect(first.name).toBe(second.name);

			await page.getByText('Birth Setting').click();
			await page.getByText('Pain Relief').click();

			expect(first.open).toBe(false);
			expect(second.open).toBe(true);
		});

		it('lays a plan with no section header open, with no fold', async () => {
			await renderFolded(
				[
					{ id: 'location', type: 'short_text', label: 'Planned birth location', order: 0 },
					{ id: 'music', type: 'short_text', label: 'Music', order: 1 }
				],
				{ location: 'Hospital' }
			);

			await expect.element(page.getByText('Hospital')).toBeVisible();
			await expect.element(page.getByText('Not answered: Music')).toBeVisible();
			expect(document.querySelectorAll('details')).toHaveLength(0);
		});

		it.each([
			[false, 'smooth'],
			[true, 'auto']
		])('brings an opened part to the top of the screen (reduced motion %s: %s)', async (isReducingMotion, behavior) => {
			vi.stubGlobal('matchMedia', () => ({ matches: isReducingMotion }));
			const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
			await renderFolded(partFields, { location: 'Hospital' });

			await page.getByText('Birth Setting').click();
			await expect.poll(() => scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior });
			scrollIntoView.mockClear();
			await page.getByText('Birth Setting').click();
			await new Promise((resolve) => setTimeout(resolve, 50));
			expect(scrollIntoView).not.toHaveBeenCalled();

			scrollIntoView.mockRestore();
			vi.unstubAllGlobals();
		});
	});
});
