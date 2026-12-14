<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { CheckAct } from '#lib/checkAct.svelte.js';
	import { CheckRead } from '#lib/checkRead.svelte.js';
	import { newYorkDay } from '#lib/dates.js';
	import { readDeletionCheck, sendDeletion, type DeletionCheck, type DeletionStarted } from '#lib/practiceDeletion.js';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';

	const practiceId = $derived(page.params.practiceId ?? '');

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}

	const read = new CheckRead<DeletionCheck>(signedOut);
	const act = new CheckAct<DeletionStarted>({ onsignedout: signedOut });
	const errors = $derived(read.state.status === 'failed' ? read.errors : act.errors);

	onMount(() => read.load(() => readDeletionCheck(practiceId)));

	async function start(event: SubmitEvent) {
		event.preventDefault();
		if (!(await act.run((key) => sendDeletion(practiceId, key)))) return;
		await tick();
		document.querySelector('h1')?.focus();
	}
</script>

<svelte:head><title>Delete a test Practice – DoulaCloud operations</title></svelte:head>

<ErrorSummary {errors} />

{#if act.state.status === 'done'}
	{@const result = act.state.value}
	<stack-l role="status">
		<h1 tabindex="-1">Practice set to be deleted</h1>
		<p>
			{result.practiceName} is set to be deleted on {newYorkDay(result.finalizeAt)}. Until then an Owner can restore it. On
			that day it moves to the Deleted list. The Operator log shows the change under your name.
		</p>
	</stack-l>
	<p><a href={resolve('/practices')}>Back to Practices</a></p>
{:else if read.state.status === 'failed'}
	<h1 tabindex="-1">Delete a test Practice</h1>
	<p><a href={resolve('/practices')}>Back to Practices</a></p>
{:else if read.state.status === 'loaded'}
	{@const check = read.state.value}
	<p class="caption">{check.practiceName}</p>
	<h1 tabindex="-1">Delete this test Practice</h1>
	{#if !check.forTesting}
		<stack-l>
			<p>This Practice is not for testing, so it cannot be deleted from here. Only a test Practice can.</p>
			<p>
				<a href={resolve('/practices/[practiceId]/for-testing', { practiceId })}>Mark it for testing</a> first if it is a
				test Practice.
			</p>
		</stack-l>
	{:else if check.pending && check.finalizeAt}
		<p>This Practice is already set to be deleted on {newYorkDay(check.finalizeAt)}. Nothing more is needed.</p>
	{:else if check.hasUnsettledInvoices}
		<p>This Practice has unsettled Invoices, so it cannot be deleted until they are settled or voided.</p>
	{:else}
		<form novalidate onsubmit={start}>
			<stack-l>
				<p>
					Deleting starts the same 30-day window an Owner's deletion starts. Until it ends an Owner can restore the
					Practice. Then every Client on file is erased, any Credits are forfeited, and the Practice moves to the Deleted
					list. It cannot be undone after that.
				</p>
				<Button label="Delete this Practice" type="submit" loading={act.isSending} />
			</stack-l>
		</form>
	{/if}
	<p><a href={resolve('/practices')}>Back to Practices</a></p>
{/if}

<style>
	.caption {
		color: var(--color-on-surface-variant);
	}

	h1:focus {
		outline: none;
	}
</style>
