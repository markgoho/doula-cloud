<!--
/doula-legislation (#3242): the bills in Congress and the states that
mention doulas, one link per place. +page.svelte hands it the weekly
snapshot (./data.ts); a spec hands it a fixture. Copy:
docs/copy/doula-legislation.md.

Before the first snapshot exists, as in a pull request's build, the page
says so and is noindexed.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import { groupBills, plainTitle, quietJurisdictions, recentActions, type Jurisdiction, type Snapshot } from '#lib/legislation.js';
	import { formatUpdated } from '#lib/practicePage.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import type { SearchPage } from '#lib/searchPage.js';
	import Credit from './Credit.svelte';
	import NotYetChecked from './NotYetChecked.svelte';

	interface Properties {
		page: SearchPage;
		snapshot: Snapshot | undefined;
		legislation: Jurisdiction[];
	}

	let { page, snapshot, legislation }: Properties = $props();

	const recent = $derived(recentActions(legislation, 10));
	const rows = $derived(
		legislation.map((place) => {
			const groups = groupBills(place.bills);
			return {
				place,
				open: groups.open.length,
				passed: groups.law.length + groups.adopted.length,
				ended: groups.ended.length
			};
		})
	);
	const byCode = $derived(new Map(legislation.map((place) => [place.code, place])));
	const quiet = $derived(
		new Intl.ListFormat('en-US', { style: 'long', type: 'conjunction' }).format(quietJurisdictions(legislation))
	);
</script>

{#if snapshot === undefined}
	<NotYetChecked title={page.title} />
{:else}
	{@const checked = formatUpdated(snapshot.checkedOn)}
	<SearchPageFrame {page}>
		<stack-l>
			<p>
				The bills in Congress and the state legislatures that mention doulas, and where each one stands.
				The list is checked every week, most recently on <time datetime={checked.datetime}
					>{checked.text}</time
				>.
			</p>
			<p>
				Pick Congress or a state to see its bills. Each bill has its own page, with a link to the
				legislature's page for the full text.
			</p>
		</stack-l>

		<PageSection heading="Congress and the states">
			<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- static page and a plain table that reads with the script off; DataTable draws a second, hidden record tree of the same words at every width, which a crawler and a text search would read twice (#3578) -->
			<table class="places">
				<thead>
					<tr>
						<th scope="col">Place</th>
						<th scope="col">Open</th>
						<th scope="col">Law</th>
						<th scope="col">Ended</th>
					</tr>
				</thead>
				<tbody>
					{#each rows as row (row.place.code)}
						<tr>
							<th scope="row"><a href={row.place.path}>{row.place.name}</a></th>
							<td class:zero={row.open === 0}>{row.open}</td>
							<td class:zero={row.passed === 0}>{row.passed}</td>
							<td class:zero={row.ended === 0}>{row.ended}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<p class="key">
				Law counts the bills that became law and the resolutions that were adopted. A state's page also
				lists the bills that mention doulas only in their text, such as a budget.
			</p>
			{#if quiet !== ''}
				<p>No bill that mentions doulas has been found in {quiet}.</p>
			{/if}
		</PageSection>

		{#if recent.length > 0}
			<PageSection heading="The latest actions">
				<ul class="prose-list recent">
					{#each recent as bill (bill.id)}
						{@const place = byCode.get(bill.jurisdiction)}
						{@const when = formatUpdated(bill.lastAction?.date ?? '')}
						<li>
							<a href={bill.path}>{place?.name} {bill.number}</a>, {plainTitle(bill.title)}:
							<q>{bill.lastAction?.action}</q> on <time datetime={when.datetime}>{when.text}</time>.
						</li>
					{/each}
				</ul>
			</PageSection>
		{/if}

		<PageSection heading="How the list is made">
			<p>
				Every week I search the full text of every bill for the word doula, in the current sessions and
				the ones just before them. A bill stays on the list after its session ends, so you can see how it
				ended.
			</p>
			<p>
				Some bills name doulas in their title or summary. Others, such as a budget, mention doulas only
				in their text. Each state's page lists those separately.
			</p>
			<p>
				The last action comes from the legislature's own record. If something here disagrees with the
				legislature's page, the legislature's page is right. Please
				<a href="mailto:hello@doula.cloud">email me</a> when you see that.
			</p>
			<Credit source={snapshot.source} />
		</PageSection>

		<PageSection heading="Who keeps this page">
			<p>
				I'm Mark, and I keep this page. I'm also building {PRODUCT_NAME}, software for running a doula practice.
				It opens in January 2027. <a href="/">What it does</a>
			</p>
		</PageSection>
	</SearchPageFrame>
{/if}

<style>
	li + li {
		margin-block-start: var(--space-label);
	}

	.recent li {
		overflow-wrap: anywhere;
	}

	.places {
		min-inline-size: min(100%, var(--page-measure, var(--measure)));
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
	}

	.places th,
	.places td {
		padding: var(--space-2) 0 var(--space-2) var(--space-2);
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
		text-align: end;
	}

	.places thead th {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		font-weight: var(--text-label-weight);
		line-height: var(--text-meta-leading);
		vertical-align: bottom;
	}

	.places th:first-child {
		padding-inline-start: 0;
		text-align: start;
	}

	/* The heading row stays in view down a list of fifty-odd places. The
	   table has no scroll box of its own, so it sticks to the page. */
	.places thead th {
		position: sticky;
		inset-block-start: 0;
		background-color: var(--color-surface);
		box-shadow: inset 0 calc(-1 * var(--border-thin)) 0 var(--color-outline-variant);
		white-space: nowrap;
	}

	.places tbody a {
		scroll-margin-block-start: var(--space-12);
	}

	.places tbody th {
		font-weight: normal;
	}

	.zero {
		color: var(--color-on-surface-muted);
	}

	.key {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
	}
</style>
