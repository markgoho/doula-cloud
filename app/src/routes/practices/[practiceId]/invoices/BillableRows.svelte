<script lang="ts">
	/*
	 * Clients to raise an Invoice for (#4728): whose care, and what is left to
	 * bill, each a link to the form. One with nothing to bill, or no signature
	 * yet, says so and leads nowhere.
	 */
	import type { ContractListItem } from '#lib/contract.js';
	import { kindLabel } from '#lib/engagementRequest.js';
	import { formatAmount, isBillable, newInvoiceHref } from '#lib/invoice.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';

	interface Properties {
		contracts: readonly ContractListItem[];
		practiceId: string;
		hasManyDoulas: boolean;
	}

	let { contracts, practiceId, hasManyDoulas }: Properties = $props();

	function standingOf(contract: ContractListItem): string {
		if (isBillable(contract)) return 'left to bill';
		return contract.status === 'signed' ? 'all billed' : 'Contract not signed';
	}
</script>

<ul>
	{#each contracts as contract (contract.contractId)}
		<li>
			<ListRow
				href={isBillable(contract) ? newInvoiceHref(practiceId, contract.engagementId) : undefined}
				name={contract.clientName}
				status="{kindLabel(contract.engagementKind)}, {standingOf(contract)}"
				amount={isBillable(contract) ? formatAmount(contract.unbilledCents!) : undefined}
			>
				{#snippet lead()}
					<Avatar size="md" personId={hasManyDoulas ? undefined : contract.clientId} />
				{/snippet}
			</ListRow>
		</li>
	{/each}
</ul>

<style>
	@layer components {
		ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}
	}
</style>
