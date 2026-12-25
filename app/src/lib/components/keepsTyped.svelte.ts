import { tick, untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { resolve } from '$app/paths';
import { heldReadState } from '#lib/heldReads.svelte.js';
import { forgetTyped, keepTyped, typed } from '#lib/typedForms.js';

/*
 * What keeps a Staff form's answers through a reload of the tab (ADR-0059,
 * position 6). Put on the element that holds the form's fields, it records each
 * answer as it is given, and gives it back to the same field when the form is
 * drawn again, as though it had just been typed.
 *
 * What is kept goes when the form is sent, or leaves the page: a Cancel, a Close,
 * a link. Going to sign in is not leaving it, so the same person finds it again.
 */
type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
type Answer = string | boolean;

/*
 * A secret, a file, and what is only typed to look something up.
 */
const NEVER_KEPT = '[type=password], [type=file], [type=hidden], [type=search], [autocomplete=one-time-code], [role=combobox]';
const CONTROLS = 'input, textarea, select';

const isChoice = (control: Control) => control.type === 'radio' || control.type === 'checkbox';

/*
 * An id Svelte made is a new one at each load, so only what a component added to
 * it says which field this is, and the field's own words where nothing was added.
 */
const madeBySvelte = /^[cs]\d+-?/;

function wordsOf(control: Control): string {
	const said = control.type === 'radio' ? control.closest('fieldset')?.querySelector('legend') : control.labels?.[0];
	return said?.textContent.trim() ?? control.ariaLabel ?? '';
}

function fieldOf(control: Control): string {
	const name = (isChoice(control) && control.name ? control.name : control.id).replace(madeBySvelte, '') || wordsOf(control);
	return control.type === 'checkbox' ? `${name} ${control.value}` : name;
}

function answerIn(control: Control): Answer {
	return control.type === 'checkbox' ? (control as HTMLInputElement).checked : control.value;
}

/**
Whether the control took the answer; a radio takes only its own, and a list only
one that it offers.
*/
function didGive(control: Control, answer: Answer): boolean {
	if (typeof answer === 'boolean') {
		(control as HTMLInputElement).checked = answer;
	} else if (control.type === 'radio') {
		if (control.value !== answer) return false;
		(control as HTMLInputElement).checked = true;
	} else {
		if (control instanceof HTMLSelectElement && [...control.options].every((option) => option.value !== answer)) return false;
		control.value = answer;
	}
	if (!(control instanceof HTMLSelectElement)) control.dispatchEvent(new Event('input', { bubbles: true }));
	control.dispatchEvent(new Event('change', { bubbles: true }));
	return true;
}

const isGoingToSignIn = () =>
	location.pathname === resolve('/(signed-out)/login') || location.pathname === resolve('/(signed-out)/mfa/enroll');

/**
 * `name` says which form it is, and which record's where a page shows more than
 * one or its own can change under it: an id, never anything about a person. The
 * page's address is added to it. Undefined keeps nothing.
 */
export function keepsTyped(name: () => string | undefined): Attachment<HTMLElement> {
	return (node) => {
		const named = $derived(name());
		$effect(() => {
			const form = named;
			return form === undefined ? undefined : untrack(() => keep(node, `form:${location.pathname}:${form}`));
		});
	};
}

function keep(node: HTMLElement, form: string): () => void {
	let answers = typed<Record<string, Answer>>(form) ?? {};
	// Given back once each, as their fields are drawn; nothing on screen reads it.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const waiting = new Map(Object.entries(answers));
	let pressedAt: number | undefined;

	function record({ target }: Event) {
		const control = target as Control;
		if (!control.matches(CONTROLS) || control.matches(NEVER_KEPT)) return;
		const field = fieldOf(control);
		waiting.delete(field);
		answers = { ...answers, [field]: answerIn(control) };
		keepTyped(form, answers);
	}

	function giveBack() {
		for (const control of node.querySelectorAll<Control>(CONTROLS)) {
			const field = fieldOf(control);
			const answer = waiting.get(field);
			if (answer !== undefined && didGive(control, answer)) waiting.delete(field);
		}
		if (waiting.size === 0) drawn.disconnect();
	}

	function forget() {
		answers = {};
		waiting.clear();
		forgetTyped(form);
	}

	function press({ type, target }: Event) {
		if (type === 'submit' || (target as Element).closest('button')) pressedAt = heldReadState.writes;
	}

	const drawn = new MutationObserver(giveBack);
	drawn.observe(node, { childList: true, subtree: true });
	// After the page's own effects, which set out what the form starts with.
	void tick().then(giveBack);

	// Sent, where the form stays on the page.
	$effect(() => {
		const { writes } = heldReadState;
		if (pressedAt === undefined || writes === pressedAt) return;
		pressedAt = undefined;
		forget();
	});

	node.addEventListener('input', record);
	node.addEventListener('change', record);
	node.addEventListener('submit', press);
	node.addEventListener('click', press);
	return () => {
		drawn.disconnect();
		node.removeEventListener('input', record);
		node.removeEventListener('change', record);
		node.removeEventListener('submit', press);
		node.removeEventListener('click', press);
		if (!isGoingToSignIn()) forget();
	};
}

const forgetUnlessSigningIn = (form: string) => () => {
	if (!isGoingToSignIn()) forgetTyped(form);
};

/**
 * The same for a page whose answers are more than its fields: rows that a person
 * adds and removes, or steps of one form. Called as the page is set up. `now` is
 * the answers as they stand, undefined until the page has read what they start
 * from; `give` puts back what was kept. `sent` is for a save that stays on the page.
 */
export function keepsAnswers<T>(name: string, now: () => T | undefined, give: (kept: T) => void): { isKept: boolean; sent: () => void } {
	const form = `form:${location.pathname}:${name}`;
	const kept = typed<T>(form);
	let start: string | undefined;

	$effect(() => {
		const answers = now();
		if (answers === undefined) return;
		const text = JSON.stringify(answers);
		if (start === undefined) {
			start = text;
			if (kept !== undefined) untrack(() => give(kept));
		} else if (text === start) {
			forgetTyped(form);
		} else {
			keepTyped(form, answers);
		}
	});
	$effect(() => forgetUnlessSigningIn(form));

	return {
		isKept: kept !== undefined,
		sent() {
			start = JSON.stringify(now());
			forgetTyped(form);
		}
	};
}
