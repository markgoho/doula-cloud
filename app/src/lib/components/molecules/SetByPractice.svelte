<script lang="ts">
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Text from '#lib/components/atoms/Text.svelte';

	let { practiceName }: { practiceName: string } = $props();
</script>

<div>
	<span><Icon name="lock" size={20} /></span>
	<Text text="Set by {practiceName}" />
</div>

<style>
	@layer components {
		span {
			display: flex;
			align-items: center;
			block-size: calc(var(--text-body-size) * var(--text-body-leading));
		}

		div {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			align-items: start;
			gap: var(--space-2);
			min-inline-size: 0;
			padding-block-end: var(--space-2);
			overflow-wrap: anywhere;
		}
	}
</style>
