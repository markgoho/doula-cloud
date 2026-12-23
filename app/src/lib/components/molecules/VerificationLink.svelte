<script lang="ts">
	import { apiFetchWithSession } from '#lib/api.js';
	import { requestVerificationLink } from '#lib/emailVerification.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';

	interface Properties {
		requestLink?: () => Promise<string>;
	}

	let { requestLink = () => requestVerificationLink(apiFetchWithSession) }: Properties = $props();

	let isSending = $state(false);
	let isSent = $state(false);
	let problem = $state('');

	async function send() {
		isSent = false;
		problem = '';
		isSending = true;
		problem = await requestLink();
		isSent = problem === '';
		isSending = false;
	}
</script>

<stack-l space="var(--space-3)">
	<Button type="button" variant="secondary" label="Send a new verification link" loading={isSending} onClick={send} />
	{#if isSent}
		<Notice variant="status" message="Verification link sent" />
	{:else if problem}
		<Notice variant="error" message={problem} />
	{/if}
</stack-l>
