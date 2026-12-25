import '#lib/styles/app.css';
import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { contrast, measureTintHues, pixelOf, themes, withTheme } from '#testing/variantTints.js';
import Notice from './Notice.svelte';
import type { Properties } from './Notice.types.js';
import { componentOf } from '#testing/componentOf.js';

type SetupOptions = Partial<Properties>;

async function setup({ message = 'Something happened', variant = 'info', ...rest }: SetupOptions = {}) {
	const { container } = await render(componentOf<Properties>(Notice), { message, variant, ...rest });
	return { container };
}

const variants = ['error', 'status', 'info', 'warning'] as const;

describe('Notice.svelte', () => {
	it('renders the message as visible text', async () => {
		await setup({ message: 'Missing invite token' });

		await expect.element(page.getByText('Missing invite token')).toBeVisible();
	});

	it.each([
		['error', 'alert'],
		['status', 'status'],
		['info', 'status'],
		['warning', 'status']
	] as const)('gives the %s variant role="%s"', async (variant, role) => {
		const { container } = await setup({ variant });

		expect(container.querySelector(`[role="${CSS.escape(role)}"]`)).toBeInTheDocument();
	});

	it('keeps a long unbroken address inside itself at 320px', async () => {
		await page.viewport(320, 800);
		await setup({ message: `${'wolfeschlegelsteinhausen'.repeat(3)}@example.test is now Admin.`, variant: 'status' });

		const notice = page.getByRole('status').element();
		expect(notice.scrollWidth).toBeLessThanOrEqual(notice.clientWidth);
	});

	it('draws what it is given under the message, inside the same notice', async () => {
		const children = createRawSnippet(() => ({ render: () => '<ul><li>NPI</li></ul>' }));
		await setup({ message: 'Billing details needed', variant: 'warning', children });

		const notice = page.getByRole('status');
		await expect.element(notice.getByText('Billing details needed')).toBeVisible();
		await expect.element(notice.getByRole('listitem')).toHaveTextContent('NPI');
	});

	it('applies a variant-matching class', async () => {
		const { container } = await setup({ variant: 'status' });

		expect(container.querySelector('.status')).toBeInTheDocument();
	});

	// For a Notice that reports the result of a control which is gone once
	// pressed (#1598's "Put me on this work", the Feedback drawer):
	// focus lands on the result and not on the document.
	it('takes focus when it appears, where it is asked to', async () => {
		await setup({ message: "You're one of Casey's Doulas.", variant: 'status', isFocusedOnAppear: true });

		await expect.element(page.getByRole('status')).toHaveFocus();
	});

	it('takes no focus and adds no stop to the tab order unless it is asked to', async () => {
		const { container } = await setup({ variant: 'status' });

		expect(document.activeElement).toBe(document.body);
		expect(container.querySelector('[tabindex]')).toBeNull();
	});

	it.each(variants)('renders a decorative icon for the %s variant', async (variant) => {
		const { container } = await setup({ variant });

		const svg = container.querySelector('svg');
		expect(svg).toBeInTheDocument();
		expect(svg).toHaveAttribute('aria-hidden', 'true');
	});
});

/*
 * #434 -- same defect as Badge.svelte: color-mix(in oklch, ...) dragged
 * every variant's tint toward --color-surface's own hue on the shorter
 * polar arc. See Badge.svelte.spec.ts for the fuller comment.
 */
describe('the four variants read as visibly different background tints (#434)', () => {
	it.each(themes)('every pair of variants clears a 15-degree hue gap in the %s theme', async (theme) => {
		const { grayVariants, tooClose } = await measureTintHues(theme, variants, async (variant) => {
			const { container } = await setup({ variant });
			return getComputedStyle(container.querySelector(`[role].${variant}`)!).backgroundColor;
		});

		expect(grayVariants).toEqual([]);
		expect(tooClose).toEqual([]);
	});
});

/*
 * The contrast floors tokens.spec.ts enforces on tokens.css in isolation --
 * WCAG SC 1.4.3 at 4.5:1 for text, SC 1.4.11 at 3:1 for a UI-component
 * boundary -- checked here against the actual mixed background each
 * variant renders, not the underlying token values.
 */
function readTint(container: HTMLElement, variant: string) {
	const style = getComputedStyle(container.querySelector(`[role].${variant}`)!);
	return { style, background: pixelOf(style.backgroundColor), text: pixelOf(style.color) };
}

describe.each(themes)('text keeps its contrast floor on a tint with no edge, in the %s theme (#434)', (theme) => {
	it.each(variants)('holds for the %s variant', async (variant) => {
		await withTheme(theme, async () => {
			const { container } = await setup({ variant });
			const { style, background, text } = readTint(container, variant);

			expect(contrast(text, background), `${variant} text on its tint`).toBeGreaterThanOrEqual(4.5);
			expect(style.borderTopWidth, `${variant} edge`).toBe('0px');
		});
	});
});
