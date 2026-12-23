<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';

	interface Properties {
		/**
		The list as a person knows it: "Invoices", "Superbills".
		*/
		what: string;
		isOutOfDate: boolean;
		onRetry: () => Promise<unknown>;
	}

	let { what, isOutOfDate, onRetry }: Properties = $props();

	let isRetrying = $state(false);

	async function retry() {
		isRetrying = true;
		await onRetry();
		isRetrying = false;
	}
</script>

{#if isOutOfDate || isRetrying}
	<Notice variant="error" message="The {what} may be out of date. They could not be refreshed." />
	<div><Button label="Try again" variant="secondary" onClick={retry} loading={isRetrying} /></div>
{/if}
