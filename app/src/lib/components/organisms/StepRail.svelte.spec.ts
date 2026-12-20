import type { ComponentProps } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import StepRail from './StepRail.svelte';
import type { JourneyStep } from './StepRail.types.js';

const steps: JourneyStep[] = [
	{
		label: 'Who Sarah is',
		href: '/clients/new/name',
		status: 'completed',
		questions: [
			{ label: "Sarah's name", href: '/clients/new/name' },
			{ label: 'Date of birth', href: '/clients/new/date-of-birth' }
		]
	},
	{
		label: 'How to reach Sarah',
		href: '/clients/new/email',
		status: 'current',
		questions: [
			{ label: 'Email address', href: '/clients/new/email' },
			{ label: 'Phone number', href: '/clients/new/phone' }
		]
	},
	{ label: 'Where Sarah lives', href: '/clients/new/address', status: 'todo' }
];

type SetupOptions = Partial<ComponentProps<typeof StepRail>>;

async function setup(overrides: SetupOptions = {}) {
	return render(StepRail, { props: { journey: 'Adding a client', steps, ...overrides } });
}

describe('StepRail.svelte', () => {
	/*
	 * The ADR-0018 amendment this component carries: a journey rail is a
	 * named landmark, unlike RecordDetail's contents list, because its
	 * entries are routes rather than in-page anchors.
	 */
	it('is a navigation landmark named after the journey', async () => {
		await setup();

		await expect.element(page.getByRole('navigation', { name: 'Adding a client' })).toBeVisible();
	});

	/*
	 * Queried out of the DOM rather than asserted visible: the default
	 * `expand: 'current'` is a question page, where the list starts
	 * closed, so its contents are out of layout and out of the
	 * accessibility tree. That is the component working, not the test
	 * working around it -- and it is why the summary's own assertions
	 * below can use `toBeVisible` and these cannot.
	 */
	it('renders one link per step', async () => {
		const { container } = await setup();

		expect([...container.querySelectorAll(':scope details a')].map((node) => node.textContent.trim())).toEqual([
			'Who Sarah is',
			'How to reach Sarah',
			'Email address',
			'Phone number',
			'Where Sarah lives'
		]);
	});

	it('marks the current step as the current page', async () => {
		const { container } = await setup();

		expect(container.querySelector('a[aria-current="page"]')?.textContent.trim()).toBe(
			'How to reach Sarah'
		);
	});

	/*
	 * #432 asked for statuses rather than a percentage. The status is a
	 * sibling of the link, so without aria-describedby a keyboard user
	 * tabbing the rail never hears it.
	 */
	it('gives each step a status joined to its link', async () => {
		const { container } = await setup();

		const link = container.querySelector('a[aria-current="page"]');
		const statusId = link?.getAttribute('aria-describedby');
		expect(statusId).toBeTruthy();
		expect(container.querySelector(`#${statusId}`)?.textContent).toBe('In progress');
		expect([...container.querySelectorAll(':scope .status')].map((node) => node.textContent)).toEqual([
			'Completed',
			'In progress',
			'Not started'
		]);
	});

	it('expands the current step only, on a question page', async () => {
		const { container } = await setup();

		expect([...container.querySelectorAll(':scope .questions a')].map((node) => node.textContent.trim())).toEqual(
			['Email address', 'Phone number']
		);
	});

	// The summary page: every completed step opens, so the rail becomes
	// the whole answered journey at a glance (#432).
	it('expands every completed step, on the summary page', async () => {
		const { container } = await setup({ expand: 'completed' });

		expect([...container.querySelectorAll(':scope .questions a')].map((node) => node.textContent.trim())).toEqual(
			["Sarah's name", 'Date of birth']
		);
	});

	/*
	 * #585's mechanism, which replaced a container query: the open state
	 * never depends on how much room the rail was given. Since #2005 it
	 * does not depend on the page either: the journey is one collapsed
	 * line on every page, so the indicator keeps one shape from the first
	 * question to the check page, and the reader opens it.
	 */
	it('starts closed on a question page', async () => {
		const { container } = await setup();

		expect(container.querySelector('details')?.open).toBe(false);
	});

	it('starts closed on the summary page too', async () => {
		const { container } = await setup({ expand: 'completed' });

		expect(container.querySelector('details')?.open).toBe(false);
	});

	/*
	 * That it authors no width condition at all is not asserted here.
	 * `floor.svelte.spec.ts` discovers every `@container` in the
	 * component tree and fails any that is not in its registry with a
	 * written justification, so a query added back to this file fails
	 * that check by construction -- and re-asserting it here would be a
	 * second guardrail on the same rule, drifting the moment one moves.
	 */
	it('names the step and its number in the always-visible summary', async () => {
		const { container } = await setup();

		expect(container.querySelector('.summary')?.textContent).toBe(
			'Step 2 of 3 · How to reach Sarah'
		);
		expect(container.querySelector<HTMLElement>('.track-fill')?.style.inlineSize).toBe('33%');
	});

	// The summary page has no current step, so a step number would be a
	// lie; the count is what is true there.
	it('counts completed steps in the summary when no step is current', async () => {
		const { container } = await setup({
			steps: steps.map((step) => ({ ...step, status: 'completed' as const })),
			expand: 'completed'
		});

		expect(container.querySelector('.summary')?.textContent).toBe('3 of 3 steps completed');
		expect(container.querySelector<HTMLElement>('.track-fill')?.style.inlineSize).toBe('100%');
	});

	it('shows no progress and no steps when the journey is empty', async () => {
		const { container } = await setup({ steps: [] });

		expect(container.querySelector('.summary')?.textContent).toBe('0 of 0 steps completed');
		expect(container.querySelector<HTMLElement>('.track-fill')?.style.inlineSize).toBe('0%');
	});

	/*
	 * The "Show all steps" link is gone with the narrow presentation that
	 * needed it (#585). It existed to recover a step list that a width
	 * had taken away, and no width takes anything away now -- the list is
	 * in the page, one disclosure from the reader, on every screen.
	 */
	/*
	 * #2005 (and #1633): the disclosure marker is the only sign the list
	 * opens, and the browser's own `outside` marker was drawn in the page
	 * gutter, where 320px cut it in half. The marker is now an element of
	 * the summary row, so its box is inside the rail's own box at any
	 * width. Queried by class: it is `aria-hidden` (the <summary> already
	 * announces its expanded state), so case 2 of the spec rules applies.
	 */
	it('draws its marker inside the rail, beside the summary words, at 320px', async () => {
		const frame = document.createElement('div');
		frame.style.inlineSize = '320px';
		document.body.append(frame);
		const { container } = await render(StepRail, {
			props: { journey: 'Adding a client', steps },
			target: frame
		});

		const rail = container.querySelector('nav')!.getBoundingClientRect();
		const marker = container.querySelector('.marker')!.getBoundingClientRect();
		const words = container.querySelector('.summary')!.getBoundingClientRect();
		expect(marker.width).toBeGreaterThan(0);
		expect(marker.left).toBeGreaterThanOrEqual(rail.left);
		expect(marker.right).toBeLessThanOrEqual(words.left);
		expect(marker.top).toBeLessThan(words.bottom);
		expect(marker.bottom).toBeGreaterThan(words.top);
		frame.remove();
	});

	/*
	 * #1633: a caption that wraps squeezed the caret's box in Firefox and
	 * Safari (Chrome kept it whole), so the 16px icon spilled 3px out of
	 * the rail on the left and the words moved in over it. Measured on
	 * the icon itself, not only its box, with the longest caption a step
	 * can carry: a Client's full name. Same query exception as above.
	 * This suite runs in Chromium only, where the box held, so this pins
	 * the shape; the Firefox and Safari difference was found and checked
	 * by the three-engine walk recorded on the #1633 pull request.
	 */
	it('keeps the whole caret inside the rail when the caption wraps', async () => {
		const frame = document.createElement('div');
		frame.style.inlineSize = '320px';
		document.body.append(frame);
		const longSteps = steps.map((step) =>
			step.status === 'current' ? { ...step, label: 'How to reach Anne-Marie Ochieng-Whitfield' } : step
		);
		const { container } = await render(StepRail, {
			props: { journey: 'Adding a client', steps: longSteps },
			target: frame
		});

		const rail = container.querySelector('nav')!.getBoundingClientRect();
		const marker = container.querySelector('.marker')!.getBoundingClientRect();
		const icon = container.querySelector(':scope .marker svg')!.getBoundingClientRect();
		const words = container.querySelector('.summary')!.getBoundingClientRect();
		expect(words.height).toBeGreaterThan(marker.height);
		expect(marker.width).toBeGreaterThanOrEqual(icon.width);
		expect(icon.left).toBeGreaterThanOrEqual(rail.left);
		expect(icon.right).toBeLessThanOrEqual(words.left);
		frame.remove();
	});

	it('turns its marker when the list is opened', async () => {
		const { container } = await setup();
		const summary = page.getByText('Step 2 of 3 · How to reach Sarah');

		const closed = getComputedStyle(container.querySelector(':scope .marker svg')!).transform;
		await summary.click();
		const open = getComputedStyle(container.querySelector(':scope .marker svg')!).transform;

		expect(container.querySelector('details')?.open).toBe(true);
		expect(open).not.toBe(closed);
	});

	it('offers no link out to a separate step list', async () => {
		const { container } = await setup();

		expect([...container.querySelectorAll(':scope a')].map((node) => node.textContent.trim())).not.toContain(
			'Show all steps'
		);
	});
});
