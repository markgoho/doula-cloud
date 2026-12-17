<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';

	export interface PanelRow {
		/**
		What the row is: the link's words, the heading of what it opens.
		*/
		name: string;
		icon?: IconName;
		/**
		Stands where `icon` would, for a row that is a person.
		*/
		avatar?: { personId?: string; pictureOf?: string };
		/**
		A short fact after the name. A row with none is its name alone, dimmed.
		*/
		value?: string;
		/**
		Makes the name a link to the thing the row names; without it the name is text.
		*/
		href?: string;
		/**
		`attention` is orange and `overdue` is red, in semibold, with a filled icon.
		*/
		tone?: 'attention' | 'overdue';
	}

	export interface Panel {
		id: string;
		heading: string;
		/**
		A fact beside the heading, such as the phase of care.
		*/
		status?: string;
		statusId?: string;
		headingId?: string;
		/**
		The panel's one act, drawn beside its heading and inside it when it is folded.
		*/
		act?: Snippet;
		/**
		What matters most in the panel: the one line a folded panel shows.
		*/
		gist?: { text: string; tone?: 'attention' | 'overdue' };
		rows: readonly PanelRow[];
	}
</script>

<script lang="ts">
	/*
	 * The panels across the top of a record (ADR-0077, #3665): each is a
	 * heading, its one act, and rows grouped by what they are about. Where
	 * the panels fit side by side they fill the width; where they do not,
	 * each is one line that opens, as a native `<details>` with the act
	 * inside. The switch is a query on this component's own container, and
	 * the closed content is shown by undoing the user agent's own
	 * `content-visibility: hidden` on `::details-content`, as FilterBar does.
	 * With `picked`, a row's address is open: the panels give way to the
	 * names of that panel's other rows.
	 */
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import JoinedChoices from '#lib/components/molecules/JoinedChoices.svelte';

	interface Properties {
		panels: readonly Panel[];
		/**
		The section id the address names, or undefined on a bare address.
		*/
		picked?: string;
		/**
		How many panels are coming: each is drawn as bars in the place and height it will have.
		*/
		pending?: number;
	}

	let { panels, picked, pending }: Properties = $props();
	const uid = $props.id();

	const home = $derived(picked ? panels.find((panel) => panel.rows.some((row) => row.href === `#${picked}`)) : undefined);
</script>

