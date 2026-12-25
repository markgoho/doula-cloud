<script lang="ts">
	/*
	 * Every setting the reader may see (`shownSettings`), in its groups, each
	 * with its value and each a link to its own page (#4792). The values are
	 * read three at a time, since the API holds four connections an instance.
	 */
	import { onMount } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { page } from '#lib/appState.svelte.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import LinkRows from '#lib/components/molecules/LinkRows.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import { loadSettingsSummary } from '#lib/settingsSummary.js';
	import type { PracticeSession } from '../+layout.js';
	import { settingValues } from './settingValues.svelte.js';
	import { settingGroups, type SettingRow } from './settingsList.js';

	const practiceId = $derived(page.params.practiceId!);
	const session = $derived((page.data as { session: PracticeSession }).session);
	const values = settingValues();

	const withValues = (rows: readonly SettingRow[]) => rows.map((row) => ({ ...row, value: valueOf(row) ?? '' }));
	const groups = $derived(settingGroups(practiceId, session).map((group) => ({ ...group, rows: withValues(group.rows) })));

	const WITHOUT_VALUE = new Set<string>(['export', 'delete']);

	/**
	Undefined while it is read.
	*/
	function valueOf({ key }: SettingRow): string | undefined {
		if (key === 'name') return session.practiceName;
		if (key === 'activity' || WITHOUT_VALUE.has(key)) return '';
		const read = values.get(key);
		return read === 'unavailable' ? "Couldn't load" : read?.text;
	}

	onMount(() => {
		void loadSettingsSummary(apiFetchWithSession, practiceId, session, (key, value) => values.set(key, value));
	});
</script>

{#snippet value(row: SettingRow)}
	{@const text = valueOf(row)}
	{#if text === undefined}
		<Skeleton variant="text" lines={1} label="Loading {row.label}" />
	{:else}
		{text}
	{/if}
{/snippet}

{#snippet content()}
	<div class="groups">
		{#each groups as group (group.heading)}
			<section>
				<Heading level={2} variant="card" text={group.heading} />
				<LinkRows rows={group.rows} {value} />
			</section>
		{/each}
	</div>
{/snippet}

<ListPage title="Settings" {content} />

<style>
	@layer components {
		.groups {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--list-column-min)), 1fr));
			gap: var(--space-6);
			align-items: start;
		}

		section {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
		}
	}
</style>
