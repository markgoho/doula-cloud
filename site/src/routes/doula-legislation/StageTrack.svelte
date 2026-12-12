<!--
How far a bill has got, drawn as four short bars beside its stage (#3256):
introduced, one chamber, both chambers, law. The filled bars are secondary
ink, never a status hue, because the page takes no stance on any bill. The
stage is always written beside it, so the drawing is hidden from a screen
reader. A bill that was vetoed or failed draws nothing.
-->
<script lang="ts">
	import { STAGE_STEPS, stageStep, type Stage } from '#lib/legislation.js';

	let { stage }: { stage: Stage } = $props();

	const step = $derived(stageStep(stage));
</script>

{#if step !== undefined}
	<span class="track" aria-hidden="true">
		{#each Array.from({ length: STAGE_STEPS }, (_, index) => index < step) as isDone, index (index)}
			<span class:done={isDone}></span>
		{/each}
	</span>
{/if}

<style>
	.track {
		display: inline-flex;
		gap: var(--space-1);
		flex-shrink: 0;
	}

	.track span {
		inline-size: var(--space-5);
		block-size: var(--space-1);
		border-radius: var(--radius-pill);
		background: var(--color-outline-variant);
	}

	.track .done {
		background: var(--color-on-surface-variant);
	}
</style>
