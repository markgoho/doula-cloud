<script lang="ts">
	/*
	 * The piece of care a Drawer is about, once picked: whose, which kind, and
	 * "Change" where another can be picked. Consumers: Add a Visit and Add to a
	 * Client.
	 */
	import type { CareChoice } from '#lib/careChoice.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';

	interface Properties {
		care: CareChoice;
		onChange?: () => void;
	}

	let { care, onChange }: Properties = $props();
</script>

<div class="chosen">
	<Avatar size="md" personId={care.engagementId} />
	<div class="who">
		<strong>{care.clientName}</strong>
		{#if care.line}<span>{care.line}</span>{/if}
	</div>
	{#if onChange}
		<Button label="Change" ariaLabel="Change whose care" variant="link" onClick={onChange} />
	{/if}
</div>

<style>
	@layer components {
		.chosen {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2) var(--space-4);
		}

		.who {
			display: flex;
			flex-direction: column;
			min-inline-size: 0;
		}

		.who strong {
			font-weight: var(--font-weight-semibold);
			overflow-wrap: anywhere;
		}

		.who span {
			color: var(--color-on-surface-muted);
		}
	}
</style>
