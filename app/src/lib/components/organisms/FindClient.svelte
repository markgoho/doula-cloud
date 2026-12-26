<script lang="ts">
	/*
	 * The one search for a Client, in the side menu on every screen (ADR-0089).
	 * The rows open the Client's page, or the part of it a word after the name asks for.
	 * What is typed is in no address (#1829), and goes when a row is opened.
	 */
	import { afterNavigate } from '$app/navigation';
	import { apiFetchWithSession } from '#lib/api.js';
	import { findClients, type FoundClients } from '#lib/findClient.js';
	import { searchResultWords } from '#lib/listSearch.js';
	import { SettledSearch } from '#lib/settledSearch.svelte.js';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import SearchField from '#lib/components/molecules/SearchField.svelte';

	interface Properties {
		practiceId: string;
		timeZone: string;
		/**
		Where a Client nobody has added yet is added. Left out for a contractor, who adds nobody.
		*/
		addHref?: string;
	}

	let { practiceId, timeZone, addHref }: Properties = $props();

	const search = new SettledSearch();
	const words = $derived(search.applied);
	let found = $state.raw<FoundClients>();
	let hasFailed = $state(false);
	let isAway = $state(false);
	let list = $state<HTMLElement>();

	const result = $derived(
		found && !hasFailed ? searchResultWords({ count: found.items.length, one: 'result', many: 'results', none: 'No Clients match', hasMore: found.hasMore }) : ''
	);

	let readCount = 0;
	async function read(asked: string) {
		const mine = ++readCount;
		hasFailed = false;
		try {
			const landed = await findClients(apiFetchWithSession, practiceId, asked, timeZone);
			if (mine === readCount) found = landed;
		} catch {
			if (mine === readCount) hasFailed = true;
		}
	}

	function clear() {
		readCount += 1;
		found = undefined;
		hasFailed = false;
	}

	$effect(() => {
		if (words) void read(words);
		else clear();
	});

	afterNavigate(() => {
		search.typed = '';
	});

	function openFirst(event: SubmitEvent) {
		event.preventDefault();
		list?.querySelector('a')?.focus();
	}

	function leave(event: FocusEvent & { currentTarget: HTMLElement }) {
		isAway = !event.currentTarget.contains(event.relatedTarget as Node | null);
	}
</script>

<div class="find" onfocusin={() => (isAway = false)} onfocusout={leave}>
	<SearchField label="Find a Client" value={search.typed} onInput={(value) => (search.typed = value)} onSubmit={openFirst} {result} />
	{#if words && !isAway}
		<!-- Safari moves no focus to a pressed link, which would close the rows before the press lands. -->
		<div class="results" role="presentation" onpointerdown={(event) => event.preventDefault()}>
			{#if hasFailed}
				<ReadFailure message="Your Clients didn't load." onRetry={() => read(words)} />
			{:else if !found}
				<Skeleton variant="entry" lines={3} label="Loading Clients" />
			{:else if found.items.length === 0}
				<EmptyState message="No Clients match" action={addHref ? { label: 'Add a Client', href: addHref } : undefined} />
			{:else}
				<ul bind:this={list}>
					{#each found.items as row (row.key)}
						<li><ListRow href={row.href} name={row.name} status={row.line} /></li>
					{/each}
				</ul>
				{#if found.hasMore}<Text text="First {found.items.length} shown" tone="muted" />{/if}
			{/if}
		</div>
	{/if}
</div>

<style>
	@layer components {
		.find {
			position: relative;
		}

		/* Over the page, so what is under the field never moves as a person types. */
		.results {
			position: absolute;
			z-index: 1;
			inset-block-start: calc(100% + var(--space-1));
			inset-inline-start: 0;
			box-sizing: border-box;
			inline-size: var(--find-results-size, 100%);
			max-block-size: 60dvh;
			overflow-y: auto;
			padding: var(--space-2);
			border: var(--border-thin) solid var(--color-outline-variant);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}
	}
</style>
