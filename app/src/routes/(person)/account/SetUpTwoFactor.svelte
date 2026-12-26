<script lang="ts">
	/*
	 * `TwoFactorSetup` in a drawer over Your account, with what it is refused
	 * for above it, as the page at /mfa/enroll draws it.
	 */
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import TwoFactorSetup from '#lib/components/organisms/TwoFactorSetup.svelte';
	import type { ChangeForm } from './changeForm.js';

	let { session, onSaved, onCancel }: ChangeForm = $props();

	const submission = new FormSubmission();
</script>

{#if submission.errors.length > 0}
	<ErrorSummary errors={submission.errors} />
{/if}
<TwoFactorSetup
	readSession={() => Promise.resolve(session)}
	{submission}
	headingLevel={3}
	{onCancel}
	onEnrolled={() => onSaved({ secondFactor: true })}
/>
