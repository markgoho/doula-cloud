<script lang="ts">
	/*
	 * A record's history under a heading for each day (#4741): the entries are
	 * `ActivityEntries`, so an entry reads the same here as anywhere. Read a
	 * page at a time, "Load more" moves focus to the first entry it brought,
	 * and a page that failed says so over "Try again".
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ActivityEntries from '#lib/components/molecules/ActivityEntries.svelte';
	import type { ActivityEntryView } from '#lib/activityEntry.js';
	import { byActivityDay } from '#lib/dates.js';

	interface Properties {
		entries: readonly ActivityEntryView[];
		timeZone: string;
		more: {
			hasMore: boolean;
			isLoading: boolean;
			error: string;
			onLoadMore: () => void;
		};
	}

	let { entries, timeZone, more }: Properties = $props();

	let list = $state<HTMLElement>();
	let firstNewIndex = $state<number>();

	function loadMore() {
		firstNewIndex = entries.length;
		more.onLoadMore();
	}

	$effect(() => {
		if (firstNewIndex === undefined || more.isLoading) return;
		const index = firstNewIndex;
		if (entries.length <= index) {
			if (more.error) firstNewIndex = undefined;
			return;
		}
		firstNewIndex = undefined;
		const entry = list?.querySelectorAll<HTMLLIElement>(':scope > section > ul > li')[index];
		entry?.setAttribute('tabindex', '-1');
		entry?.focus();
	});

	const days = $derived(byActivityDay(entries, ({ at }) => at, timeZone));
</script>

<div class="days" bind:this={list}>
	{#each days as group, index (index)}
		<section>
			<Heading level={3} text={group.day} />
			<ActivityEntries entries={group.items} />
		</section>
	{/each}
	{#if more.error}
		<Notice variant="error" message={more.error} />
	{/if}
	{#if more.hasMore}
		<div>
			<Button label={more.error ? 'Try again' : 'Load more'} variant="secondary" loading={more.isLoading} onClick={loadMore} />
		</div>
	{/if}
</div>

<style>
	@layer components {
		.days {
			display: grid;
			gap: var(--space-6);
			max-inline-size: var(--measure);
		}

		section {
			display: grid;
			gap: var(--space-4);
		}
	}
</style>
