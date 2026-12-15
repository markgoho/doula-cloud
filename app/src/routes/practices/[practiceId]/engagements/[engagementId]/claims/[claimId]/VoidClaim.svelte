<script lang="ts">
	import { apiFetchWithSession } from '#lib/api.js';
	import { apiErrorMessage } from '#lib/apiErrorMessage.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Details from '#lib/components/atoms/Details.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import type { ClaimDraft } from '../claim.js';

	interface Properties {
		claimPath: string;
		onChange: (claim: ClaimDraft) => void;
	}

	let { claimPath, onChange }: Properties = $props();

	let isWorking = $state(false);
	let reason = $state('');
	let refusal = $state('');

	async function withdraw() {
		refusal = '';
		isWorking = true;
		const response = await apiFetchWithSession(`${claimPath}/void`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ reason })
		});
		isWorking = false;
		if (!response.ok) {
			refusal = await apiErrorMessage(response);
			return;
		}
		onChange((await response.json()) as ClaimDraft);
	}
</script>

<Details summary="Withdraw this Claim">
	<div class="void">
		<Text text="The payer is told you are withdrawing it. Its Visits can be billed again once the clearinghouse takes the withdrawal." />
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
