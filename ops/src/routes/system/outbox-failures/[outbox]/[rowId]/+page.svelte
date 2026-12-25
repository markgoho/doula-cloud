<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import SummaryList from '$ui/molecules/SummaryList.svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { CheckAct } from '#lib/checkAct.svelte.js';
	import { CheckRead } from '#lib/checkRead.svelte.js';
	import { sentAt } from '#lib/feedback.js';
	import {
		attemptsLabel,
		BLOCK_LABELS,
		failedAtLabel,
		readOutboxFailure,
		requeueOutboxRow,
		type OutboxFailure,
		type OutboxRowRequeued
	} from '#lib/outboxFailures.js';
	import { outboxLabel } from '#lib/system.js';

	const address = $derived({ outbox: page.params.outbox ?? '', id: page.params.rowId ?? '' });

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}

	const read = new CheckRead<OutboxFailure>(signedOut);
	const act = new CheckAct<OutboxRowRequeued>({ onsignedout: signedOut });
	const errors = $derived(read.state.status === 'failed' ? read.errors : act.errors);

	onMount(() => read.load(() => readOutboxFailure(address)));

	async function sendAgain(event: SubmitEvent) {
		event.preventDefault();
		await act.run((key) => requeueOutboxRow(address, key));
	}
</script>

<svelte:head><title>Send a failed row again – DoulaCloud operations</title></svelte:head>

<BackLink href={resolve('/system/outbox-failures')} label="Back to failed outbox rows" />
<ErrorSummary {errors} />

{#if act.state.status === 'done'}
	<stack-l role="status">
		<Heading level={1} text="Queued to send again" focusOnAppearing />
		<SummaryList
			rows={[
				{ label: 'Outbox', value: outboxLabel(act.state.value.outbox) },
				{ label: 'Queued', value: sentAt(act.state.value.queuedAt) },
				{ label: 'Goes out', value: 'Within about 5 minutes' }
			]}
		/>
	</stack-l>
{:else if read.state.status === 'failed'}
	<Heading level={1} text="Send a failed row again" focusOnAppearing />
{:else if read.state.status === 'loaded'}
	{@const row = read.state.value}
	<Heading level={1} text={row.blockedBy ? 'This row can’t be sent again' : 'Send this row again'} focusOnAppearing />
	<SummaryList
		rows={[
			{ label: 'Outbox', value: outboxLabel(row.outbox) },
			{ label: 'Tried', value: attemptsLabel(row.attempts) },
			{ label: 'Failed', value: failedAtLabel(row) }
		]}
	/>
	{#if row.blockedBy}
		<p>{BLOCK_LABELS[row.blockedBy]}</p>
	{:else}
		<form novalidate onsubmit={sendAgain}>
			<Button label="Send again" type="submit" loading={act.isSending} />
		</form>
	{/if}
{/if}
