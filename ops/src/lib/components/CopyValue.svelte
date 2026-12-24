<!-- A value to paste somewhere else: what it is, the value whole at any width, and a Copy button. -->
<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';

	let { label, value }: { label: string; value: string } = $props();

	const id = $props.id();
	let result = $state('');

	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
			result = 'Copied';
		} catch {
			result = 'Select it and copy it by hand';
		}
	}
</script>

<div class="copy" role="group" aria-labelledby={id}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<p class="label" {id}>{label}</p>
	<code>{value}</code>
	<cluster-l align="center">
		<Button label="Copy" ariaLabel="Copy {label}" variant="secondary" size="sm" onClick={copy} />
		<span role="status">{result}</span>
	</cluster-l>
</div>

<style>
	@layer components {
		.copy {
			display: flex;
			flex-direction: column;
			gap: var(--space-2);
			min-inline-size: 0;
		}

		.label {
			margin: 0;
			font-weight: var(--text-subheading-weight);
		}

		code {
			overflow-wrap: anywhere;
		}
	}
</style>
