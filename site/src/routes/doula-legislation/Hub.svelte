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
	import { quietJurisdictions, recentActions, type Jurisdiction, type Snapshot } from '#lib/legislation.js';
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
	const byCode = $derived(new Map(legislation.map((place) => [place.code, place])));
	const quiet = $derived(
		new Intl.ListFormat('en-US', { style: 'long', type: 'conjunction' }).format(quietJurisdictions(legislation))
	);
	const plural = (count: number, one: string, many: string) => `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
</script>

{#if snapshot === undefined}
	<NotYetChecked title={page.title} />
{:else}
	{@const checked = formatUpdated(snapshot.checkedOn)}
	<SearchPageFrame {page}>
		<stack-l>
			<p>
				These are the bills in Congress and the state legislatures that mention doulas, and where each
				one stands. The list is checked every week. The last check was on <time datetime={checked.datetime}
					>{checked.text}</time
				>.
			</p>
			<p>
				Pick Congress or a state to see its bills. Each bill links to the legislature's own page, which
				has the full text and the final word on where the bill stands.
			</p>
		</stack-l>

		<PageSection heading="Congress and the states">
			<ul class="prose-list">
				{#each legislation as place (place.code)}
					<li>
						<a href={place.path}>{place.name}</a>:
						{plural(place.aboutDoulas, 'bill about doulas', 'bills about doulas')}{#if place.bills.length > place.aboutDoulas},
							{plural(place.bills.length - place.aboutDoulas, 'more that mentions them', 'more that mention them')}{/if}
					</li>
				{/each}
			</ul>
			{#if quiet !== ''}
				<p>No bill that mentions doulas has turned up yet in {quiet}.</p>
			{/if}
		</PageSection>

		{#if recent.length > 0}
			<PageSection heading="The latest actions">
				<ul class="prose-list recent">
					{#each recent as bill (bill.id)}
						{@const place = byCode.get(bill.jurisdiction)}
						{@const when = formatUpdated(bill.lastAction?.date ?? '')}
						<li>
							<a href={`${place?.path}#bill-${bill.id}`}>{place?.name} {bill.number}</a>, {bill.title}:
							<q>{bill.lastAction?.action}</q> on <time datetime={when.datetime}>{when.text}</time>.
						</li>
					{/each}
				</ul>
			</PageSection>
		{/if}

		<PageSection heading="How the list is made">
			<p>
				Each week a search of every bill's text finds the ones that use the word doula, in the current
				sessions and the ones just before them. A bill stays on the list after its session ends, so you
				can see what became of it.
			</p>
			<p>
				Some bills name doulas in their title or summary. Others, such as a budget, mention doulas only
				somewhere in their text, and each state's page lists those apart.
			</p>
			<p>
				The stage and the last action come from the legislature's own record. If something here
				disagrees with the legislature's page, the legislature's page is right, and I'd be glad if you
				<a href="mailto:hello@doula.cloud">emailed me</a> about it.
			</p>
			<Credit source={snapshot.source} />
		</PageSection>

		<PageSection heading="About {PRODUCT_NAME}">
			<p>
				I'm Mark, and I'm building {PRODUCT_NAME}, software for running a doula practice. {PRODUCT_NAME}
				opens in January 2027.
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
</style>
