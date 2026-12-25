<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import Button from '$ui/atoms/Button.svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { CheckAct } from '#lib/checkAct.svelte.js';
	import { CheckRead } from '#lib/checkRead.svelte.js';
	import { readForTestingCheck, sendForTesting, type ForTestingCheck } from '#lib/forTesting.js';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';

	const practiceId = $derived(page.params.practiceId ?? '');

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}

	const read = new CheckRead<ForTestingCheck>(signedOut);
	const act = new CheckAct<ForTestingCheck>({ onsignedout: signedOut });
	const errors = $derived(read.state.status === 'failed' ? read.errors : act.errors);

	onMount(() => read.load(() => readForTestingCheck(practiceId)));

	async function change(event: SubmitEvent, isForTesting: boolean) {
		event.preventDefault();
		await act.run((key) => sendForTesting(practiceId, isForTesting, key));
	}
</script>

<svelte:head><title>Practice for testing – DoulaCloud operations</title></svelte:head>

<ErrorSummary {errors} />

{#if act.state.status === 'done'}
	{@const result = act.state.value}
	<stack-l role="status">
		<Heading level={1} text={result.forTesting ? 'Practice marked for testing' : 'Practice unmarked for testing'} focusOnAppearing />
		<p>
			{#if result.forTesting}
				{result.practiceName} is for testing. Its pages leave doula.cloud at the site build this change
				starts.
			{:else}
				{result.practiceName} is no longer for testing. Its published pages return to doula.cloud at the site build
				this change starts.
			{/if}
			The Operator log shows the change under your name.
		</p>
	</stack-l>
{:else if read.state.status === 'failed'}
	<Heading level={1} text="Practice for testing" focusOnAppearing />
{:else if read.state.status === 'loaded'}
	{@const check = read.state.value}
	{#if check.forTesting}
		<Heading level={1} text="Unmark this Practice for testing" focusOnAppearing />
		<p class="sub">{check.practiceName}</p>
		<form novalidate onsubmit={(event) => change(event, false)}>
			<stack-l>
				<p>
					This Practice is for testing, so its pages are not on doula.cloud and it pays in test money, on the Stripe
					Sandbox. Unmark it only if it is a real doula's Practice. Its published pages return at the next site build.
				</p>
				<Button label="Unmark for testing" type="submit" loading={act.isSending} />
			</stack-l>
		</form>
	{:else}
		<Heading level={1} text="Mark this Practice for testing" focusOnAppearing />
		<p class="sub">{check.practiceName}</p>
		<form novalidate onsubmit={(event) => change(event, true)}>
			<stack-l>
				<p>
					A Practice for testing never appears on doula.cloud, and it pays in test money, on the Stripe Sandbox. Its pages
					leave at the next site build. Mark it before it buys Credits or connects to Stripe, and only if you or an agent
					made it to check DoulaCloud.
				</p>
				<Button label="Mark for testing" type="submit" loading={act.isSending} />
			</stack-l>
		</form>
	{/if}
{/if}
