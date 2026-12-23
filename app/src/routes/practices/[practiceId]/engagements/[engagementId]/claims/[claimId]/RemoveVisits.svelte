<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import { removeClaimVisits, type ClaimDraft, type ClaimReference } from '../claim.js';

	interface Properties {
		claim: ClaimDraft;
		visitCount: number;
		reference: ClaimReference;
		onRemoved: (isClaimDeleted: boolean) => void | Promise<void>;
	}

	let { claim, visitCount, reference, onRemoved }: Properties = $props();

	let isAsking = $state(false);
	let isOpenerRefocused = $state(false);
	let refusal = $state('');

	const visits = $derived(visitCount === 1 ? '1 Visit' : `${visitCount} Visits`);
	const consequence = $derived.by(() => {
		const free = `${visitCount === 1 ? 'It' : 'They'} can then go on a Superbill.`;
		if (claim.version > 1 || claim.status === 'frozen') return `${free} What was sent stays on record.`;
		return visitCount === claim.lines.length ? `${free} This draft is deleted.` : free;
	});

	function cancel() {
		isAsking = false;
		isOpenerRefocused = true;
		refusal = '';
	}

	async function remove() {
		refusal = '';
		const result = await removeClaimVisits(reference);
		if ('refusal' in result) {
			refusal = result.refusal;
			return;
		}
		await onRemoved(result.isClaimDeleted);
	}
</script>

{#if isAsking}
	<InPlaceConfirm heading="Remove {visits} from this Claim?" {consequence} confirmLabel="Remove {visits}" error={refusal} onConfirm={remove} onCancel={cancel} />
{:else}
	<div>
		<Button label="Remove {visits} from this Claim" variant="secondary" onClick={() => (isAsking = true)} focusOnAppearing={isOpenerRefocused} />
	</div>
{/if}
