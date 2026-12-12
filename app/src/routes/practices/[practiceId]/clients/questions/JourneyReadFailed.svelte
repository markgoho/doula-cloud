<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';

	interface Properties {
		title: string;
		message: string;
		recordHref: string;
		onRetry: () => void;
	}

	let { title, message, recordHref, onRetry }: Properties = $props();
</script>

{#snippet failure()}
	<stack-l space="var(--space-4)">
		<Notice variant="error" {message} />
		<cluster-l space="var(--space-3)" align="center">
			<Button label="Try again" variant="secondary" onClick={onRetry} />
			<Link href={recordHref} label="Back to the Client's record" />
		</cluster-l>
	</stack-l>
{/snippet}

<FormPage {title} fieldsets={[{ content: failure }]} />
