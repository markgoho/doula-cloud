<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import { onMount, tick } from 'svelte';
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
		if (!(await act.run((key) => sendForTesting(practiceId, isForTesting, key)))) return;
		await tick();
		document.querySelector('h1')?.focus();
	}
</script>

<svelte:head><title>Practice for testing – DoulaCloud operations</title></svelte:head>

<ErrorSummary {errors} />

{#if act.state.status === 'done'}
	{@const result = act.state.value}
	<stack-l role="status">
		<h1 tabindex="-1">{result.forTesting ? 'Practice marked for testing' : 'Practice unmarked for testing'}</h1>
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
	<p><a href={resolve('/practices')}>Back to Practices</a></p>
{:else if read.state.status === 'failed'}
	<h1 tabindex="-1">Practice for testing</h1>
	<p><a href={resolve('/practices')}>Back to Practices</a></p>
{:else if read.state.status === 'loaded'}
	{@const check = read.state.value}
	<p class="caption">{check.practiceName}</p>
	{#if check.forTesting}
		<h1 tabindex="-1">Unmark this Practice for testing</h1>
		<form novalidate onsubmit={(event) => change(event, false)}>
			<stack-l>
				<p>
					This Practice is for testing, so its pages are not on doula.cloud. Unmark it only if it is a real doula's
					Practice. Its published pages return at the next site build.
				</p>
				<Button label="Unmark for testing" type="submit" loading={act.isSending} />
			</stack-l>
		</form>
	{:else}
		<h1 tabindex="-1">Mark this Practice for testing</h1>
		<form novalidate onsubmit={(event) => change(event, true)}>
			<stack-l>
				<p>
					A Practice for testing never appears on doula.cloud. Its pages leave at the next site build. Mark it only if you
					or an agent made it to check DoulaCloud.
				</p>
				<Button label="Mark for testing" type="submit" loading={act.isSending} />
			</stack-l>
		</form>
	{/if}
{/if}

<style>
	.caption {
		color: var(--color-on-surface-variant);
	}

	h1:focus {
		outline: none;
	}
</style>
