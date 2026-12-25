<script lang="ts">
	/*
	 * A Practice's terms as the sections they are (#4591): each opens to be
	 * written, moves by its handle, and comes out with one press that can be
	 * undone. What stands above the first title is the opening, which stays
	 * where it is. The page owns `terms` and saves them.
	 */
	import { tick } from 'svelte';
	import { flip } from 'svelte/animate';
	import { prefersReducedMotion } from 'svelte/motion';
	import { blanksIn, openingId, sectionFieldId, sectionTitleId, termsProblems, type Terms, type TermsProblem, type TermsSection } from '#lib/contractProse.js';
	import { SIGNING, topicsFor, type CareSold } from '#lib/contractTopics.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ContractDetails from '#lib/components/molecules/ContractDetails.svelte';
	import ContractTermsField from '#lib/components/molecules/ContractTermsField.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';

	interface Properties {
		terms: Terms;
		/**
		 * What a refused save found, each drawn at the section it is in.
		 */
		problems?: readonly TermsProblem[];
		/**
		 * What the Practice sells, so the sections it can add fit (#4625).
		 */
		sold?: CareSold;
	}

	let { terms = $bindable(), problems = [], sold = 'both' }: Properties = $props();

	const slideMs = 160;
	const settledMs = $derived(slideMs * Number(!prefersReducedMotion.current));

	type Key = number | 'opening';

	// A refused save opens every section it found something in.
	let open = $derived<Key[]>(problems.filter(({ targetId }) => targetId !== undefined).map(({ sectionId }) => sectionId ?? 'opening'));
	const opening = {
		get text() {
			return terms.opening;
		},
		set text(value) {
			terms.opening = value;
		}
	};
	let isAdding = $state(false);
	let held = $state<number>();
	let removed = $state<{ section: TermsSection; index: number }>();
	let said = $state('');
	let list = $state<HTMLElement>();

	const offered = $derived(topicsFor(sold).filter(({ title }) => terms.sections.every((section) => section.title !== title)));
	const nameOf = ({ title }: TermsSection) => title.trim() || 'Unnamed section';

	// What was refused and is still so: an error goes as soon as it is settled.
	const left = $derived(problems.length > 0 ? termsProblems(terms) : []);
	const problemAt = (targetId: string) => left.find((problem) => problem.targetId === targetId)?.message;
	const isOpen = (key: Key) => held === undefined && open.includes(key);

	const blankCount = (...texts: string[]) => blanksIn(texts.join('\n')).length;

	// The Settings panel asks before leaving typing behind, and hears `input`.
	const changed = () => list!.dispatchEvent(new CustomEvent('input', { bubbles: true }));

	const focusOn = async (id: string) => {
		await tick();
		document.querySelector<HTMLElement>(`#${id}`)!.focus();
	};

	function move(from: number, to: number) {
		if (to < 0 || to >= terms.sections.length) return;
		const [section] = terms.sections.splice(from, 1);
		terms.sections.splice(to, 0, section!);
		said = `${nameOf(section!)}, ${to + 1} of ${terms.sections.length}`;
		changed();
	}

	function lift(event: PointerEvent, id: number) {
		if (event.button !== 0) return;
		event.preventDefault();
		held = id;
	}

	// Listened for on the window: the row under the pointer moves in the page
	// as it is dragged, which drops a capture held by its handle. The rows are
	// measured where they end up, not where their slide has them.
	function carry(event: PointerEvent) {
		if (held === undefined) return;
		const from = terms.sections.findIndex((section) => section.id === held);
		const y = event.clientY - list!.getBoundingClientRect().top;
		const rows = [...list!.children] as HTMLElement[];
		const over = rows.findIndex((row) => y >= row.offsetTop && y <= row.offsetTop + row.offsetHeight);
		if (over === -1 || over === from) return;
		const middle = rows[over]!.offsetTop + rows[over]!.offsetHeight / 2;
		if (over > from ? y > middle : y < middle) move(from, over);
	}

	const letGo = () => (held = undefined);

	async function nudge(event: KeyboardEvent, index: number, id: number) {
		const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
		if (by === undefined) return;
		event.preventDefault();
		move(index, index + by);
		await focusOn(`contract-move-${id}`);
	}

	function show(key: Key) {
		open = [key];
		void focusOn(key === 'opening' ? openingId : sectionTitleId(key));
	}

	function done(id: string) {
		open = [];
		void focusOn(`${id}-row`);
	}

	function add(title: string, text: string) {
		const id = Math.max(0, removed?.section.id ?? 0, ...terms.sections.map((section) => section.id)) + 1;
		// The signing comes last, so what is added goes above it.
		const isSigned = terms.sections.at(-1)?.title === SIGNING.title;
		terms.sections.splice(terms.sections.length - (isSigned ? 1 : 0), 0, { id, title, text });
		isAdding = false;
		show(id);
		changed();
	}

	function remove(index: number) {
		removed = { section: terms.sections[index]!, index };
		terms.sections.splice(index, 1);
		open = [];
		changed();
	}

	function putBack({ section, index }: { section: TermsSection; index: number }) {
		terms.sections.splice(index, 0, section);
		removed = undefined;
		void focusOn(`${sectionFieldId(section.id)}-row`);
		changed();
	}
