<script lang="ts">
	import { resolve } from '$app/paths';
	import type { EraseEligibility } from '#lib/clientErasure.js';
	import { formatInstant } from '#lib/dates.js';
	import { formatAmount } from '#lib/invoice.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import SecondFactorNeeded from '#lib/components/molecules/SecondFactorNeeded.svelte';

	interface Properties {
		eligibility: EraseEligibility | undefined;
		error: string;
		name: string;
		zone: string;
		practiceId: string;
		hasSecondFactor: boolean;
		returnTo: string;
		eraseError: string;
		onRetry: () => void;
		onErase: () => Promise<void>;
	}

	let { eligibility, error, name, zone, practiceId, hasSecondFactor, returnTo, eraseError, onRetry, onErase }: Properties =
		$props();

	let isConfirmOpen = $state(false);

	const consequence = $derived(
		`This erases ${name}'s name, email, phone, address, date of birth and answers to your Practice's questions, and deletes the notes on ${name}'s Client page. Contracts not yet signed are voided. ${name}'s work, signed Contracts, Invoices, Visits, Visit notes and handoff notes stay in your Practice's record. Messages keep their words, even where they name ${name}. ${eligibility?.holdsClaim ? `Because a Medicaid claim was sent for ${name}'s care, ${name}'s name, date of birth, address and member ID are kept until the payer's retention period ends, and you can finish deleting them then. The words to give ${name} about this come next. ` : ''}This cannot be undone.`
	);
</script>

{#if error}
	<Notice variant="error" message={error} />
	<div><Button label="Try again" variant="secondary" onClick={onRetry} /></div>
{:else if !eligibility}
	<Skeleton label="Checking whether {name}'s data can be erased" />
{:else if eligibility.unsettledInvoices.length > 0}
	<Text text="{name}'s data cannot be erased yet. Settle or void {eligibility.unsettledInvoices.length === 1 ? 'this Invoice' : 'these Invoices'} first." />
	<ul>
		{#each eligibility.unsettledInvoices as invoice (invoice.invoiceId)}
			<li>
				<Link
					href="{resolve('/practices/[practiceId]/engagements/[engagementId]', {
						practiceId,
						engagementId: invoice.engagementId
					})}#invoice-{invoice.invoiceId}"
					label="{formatAmount(invoice.amountCents)} Invoice from {formatInstant(invoice.createdAt, zone)}"
				/>
			</li>
		{/each}
	</ul>
{:else if !hasSecondFactor}
	<SecondFactorNeeded message="You need two-factor authentication before you can erase {name}'s data." {returnTo} />
{:else}
	<Text text="Erasing removes {name}'s name, contact details, date of birth, answers to your Practice's questions and Client page notes. Visit and handoff notes stay. It cannot be undone." />
	{#if eligibility.holdsClaim}
		<Text text="Because a Medicaid claim was sent, its records are kept until the payer's retention period ends, with {name}'s name, date of birth, address and member ID. You can finish deleting them then." />
	{/if}
	<div><Button label="Erase {name}'s data" variant="secondary" onClick={() => (isConfirmOpen = true)} /></div>
	<ConfirmDialog
		bind:open={isConfirmOpen}
		title="Erase {name}'s data"
		{consequence}
		confirmLabel="Erase {name}'s data"
		error={eraseError}
		onConfirm={onErase}
	/>
{/if}
