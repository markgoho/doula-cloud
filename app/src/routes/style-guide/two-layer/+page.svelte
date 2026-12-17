<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		shown?: 'chosen' | 'nothingChosen' | 'loading' | 'loadError' | 'alwaysBoth' | 'titleFolded';
	}

	/*
	 * The other states this page renders (ADR-0025), each its own subject for
	 * the continuum check and the drag surface. Each one replaces the page's
	 * content, so one mount cannot hold two of them.
	 */
	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Two-layer page, nothing chosen', props: { shown: 'nothingChosen' } },
		{ name: 'Two-layer page, panel always shown', props: { shown: 'alwaysBoth' } },
		{ name: 'Two-layer page, loading', props: { shown: 'loading' } },
		{ name: 'Two-layer page, with a load error', props: { shown: 'loadError' } },
		{ name: 'Two-layer page, its title folded once an entry is chosen', props: { shown: 'titleFolded' } }
	];
</script>

<script lang="ts">
	import TwoLayer from '#lib/components/templates/TwoLayer.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';
	import PanelHeader from '#lib/components/molecules/PanelHeader.svelte';

	interface InvoiceEntry {
		id: string;
		client: string;
		amount: string;
		note: string;
		group: 'Overdue' | 'Owed' | 'Paid';
		reference: string;
		sent: string;
		line: string;
	}

	/*
	 * The longest realistic values, not representative ones (ADR-0025): a
	 * Client's name as long as the longest a Practice has typed, and an
	 * amount that fills its column.
	 */
	const invoices: InvoiceEntry[] = [
		{
			id: 'inv-1042',
			client: 'Persephone Adeyemi-Wollstonecraft',
			amount: '$12,450.00',
			note: '62 days overdue',
			group: 'Overdue',
			reference: 'INV-1042',
			sent: 'Sep 14',
			line: 'Birth support, first half'
		},
		{
			id: 'inv-1058',
			client: 'Millie Boyd',
			amount: '$750.00',
			note: 'Due Dec 29',
			group: 'Owed',
			reference: 'INV-1058',
			sent: 'Dec 1',
			line: 'Birth support, second half'
		},
		{
			id: 'inv-1051',
			client: 'Casey Estrada',
			amount: '$1,000.00',
			note: 'Paid Nov 20',
			group: 'Paid',
			reference: 'INV-1051',
			sent: 'Nov 6',
			line: 'Postpartum support'
		},
		{
			id: 'inv-1049',
			client: 'Tessa Moreau',
			amount: '$1,000.00',
			note: 'Paid Nov 20',
			group: 'Paid',
			reference: 'INV-1049',
			sent: 'Nov 6',
			line: 'Birth support, first half'
		}
	];

	const groups = ['Overdue', 'Owed', 'Paid'] as const;

	let { shown = 'chosen' }: Properties = $props();

	let selectedId = $state<string | undefined>();
	const chosenId = $derived(shown === 'nothingChosen' ? undefined : (selectedId ?? invoices[0].id));
	const chosen = $derived(invoices.find((entry) => entry.id === chosenId));

	function choose(event: MouseEvent, id: string) {
		event.preventDefault();
		selectedId = id;
	}
</script>

{#snippet actions()}
	<Button label="New invoice" icon="plus" />
{/snippet}

{#snippet list()}
	<stack-l space="var(--space-group)">
		{#each groups as group (group)}
			<section aria-labelledby="group-{group}"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
				<h2 id="group-{group}">{group}</h2>
				<ul>
					{#each invoices.filter((entry) => entry.group === group) as entry (entry.id)}
						<li>
							<ListRow
								href="#{entry.id}"
								name={entry.client}
								status={entry.note}
								amount={entry.amount}
								isAmountOverdue={entry.group === 'Overdue'}
								isCurrent={entry.id === chosenId}
								onClick={(event) => choose(event, entry.id)}
							>
								{#snippet lead()}
									<Avatar firstName={entry.client} lastName={entry.client.split(' ').at(-1)} size="md" personId={entry.id} />
								{/snippet}
							</ListRow>
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</stack-l>
{/snippet}

{#snippet detail()}
	{#if chosen}
		<stack-l class="detail" space="var(--space-group)">
			<PanelHeader
				name={chosen.client}
				line={chosen.reference}
				badge={chosen.group === 'Overdue' ? { label: chosen.note, variant: 'error', icon: 'receipt' } : undefined}
			>
				{#snippet lead()}
					<Avatar firstName={chosen.client} lastName={chosen.client.split(' ').at(-1)} size="lg" personId={chosen.id} />
				{/snippet}
			</PanelHeader>
			<dl>
				<div><dt>Invoice</dt><dd>{chosen.reference}</dd></div>
				<div><dt>Sent</dt><dd>{chosen.sent}</dd></div>
				<div><dt>{chosen.line}</dt><dd>{chosen.amount}</dd></div>
			</dl>
		</stack-l>
	{/if}
{/snippet}

{#snippet nothingChosen()}
	<p class="nothing">Pick an Invoice.</p>
{/snippet}

{#if shown === 'loading'}
	<TwoLayer
		title="Invoices"
		{actions}
		{list}
		{detail}
		hasSelection={false}
		listHref="#list"
		listLabel="All invoices"
		read={{ status: 'loading', label: 'Loading invoices' }}
	/>
{:else if shown === 'loadError'}
	<TwoLayer
		title="Invoices"
		{actions}
		{list}
		{detail}
		hasSelection={false}
		listHref="#list"
		listLabel="All invoices"
		read={{ status: 'failed', message: 'Failed to load invoices' }}
	/>
{:else if shown === 'titleFolded'}
	<TwoLayer
		title="Invoices"
		{actions}
		{list}
		{detail}
		hasSelection
		isTitleFoldedWhenChosen
		listHref="#list"
		listLabel="All invoices"
	/>
{:else if shown === 'alwaysBoth'}
	<TwoLayer
		title="Invoices"
		{actions}
		{list}
		{detail}
		hasSelection={false}
		isPanelAlwaysShown
		listHref="#list"
		listLabel="All invoices"
	/>
{:else}
	<TwoLayer
		title="Invoices"
		{actions}
		{list}
		{detail}
		{nothingChosen}
		hasSelection={chosen !== undefined}
		listHref="#list"
		listLabel="All invoices"
	/>
{/if}

<style>
	h2 {
		margin: 0 0 var(--space-2);
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
	}

	/* An always-shown panel runs to the edges when stacked; its content
	   puts the gutter back. */
	.detail {
		padding-inline: var(--panel-bleed, 0);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	dl {
		display: grid;
		gap: var(--space-2);
		margin: 0;
	}

	dl > div {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-2);
	}

	dd {
		margin: 0;
		font-variant-numeric: tabular-nums;
	}
</style>
