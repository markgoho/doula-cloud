import { flushSync, tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { noteWrite } from '#lib/heldReads.svelte.js';
import { forgetTypedForms, keepTyped, typed } from '#lib/typedForms.js';
import { keepsAnswers, keepsTyped } from './keepsTyped.svelte.js';

const NAME = 'note:v1';
const form = (name = NAME, path = location.pathname) => `form:${path}:${name}`;

const FIELDS = `
	<label for="c12">Notes</label><textarea id="c12"></textarea>
	<input id="c12-place" aria-label="Place" />
	<input id="s3" aria-label="Phone" />
	<input id="c9" />
	<fieldset><legend>Who pays</legend>
		<input type="radio" name="c14" value="client" /><input type="radio" name="c14" value="payer" />
	</fieldset>
	<input type="radio" name="kind" value="birth" />
	<input type="checkbox" name="days" value="Monday" /><input type="checkbox" name="days" value="Friday" />
	<select id="doula"><option value="">Choose</option><option value="d1">Priya</option></select>
	<input id="word" type="password" /><input id="code" autocomplete="one-time-code" /><input id="find" type="search" />
	<p contenteditable="true" id="prose"></p>
	<button type="button">Save</button><span id="words">Words</span>`;

const drawn: (() => void)[] = [];

function draw(html = FIELDS, name: () => string | undefined = () => NAME): { node: HTMLFormElement; leave: () => void } {
	const node = document.createElement('form');
	node.innerHTML = html;
	document.body.append(node);
	const stop = $effect.root(() => {
		$effect(() => keepsTyped(name)(node));
	});
	flushSync();
	const leave = () => {
		stop();
		node.remove();
	};
	drawn.push(leave);
	return { node, leave };
}

const control = <C extends HTMLElement = HTMLInputElement>(node: HTMLElement, selector: string) => node.querySelector<C>(selector)!;

function type(node: HTMLElement, selector: string, value: string): void {
	const field = control(node, selector);
	field.value = value;
	field.dispatchEvent(new Event('input', { bubbles: true }));
}

function pick(node: HTMLElement, selector: string): void {
	control(node, selector).click();
}

/**
A page load: the form goes with no word of it, and is drawn again from nothing.
*/
async function reload(html = FIELDS): Promise<HTMLFormElement> {
	const { node } = draw(html);
	await tick();
	return node;
}

const path = location.pathname;

beforeEach(() => {
	sessionStorage.clear();
	forgetTypedForms();
});

afterEach(() => {
	for (const leave of drawn) leave();
	drawn.length = 0;
	history.replaceState({}, '', path);
	forgetTypedForms();
});

describe('a form that is reloaded', () => {
	it('gives back what was typed and chosen, to the same fields', async () => {
		const { node } = draw();
		type(node, '#c12', 'Slept well');
		type(node, '#c12-place', 'Home');
		type(node, '#s3', '585-555-0176');
		type(node, '#c9', 'Unnamed');
		pick(node, '[value=payer]');
		pick(node, '[value=birth]');
		pick(node, '[value=Friday]');
		type(node, '#doula', 'd1');

		const again = await reload(FIELDS.replaceAll('c12', 'c40').replaceAll('c14', 'c41').replaceAll('"s3"', '"s7"').replaceAll('"c9"', '"c2"'));

		expect(control(again, '#c40').value).toBe('Slept well');
		expect(control(again, '#c40-place').value).toBe('Home');
		expect(control(again, '#s7').value).toBe('585-555-0176');
		expect(control(again, '#c2').value).toBe('Unnamed');
		expect(control(again, '[value=payer]').checked).toBe(true);
		expect(control(again, '[value=client]').checked).toBe(false);
		expect(control(again, '[value=birth]').checked).toBe(true);
		expect(control(again, '[value=Friday]').checked).toBe(true);
		expect(control(again, '[value=Monday]').checked).toBe(false);
		expect(control(again, '#doula').value).toBe('d1');
	});

	it('says each answer to the page as though it was just given', async () => {
		keepTyped(form(), { place: 'Home', doula: 'd1' });
		const heard: string[] = [];
		const { node } = draw();
		for (const kind of ['input', 'change']) {
			node.addEventListener(kind, (event) => {
				heard.push(`${event.type} ${(event.target as Element).id}`);
			});
		}

		await tick();

		expect(heard).toEqual(['input c12-place', 'change c12-place', 'change doula']);
	});

	it('gives an answer to a field that is drawn later, and only once', async () => {
		keepTyped(form(), { place: 'Home', doula: 'd1' });
		const { node } = draw('<select id="doula"></select>');
		await tick();
		control(node, '#doula').innerHTML = '<option value="d1">Priya</option>';
		node.insertAdjacentHTML('beforeend', '<input id="place" />');

		await expect.poll(() => control(node, '#place').value).toBe('Home');
		expect(control(node, '#doula').value).toBe('d1');

		control(node, '#place').remove();
		node.insertAdjacentHTML('beforeend', '<input id="place" />');
		await tick();
		expect(control(node, '#place').value).toBe('');
	});

	it('keeps the newer answer where a field is typed in first', async () => {
		keepTyped(form(), { place: 'Home' });
		const { node } = draw();
		type(node, '#c12-place', 'Clinic');
		await tick();

		expect(control(node, '#c12-place').value).toBe('Clinic');
		expect(typed(form())).toEqual({ place: 'Clinic' });
	});

	it('never keeps a password, a code or a search', () => {
		const { node } = draw();
		for (const id of ['word', 'code', 'find']) type(node, `#${id}`, 'secret');
		control(node, '#prose').dispatchEvent(new Event('input', { bubbles: true }));

		expect(typed(form())).toBeUndefined();
	});

	it('keeps nothing without a name', () => {
		const { node } = draw(FIELDS, () => {});
		type(node, '#c12-place', 'Home');

		expect(typed(form())).toBeUndefined();
	});
});

function filled() {
	const { node, leave } = draw();
	type(node, '#c12-place', 'Home');
	expect(typed(form())).toEqual({ place: 'Home' });
	return { node, leave };
}

describe('what is kept goes', () => {
	it('when the form leaves the page', () => {
		filled().leave();
		expect(typed(form())).toBeUndefined();
	});

	it.each(['/login', '/mfa/enroll'])('but not on the way to %s', (signIn) => {
		const at = form();
		const { leave } = filled();
		history.replaceState({}, '', signIn);
		leave();
		expect(typed(at)).toEqual({ place: 'Home' });
	});

	it('when the form is sent and stays on the page, by its button or by Enter', () => {
		const { node } = filled();
		control(node, 'button').click();
		noteWrite('/api/practices/p1/visits');
		flushSync();
		expect(typed(form())).toBeUndefined();

		type(node, '#c12-place', 'Clinic');
		node.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
		noteWrite('/api/practices/p1/visits');
		flushSync();
		expect(typed(form())).toBeUndefined();
	});

	it('but not when something else is saved, or the send fails', () => {
		const { node } = filled();
		control(node, '#words').click();
		noteWrite('/api/practices/p1/visits');
		flushSync();
		expect(typed(form())).toEqual({ place: 'Home' });

		control(node, 'button').click();
		flushSync();
		expect(typed(form())).toEqual({ place: 'Home' });
	});

	it('when the form is another record’s, which starts from its own', async () => {
		keepTyped(form('note:v2'), { place: 'Clinic' });
		let name = $state(NAME);
		const { node } = draw(FIELDS, () => name);
		type(node, '#c12-place', 'Home');

		name = 'note:v2';
		flushSync();
		await tick();

		expect(typed(form())).toBeUndefined();
		expect(control(node, '#c12-place').value).toBe('Clinic');
	});
});

describe('a page of rows', () => {
	interface Row {
		day: string;
	}

	function open(isReadLate = false) {
		let rows = $state<Row[] | undefined>(isReadLate ? undefined : [{ day: '' }]);
		let kept!: ReturnType<typeof keepsAnswers>;
		const stop = $effect.root(() => {
			kept = keepsAnswers<Row[]>('rows', () => rows, (before) => (rows = before));
		});
		drawn.push(stop);
		flushSync();
		return {
			stop,
			kept,
			rows: () => $state.snapshot(rows),
			set: (next: Row[]) => {
				rows = next;
				flushSync();
			}
		};
	}

	it('gives back the rows a person added, once the page has read what it starts from', () => {
		const first = open();
		expect(first.kept.isKept).toBe(false);
		first.set([{ day: 'Monday' }, { day: 'Friday' }]);

		const again = open(true);
		expect(again.kept.isKept).toBe(true);
		again.set([{ day: '' }]);

		expect(again.rows()).toEqual([{ day: 'Monday' }, { day: 'Friday' }]);
	});

	it('keeps nothing once the answers are back where they started, or are sent', () => {
		const { set, kept } = open();
		set([{ day: 'Monday' }]);
		set([{ day: '' }]);
		expect(typed(form('rows'))).toBeUndefined();

		set([{ day: 'Monday' }]);
		kept.sent();
		expect(typed(form('rows'))).toBeUndefined();
		set([{ day: 'Friday' }]);
		expect(typed(form('rows'))).toEqual([{ day: 'Friday' }]);
	});

	it('keeps the rows on the way to sign in, and not on leaving the page', () => {
		const at = form('rows');
		const first = open();
		first.set([{ day: 'Monday' }]);
		history.replaceState({}, '', '/login');
		first.stop();
		expect(typed(at)).toEqual([{ day: 'Monday' }]);

		history.replaceState({}, '', path);
		const again = open();
		again.set([{ day: 'Friday' }]);
		again.stop();
		expect(typed(at)).toBeUndefined();
	});
});
