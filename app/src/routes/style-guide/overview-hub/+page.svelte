<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		isEmpty?: boolean;
		isLoading?: boolean;
	}

	/*
	 * The other state this page renders (#1638, ADR-0025). The empty hub
	 * replaces the populated one, so one mount cannot hold the two: it is
	 * its own subject, swept by the continuum check and offered on the drag
	 * surface under this name.
	 */
	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Overview hub, empty', props: { isEmpty: true } },
		{ name: 'Overview hub, loading', props: { isLoading: true } }
	];
</script>

<script lang="ts">
	import OverviewHub from '#lib/components/templates/OverviewHub.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import DataTable, { type DataTableColumns } from '#lib/components/organisms/DataTable.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';

	interface Offer {
		client: string;
		received: string;
		status: string;
	}

	const offerColumns: DataTableColumns<Offer> = [
		{ label: 'Client', accessor: (offer: Offer) => offer.client },
		{ label: 'Received', accessor: (offer: Offer) => offer.received },
		{ label: 'Status', accessor: (offer: Offer) => offer.status }
	];

	/*
	 * The longest realistic value, not a representative one (ADR-0025): the
	 * hub's title is a Practice's registered name, and the column carries
	 * Client names and activity lines in full.
	 */
	const offers: Offer[] = [
		{
			client: 'Anne-Marie Ochieng-Whitfield',
			received: 'Mar 2, 2027',
			status: 'Awaiting reply'
		},
		{
			client: 'Persephone Adeyemi-Wollstonecraft',
			received: 'Feb 28, 2027',
			status: 'Awaiting reply'
		},
		{ client: 'Renata Chiamaka Okonkwo-Adeyemi', received: 'Feb 26, 2027', status: 'Accepted' }
	];

	const noop = () => {};

	let { isEmpty = false, isLoading = false }: Properties = $props();
</script>

{#snippet primary()}
	<section>
		<stack-l space="var(--space-4)">
			<Heading level={2} variant="section" text="Offers waiting on you" />
			<DataTable columns={offerColumns} rows={offers} emptyMessage="No Offers waiting." />
		</stack-l>
	</section>

	<section>
		<stack-l space="var(--space-4)">
			<Heading level={2} variant="section" text="Recent activity" />
			<Text
				text="Persephone Adeyemi-Wollstonecraft sent an Invoice for $4,250.00 to Anne-Marie Ochieng-Whitfield — Mar 1, 2027, 9:14am."
				step="body-sm"
				tone="variant"
			/>
			<Text
				text="Renata Chiamaka Okonkwo-Adeyemi accepted an Offer — Feb 28, 2027, 4:02pm."
				step="body-sm"
				tone="variant"
			/>
		</stack-l>
	</section>
{/snippet}

{#snippet empty()}
	<stack-l space="var(--space-4)">
		<Text
			text="No Clients yet. Invite your first Doula, or add a Client yourself and the hub fills in."
		/>
		<cluster-l space="var(--space-3)">
			<Button label="Invite a Staff member" onClick={noop} />
			<Button label="Add a Client" variant="secondary" onClick={noop} />
		</cluster-l>
	</stack-l>
{/snippet}

<OverviewHub
	title="Highland Midwifery &amp; Birth Support Collective of Western New York"
	{primary}
	{isEmpty}
	{empty}
	read={isLoading ? { status: 'loading', label: 'Loading your Practice' } : undefined}
/>
