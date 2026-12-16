<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';

	let { onDone }: { onDone: (message: string) => void | Promise<void> } = $props();
</script>

<Button label="Fill the gap" onClick={() => onDone('Doula put on call.')} />
