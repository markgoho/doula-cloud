<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Dialog from '#lib/components/molecules/Dialog.svelte';

	// A subject that needs too much room, but only once something is pressed.
	let isShown = $state(false);
	let isWideOpen = $state(false);
	let isTallOpen = $state(false);
	let isFormOpen = $state(false);
	let hasFailed = $state(false);
</script>

<Button label="Show the wide part" onClick={() => (isShown = true)} />
{#if isShown}<div class="wide"></div>{/if}

<Button label="Open the wide dialog" onClick={() => (isWideOpen = true)} />
<Dialog bind:open={isWideOpen} label="Wide"><div class="wide"></div></Dialog>

<Button label="Open the tall dialog" onClick={() => (isTallOpen = true)} />
<Dialog bind:open={isTallOpen} label="Tall"><div class="tall"></div></Dialog>

<Button label="Open a form" onClick={() => (isFormOpen = true)} />
<Dialog bind:open={isFormOpen} label="Form">
	<Button label="Save" onClick={() => (hasFailed = true)} />
	{#if hasFailed}<div class="wide"></div>{/if}
</Dialog>

<style>
	.wide {
		inline-size: 900px; /* tokens:ignore: a box made to break the check */
		block-size: 1px; /* tokens:ignore: a box made to break the check */
	}

	.tall {
		block-size: 900px; /* tokens:ignore: a box made to break the check */
	}
</style>
