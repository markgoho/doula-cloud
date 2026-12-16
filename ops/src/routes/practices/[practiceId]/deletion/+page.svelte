<script lang="ts">
	import Link from '$ui/atoms/Link.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Button from '$ui/atoms/Button.svelte';
	import { onMount } from 'svelte';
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
		await act.run((key) => sendDeletion(practiceId, key));
	}
</script>

<svelte:head><title>Delete a test Practice – DoulaCloud operations</title></svelte:head>

<ErrorSummary {errors} />

{#if act.state.status === 'done'}
	{@const result = act.state.value}
	<stack-l role="status">
		<Heading level={1} text="Practice set to be deleted" focusOnAppearing />
		<p>
			{result.practiceName} is set to be deleted on {newYorkDay(result.finalizeAt)}. Until then an Owner can restore it. On
			that day it moves to the Deleted list. The Operator log shows the change under your name.
		</p>
	</stack-l>
{:else if read.state.status === 'failed'}
	<Heading level={1} text="Delete a test Practice" focusOnAppearing />
{:else if read.state.status === 'loaded'}
	{@const check = read.state.value}
	<Heading level={1} text="Delete this test Practice" focusOnAppearing />
	<p class="sub">{check.practiceName}</p>
	{#if !check.forTesting}
		<stack-l>
			<p>This Practice is not for testing, so it cannot be deleted from here. Only a test Practice can.</p>
			<p>
				<Link href={resolve('/practices/[practiceId]/for-testing', { practiceId })} label="Mark it for testing" /> first if it is a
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
{/if}
