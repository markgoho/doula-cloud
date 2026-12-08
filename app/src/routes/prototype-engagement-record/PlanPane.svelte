<script lang="ts">
	/*
	 * PROTOTYPE (#3029): the Birth Plan pane with the whole plan in it, two
	 * ways. `whole` lays every answer out under links to its parts; `parts`
	 * folds each part behind its name and what it holds.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';

	interface Field {
		id: string;
		type: string;
		label: string;
	}

	interface Props {
		variant: 'whole' | 'parts';
		changeLabel?: string;
		fields: Field[];
		answers: Record<string, unknown>;
		facts: { label: string; value: string }[];
		readHref?: string;
		onChange: () => void;
	}

	let { variant, fields, answers, facts, readHref, onChange, changeLabel }: Props = $props();

	const said = (id: string) => {
		const value = answers[id];
		const text = Array.isArray(value) ? value.join(', ') : typeof value === 'string' ? value : '';
		return text.trim();
	};

	const parts = $derived.by(() => {
		const all: { id: string; name: string; fields: Field[] }[] = [];
		for (const field of fields) {
			if (field.type === 'section_header' || all.length === 0) {
				all.push({ id: `plan-${field.id}`, name: field.type === 'section_header' ? field.label : '', fields: [] });
				if (field.type === 'section_header') continue;
			}
			all.at(-1)!.fields.push(field);
		}
		return all.map((part) => ({
			...part,
			answered: part.fields.filter((field) => said(field.id)),
			open: part.fields.filter((field) => !said(field.id))
		}));
	});

	function jump(event: MouseEvent, id: string) {
		event.preventDefault();
		event.stopPropagation();
		document.querySelector(`#${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
	}
</script>

{#snippet answersOf(part: (typeof parts)[number])}
	<dl>
		{#each part.answered as field (field.id)}
			<div>
				<dt>{field.label}</dt>
				<dd>{said(field.id)}</dd>
			</div>
		{/each}
	</dl>
	{#if part.open.length > 0}
		<p class="quiet">Not answered: {part.open.map((field) => field.label).join('; ')}.</p>
	{/if}
{/snippet}

<div class="narrow column"><dl class="facts">
	{#each facts as fact (fact.label)}
		<div>
			<dt>{fact.label}</dt>
			<dd>{fact.value}</dd>
		</div>
	{/each}
</dl></div>

{#if variant === 'whole'}
	<nav class="jumps" aria-label="Parts of the Birth Plan">
		{#each parts.filter((part) => part.name) as part (part.id)}
			<a href="#{part.id}" onclick={(event) => jump(event, part.id)}>{part.name}</a>
		{/each}
	</nav>
	{#each parts as part (part.id)}
		<section id={part.id} class="part">
			{#if part.name}<h3>{part.name}</h3>{/if}
			{@render answersOf(part)}
		</section>
	{/each}
{:else}
	<div class="folds">
		{#each parts as part (part.id)}
			<details name="birth-plan-part" ontoggle={(event) => event.currentTarget.open && event.currentTarget.scrollIntoView({ block: "start", behavior: "smooth" })}>
				<summary>
					<span class="part-name">{part.name}</span>
					<span class="quiet">{part.answered.length} of {part.fields.length} answered</span>
				</summary>
				{@render answersOf(part)}
			</details>
		{/each}
	</div>
{/if}

<div class="acts">
	{#if readHref}
		<Link href={readHref} label="Print or save as a PDF" icon="file-text" variant="outline" />
	{/if}
	<Button label={changeLabel ?? 'Change the Birth Plan'} variant="secondary" onClick={onChange} />
</div>

<style>
	dl,
	dd,
	p,
	h3 {
		margin: 0;
	}

	.facts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
		border-block: var(--border-thin) solid var(--color-outline-variant);
	}

	.facts div {
		display: grid;
		gap: var(--space-1);
		padding-block: var(--space-3);
		padding-inline-end: var(--space-4);
	}

	.narrow {
		container-type: inline-size;
	}

	@container (max-width: 34rem) {
		.facts div {
			grid-template-columns: 7rem minmax(0, 1fr);
			padding-block: var(--space-2);
		}
	}

	.facts dt,
	.part dt,
	.folds dt,
	.quiet {
		color: var(--color-on-surface-variant);
	}

	.facts dd {
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.acts,
	.jumps {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		align-items: center;
	}

	.jumps a {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
		padding-inline: var(--space-3);
		border: var(--border-thin) solid var(--color-outline);
		border-radius: var(--radius);
		color: var(--color-on-surface);
		text-decoration: none;
	}

	.jumps a:hover {
		background-color: var(--color-surface-container);
	}

	.part {
		display: grid;
		gap: var(--space-2);
		scroll-margin-block-start: var(--space-4);
	}

	h3 {
		font-size: var(--text-subheading-size);
		font-weight: 600;
	}

	.part dl > div,
	.folds dl > div {
		display: grid;
		gap: var(--space-1);
		padding-block: var(--space-3);
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
	}

	.part dd,
	.folds dd {
		max-inline-size: var(--measure);
	}

	.quiet {
		padding-block-start: var(--space-2);
	}

	.folds {
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	details {
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
	}

	summary {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		align-items: baseline;
		justify-content: space-between;
		min-block-size: var(--hit-target-min);
		padding-block: var(--space-3);
		cursor: pointer;
	}

	summary .quiet {
		padding: 0;
	}

	.part-name {
		font-size: var(--text-subheading-size);
		font-weight: 600;
	}

	details[open] {
		padding-block-end: var(--space-3);
	}

	details dl > div:last-child {
		border-block-end: 0;
	}
</style>