<div class="record-panels">
	{#if pending}
		<div class="grid" data-count={pending} aria-hidden="true">
			{#each Array.from({ length: pending }).keys() as index (index)}
				<div class="panel">
					<div class="line"><span class="bar"></span></div>
					<div class="body">
						<div class="head"><span class="bar"></span></div>
						<div class="rows-pending">
							{#each Array.from({ length: 6 }).keys() as rowIndex (rowIndex)}
								<div class="row"><span class="bar"></span></div>
							{/each}
						</div>
					</div>
				</div>
			{/each}
		</div>
	{:else if home}
		<nav class="siblings" aria-label={home.heading}>
			<JoinedChoices isRow>
				{#each home.rows.filter((row) => row.href) as row (row.href)}
					<Link href={row.href!} label={row.name} variant="part" current={row.href === `#${picked}`} />
				{/each}
			</JoinedChoices>
		</nav>
	{:else}
		<div class="grid" data-count={panels.length}>
			{#each panels as panel (panel.id)}
				{@const headingId = panel.headingId ?? `${uid}-${panel.id}`}
				<details class="panel" aria-labelledby={headingId}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
					<summary>
						<Icon name="caret-right" size={20} />
						<span class="name">{panel.heading}</span>
						{#if panel.gist}<span class="gist" data-tone={panel.gist.tone}>{panel.gist.text}</span>{/if}
					</summary>
					<div class="head">
						<span class="title"><Heading level={2} variant="card" text={panel.heading} id={headingId} /></span>
						{#if panel.status}<span class="status" id={panel.statusId}>{panel.status}</span>{/if}
						{#if panel.act}{@render panel.act()}{/if}
					</div>
					<ul class="rows">
						{#each panel.rows as row, index (`${index}:${row.name}`)}
							{@const valueId = `${uid}-${panel.id}-${index}`}
							<li class="row" data-tone={row.tone} data-quiet={row.value ? undefined : ''}>
								<span class="lead">
									{#if row.avatar}
										<Avatar personId={row.avatar.personId} pictureOf={row.avatar.pictureOf} />
									{:else if row.icon}
										<Icon name={row.icon} size={20} weight={row.tone ? 'fill' : 'regular'} />
									{/if}
								</span>
								<span class="text">
									{#if row.href}
										<Link href={row.href} label={row.name} describedBy={row.value ? valueId : undefined} />
									{:else}
										<span class="plain">{row.name}</span>
									{/if}
									{#if row.value}<span class="value" id={valueId}>{row.value}</span>{/if}
								</span>
							</li>
						{/each}
					</ul>
				</details>
			{/each}
		</div>
	{/if}
</div>

<style>
	.record-panels {
		container: record-panels / inline-size;
		--outer-text-size: var(--text-body-size);
	}

	.grid,
	.siblings {
		--text-body-size: var(--outer-text-size);
		font-size: var(--text-body-size);
	}

	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		align-items: stretch;
	}

	.panel {
		min-inline-size: 0;
		padding: var(--space-1);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-container);
	}

	summary {
		display: flex;
		align-items: center;
		gap: 0 var(--space-3);
		min-block-size: var(--hit-target-min);
		padding-inline: var(--space-3);
		list-style: none;
		cursor: pointer;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
		border-radius: var(--radius-card);
	}

	summary :global(svg) {
		flex: none;
		color: var(--color-on-surface-muted);
	}

	.panel[open] > summary :global(svg) {
		rotate: 90deg;
	}

	.name {
		flex: none;
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
		line-height: var(--text-subheading-leading);
	}

	.gist {
		flex: 0 1 auto;
		min-inline-size: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--color-on-surface-variant);
	}

	.gist[data-tone='attention'] {
		color: var(--color-warning);
		font-weight: var(--font-weight-semibold);
	}

	.gist[data-tone='overdue'] {
		color: var(--color-error);
		font-weight: var(--font-weight-semibold);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-3);
		min-block-size: var(--hit-target-min);
		padding-inline: var(--space-3);
	}

	.title {
		position: absolute;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.status {
		color: var(--color-on-surface-variant);
	}

	.rows {
		display: grid;
		margin: 0;
		padding: 0 var(--space-3) var(--space-2);
		list-style: none;
	}

	.row {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		min-block-size: var(--hit-target-min);
		min-inline-size: 0;
	}

	.lead {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		min-block-size: var(--hit-target-min);
		min-inline-size: var(--avatar-size-xs);
		color: var(--color-on-surface-muted);
	}

	.text {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-3);
		min-inline-size: 0;
		overflow-wrap: anywhere;
	}

	.text :global(a) {
		color: var(--color-on-surface);
		text-decoration: underline;
		text-underline-offset: var(--link-underline-offset);
	}

	.value,
	.plain {
		color: var(--color-on-surface-variant);
	}

	.plain {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
	}

	[data-quiet] .text :global(a) {
		color: var(--color-on-surface-variant);
	}

	.row[data-tone] .lead,
	.row[data-tone] .value,
	.row[data-tone] .plain {
		font-weight: var(--font-weight-semibold);
	}

	.row[data-tone='attention'] .lead,
	.row[data-tone='attention'] .value,
	.row[data-tone='attention'] .plain {
		color: var(--color-warning);
	}

	.row[data-tone='overdue'] .lead,
	.row[data-tone='overdue'] .value,
	.row[data-tone='overdue'] .plain {
		color: var(--color-error);
	}

	.line {
		display: flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
		padding-inline: var(--space-3);
	}

	.body {
		display: none;
	}

	.rows-pending {
		padding: 0 var(--space-3) var(--space-2);
	}

	.bar {
		display: block;
		inline-size: 40%;
		block-size: var(--space-4);
		border-radius: var(--radius);
		background-color: var(--color-surface-container-high);
	}

	.siblings {
		display: none;
	}

	/*
	 * Two panels side by side hold 36rem: each its icon, a name and a value
	 * of a few words, with the gap between. Three hold 54rem. A decided
	 * floor for each, never a device; narrower, each panel is one line that
	 * opens (ADR-0077, #3665).
	 */
	@container record-panels (min-width: 36rem) {
		.grid:not([data-count='3']) {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--space-4);
		}

		.grid:not([data-count='3']) .panel {
			padding: var(--space-4);
		}

		.grid:not([data-count='3']) .line {
			display: none;
		}

		.grid:not([data-count='3']) .body {
			display: block;
		}

		.grid:not([data-count='3']) summary {
			display: none;
		}

		.grid:not([data-count='3']) .panel::details-content {
			display: contents;
		}

		.grid:not([data-count='3']) .title {
			position: static;
			clip-path: none;
		}

		.siblings {
			display: block;
		}
	}

	@container record-panels (min-width: 54rem) {
		.grid[data-count='3'] {
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: var(--space-4);
		}

		.grid[data-count='3'] .panel {
			padding: var(--space-4);
		}

		.grid[data-count='3'] .line {
			display: none;
		}

		.grid[data-count='3'] .body {
			display: block;
		}

		.grid[data-count='3'] summary {
			display: none;
		}

		.grid[data-count='3'] .panel::details-content {
			display: contents;
		}

		.grid[data-count='3'] .title {
			position: static;
			clip-path: none;
		}
	}
</style>
