<script lang="ts">
	/*
	 * What stands in place of a list whose read failed: the sentence, and "Try
	 * again" to run the read that failed. Consumers: the Schedule and the On
	 * call roster; the Payer, Superbills and Claims of an Engagement's record
	 * as `secondary`, beside the record's other panes.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import { unreadWords } from '#lib/signalState.svelte.js';

	let {
		message,
		onRetry,
		variant = 'primary'
	}: {
		// What a person reads: no status code and no server text. While the
		// signal is lost, the connection's own words stand in for it.
		message: string;
		// Runs the read that failed, under the same narrowing.
		onRetry: () => Promise<void>;
		// `secondary` where the failure is one part of a page that stands.
		variant?: 'primary' | 'secondary';
	} = $props();

	let isRetrying = $state(false);
	async function tryAgain() {
		isRetrying = true;
		try {
			await onRetry();
		} finally {
			isRetrying = false;
		}
	}
</script>

<stack-l space="var(--space-related)">
	<Notice message={unreadWords(message)} variant="error" />
	<Button label="Try again" {variant} onClick={tryAgain} loading={isRetrying} />
</stack-l>
