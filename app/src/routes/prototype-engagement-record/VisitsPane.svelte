<script lang="ts" generics="V extends { visitId: string; staffName: string; notes?: string }">
	/*
	 * PROTOTYPE (#3030): the Visits pane as a log of notes, two ways. `log`
	 * stacks each Visit's facts over its note; `rail` holds the day in a
	 * column beside the note. The Visit coming up is first, with Add a Visit.
	 */
	import type { Snippet } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';

	interface Props {
		variant: 'log' | 'rail';
		edit: 'under' | 'place' | 'dialog';
		coming: V[];
		earlier: V[];
		when: (visit: V) => string;
		kind: (visit: V) => string;
		onAdd?: () => void;
		onChange: (visit: V) => void;
		onReassign: (visit: V) => void;
		canReassign: (visit: V) => boolean;
		isOpen: (visit: V) => boolean;
		form: Snippet<[V]>;
		addForm?: Snippet;
	}

	let { variant, edit, coming, earlier, when, kind, onAdd, onChange, onReassign, canReassign, isOpen, form, addForm }: Props = $props();
</script>

{#snippet acts(visit: V)}
	<span class="acts">
		<Button label={visit.notes ? 'Change' : 'Write notes'} variant="secondary" size="sm" expanded={isOpen(visit)} onClick={() => onChange(visit)} />
		{#if canReassign(visit)}
			<Button label="Reassign" variant="secondary" size="sm" onClick={() => onReassign(visit)} />
		{/if}
	</span>
{/snippet}

{#snippet entry(visit: V)}
	<li class="entry" data-variant={variant}>
		<div class="facts">
			<span class="when">{when(visit)}</span>
			<span class="quiet">{kind(visit)}, {visit.staffName}</span>
		</div>
		{#if isOpen(visit) && edit === 'place'}
			<div class="body in-place">{@render form(visit)}</div>
		{:else}
			<div class="body">
				{#if visit.notes}
					<p class="note">{visit.notes}</p>
				{:else}
					<p class="quiet">No notes yet.</p>
				{/if}
				{@render acts(visit)}
			</div>
			{#if isOpen(visit) && edit === 'under'}
				<div class="entry-form">{@render form(visit)}</div>
			{:else if isOpen(visit)}
				<dialog {@attach (element) => element.showModal()} onclose={() => isOpen(visit) && onChange(visit)}>
					{@render form(visit)}
				</dialog>
			{/if}
		{/if}
	</li>
{/snippet}

<div class="column wrap">
	<div class="head">
		<h3>Coming up</h3>
		{#if onAdd}
			<Button label="Add a Visit" variant="secondary" onClick={onAdd} />
		{/if}
	</div>
	{#if addForm}{@render addForm()}{/if}
	{#if coming.length > 0}
		<ul>
			{#each coming as visit (visit.visitId)}
				{@render entry(visit)}
			{/each}
		</ul>
	{:else}
		<p class="quiet">No Visit scheduled.</p>
	{/if}

	{#if earlier.length > 0}
		<h3>Earlier</h3>
		<ul>
			{#each earlier as visit (visit.visitId)}
				{@render entry(visit)}
			{/each}
		</ul>
	{/if}
</div>

<style>
	h3,
	p,
	ul {
		margin: 0;
	}

	ul {
		padding: 0;
		list-style: none;
	}

	.wrap {
		container-type: inline-size;
		display: grid;
		gap: var(--space-3);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		align-items: center;
		justify-content: space-between;
	}

	h3 {
		font-size: var(--text-subheading-size);
		font-weight: 600;
	}

	ul + h3 {
		margin-block-start: var(--space-4);
	}

	.entry {
		display: grid;
		gap: var(--space-2);
		padding-block: var(--space-4);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-3);
		align-items: baseline;
	}

	.when {
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.quiet {
		color: var(--color-on-surface-variant);
	}

	.body {
		display: grid;
		gap: var(--space-3);
		justify-items: start;
	}

	.note {
		max-inline-size: var(--measure);
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.in-place {
		justify-items: stretch;
		padding: var(--space-4);
		background-color: var(--color-surface-container);
	}

	dialog {
		inline-size: min(100% - 2 * var(--space-4), 40rem);
		max-block-size: calc(100dvb - 2 * var(--space-4));
		padding: var(--space-6);
		border: var(--border-thin) solid var(--color-outline);
		border-radius: var(--radius);
		background-color: var(--color-surface);
		color: var(--color-on-surface);
	}

	dialog::backdrop {
		background-color: color-mix(in oklch, var(--color-on-surface) 40%, transparent);
	}

	.entry-form {
		grid-column: 1 / -1;
	}

	@container (min-width: 44rem) {
		.entry[data-variant='rail'] {
			grid-template-columns: 13rem minmax(0, 1fr);
			column-gap: var(--space-6);
		}

		.entry[data-variant='rail'] .facts {
			display: grid;
			align-content: start;
		}
	}
</style>
