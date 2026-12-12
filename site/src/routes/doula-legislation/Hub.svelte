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
	import { placeSummary, quietJurisdictions, recentActions, type Jurisdiction, type Snapshot } from '#lib/legislation.js';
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
				Pick Congress or a state to see its bills. Each bill links to the legislature's own page, which
				has the full text.
			</p>
		</stack-l>

		<PageSection heading="Congress and the states">
			<ul class="prose-list">
				{#each legislation as place (place.code)}
					<li>
						<a href={place.path}>{place.name}</a>: {placeSummary(place)}
					</li>
				{/each}
			</ul>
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
							<a href={`${place?.path}#bill-${bill.id}`}>{place?.name} {bill.number}</a>, {bill.title.replace(/[.;:,]+$/, '')}:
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
