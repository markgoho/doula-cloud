<script lang="ts">
	import Avatar from '#lib/components/atoms/Avatar.svelte';

	interface Properties {
		staffId: string;
		name: string;
		after?: string;
	}

	let { staffId, name, after = '' }: Properties = $props();
</script>

<span class="staff-name"><Avatar size="xs" personId={staffId} pictureOf={staffId} /><span class="name">{name}{after}</span></span>

<style>
	@layer components {
		.staff-name {
			display: inline-flex;
			align-items: flex-start;
			gap: var(--space-1);
			max-inline-size: 100%;
			min-inline-size: 0;
			vertical-align: middle;
		}

		.name {
			min-inline-size: 0;
			color: var(--color-on-surface);
			overflow-wrap: anywhere;
		}
	}
</style>
