<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { readPasskeys, sendPasskeyRemoval, type PasskeyList } from '#lib/passkeys.js';

	const passkeyId = $derived(page.params.passkeyId ?? '');

	async function remove(key: string) {
		const outcome = await sendPasskeyRemoval(passkeyId, key);
		// The session says whether a passkey is left to confirm the next change with.
		if (outcome.kind === 'ok') await invalidateAll();
		return outcome;
	}
</script>

<svelte:head><title>Remove a passkey – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Remove a passkey" load={() => readPasskeys()}>
	{#snippet children({ passkeys }: PasskeyList)}
		{@const name = passkeys.find((held) => held.id === passkeyId)?.name ?? 'this passkey'}
		<StepUpChange
			heading="Remove {name}"
			submitLabel="Remove the passkey"
			back={{ href: resolve('/passkeys'), label: 'Back to Passkeys' }}
			send={remove}
			done={() => ({ heading: 'Passkey removed' })}
		>
			<p>It stops working here at once. Delete it from the device or password manager that holds it too.</p>
		</StepUpChange>
	{/snippet}
</ReadScreen>
