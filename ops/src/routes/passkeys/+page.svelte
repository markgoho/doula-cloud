<script lang="ts">
	import { resolve } from '$app/paths';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import { passkeyFacts, readPasskeys, type PasskeyList } from '#lib/passkeys.js';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import EmptyState from '$ui/molecules/EmptyState.svelte';
	import SummaryList from '$ui/molecules/SummaryList.svelte';
</script>

<svelte:head><title>Passkeys – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Passkeys" load={() => readPasskeys()}>
	{#snippet children({ passkeys }: PasskeyList)}
		<Heading level={1} text="Passkeys" />
		<p class="sub">A passkey signs you in and confirms changes, with your face, fingerprint or device PIN.</p>
		{#if passkeys.length > 0}
			<ul class="rows" role="list">
				{#each passkeys as passkey (passkey.id)}
					<li>
						<stack-l space="var(--space-2)">
							<Heading level={2} text={passkey.name} />
							<SummaryList rows={passkeyFacts(passkey)} />
							<p><Link href={resolve('/passkeys/[passkeyId]/remove', { passkeyId: passkey.id })} label="Remove {passkey.name}" /></p>
						</stack-l>
					</li>
				{/each}
			</ul>
			<p><Link href={resolve('/passkeys/add')} label="Add a passkey" icon="plus" /></p>
		{:else}
			<EmptyState message="No passkeys yet." action={{ label: 'Add a passkey', href: resolve('/passkeys/add') }} />
		{/if}
	{/snippet}
</ReadScreen>
