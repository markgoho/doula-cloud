<script lang="ts">
	/*
	 * What a step-up is refused for that names no field: the network, or the
	 * act itself. A refusal that names one shows beside its own control.
	 */
	import type { FormSubmission } from '#lib/formSubmission.svelte.js';
	import Notice from '#lib/components/atoms/Notice.svelte';

	let { submission }: { submission: FormSubmission } = $props();

	const refusal = $derived(submission.errors.find((error) => !error.targetId));
</script>

{#if refusal}
	<Notice variant="error" message={refusal.message} />
{/if}
