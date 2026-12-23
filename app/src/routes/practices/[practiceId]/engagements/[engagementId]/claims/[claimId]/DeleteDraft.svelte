<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import { deleteClaimDraft, type ClaimReference } from '../claim.js';

	interface Properties {
		reference: ClaimReference;
		onDeleted: () => void | Promise<void>;
	}

	let { reference, onDeleted }: Properties = $props();

	let isAsking = $state(false);
	let isOpenerRefocused = $state(false);
	let refusal = $state('');

	function cancel() {
		isAsking = false;
		isOpenerRefocused = true;
		refusal = '';
	}

	async function remove() {
		refusal = '';
		const refused = await deleteClaimDraft(reference);
		if (refused) {
			refusal = refused.refusal;
			return;
		}
		await onDeleted();
	}
</script>

{#if isAsking}
	<InPlaceConfirm
		heading="Delete this draft?"
		consequence="Nothing was sent. Its Visits can go on another Claim or a Superbill."
		confirmLabel="Delete this draft"
		error={refusal}
		onConfirm={remove}
		onCancel={cancel}
	/>
{:else}
	<div>
		<Button label="Delete this draft" variant="secondary" onClick={() => (isAsking = true)} focusOnAppearing={isOpenerRefocused} />
	</div>
{/if}
