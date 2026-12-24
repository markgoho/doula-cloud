<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { CheckAct } from '#lib/checkAct.svelte.js';
	import { sendConnectorKeyOff, type ConnectorKeyView } from '#lib/connector.js';
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';

	const back = { href: resolve('/connector'), label: 'Back to Claude connector' };
	const act = new CheckAct<ConnectorKeyView>({ onsignedout: () => goto(resolve('/sign-in')) });

	async function turnOff(event: SubmitEvent) {
		event.preventDefault();
		await act.run((key) => sendConnectorKeyOff(key));
	}
</script>

<svelte:head><title>Turn off the key – DoulaCloud operations</title></svelte:head>

{#if act.state.status === 'done'}
	<div role="status">
		<Heading level={1} text="Key turned off" focusOnAppearing />
	</div>
	<p><Link {...back} /></p>
{:else}
	<BackLink {...back} />
	<ErrorSummary errors={act.errors} />
	<Heading level={1} text="Check before you turn off the key" focusOnAppearing />
	<form novalidate onsubmit={turnOff}>
		<stack-l>
			<p>Claude can no longer reach ops with it. To connect again, make a new key and add the connector again in Claude.</p>
			<Button label="Turn off the key" type="submit" loading={act.isSending} />
		</stack-l>
	</form>
{/if}
