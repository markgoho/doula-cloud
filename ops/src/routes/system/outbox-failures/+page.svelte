<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';
	import LinkRows from '$ui/molecules/LinkRows.svelte';
	import { resolve } from '$app/paths';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import { failureFact, readOutboxFailures, type OutboxFailure, type OutboxFailures } from '#lib/outboxFailures.js';
	import { outboxLabel } from '#lib/system.js';

	const TITLE = 'Failed outbox rows';

	const toSend = (items: OutboxFailure[]) =>
		items
			.filter((row) => !row.blockedBy)
			.map((row) => ({
				label: outboxLabel(row.outbox),
				value: failureFact(row),
				href: resolve('/system/outbox-failures/[outbox]/[rowId]', { outbox: row.outbox, rowId: row.id })
			}));

	const blocked = (items: OutboxFailure[]) =>
		items.filter((row) => row.blockedBy).map((row) => ({ label: outboxLabel(row.outbox), value: failureFact(row) }));
</script>

<svelte:head><title>Failed outbox rows – DoulaCloud operations</title></svelte:head>

<BackLink href={resolve('/system')} label="Back to System" />
<ReadScreen title={TITLE} load={() => readOutboxFailures()}>
	{#snippet children(failures: OutboxFailures)}
		{@const ready = toSend(failures.items)}
		{@const stuck = blocked(failures.items)}
		<Heading level={1} text={TITLE} />
		{#if failures.total === 0}
			<p>No failed rows.</p>
		{/if}
		{#if failures.total > failures.items.length}
			<p>{failures.items.length} of {failures.total}</p>
		{/if}
		{#if ready.length > 0}
			<Heading level={2} text="Can be sent again" />
			<LinkRows rows={ready} />
		{/if}
		{#if stuck.length > 0}
			<Heading level={2} text="Can’t be sent again" />
			<LinkRows rows={stuck} />
		{/if}
	{/snippet}
</ReadScreen>
