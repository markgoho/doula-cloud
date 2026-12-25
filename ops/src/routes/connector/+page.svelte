<script lang="ts">
	import { resolve } from '$app/paths';
	import CopyValue from '#lib/components/CopyValue.svelte';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import { keyFacts, readConnectorKey, type ConnectorKeyView } from '#lib/connector.js';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import SummaryList from '$ui/molecules/SummaryList.svelte';
</script>

<svelte:head><title>Claude connector – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Claude connector" load={() => readConnectorKey()}>
	{#snippet children({ address, key }: ConnectorKeyView)}
		<stack-l space="var(--space-8)">
			<stack-l>
				<Heading level={1} text="Claude connector" />
				<p>Claude can look things up here. Once you approve each one, Claude can also turn a Flag on or off, for one Practice or for everyone, change a for-testing mark, and add a signup address.</p>
			</stack-l>
			<stack-l>
				<Heading level={2} text="Your key" />
				{#if key}
					<SummaryList rows={keyFacts(key)} />
					<p><Link href={resolve('/connector/turn-off')} label="Turn off the key" /></p>
				{:else}
					<p>No key is on.</p>
				{/if}
				<p><Link href={resolve('/connector/make')} label={key ? 'Make a new key' : 'Make a key'} icon="plus" /></p>
			</stack-l>
			<CopyValue label="Server address" value={address} />
		</stack-l>
	{/snippet}
</ReadScreen>
