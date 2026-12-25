import { describe, expect, it } from 'vitest';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { atomPages, moleculePages, organismPages, templatePages } from './components.js';
import { toDemos, type PageModule } from './drag-surface/dragSurface.js';
import PressHarness from '../harness/PressHarness.svelte';
import { pressEverything } from './presses.js';
import { defined } from '#testing/defined.js';

const pageModules = import.meta.glob<PageModule>('./*/+page.svelte', { eager: true });
const demos = toDemos(pageModules, [...atomPages, ...moleculePages, ...organismPages, ...templatePages]);

if (!customElements.get('stack-l')) registerLayoutPrimitives();

describe('the continuum check, after a press (#1674, #1675)', () => {
	for (const demo of demos) {
		it(`${demo.name} never needs more room than it is given, whatever is pressed`, { timeout: 60_000 }, async () => {
			const { breaks, hasModal } = await pressEverything(demo);

			expect(breaks).toEqual([]);
			expect(hasModal && !demo.hasModal, 'its page exports no hasModal, for the drag surface').toBe(false);
		});
	}
});

// The instrument itself, on a subject that breaks behind each kind of press.
describe('what a press reaches', () => {
	it('names the press, the space and what was needed', { timeout: 30_000 }, async () => {
		const { breaks } = await pressEverything({ name: 'Harness', slug: 'harness', component: PressHarness });

		expect(breaks).toEqual([
			expect.stringMatching(/^Harness, after "Show the wide part" needed 900px inside the 320px/),
			expect.stringMatching(/^Harness, after "Open the wide dialog": at a 320px window the dialog holds \d+px and its content needs \d+px/),
			expect.stringMatching(/^Harness, after "Open the tall dialog": at a 320px window the dialog is \d+px tall/),
			expect.stringMatching(/^Harness, after "Open a form" then "Save": at a 320px window the dialog holds/)
		]);
	});

	it('reaches the error a failing confirm draws in its dialog (#804)', { timeout: 30_000 }, async () => {
		const { states } = await pressEverything(defined(demos.find((demo) => demo.slug === 'confirm-dialog')));

		expect(states).toContain('Confirm dialog, after "Decline this offer" then "Decline this offer"');
	});
});
