<script lang="ts">
	/*
	 * A person a Drawer's step has settled on, said as a fact: the circle,
	 * the name, one line, and "Change" where another can be picked.
	 * Consumers: the Client's care in Add a Visit and Add to a Client, and
	 * the Doula in Add a Visit.
	 */
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';

	interface Properties {
		name: string;
		line?: string;
		personId?: string;
		/**
		A Staff member's own picture in the circle.
		*/
		pictureOf?: string;
		onChange?: () => void;
		/**
		What "Change" changes, beginning with that word.
		*/
		changeLabel: string;
		changeId?: string;
		changeDescribedBy?: string;
	}

	let { name, line, personId, pictureOf, onChange, changeLabel, changeId, changeDescribedBy }: Properties = $props();
</script>

<div class="chosen">
	<Avatar size="md" {personId} {pictureOf} />
	<div class="who">
		<strong>{name}</strong>
		{#if line}<span>{line}</span>{/if}
	</div>
	{#if onChange}
		<Button id={changeId} label="Change" ariaLabel={changeLabel} describedBy={changeDescribedBy} variant="link" onClick={onChange} />
	{/if}
</div>

<style>
	@layer components {
		.chosen {
			display: grid;
			grid-template-columns: auto minmax(0, auto) auto;
			justify-content: start;
			align-items: center;
			gap: var(--space-2) var(--space-3);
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
