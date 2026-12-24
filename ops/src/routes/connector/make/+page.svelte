<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import CopyValue from '#lib/components/CopyValue.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { connectorAddress, sendConnectorKey, type ConnectorKeyMade } from '#lib/connector.js';
	import { newYorkDay } from '#lib/dates.js';
</script>

<svelte:head><title>Make a key – DoulaCloud operations</title></svelte:head>

<StepUpChange
	heading="Check before you make a key for Claude"
	submitLabel="Make the key"
	back={{ href: resolve('/connector'), label: 'Back to Claude connector' }}
	send={(key) => sendConnectorKey(key)}
	done={(made: ConnectorKeyMade) => ({ heading: `Key made, works until ${newYorkDay(made.expiresAt)}` })}
>
	{#snippet result(made: ConnectorKeyMade)}
		<stack-l>
			<p>Paste both into Claude’s connector settings. This page shows the key only once.</p>
			<CopyValue label="Server address" value={connectorAddress(page.url.origin)} />
			<CopyValue label="Key" value={made.token} />
		</stack-l>
	{/snippet}
	<p>Anyone with the key can look up Practices, and turn the example Flag on or off for one, under your name.</p>
	<p>It works for 90 days. Making it turns off the key you have now.</p>
</StepUpChange>
