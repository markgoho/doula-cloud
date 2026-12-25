<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Details from '#lib/components/atoms/Details.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import { withdrawClaim, type ClaimDraft, type ClaimReference } from '../claim.js';

	interface Properties {
		reference: ClaimReference;
		onChange: (claim: ClaimDraft) => void;
	}

	let { reference, onChange }: Properties = $props();

	let isWorking = $state(false);
	let reason = $state('');
	let refusal = $state('');

	async function withdraw() {
		refusal = '';
		isWorking = true;
		const result = await withdrawClaim(reference, reason);
		isWorking = false;
		if ('refusal' in result) {
			refusal = result.refusal;
			return;
		}
		onChange(result.claim);
	}
</script>

<Details summary="Withdraw this Claim">
	<div class="void" {@attach keepsTyped(() => `void-claim:${reference.claimId}`)}>
		<Text text="The payer is told you are withdrawing it. Its Visits can be billed again once the payer accepts the withdrawal." />
		<LabeledField label="Why are you withdrawing it?">
			{#snippet children(control)}
				<Textarea {...control} value={reason} maxLength={500} onInput={(value) => (reason = value)} />
			{/snippet}
		</LabeledField>
		{#if refusal}
			<Notice variant="error" message={refusal} />
		{/if}
		<div>
			<Button label="Withdraw the Claim" variant="destructive" loading={isWorking} onClick={withdraw} />
		</div>
	</div>
</Details>

<style>
	@layer components {
		.void {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}
	}
</style>
