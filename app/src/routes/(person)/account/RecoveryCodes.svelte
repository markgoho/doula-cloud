<script lang="ts">
	/*
	 * A sole Owner's recovery codes (#615), in a drawer over Your account, and
	 * the one moment their plaintext ever exists outside their own notes.
	 *
	 * There is no "show me the ones I already have": every set is minted with
	 * its plaintext discarded except the one this asks for, so being shown
	 * them and replacing them are one act. That is why what it costs stands
	 * before the codes.
	 */
	import { apiFetchWithSession } from '#lib/api.js';
	import { triggerBlobDownload } from '#lib/blobDownload.js';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import { rotateSavedCodes } from '#lib/mfaRecovery.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import WarningText from '#lib/components/atoms/WarningText.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';

	let { onClose }: { onClose: () => void } = $props();

	const submission = new FormSubmission();
	let codes = $state<string[]>([]);

	async function show(): Promise<void> {
		await submission.run(async () => {
			codes = await rotateSavedCodes(apiFetchWithSession);
		}, orThrownMessage);
	}

	// The half that works on a phone, where writing ten opaque strings down by hand is not a real option.
	function download(): void {
		triggerBlobDownload(new Blob([codes.join('\n')], { type: 'text/plain' }), 'doula-cloud-recovery-codes.txt');
	}
</script>

{#if codes.length > 0}
	<WarningText message="Write these down now. This is the only time they're shown, and each one works once." />
	<!-- Selectable text in a numbered list, not inputs: the numbers are how a person checks that all ten were copied. -->
	<ol class="codes prose-list">
		{#each codes as code (code)}
			<li><code>{code}</code></li>
		{/each}
	</ol>
	<FormActions>
		<Button label="Download these codes" onClick={download} focusOnAppearing />
		<Button label="Done" variant="secondary" onClick={onClose} />
	</FormActions>
{:else}
	<WarningText message="Showing a new set replaces the one you have. Any code you wrote down earlier stops working." />
	{#if submission.errors[0]}
		<Notice variant="error" message={submission.errors[0].message} />
	{/if}
	<FormActions>
		<Button label="Show a new set" loading={submission.isSubmitting} onClick={show} />
		<Button label="Cancel" variant="secondary" onClick={onClose} />
	</FormActions>
{/if}

<style>
	@layer components {
		.codes {
			margin: 0;
			padding-inline-start: var(--space-6);
		}

		.codes li {
			padding-block: var(--space-1);
		}
	}
</style>