</script>

<svelte:window onpointermove={carry} onpointerup={letGo} onpointercancel={letGo} />

{#snippet row(key: Key, id: string, title: string, text: string)}
	{@const blanks = blankCount(title, text)}
	<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a whole row, its words and all, is what opens the section -->
	<button type="button" class="open" id="{id}-row" aria-expanded="false" onclick={() => show(key)}>
		<strong>{title}</strong>
		<span class="text"><ContractDetails {text} /></span>
		{#if blanks > 0}<Badge variant="warning" label={blanks === 1 ? '1 blank' : `${blanks} blanks`} />{/if}
	</button>
{/snippet}

{#snippet words(id: string, title: string, holder: Record<'text', string>)}
	{@const error = problemAt(id)}
	{#if error}<p class="error" id="{id}-error">{error}</p>{/if}
	<ContractTermsField {id} label="{title} terms" value={holder.text} onInput={(value) => (holder.text = value)} invalid={error !== undefined} describedBy={error ? `${id}-error` : undefined} />
{/snippet}

<div class="editor">
	<div class="section">
		{#if isOpen('opening')}
			<div class="body">
				<div class="head">
					<strong>Opening</strong>
					<Button variant="secondary" size="sm" label="Done" ariaLabel="Done with Opening" onClick={() => done(openingId)} />
				</div>
				{@render words(openingId, 'Opening', opening)}
			</div>
		{:else}
			{@render row('opening', openingId, 'Opening', terms.opening)}
		{/if}
	</div>

	<ol bind:this={list} aria-label="Sections">
		{#each terms.sections as section, index (section.id)}
			{@const id = sectionFieldId(section.id)}
			<li class="section" class:is-held={held === section.id} animate:flip={{ duration: settledMs }}>
				{#if isOpen(section.id)}
					<div class="body">
						<LabeledField id={sectionTitleId(section.id)} label="Section name" error={problemAt(sectionTitleId(section.id))}>
							{#snippet children(control)}
								<TextInput id={control.id} describedBy={control.describedBy} invalid={control.invalid} value={section.title} onInput={(value) => (section.title = value)} />
							{/snippet}
						</LabeledField>
						{@render words(id, nameOf(section), section)}
						<cluster-l space="var(--space-2)">
							<Button variant="secondary" size="sm" label="Done" ariaLabel="Done with {nameOf(section)}" onClick={() => done(id)} />
							<Button variant="text" size="sm" label="Move up" ariaLabel="Move {nameOf(section)} up" ariaDisabled={index === 0} onClick={() => move(index, index - 1)} />
							<Button variant="text" size="sm" label="Move down" ariaLabel="Move {nameOf(section)} down" ariaDisabled={index === terms.sections.length - 1} onClick={() => move(index, index + 1)} />
							<Button variant="quiet-destructive" size="sm" label="Remove" ariaLabel="Remove {nameOf(section)}" onClick={() => remove(index)} />
						</cluster-l>
					</div>
				{:else}
					<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- held and carried, which the Button atom has no event for -->
					<button
						type="button"
						class="handle"
						id="contract-move-{section.id}"
						aria-label="Move {nameOf(section)}, {index + 1} of {terms.sections.length}. Use the up and down arrow keys."
						onpointerdown={(event) => lift(event, section.id)}
						onkeydown={(event) => void nudge(event, index, section.id)}
					>
						<Icon name="dots-six-vertical" size={24} />
					</button>
					{@render row(section.id, id, nameOf(section), section.text)}
				{/if}
			</li>
		{/each}
	</ol>

	{#if removed}
		{@const last = removed}
		<cluster-l space="var(--space-2)" align="center">
			<span role="status">{nameOf(last.section)} removed</span>
			<Button variant="secondary" size="sm" label="Undo" ariaLabel="Undo removing {nameOf(last.section)}" focusOnAppearing onClick={() => putBack(last)} />
		</cluster-l>
	{/if}
	<p class="visually-hidden" aria-live="polite">{said}</p>

	{#if isAdding}
		<div class="topics" role="group" aria-label="Section to add">
			{#each offered as { key, title, text } (key)}
				<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a card with the words it adds, which the Button atom's one label cannot hold -->
				<button type="button" onclick={() => add(title, text)}>
					<strong>{title}</strong>
					<span class="text"><ContractDetails {text} /></span>
				</button>
			{/each}
			<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the last of the cards above -->
			<button type="button" onclick={() => add('', '')}>
				<strong>Something else</strong>
				<span class="text">Write your own</span>
			</button>
		</div>
		<cluster-l><Button variant="text" label="Cancel" onClick={() => (isAdding = false)} /></cluster-l>
	{:else}
		<cluster-l><Button variant="secondary" label="Add a section" icon="plus" onClick={() => (isAdding = true)} /></cluster-l>
	{/if}
</div>

<style>
	@layer components {
		.editor {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
		}

		ol {
			position: relative;
			display: grid;
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.section {
			display: flex;
			align-items: flex-start;
			gap: var(--space-1);
			min-inline-size: 0;
			padding: var(--space-2);
			border: var(--border-thin) solid var(--color-outline-variant);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-bright);
		}

		.is-held {
			position: relative;
			z-index: 1;
			border-color: var(--color-primary);
			box-shadow: var(--shadow-overlay);
		}

		button {
			border: 0;
			background-color: transparent;
			color: inherit;
			font: inherit;
			text-align: start;
			cursor: pointer;
		}

		.handle {
			flex: none;
			display: grid;
			place-items: center;
			inline-size: var(--hit-target-min);
			block-size: var(--hit-target-min);
			padding: 0;
			border-radius: var(--radius-chart);
			color: var(--color-on-surface-muted);
			cursor: grab;
			touch-action: none;
		}

		.is-held .handle {
			cursor: grabbing;
		}

		button:hover {
			background-color: var(--color-surface-container);
		}

		button:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.open {
			flex: 1;
			display: grid;
			justify-items: start;
			gap: var(--space-1);
			min-inline-size: 0;
			min-block-size: var(--hit-target-min);
			align-content: center;
			padding: var(--space-2);
			border-radius: var(--radius-chart);
			overflow-wrap: anywhere;
		}

		.text {
			color: var(--color-on-surface-muted);
			white-space: pre-line;
		}

		.body {
			flex: 1;
			display: grid;
			gap: var(--space-4);
			min-inline-size: 0;
			padding: var(--space-2);
		}

		.head {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-2);
		}

		.error {
			margin: 0;
			color: var(--color-error);
		}

		.topics {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(min(calc(28 * var(--digit-width)), 100%), 1fr));
			gap: var(--space-2);
		}

		.topics button {
			display: grid;
			align-content: start;
			gap: var(--space-1);
			min-inline-size: 0;
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-field);
			background-color: var(--color-surface-bright);
			box-shadow: inset 0 0 0 var(--border-thin) var(--color-outline);
			overflow-wrap: anywhere;
		}

		.topics button:hover {
			background-color: var(--color-surface-container);
		}
	}
</style>
