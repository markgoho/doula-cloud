<script lang="ts">
	/*
	 * The words of one section of a Practice's terms (#4591). A detail a
	 * Contract fills in is one pill, never the token it is stored as: every
	 * change goes through `value`, the stored text, and the words are drawn
	 * from it again, so a pill is one character to the person and one token
	 * to the server.
	 *
	 * The caret is kept as an offset into `value` and put back after each
	 * redraw. A pill sits between two zero-width spaces, which give the caret
	 * somewhere to be on either side of it and are never read back.
	 */
	import { tick } from 'svelte';
	import { MERGE_FIELDS, type MergeField } from '#lib/contractTemplate.js';
	import { blanksIn, breakLine, BULLET, joinLine, termsParts, tidyPasted, toggleBullets, type Edit } from '#lib/contractProse.js';
	import Button from '#lib/components/atoms/Button.svelte';

	interface Properties {
		id: string;
		label: string;
		value: string;
		onInput: (value: string) => void;
		describedBy?: string;
		invalid?: boolean;
	}

	let { id, label, value, onInput, describedBy, invalid = false }: Properties = $props();

	const DRAG = 'text/x-contract-detail';
	const EDGE = '\u{200B}';
	const HIGHLIGHT = 'contract-blank';
	const mostUndone = 200;

	let words = $state<HTMLElement>();
	let frame = $state<HTMLElement>();
	let drawn: string | undefined;
	let caret = 0;
	let anchor = 0;
	let hasCaret = false;
	let offered = $state<{ start: number; end: number; fields: readonly MergeField[] }>();
	let active = $state(-1);
	let place = $state({ x: 0, y: 0 });
	let isOver = $state(false);
	let said = $state('');
	let draggedFrom: number | undefined;
	let past: Edit[] = [];
	let future: Edit[] = [];
	let ranges: Range[] = [];

	const tokenOf = (node: Node | null) => (node instanceof HTMLElement ? node.dataset.token : undefined);

	function read(node: Node): string {
		if (node.nodeType === Node.TEXT_NODE) return node.nodeValue!.replaceAll(EDGE, '');
		const token = tokenOf(node);
		if (token) return token;
		return node.nodeName === 'BR' ? '\n' : [...node.childNodes].map((child) => read(child)).join('');
	}

	function pill(token: string, name: string): HTMLElement {
		const node = document.createElement('span');
		node.className = 'detail';
		node.contentEditable = 'false';
		node.draggable = true;
		node.dataset.token = token;
		node.textContent = name;
		return node;
	}

	function draw(root: HTMLElement) {
		const nodes: Node[] = [];
		for (const part of termsParts(value)) {
			if ('text' in part) nodes.push(document.createTextNode(part.text));
			else nodes.push(document.createTextNode(EDGE), pill(part.token, part.label), document.createTextNode(EDGE));
		}
		// The last line break needs something after it to be drawn.
		if (value === '' || value.endsWith('\n')) nodes.push(document.createTextNode(EDGE));
		root.replaceChildren(...nodes);
		drawn = value;
		mark(root);
	}

	function unmark() {
		const highlight = CSS.highlights.get(HIGHLIGHT);
		for (const range of ranges) highlight?.delete(range);
		ranges = [];
	}

	function mark(root: HTMLElement) {
		unmark();
		for (const node of root.childNodes) {
			if (node.nodeType !== Node.TEXT_NODE) continue;
			for (const { start, text } of blanksIn(node.nodeValue!)) {
				const range = new Range();
				range.setStart(node, start);
				range.setEnd(node, start + text.length);
				ranges.push(range);
			}
		}
		const highlight = CSS.highlights.get(HIGHLIGHT) ?? new Highlight();
		for (const range of ranges) highlight.add(range);
		CSS.highlights.set(HIGHLIGHT, highlight);
	}

	$effect(() => {
		if (words && value !== drawn) draw(words);
	});
	$effect(() => unmark);

	function offsetAt(node: Node, offset: number): number {
		const range = new Range();
		range.setStart(words!, 0);
		range.setEnd(node, offset);
		return read(range.cloneContents()).length;
	}

	function readCaret() {
		const selection = getSelection();
		if (!selection?.focusNode || !selection.anchorNode || !words?.contains(selection.focusNode) || !words.contains(selection.anchorNode)) return;
		caret = offsetAt(selection.focusNode, selection.focusOffset);
		anchor = offsetAt(selection.anchorNode, selection.anchorOffset);
		hasCaret = true;
		if (offered && caret !== offered.end) offered = undefined;
	}

	function putCaret(at: number) {
		caret = at;
		anchor = at;
		let left = at;
		const selection = getSelection()!;
		for (const node of words!.childNodes) {
			const { length } = read(node);
			if (node.nodeType === Node.TEXT_NODE && left <= length) {
				selection.collapse(node, node.nodeValue!.startsWith(EDGE) ? 1 : left);
				return;
			}
			left -= length;
		}
	}

	function remember() {
		past = [...past, { value, caret }].slice(-mostUndone);
		future = [];
	}

	async function redraw(next: Edit) {
		offered = undefined;
		onInput(next.value);
		await tick();
		words!.focus();
		putCaret(next.caret);
		// What watches the page for typing hears a change made for the person too.
		words!.dispatchEvent(new CustomEvent('input', { bubbles: true }));
	}

	function change(next: Edit) {
		remember();
		return redraw(next);
	}

	function undo(isRedo: boolean) {
		const back = (isRedo ? future : past).at(-1);
		if (!back) return;
		const now = { value, caret };
		if (isRedo) {
			future = future.slice(0, -1);
			past = [...past, now];
		} else {
			past = past.slice(0, -1);
			future = [...future, now];
		}
		void redraw(back);
	}

	function putIn(field: MergeField, start: number, end: number, from = value) {
		const before = from.slice(0, start);
		const after = from.slice(end);
		const lead = before === '' || /[\s($“"]$/.test(before) ? '' : ' ';
		const tail = after === '' || /^[\s.,;:)!?”"]/.test(after) ? '' : ' ';
		said = `${field.label} added`;
		return change({ value: before + lead + field.token + tail + after, caret: start + lead.length + field.token.length });
	}

	function insert(field: MergeField) {
		// The words that are selected are what the detail takes the place of.
		const [start, end] = hasCaret ? [Math.min(caret, anchor), Math.max(caret, anchor)] : [value.length, value.length];
		return putIn(field, start, end);
	}

	function offer() {
		offered = undefined;
		const line = value.slice(0, caret).split('\n').at(-1)!;
		const slash = /(?:^|[\s(])\/([a-z ]{0,20})$/i.exec(line);
		const word = (slash ?? /(?:^|[\s($])([a-z]{4,20})$/i.exec(line))?.[1]?.toLowerCase();
		if (word === undefined) return;
		const fields = MERGE_FIELDS.filter((field) => field.label.toLowerCase().startsWith(word) || field.words.some((each) => each.startsWith(word)));
		if (fields.length === 0) return;
		offered = slash ? { start: caret - word.length - 1, end: caret, fields } : { start: caret - word.length, end: caret, fields: fields.slice(0, 2) };
		active = slash ? 0 : -1;
		const box = getSelection()!.getRangeAt(0).getBoundingClientRect();
		const around = frame!.getBoundingClientRect();
		place = { x: box.left - around.left, y: box.bottom - around.top };
	}

	const choose = (field: MergeField) => void putIn(field, offered!.start, offered!.end);

	function typed(event: Event) {
		if (event instanceof CustomEvent) return;
		const next = read(words!);
		remember();
		drawn = next;
		onInput(next);
		readCaret();
		mark(words!);
		const start = next.lastIndexOf('\n', caret - 1) + 1;
		if (/^[*-] $/.test(next.slice(start, caret))) void redraw({ value: next.slice(0, start) + BULLET + next.slice(caret), caret: start + BULLET.length });
		else offerFrom(next);
	}

	// The prop catches up a tick after `onInput`, and the offer reads it.
	async function offerFrom(next: string) {
		await tick();
		if (value === next) offer();
	}

	function didPick(key: string): boolean {
		const { fields } = offered!;
		switch (key) {
			case 'Escape': {
				offered = undefined;
				return true;
			}
			case 'ArrowDown': {
				active = (active + 1) % fields.length;
				return true;
			}
			case 'ArrowUp': {
				active = (active <= 0 ? fields.length : active) - 1;
				return true;
			}
			case 'Enter': {
				if (active < 0) return false;
				choose(fields[active]!);
				return true;
			}
			default: {
				return false;
			}
		}
	}

	function pressed(event: KeyboardEvent) {
		if (event.isComposing) return;
		readCaret();
		const isCommand = event.ctrlKey || event.metaKey;
		const start = Math.min(caret, anchor);
		const end = Math.max(caret, anchor);
		if (isCommand && ['z', 'y'].includes(event.key.toLowerCase())) undo(event.shiftKey || event.key.toLowerCase() === 'y');
		else if (offered && didPick(event.key)) event.stopPropagation();
		else if (event.key === 'Enter') void change(breakLine(value, start, end));
		else if (!isCommand && start === end && event.key === 'Backspace') {
			const next = joinLine(value, caret);
			if (!next) return;
			void change(next);
		} else return;
		event.preventDefault();
	}

	function pasted(event: ClipboardEvent) {
		event.preventDefault();
		readCaret();
		const text = tidyPasted(event.clipboardData!.getData('text/plain'));
		const start = Math.min(caret, anchor);
		void change({ value: value.slice(0, start) + text + value.slice(Math.max(caret, anchor)), caret: start + text.length });
	}

	// A detail never lands inside a word: the nearer end of the word takes it.
	function atWordEdge(at: number): number {
		const before = /[\p{L}\p{N}’']*$/u.exec(value.slice(0, at))![0].length;
		const after = /^[\p{L}\p{N}’']*/u.exec(value.slice(at))![0].length;
		if (before === 0 || after === 0) return at;
		return before < after ? at - before : at + after;
	}

	function pointAt(event: DragEvent): number {
		const at = document.caretPositionFromPoint(event.clientX, event.clientY);
		return at && words!.contains(at.offsetNode) ? atWordEdge(offsetAt(at.offsetNode, at.offset)) : value.length;
	}

	function lifted(event: DragEvent, field?: MergeField) {
		const token = field?.token ?? tokenOf(event.target as Node);
		if (!token) return;
		draggedFrom = field ? undefined : offsetAt(words!, [...words!.childNodes].indexOf(event.target as ChildNode));
		event.dataTransfer!.setData(DRAG, token);
	}

	function dragged(event: DragEvent) {
		if (!event.dataTransfer!.types.includes(DRAG)) return;
		event.preventDefault();
		isOver = true;
		words!.focus();
		putCaret(pointAt(event));
	}

	function dropped(event: DragEvent) {
		isOver = false;
		const token = event.dataTransfer!.getData(DRAG);
		if (token === '') return;
		event.preventDefault();
		const field = MERGE_FIELDS.find((each) => each.token === token);
		if (!field) return;
		let at = pointAt(event);
		if (draggedFrom === undefined) {
			void putIn(field, at, at);
			return;
		}
		const from = draggedFrom;
		if (at >= from && at <= from + token.length) return;
		const isSpaced = value[from - 1] === ' ' && value[from + token.length] === ' ';
		const cut = token.length + (isSpaced ? 1 : 0);
		if (at > from) at -= cut;
		void putIn(field, at, at, value.slice(0, from) + value.slice(from + cut));
	}

	function bullets() {
		const [start, end] = hasCaret ? [Math.min(caret, anchor), Math.max(caret, anchor)] : [value.length, value.length];
		void change(toggleBullets(value, start, end));
	}

	// A press here must not take the selection out of the words first.
	const keepSelection = (event: MouseEvent) => event.preventDefault();
</script>

<!-- A selection can end outside the words, so the words alone cannot hear it. -->
<svelte:document onselectionchange={readCaret} />

<div class="editor">
	<div class="frame" bind:this={frame}>
		<div
			bind:this={words}
			{id}
			class="words"
			class:invalid
			class:is-over={isOver}
			contenteditable="plaintext-only"
			role="textbox"
			tabindex="0"
			aria-multiline="true"
			aria-label={label}
			aria-describedby={describedBy}
			aria-invalid={invalid ? 'true' : undefined}
			aria-autocomplete="list"
			aria-controls={offered ? `${id}-offered` : undefined}
			aria-activedescendant={offered && active >= 0 ? `${id}-offered-${active}` : undefined}
			oninput={typed}
			onkeydown={pressed}
			onblur={() => (offered = undefined)}
			onpaste={pasted}
			ondragstart={(event) => lifted(event)}
			ondragend={() => (draggedFrom = undefined)}
			ondragover={dragged}
			ondragleave={() => (isOver = false)}
			ondrop={dropped}
		></div>
		{#if offered}
			<ul id="{id}-offered" class="offered" role="listbox" aria-label="Details" style:--x="{place.x}px" style:--y="{place.y}px">
				{#each offered.fields as field, index (field.token)}
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<li id="{id}-offered-{index}" role="option" aria-selected={index === active} onmousedown={keepSelection} onclick={() => choose(field)}>
						<span class="detail">{field.label}</span>
						<span class="from">{field.from}</span>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
	<div class="tray" role="group" aria-label="Details to add to {label}">
		{#each MERGE_FIELDS as field (field.token)}
			<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- drawn as the pill it puts in the words, and dragged there, which the Button atom cannot be -->
			<button type="button" class="add" draggable="true" title={field.from} ondragstart={(event) => lifted(event, field)} onclick={() => void insert(field)}>
				<span aria-hidden="true">+</span>
				{field.label}
			</button>
		{/each}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<span onmousedown={keepSelection}><Button variant="secondary" size="sm" icon="list" label="Bullets" onClick={bullets} /></span>
	</div>
	<p class="visually-hidden" aria-live="polite">{said}</p>
</div>

<style>
	@layer components {
		.editor {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
		}

		.tray {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2);
		}

		.from {
			color: var(--color-on-surface-muted);
		}

		.add,
		.editor :global(.detail) {
			display: inline-block;
			max-inline-size: 100%;
			padding-inline: var(--space-2);
			border: 0;
			border-radius: var(--radius-pill);
			background-color: var(--color-primary-container);
			color: var(--color-on-primary-container);
			font: inherit;
			font-weight: var(--font-weight-medium);
			cursor: grab;
		}

		.add {
			min-block-size: var(--hit-target-min);
			padding-inline: var(--space-3);
		}

		.add:hover {
			box-shadow: inset 0 0 0 var(--border-thin) var(--color-primary);
		}

		.add:focus-visible,
		.words:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.frame {
			position: relative;
			min-inline-size: 0;
		}

		.words {
			min-block-size: calc(4lh + 2 * var(--space-4));
			padding: var(--space-4);
			border: var(--border-thin) solid var(--color-outline);
			border-radius: var(--radius-field);
			background-color: var(--color-surface-bright);
			color: var(--color-on-surface);
			line-height: 1.6;
			white-space: pre-wrap;
			overflow-wrap: anywhere;
		}

		.words.invalid {
			border-color: var(--color-error);
		}

		.words.is-over {
			border-color: var(--color-primary);
		}

		:global(::highlight(contract-blank)) {
			background-color: var(--color-warning-container);
			color: var(--color-warning);
		}

		.offered {
			position: absolute;
			inset-block-start: var(--y);
			--offered-size: min(calc(30 * var(--digit-width)), 100%);
			inset-inline-start: min(var(--x), 100% - var(--offered-size));
			z-index: 1;
			inline-size: var(--offered-size);
			margin: 0;
			padding: var(--space-1);
			border: var(--border-thin) solid var(--color-outline);
			border-radius: var(--radius-field);
			background-color: var(--color-surface-bright);
			box-shadow: var(--shadow-overlay);
			list-style: none;
		}

		.offered li {
			display: grid;
			justify-items: start;
			padding: var(--space-2);
			border-radius: var(--radius-chart);
			cursor: pointer;
		}

		.offered li:hover,
		.offered li[aria-selected='true'] {
			background-color: var(--color-surface-container-high);
		}
	}
</style>
