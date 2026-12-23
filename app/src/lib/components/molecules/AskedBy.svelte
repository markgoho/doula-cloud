<script lang="ts">
	/*
	 * Who asked for something and when: "Asked by", the Staff member's circle
	 * and name, their roles where the answer carries them, then the time.
	 */
	import type { Snippet } from 'svelte';
	import StaffName from '#lib/components/molecules/StaffName.svelte';
	import { rolesInWords } from '#lib/roles.js';

	interface Properties {
		staffId: string;
		name: string;
		roles?: readonly string[];
		when: Snippet;
	}

	let { staffId, name, roles = [], when }: Properties = $props();
</script>

<span class="asked-by">
	<span>Asked by</span>
	<span class="who"><StaffName {staffId} {name} />{#if roles.length > 0}<span>,&#32;{rolesInWords(roles)}</span>{/if}</span>
	<span class="when">{@render when()}</span>
</span>

<style>
	@layer components {
		.asked-by {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0 var(--space-2);
			min-inline-size: 0;
		}

		.who {
			display: inline-flex;
			flex-wrap: wrap;
			align-items: center;
			min-inline-size: 0;
		}

		.when {
			color: var(--color-on-surface-muted);
		}
	}
</style>
