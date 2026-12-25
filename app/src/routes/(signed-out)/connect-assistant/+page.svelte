<script lang="ts">
	import {
		ASSISTANT_LINK_INCOMPLETE,
		ASSISTANTS_NOT_ON,
		ASSISTANTS_NOT_YOURS,
		assistantName,
		declineAddress
	} from '#lib/assistants.js';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import PracticeChooser from '#lib/components/molecules/PracticeChooser.svelte';
	import EntryPage from '#lib/components/templates/EntryPage.svelte';
	import type { ConnectStart } from './+page.js';
	import { connectAddress } from './connectAddress.js';

	let { data }: { data: ConnectStart } = $props();

	const name = $derived(data.type === 'bad-link' ? 'an AI assistant' : assistantName(data.request.assistant));
	const lede = $derived(
		data.type === 'choose' ? `Choose the Practice to connect. ${name} works with one at a time.` : undefined
	);
</script>

{#snippet content()}
	{#if data.type === 'choose'}
		{@const { search } = data}
		<PracticeChooser
			practices={data.memberships.map((membership) => ({
				...membership,
				href: connectAddress(membership.practiceId, search)
			}))}
		/>
	{:else if data.type === 'bad-link'}
		<Notice variant="error" message={ASSISTANT_LINK_INCOMPLETE} />
	{:else}
		<Notice variant="info" message={data.type === 'not-on' ? ASSISTANTS_NOT_ON : ASSISTANTS_NOT_YOURS} />
	{/if}
	{#if data.type !== 'bad-link'}
		<!-- The BFF answers this address, not the router. -->
		<div data-sveltekit-reload>
			<Link href={declineAddress(data.request)} label="Go back to {name}" />
		</div>
	{/if}
{/snippet}

<EntryPage title="Connect {name}" {lede} {content} />
