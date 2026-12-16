<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { PagedList } from '../pagedList.svelte.ts';
	import { credits } from '../foundingGrant.ts';
	import { practiceFacts, practiceLabel, practiceNeeds, practiceOwnerLine, readPractices, type PracticeRow } from '../practices.ts';
	import Avatar from '$ui/atoms/Avatar.svelte';
	import Badge from '$ui/atoms/Badge.svelte';
	import Button from '$ui/atoms/Button.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';
	import EmptyState from '$ui/molecules/EmptyState.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';

	let {
		selectedId,
		onsignedout,
		fetcher = fetch
	}: { selectedId?: string; onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const practices = new PagedList<PracticeRow>((cursor) => readPractices('live', cursor, fetcher), () => onsignedout());

	const items = $derived(practices.state.status === 'loaded' ? practices.state.items : []);
	const nextCursor = $derived(practices.state.status === 'loaded' ? practices.state.nextCursor : undefined);
	const selected = $derived(items.find((practice) => practice.id === selectedId));

	onMount(() => practices.load());

	$effect(() => {
		if (selectedId && !selected && nextCursor && !practices.isLoadingMore) void practices.more();
	});

	const staffLabel = (count: number) => (count === 1 ? '1 Staff member' : `${count} Staff`);
</script>

<ErrorSummary errors={practices.errors} />

{#if practices.state.status === 'loaded'}
	<div class="browser">
		<div class="layers" class:has-selection={selectedId !== undefined}>
			<div class="list">
				{#if items.length === 0}
					<EmptyState message="No Practice has signed up yet." />
				{:else}
					<ul role="list">
						{#each items as practice (practice.id)}
							{@const needs = practiceNeeds(practice)}
							<li>
								<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- replaced in the ops two-layer work -->
								<a
									href={resolve('/practices/(browse)/[practiceId]', { practiceId: practice.id })}
									aria-current={practice.id === selectedId ? 'true' : undefined}
								>
									<span class="name">{practiceLabel(practice)}</span>
									<span class="owner">{practiceOwnerLine(practice)}</span>
									<span class="figures">{staffLabel(practice.staffCount)}, {credits(practice.creditsHeld)}</span>
									{#if needs.length > 0}
										<span class="needs">
											{#each needs as need (need.label)}
												<Badge label={need.label} variant={need.variant} />
											{/each}
										</span>
									{/if}
								</a>
							</li>
						{/each}
					</ul>
					{#if nextCursor}
						<Button label="Show more Practices" loading={practices.isLoadingMore} onClick={() => practices.more()} />
					{/if}
				{/if}
			</div>

			<div class="panel">
				<div class="back"><BackLink href={resolve('/practices/(browse)')} label="All Practices" /></div>
				{#if selected}
					<stack-l space="var(--space-6)">
						<div class="header">
							<Avatar firstName={selected.name.split(' ', 1).join('')} lastName={selected.name.split(' ').slice(1).join(' ')} size="lg" personId={selected.id} />
							<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- replaced in the ops two-layer work -->
							<h2>{practiceLabel(selected)}</h2>
						</div>
						<dl class="facts">
							{#each practiceFacts(selected) as fact (fact.label)}
								<div>
									<dt>{fact.label}</dt>
									<dd>{fact.value}</dd>
								</div>
							{/each}
						</dl>
						<ul class="acts" role="list">
							<li>
								<Link href={resolve('/practices/[practiceId]/refund', { practiceId: selected.id })} label="Refund Credits" variant="pill" />
							</li>
							{#if !selected.foundingGrant}
								<li>
									<Link
										href={resolve('/practices/[practiceId]/founding-grant', { practiceId: selected.id })}
										label="Give a founding grant"
										variant="pill"
									/>
								</li>
							{/if}
							<li>
								<Link
									href={resolve('/practices/[practiceId]/for-testing', { practiceId: selected.id })}
									label={selected.forTesting ? 'Unmark for testing' : 'Mark for testing'}
									variant="pill"
								/>
							</li>
							{#if selected.forTesting && selected.deletion === null}
								<li>
									<Link href={resolve('/practices/[practiceId]/deletion', { practiceId: selected.id })} label="Delete" variant="error" />
								</li>
							{/if}
						</ul>
					</stack-l>
				{:else if selectedId === undefined}
					<EmptyState message="Choose a Practice." />
				{:else if !nextCursor && !practices.isLoadingMore}
					<EmptyState message="No such Practice." />
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	@layer components {
		.browser {
			container: practices / inline-size;
		}

		.layers {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-6);
		}

		.panel,
		.list {
			min-inline-size: 0;
		}

		.panel {
			display: none;
		}

		.has-selection .list {
			display: none;
		}

		.has-selection .panel {
			display: block;
		}

		.list {
			display: flex;
			flex-direction: column;
			gap: var(--space-4);
			align-items: start;
		}

		.list ul {
			align-self: stretch;
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.list a {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto;
			gap: var(--space-1) var(--space-4);
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-field);
			color: var(--color-on-surface);
			text-decoration: none;
		}

		.list a:hover {
			background-color: var(--color-surface-container);
		}

		.list a[aria-current='true'] {
			background-color: var(--color-surface-container-high);
		}

		.list a:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.name {
			grid-column: 1 / -1;
			min-inline-size: 0;
			color: var(--color-on-surface);
			font-weight: var(--font-weight-semibold);
			overflow-wrap: anywhere;
		}

		a[aria-current='true'] .name {
			color: var(--color-primary);
		}

		.figures {
			color: var(--color-on-surface-variant);
			text-align: end;
		}

		.owner {
			min-inline-size: 0;
			color: var(--color-on-surface-variant);
			overflow-wrap: anywhere;
		}

		.needs {
			grid-column: 1 / -1;
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-2);
		}

		.back {
			padding-block-end: var(--space-group);
		}

		.header {
			display: flex;
			align-items: center;
			gap: var(--space-4);
		}

		.header h2 {
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.facts {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr));
			gap: var(--space-4) var(--space-6);
			margin: 0;
		}

		.facts dt {
			color: var(--color-on-surface-variant);
		}

		.facts dd {
			margin: 0;
			font-weight: var(--font-weight-medium);
			overflow-wrap: anywhere;
		}

		.acts {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2) var(--space-3);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		@container practices (min-width: 52rem) {
			.layers {
				grid-template-columns: minmax(18rem, 26rem) minmax(0, 1fr);
				align-items: start;
				gap: var(--space-8);
			}

			.panel,
			.has-selection .panel {
				display: block;
				position: sticky;
				inset-block-start: var(--space-4);
			}

			.has-selection .list {
				display: flex;
			}

			.back {
				display: none;
			}
		}
	}
</style>
