import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { defined } from '#testing/defined.js';
import { cleanup, render } from 'vitest-browser-svelte';
// A row's height is `--row-height` (#1843), which only the real token
// sheet defines.
import '#lib/styles/app.css';
import Skeleton from './Skeleton.svelte';

interface SetupOptions {
	lines?: number;
	variant?: 'row' | 'text' | 'heading' | 'section' | 'entry';
	label?: string;
}

async function setup({ lines, variant, label = 'Loading Clients' }: SetupOptions = {}) {
	await render(Skeleton, { lines, variant, label });
	const placeholder = page.getByRole('status', { name: label });

	async function bars(): Promise<HTMLElement[]> {
		const element = placeholder.element();
		return [...element.querySelectorAll('span')];
	}

	async function barHeight(): Promise<number> {
		const drawn = await bars();
		return defined(drawn[0]).getBoundingClientRect().height;
	}

	return { placeholder, bars, barHeight };
}

describe('Skeleton', () => {
	// The Overview's rows (#3603): a ListRow is a circle beside a name and a status, at least a hit target tall.
	it('reserves a ListRow per line in the entry variant, each with its circle and two lines', async () => {
		const { bars, barHeight } = await setup({ lines: 2, variant: 'entry' });
		const drawn = await bars();

		expect(drawn).toHaveLength(2);
		expect(defined(drawn[0]).querySelectorAll('i')).toHaveLength(3);
		expect(await barHeight()).toBeGreaterThanOrEqual(44);
	});

	it("reserves a section heading's line in the section variant, shorter than a page title's", async () => {
		const { barHeight: sectionHeight } = await setup({ lines: 1, variant: 'section' });
		const section = await sectionHeight();
		cleanup();
		const { barHeight } = await setup({ lines: 1, variant: 'heading' });

		expect(section).toBeGreaterThan(20);
		expect(await barHeight()).toBeGreaterThan(section);
	});

	it('announces what is loading, rather than only that something is', async () => {
		const { placeholder } = await setup({ label: 'Loading the Client list' });
		await expect.element(placeholder).toBeVisible();
		await expect.element(placeholder).toHaveAttribute('aria-busy', 'true');
	});

	it('draws one bar per line asked for', async () => {
		const { bars } = await setup({ lines: 7 });
		const drawn = await bars();
		expect(drawn).toHaveLength(7);
	});

	it('draws three bars when no count is given', async () => {
		const { bars } = await setup();
		const drawn = await bars();
		expect(drawn).toHaveLength(3);
	});

	it('reserves a full table row per line in the row variant', async () => {
		const { barHeight } = await setup({ lines: 1, variant: 'row' });
		// 40px: the row height the brief's Density section fixes for a table,
		// and the number that makes this component worth having at all.
		expect(await barHeight()).toBe(40);
	});

	it('reserves only a line of body copy in the text variant', async () => {
		const { barHeight } = await setup({ lines: 1, variant: 'text' });
		expect(await barHeight()).toBeLessThan(40);
	});

	it('reserves a page title’s line in the heading variant', async () => {
		const { barHeight: textHeight } = await setup({ lines: 1, variant: 'text' });
		const text = await textHeight();
		cleanup();
		const { barHeight } = await setup({ lines: 1, variant: 'heading' });
		expect(await barHeight()).toBeGreaterThan(text);
	});

	it('is no status at all when unlabeled, so a second region of one load is not announced twice', async () => {
		const { container } = await render(Skeleton, { lines: 2 });
		await expect.element(page.getByRole('status')).not.toBeInTheDocument();
		// A deliberately non-accessible element (svelte-tests.md, case 2).
		expect(container.querySelector('[aria-hidden="true"]')?.querySelectorAll('span')).toHaveLength(2);
	});

	it('hides the bars themselves from assistive technology, since only the status matters', async () => {
		const { bars } = await setup({ lines: 2 });
		const drawn = await bars();
		expect(drawn.every((bar) => bar.getAttribute('aria-hidden') === 'true')).toBe(true);
	});
});
