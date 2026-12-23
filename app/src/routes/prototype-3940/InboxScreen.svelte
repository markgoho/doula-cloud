<script lang="ts">
	// PROTOTYPE (#3940): OfferInbox's card in the states this decision adds.
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';

	export type InboxMoment = 'asked' | 'waiting' | 'chosen' | 'other';
	let { moment, saidYes, onYes }: { moment: InboxMoment; saidYes: string; onYes: () => void } = $props();

	const badges = {
		asked: { label: 'Awaiting a decision', variant: 'accent' },
		waiting: { label: 'Available, not booked', variant: 'accent', icon: 'clock' },
		chosen: { label: 'Confirmed', variant: 'success' },
		other: { label: 'Another Doula confirmed', variant: 'neutral' }
	} as const;

	const client: SummaryListRow[] = [
		{ label: 'Client', value: 'H.' },
		{ label: 'Area', value: 'Brighton' },
		{ label: 'Due date', value: 'Mar 14, 2027' }
	];
	const terms: SummaryListRow = { label: 'Terms', value: 'Two prenatal Visits, the birth, one Visit after.' };
	const rows = $derived<SummaryListRow[]>(
		{
			asked: [...client, terms, { label: 'A yes means', value: 'Available, not booked. The family meets each Doula first.' }, { label: 'Answer by', value: 'Dec 30' }, { label: 'Decision by', value: 'Jan 8' }],
			waiting: [...client, terms, { label: 'You said yes', value: saidYes }, { label: 'Decision by', value: 'Jan 8' }],
			chosen: [{ label: 'Due', value: 'March 2027' }, { label: 'Confirmed on', value: 'Jan 5, 2027' }, { label: 'Paid', value: 'Not recorded yet' }, terms],
			other: [{ label: 'You said yes', value: saidYes }, { label: 'Decided', value: 'Jan 5' }, terms]
		}[moment]
	);
</script>

{#snippet content()}
	<ul>
		<li>
			<div class="head">
				<span class="fee">$1,200.00</span>
				<Badge {...badges[moment]} />
			</div>
			<SummaryList {rows} isCompact />
			{#if moment === 'asked'}
				<cluster-l space="var(--space-3)">
					<Button label="I'm available" onClick={onYes} />
					<Button label="Decline" variant="secondary" />
				</cluster-l>
			{:else if moment === 'waiting'}
				<Button label="No longer available" variant="secondary" />
			{:else if moment === 'chosen'}
				<Link href="#/engagement" label="Open the birth due March 2027" />
			{/if}
		</li>
	</ul>
{/snippet}

<ListPage title="Your offers" {content} />

<style>
	/* jscpd:ignore-start -- a prototype copies the shipped look, and never merges. */
	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr));
		gap: var(--space-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		align-items: flex-start;
		padding: var(--space-5);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-container);
	}

	li > :global(dl) {
		align-self: stretch;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		align-items: center;
	}

	.fee {
		font-size: var(--text-subheading-size);
		font-weight: var(--font-weight-semibold);
	}
	/* jscpd:ignore-end */
</style>
