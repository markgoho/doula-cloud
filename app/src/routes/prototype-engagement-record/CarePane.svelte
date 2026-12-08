<script lang="ts">
	/*
	 * PROTOTYPE (#3032): the Care Plan as a briefing for the Doula who was
	 * not there. Every answer on the page, its question a quiet label beside
	 * it, each one changed on its own in place. Saves are local.
	 */
	import Button from '#lib/components/atoms/Button.svelte';

	interface Field {
		id: string;
		type: string;
		label: string;
	}

	interface Props {
		fields: Field[];
		answers: Record<string, unknown>;
		stamp: string;
		clientName: string;
	}

	let { fields, answers, stamp, clientName }: Props = $props();

	let changed = $state<Record<string, string>>({});
	let open = $state<string>();
	let draft = $state('');

	const said = (id: string) => (changed[id] ?? (typeof answers[id] === 'string' ? (answers[id] as string) : '')).trim();

	function start(id: string) {
		open = id;
		draft = said(id);
	}

	function save(event: SubmitEvent) {
		event.preventDefault();
		changed[open!] = draft;
		open = undefined;
	}
</script>

<p class="quiet">Only Staff see this; {clientName} never does. {stamp}</p>

<dl class="column brief">
	{#each fields as field (field.id)}
		{#if field.type === 'section_header'}
			<div class="part"><dt>{field.label}</dt></div>
		{:else}
			<div class="row" class:empty={!said(field.id)}>
				<dt>{field.label}</dt>
				<dd>
					{#if open === field.id}
						<form onsubmit={save}>
							<!-- svelte-ignore a11y_autofocus -->
							<textarea aria-label={field.label} bind:value={draft} autofocus></textarea>
							<span class="acts">
								<Button type="submit" label="Save" size="sm" />
								<Button label="Cancel" variant="secondary" size="sm" onClick={() => (open = undefined)} />
							</span>
						</form>
					{:else}
						{#if said(field.id)}
							<p>{said(field.id)}</p>
							<button class="edit" type="button" aria-label="Change: {field.label}" title="Change" onclick={() => start(field.id)}>
								<svg viewBox="0 0 256 256" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="m227.3 73.4-44.700001-44.700001a16 16 0 0 0-22.6 0L36.7 152a15.9 15.9 0 0 0-4.7 11.3V208a16 16 0 0 0 16 16h44.700001a15.9 15.9 0 0 0 11.3-4.7L227.3 96a16 16 0 0 0 0-22.6ZM92.7 208H48v-44.700001l88-88L180.7 120ZM192 108.7 147.3 64l24-24L216 84.7Z" /></svg>
							</button>
						{:else}
							<Button label="Add" variant="secondary" size="sm" onClick={() => start(field.id)} />
						{/if}
					{/if}
				</dd>
			</div>
		{/if}
	{/each}
</dl>

<style>
	dl,
	dd,
	p {
		margin: 0;
	}

	.quiet,
	.row dt {
		color: var(--color-on-surface-variant);
	}

	.brief {
		container-type: inline-size;
	}

	.part dt {
		padding-block: var(--space-6) var(--space-2);
		font-size: var(--text-subheading-size);
		font-weight: 600;
	}

	.part:first-child dt {
		padding-block-start: var(--space-2);
	}

	.row {
		display: grid;
		gap: var(--space-1) var(--space-6);
		padding-block: var(--space-3);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	dd {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: var(--space-2);
		align-items: start;
		justify-items: start;
	}

	form {
		grid-column: 1 / -1;
	}

	.edit {
		display: grid;
		place-items: center;
		inline-size: var(--hit-target-min);
		block-size: var(--hit-target-min);
		margin-block-start: calc(var(--space-2) * -1);
		border: 0;
		border-radius: var(--radius);
		background: none;
		color: var(--color-on-surface-variant);
		cursor: pointer;
	}

	.edit:hover {
		background-color: var(--color-surface-container-high);
		color: var(--color-on-surface);
	}

	.edit:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	dd p {
		max-inline-size: var(--measure);
	}

	form {
		display: grid;
		gap: var(--space-2);
		inline-size: 100%;
		padding: var(--space-3);
		background-color: var(--color-surface-container);
	}

	textarea {
		min-block-size: 7rem;
		padding: var(--space-2) var(--space-3);
		border: var(--border-thin) solid var(--color-outline);
		border-radius: var(--radius);
		background-color: var(--color-surface);
		color: var(--color-on-surface);
		font: inherit;
		field-sizing: content;
	}

	.acts {
		display: flex;
		gap: var(--space-2);
	}

	@container (min-width: 44rem) {
		.row {
			grid-template-columns: 14rem minmax(0, 1fr);
		}

		.row.empty dd {
			justify-items: start;
		}
	}

	@container (max-width: 44rem) {
		.row.empty {
			grid-template-columns: minmax(0, 1fr) auto;
			align-items: center;
		}
	}
</style>
