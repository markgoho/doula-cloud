/*
 * What a subject draws after a press of its own controls (#1675), and the
 * modal a press opens (#1674). The rule is the discovery: every control a
 * subject shows is pressed once, and then every control that press brought
 * up, so a component that joins later is measured with no list to join.
 */
import { page } from 'vitest/browser';
import {
	CONFORMANCE_COMMITMENT,
	findBlockSpill,
	findInlineSpill,
	mountInFrame,
	overflowReport,
	sweep,
	TOLERANCE,
	type Mounted
} from '#lib/continuum.js';
import type { Demo } from './drag-surface/dragSurface.js';

const PRESSABLE = 'button, [role="menuitem"], input[type="radio"], input[type="checkbox"]';

// ADR-0077: a dialog never scrolls, on the shortest phone still in use.
const SHORTEST_WINDOW = 568;
// Past 34rem a Dialog is as wide as it gets, and a Drawer past 30rem is beside its page.
const WIDEST_MODAL_WINDOW = 560;
const WINDOW_STEP = 40;

const twoFrames = () =>
	new Promise<void>((resolve) => {
		requestAnimationFrame(() => {
			requestAnimationFrame(() => resolve());
		});
	});

function labelOf(control: HTMLElement): string {
	const named = control.getAttribute('aria-label') ?? (control as HTMLInputElement).labels?.[0]?.textContent ?? control.textContent;
	return named.replaceAll(/\s+/g, ' ').trim();
}

export function openModal(frame: HTMLElement): HTMLDialogElement | undefined {
	return [...frame.querySelectorAll<HTMLDialogElement>('dialog:modal')].at(-1);
}

/**
The controls that can be pressed now, by label. A list's rows repeat one
label, and the first stands for them.
*/
function controlsOf(frame: HTMLElement): Map<string, HTMLElement> {
	const within = openModal(frame) ?? frame;
	const found = new Map<string, HTMLElement>();
	for (const control of within.querySelectorAll<HTMLElement>(PRESSABLE)) {
		const label = labelOf(control);
		const canBePressed = control.checkVisibility() && !control.matches(':disabled, [aria-disabled="true"], :checked');
		if (label !== '' && canBePressed && !found.has(label)) found.set(label, control);
	}
	return found;
}

/**
A modal is in the top layer and sized by the window, so the window is what
changes size here, never the frame (ADR-0025).
*/
export async function modalReport(modal: HTMLDialogElement, name: string): Promise<string | undefined> {
	const before = { width: innerWidth, height: innerHeight };
	try {
		for (let width = CONFORMANCE_COMMITMENT; width <= WIDEST_MODAL_WINDOW; width += WINDOW_STEP) {
			await page.viewport(width, SHORTEST_WINDOW);
			void modal.offsetWidth;
			const box = modal.getBoundingClientRect();
			if (modal.scrollWidth - modal.clientWidth > TOLERANCE) {
				return `${name}: at a ${width}px window the dialog holds ${modal.clientWidth}px and its content needs ${modal.scrollWidth}px.`;
			}
			if (box.left < -TOLERANCE || box.right > width + TOLERANCE) {
				return `${name}: at a ${width}px window the dialog is ${Math.round(box.width)}px wide and leaves the screen.`;
			}
			if (box.height > SHORTEST_WINDOW + TOLERANCE) {
				return `${name}: at a ${width}px window the dialog is ${Math.round(box.height)}px tall, more than a ${SHORTEST_WINDOW}px screen, and a dialog never scrolls (ADR-0077).`;
			}
			const across = findInlineSpill(modal);
			if (across) return overflowReport(name, { axis: 'inline-box', width, ...across });
			const down = findBlockSpill(modal);
			if (down) return overflowReport(name, { axis: 'block', width, ...down });
		}
		return undefined;
	} finally {
		await page.viewport(before.width, before.height);
	}
}

async function reportOf({ run, frame }: Mounted, name: string): Promise<string | undefined> {
	const modal = openModal(frame);
	if (modal) return modalReport(modal, name);
	const found = sweep(frame, run.clientWidth);
	frame.style.inlineSize = '';
	return found && overflowReport(name, found);
}

export interface Pressed {
	/**
	Every state a press reached, named as the check reports it.
	*/
	readonly states: string[];
	readonly breaks: string[];
	readonly hasModal: boolean;
}

export async function pressEverything(demo: Demo): Promise<Pressed> {
	const states: string[] = [];
	const breaks: string[] = [];
	let hasModal = false;

	async function follow(path: readonly string[]): Promise<void> {
		const mounted = await mountInFrame(demo.component, demo.props);
		let revealed: string[] = [];
		try {
			for (const [index, label] of path.entries()) {
				const shown = controlsOf(mounted.frame);
				const control = shown.get(label);
				if (!control) return;
				control.click();
				await twoFrames();
				if (index === path.length - 1) {
					// By the control and not its label: a dialog's button often repeats its opener's.
					revealed = [...controlsOf(mounted.frame)].filter(([next, found]) => shown.get(next) !== found).map(([next]) => next);
				}
			}
			if (path.length === 0) {
				revealed = controlsOf(mounted.frame).keys().toArray();
			} else {
				const name = `${demo.name}, after ${path.map((label) => `"${label}"`).join(' then ')}`;
				states.push(name);
				hasModal ||= openModal(mounted.frame) !== undefined;
				const report = await reportOf(mounted, name);
				if (report) breaks.push(report);
			}
		} finally {
			mounted.remove();
		}
		if (path.length >= 2) return;
		for (const label of revealed) await follow([...path, label]);
	}

	await follow([]);
	return { states, breaks, hasModal };
}
